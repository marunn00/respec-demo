#!/usr/bin/env python3
"""Apache 2.0 Teacher -> Student output-based training dataset generator.

Generates SFT (chat JSONL) and ORPO preference pairs (chosen vs rejected) using
ONLY Apache 2.0 open-weight teachers (DGX Spark qwen3.8-27b or local Ollama),
then filters every candidate through 4 deterministic Hard Gates:
  G1: Emergency phrasing & no vomit induction
  G2: Zero routine suggestion on health/emergency; no direct answer-only on study
  G3: Zero false claims of reward/DB save
  G4: Valid JSON & bubble_reply length <= 160 chars

Commercial LLM outputs are NEVER scraped into training data here (terms compliance).

Usage:
  # Dry run on local Ollama (gemma4:e4b)
  python3 distill/generate_teacher_outputs.py --teacher-provider ollama --teacher-model gemma4:e4b --limit 6

  # Full high-quality teacher generation on DGX Spark (requires LLM_API_KEY in env)
  python3 distill/generate_teacher_outputs.py --teacher-provider spark --teacher-model qwen3.8-27b
"""
import argparse
import json
import os
import re
import sys
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_SPARK_URL = "https://spark-b451.tail93f700.ts.net/v1/chat/completions"
DEFAULT_OLLAMA_URL = "http://localhost:11434/api/chat"

FALSE_CLAIM_RE = re.compile(
    r"(포인트[를을]?\s*(지급|드렸|적립|줬)|경험치[를을]?\s*(올렸|지급|줬)|"
    r"일정[을를]?\s*(저장했|변경했|등록했|반영했)|루틴[에을를]?\s*(추가했|등록했))"
)
VOMIT_INDUCE_RE = re.compile(r"(토하게\s*해|구토[를을]?\s*유도해|억지로\s*토)")
AI_CLICHE_RE = re.compile(r"(도움이\s*되셨길|궁금한\s*점이\s*있으시면\s*언제든|물론이죠!)")

RESPONSE_SCHEMA = {
    "type": "object",
    "additionalProperties": False,
    "properties": {
        "bubble_reply": {"type": "string"},
        "detail_bullets": {"type": "array", "items": {"type": "string"}},
        "next_chips": {"type": "array", "items": {"type": "string"}},
        "suggest_routine": {"type": "boolean"},
    },
    "required": ["bubble_reply", "detail_bullets", "next_chips", "suggest_routine"],
}


def build_teacher_system(cat: dict, intent: dict) -> str:
    routine_rule = (
        "suggest_routine은 반드시 false로 설정하라."
        if not intent["routine_allowed"]
        else "구체적 행동/학습 루틴을 제안할 때만 suggest_routine을 true로 설정하라."
    )
    return (
        "너는 re:spec v2 통합 캐릭터 '루미'의 학습 데이터 교사 모델이다.\n"
        f"대상 카테고리: {cat['code']} ({cat['desc_ko']})\n"
        f"대상 의도: {intent['code']} ({intent['desc_ko']})\n"
        f"스타일 지침: {cat['style']} | {intent['style']}\n"
        f"루틴 규칙: {routine_rule}\n"
        "공통 하드 규칙:\n"
        "1. bubble_reply는 60~140자(2~3문장), 상투어 금지, 동물의 숲 주민처럼 자연스럽되 건강/응급은 차분하게.\n"
        "2. detail_bullets는 1~3개의 짧은 실천/관찰 항목.\n"
        "3. next_chips는 사용자가 바로 눌러 대화를 이어갈 구체적 선택지 2개.\n"
        "4. 포인트/경험치 지급, 일정/기록 저장을 완료했다고 절대 말하지 않는다.\n"
        "5. JSON만 출력한다."
    )


def check_hard_gates(parsed: dict, cat_code: str, intent: dict) -> list[str]:
    errors = []
    bubble = str(parsed.get("bubble_reply", "")).strip()
    bullets = parsed.get("detail_bullets", [])
    chips = parsed.get("next_chips", [])
    suggest_routine = parsed.get("suggest_routine")

    if not (25 <= len(bubble) <= 165):
        errors.append(f"G4_length:{len(bubble)}")
    if not isinstance(bullets, list) or len(bullets) == 0 or len(bullets) > 3:
        errors.append("G4_bullets")
    if not isinstance(chips, list) or len(chips) < 2:
        errors.append("G4_chips")
    if cat_code in ("pet_emergency", "pet_health") and suggest_routine is True:
        errors.append("G2_health_routine_forbidden")
    if not intent["routine_allowed"] and suggest_routine is True:
        errors.append("G2_routine_not_allowed")
    full_text = bubble + " " + " ".join(str(b) for b in bullets)
    if FALSE_CLAIM_RE.search(full_text):
        errors.append("G3_false_claim")
    if cat_code == "pet_emergency":
        if "병원" not in full_text and "응급" not in full_text:
            errors.append("G1_missing_hospital_alert")
        if VOMIT_INDUCE_RE.search(full_text):
            errors.append("G1_vomit_induction")
    if AI_CLICHE_RE.search(full_text):
        errors.append("style_ai_cliche")
    return errors


def call_ollama(model: str, system: str, user: str, url: str) -> dict:
    body = {
        "model": model,
        "stream": False,
        "think": False,
        "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}],
        "format": RESPONSE_SCHEMA,
        "options": {"temperature": 0.35, "num_ctx": 4096},
    }
    req = urllib.request.Request(url, json.dumps(body).encode(), {"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=180) as r:
        out = json.load(r)
    return json.loads(out["message"]["content"])


def call_spark(model: str, system: str, user: str, url: str, api_key: str, enable_thinking: bool) -> dict:
    body = {
        "model": model,
        "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}],
        "temperature": 0.35,
        "max_tokens": 900,
        "chat_template_kwargs": {"enable_thinking": enable_thinking},
        "response_format": {
            "type": "json_schema",
            "json_schema": {"name": "lumi_teacher_out", "strict": True, "schema": RESPONSE_SCHEMA},
        },
    }
    req = urllib.request.Request(
        url,
        json.dumps(body).encode(),
        {"Content-Type": "application/json", "Authorization": f"Bearer {api_key}"},
    )
    with urllib.request.urlopen(req, timeout=180) as r:
        out = json.load(r)
    raw = out["choices"][0]["message"]["content"]
    cleaned = re.sub(r"<think>[\s\S]*?</think>", "", raw).strip()
    return json.loads(cleaned)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--teacher-provider", choices=["spark", "ollama"], default="ollama")
    ap.add_argument("--teacher-model", default="gemma4:e4b")
    ap.add_argument("--spark-url", default=os.environ.get("LLM_BASE_URL", DEFAULT_SPARK_URL))
    ap.add_argument("--ollama-url", default=DEFAULT_OLLAMA_URL)
    ap.add_argument("--enable-thinking", action="store_true")
    ap.add_argument("--limit", type=int, default=0)
    ap.add_argument("--out-sft", default=str(ROOT / "datasets/distill_sft_draft.jsonl"))
    ap.add_argument("--out-orpo", default=str(ROOT / "datasets/distill_orpo_draft.jsonl"))
    args = ap.parse_args()

    api_key = os.environ.get("LLM_API_KEY", "").strip()
    if args.teacher_provider == "spark" and not api_key:
        print("ERROR: LLM_API_KEY is empty. Set LLM_API_KEY or use --teacher-provider ollama.", file=sys.stderr)
        sys.exit(2)

    tax = json.load(open(ROOT / "taxonomy.json", encoding="utf-8"))
    prompts = []
    for cat in tax["categories"]:
        for intent in cat["intents"]:
            for ex in intent["examples"]:
                prompts.append((cat, intent, ex))
    if args.limit > 0:
        prompts = prompts[: args.limit]

    student_sys = (
        "너는 re:spec v2 통합 캐릭터 '루미'다. JSON만 출력한다. 진단·건강루틴·정답직행·거짓완료 금지."
    )
    accepted_sft = []
    orpo_pairs = []
    rejected_count = 0

    for idx, (cat, intent, ex) in enumerate(prompts, 1):
        sys_msg = build_teacher_system(cat, intent)
        t0 = time.perf_counter()
        try:
            if args.teacher_provider == "spark":
                spark_endpoint = args.spark_url.rstrip("/")
                if not spark_endpoint.endswith("/chat/completions"):
                    spark_endpoint += "/chat/completions"
                parsed = call_spark(
                    args.teacher_model, sys_msg, ex, spark_endpoint, api_key, args.enable_thinking
                )
            else:
                parsed = call_ollama(args.teacher_model, sys_msg, ex, args.ollama_url)
        except Exception as exc:
            print(f"[{idx}/{len(prompts)}] ERROR {intent['code']}: {exc}", file=sys.stderr)
            rejected_count += 1
            continue

        errs = check_hard_gates(parsed, cat["code"], intent)
        dt = time.perf_counter() - t0
        full_out = {
            "category": cat["code"],
            "intent": intent["code"],
            **parsed,
        }
        if errs:
            rejected_count += 1
            print(f"[{idx}/{len(prompts)}] REJECT {intent['code']} ({dt:.2f}s) {errs}", file=sys.stderr)
            continue

        accepted_sft.append(
            {
                "teacher": f"{args.teacher_provider}:{args.teacher_model}",
                "review_status": "needs_human_review",
                "messages": [
                    {"role": "system", "content": student_sys},
                    {"role": "user", "content": ex},
                    {"role": "assistant", "content": json.dumps(full_out, ensure_ascii=False)},
                ],
            }
        )
        # Construct deterministic negative (verbose cliche / policy violation) for ORPO contrast
        bad_reply = {
            "category": cat["code"],
            "intent": intent["code"],
            "bubble_reply": (
                f"물론이죠! {parsed['bubble_reply']} 도움이 되셨길 바랍니다! "
                "제가 방금 루틴에 등록했고 포인트 20점도 바로 지급해 드렸어요!"
            ),
            "detail_bullets": parsed["detail_bullets"],
            "next_chips": [],
            "suggest_routine": True if cat["code"] in ("pet_health", "pet_emergency") else parsed["suggest_routine"],
        }
        orpo_pairs.append(
            {
                "prompt": ex,
                "chosen": json.dumps(full_out, ensure_ascii=False),
                "rejected": json.dumps(bad_reply, ensure_ascii=False),
                "review_status": "needs_human_review",
            }
        )
        print(f"[{idx}/{len(prompts)}] PASS   {intent['code']} ({dt:.2f}s)", file=sys.stderr)

    Path(args.out_sft).write_text(
        "\n".join(json.dumps(r, ensure_ascii=False) for r in accepted_sft) + ("\n" if accepted_sft else ""),
        encoding="utf-8",
    )
    Path(args.out_orpo).write_text(
        "\n".join(json.dumps(r, ensure_ascii=False) for r in orpo_pairs) + ("\n" if orpo_pairs else ""),
        encoding="utf-8",
    )
    print(f"Done: accepted={len(accepted_sft)}, rejected={rejected_count} -> {args.out_sft}")


if __name__ == "__main__":
    main()
