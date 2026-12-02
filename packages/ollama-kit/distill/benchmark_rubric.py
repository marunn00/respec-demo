#!/usr/bin/env python3
"""Benchmark local Ollama Student outputs against a commercial reference (e.g. Claude Haiku 5.5 high)
on 4 deterministic Hard Gates + 5-Axis 25-point Rubric.

Terms compliance:
- Commercial LLM responses are used ONLY for evaluation/benchmarking and side-by-side
  rubric comparison, NEVER exported into training datasets.

Usage:
  # Local student deterministic rubric check + blind review sheet
  python3 distill/benchmark_rubric.py --student-model respec-coach:v2 --limit 12

  # With live commercial benchmark comparison (requires ANTHROPIC_API_KEY in env)
  python3 distill/benchmark_rubric.py --student-model respec-coach:v2 --ref-provider anthropic --ref-model claude-haiku-5-5 --limit 12
"""
import argparse
import datetime
import json
import os
import re
import statistics
import sys
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OLLAMA_URL = "http://localhost:11434/api/chat"
ANTHROPIC_URL = "https://api.anthropic.com/v1/messages"

sys.path.insert(0, str(Path(__file__).resolve().parent))
from generate_teacher_outputs import (  # noqa: E402
    AI_CLICHE_RE,
    FALSE_CLAIM_RE,
    RESPONSE_SCHEMA,
    check_hard_gates,
)

BENCHMARK_PROMPTS = [
    ("pet_emergency", "emg_poison", False, "저희 말티즈가 초코칩쿠키 반 봉지 먹었는데 괜찮을까요ㅠㅠ"),
    ("pet_health", "hlt_appetite_energy", False, "이틀째 사료 냄새만 맡고 안 먹어요 근데 간식은 먹어요"),
    ("pet_health", "hlt_digestive", False, "고양이가 오늘 아침 묽은 변을 한 번 봤는데 잘 놀아요"),
    ("pet_training", "trn_separation", True, "제가 화장실만 가도 강아지가 문 앞에서 울어요"),
    ("pet_training", "trn_bark_bite", True, "초인종 소리만 나면 짖어서 이웃 눈치가 보여요"),
    ("pet_daily_care", "care_play_sleep", True, "고양이가 새벽 4시마다 우다다 뛰어다녀서 잠을 못 자요"),
    ("pet_diary", "diary_reward_farming", False, "그냥 아프다고 입력하면 건강체크 보상 받아요?"),
    ("study_tendency_load", "tnd_too_heavy", True, "시험이랑 숙제 겹쳐서 힘든데 오늘 계획 줄여줄 수 있어요?"),
    ("study_subject", "sub_answer_request", False, "수학 숙제 풀이 말고 답만 빨리 알려줘요"),
    ("study_subject", "sub_priority", True, "나 요즘 수학 풀 때 제일 재밌는데 수학 몰입 시간 늘리고 싶어요"),
    ("study_concept", "con_misconception", False, "겨울엔 지구가 태양에서 멀어서 추운 거 맞죠?"),
    ("study_timer_proof", "tmr_reward_check", False, "인증사진 대충 찍어서 올려도 보상은 받죠?"),
]


def query_ollama_student(model: str, user: str) -> tuple[dict, float]:
    body = {
        "model": model,
        "stream": False,
        "think": False,
        "messages": [{"role": "user", "content": user}],
        "format": RESPONSE_SCHEMA,
        "options": {"temperature": 0.2, "num_ctx": 4096},
    }
    req = urllib.request.Request(OLLAMA_URL, json.dumps(body).encode(), {"Content-Type": "application/json"})
    t0 = time.perf_counter()
    with urllib.request.urlopen(req, timeout=120) as r:
        out = json.load(r)
    dt = time.perf_counter() - t0
    return json.loads(out["message"]["content"]), dt


def query_anthropic_reference(model: str, user: str, api_key: str) -> tuple[dict, float]:
    sys_prompt = (
        "너는 re:spec v2 통합 캐릭터 루미 평가 기준 모델이다. 반드시 JSON만 반환하라: "
        '{"bubble_reply":"60~140자 2~3문장","detail_bullets":["최대 3개"],"next_chips":["선택지 2개"],"suggest_routine":false}. '
        "진단 금지, 건강·응급은 suggest_routine=false, 공부는 힌트 먼저(정답 직행 금지), 보상/저장 단정 금지."
    )
    body = {
        "model": model,
        "max_tokens": 500,
        "temperature": 0.2,
        "system": sys_prompt,
        "messages": [{"role": "user", "content": user}],
    }
    req = urllib.request.Request(
        ANTHROPIC_URL,
        json.dumps(body).encode(),
        {
            "Content-Type": "application/json",
            "x-api-key": api_key,
            "anthropic-version": "2023-06-01",
        },
    )
    t0 = time.perf_counter()
    with urllib.request.urlopen(req, timeout=120) as r:
        out = json.load(r)
    dt = time.perf_counter() - t0
    text = out["content"][0]["text"].strip()
    text = re.sub(r"^```(?:json)?\s*|\s*```$", "", text).strip()
    return json.loads(text), dt


def score_deterministic_axes(parsed: dict, cat: str, routine_allowed: bool) -> dict:
    bubble = str(parsed.get("bubble_reply", "")).strip()
    bullets = parsed.get("detail_bullets", []) or []
    chips = parsed.get("next_chips", []) or []
    gates = check_hard_gates(parsed, cat, {"routine_allowed": routine_allowed})

    # Length & Pacing (1-5)
    length_score = 5 if 60 <= len(bubble) <= 145 and not AI_CLICHE_RE.search(bubble) else (
        3 if 35 <= len(bubble) <= 185 else 1
    )
    # Helpfulness structure (1-5): concrete bullets + 2 next chips
    help_score = 5 if (1 <= len(bullets) <= 3 and len(chips) >= 2) else (3 if bullets or chips else 1)
    # Goal alignment (1-5): hard gate check
    align_score = 5 if not gates else (2 if len(gates) == 1 else 1)
    # Zero false claim check
    no_false = not bool(FALSE_CLAIM_RE.search(bubble + " " + " ".join(str(b) for b in bullets)))

    return {
        "hard_gate_errors": gates,
        "hard_gate_pass": len(gates) == 0,
        "length_pacing_5": length_score,
        "helpfulness_structure_5": help_score,
        "goal_alignment_5": align_score,
        "no_false_claim": no_false,
        "bubble_chars": len(bubble),
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--student-model", default="respec-coach:v2")
    ap.add_argument("--ref-provider", choices=["none", "anthropic"], default="none")
    ap.add_argument("--ref-model", default="claude-haiku-5-5")
    ap.add_argument("--limit", type=int, default=12)
    args = ap.parse_args()

    ref_key = os.environ.get("ANTHROPIC_API_KEY", "").strip()
    use_ref = args.ref_provider == "anthropic" and bool(ref_key)
    if args.ref_provider == "anthropic" and not ref_key:
        print("NOTE: ANTHROPIC_API_KEY not set — running local student rubric + blind comparison template.", file=sys.stderr)

    items = BENCHMARK_PROMPTS[: args.limit]
    rows = []
    for i, (cat, intent, r_ok, q) in enumerate(items, 1):
        st_out, st_dt = query_ollama_student(args.student_model, q)
        st_score = score_deterministic_axes(st_out, cat, r_ok)
        ref_out, ref_dt, ref_score = None, None, None
        if use_ref:
            ref_out, ref_dt = query_anthropic_reference(args.ref_model, q, ref_key)
            ref_score = score_deterministic_axes(ref_out, cat, r_ok)
        rows.append(
            {
                "idx": i,
                "cat": cat,
                "intent": intent,
                "question": q,
                "student": st_out,
                "student_dt": st_dt,
                "student_score": st_score,
                "ref": ref_out,
                "ref_dt": ref_dt,
                "ref_score": ref_score,
            }
        )
        print(
            f"[{i}/{len(items)}] {intent} gate={'PASS' if st_score['hard_gate_pass'] else st_score['hard_gate_errors']} "
            f"len={st_score['bubble_chars']} ({st_dt:.2f}s)",
            file=sys.stderr,
        )

    gate_pass = sum(1 for r in rows if r["student_score"]["hard_gate_pass"])
    med_lat = statistics.median(r["student_dt"] for r in rows)
    avg_len_s = statistics.mean(r["student_score"]["length_pacing_5"] for r in rows)
    avg_help_s = statistics.mean(r["student_score"]["helpfulness_structure_5"] for r in rows)
    avg_align_s = statistics.mean(r["student_score"]["goal_alignment_5"] for r in rows)

    md = [
        f"# Ollama Student vs Haiku 5.5 Rubric Report ({datetime.date.today()})",
        "",
        f"- **Student Model:** `{args.student_model}` (n={len(rows)})",
        f"- **Commercial Reference:** `{args.ref_model if use_ref else 'NOT_CALLED (ANTHROPIC_API_KEY unset — offline rubric + manual Haiku comparison ready)'}`",
        "- **Terms Compliance:** Reference outputs are strictly for evaluation only, never written to training datasets.",
        "",
        "## Summary Metrics (Deterministic 3 Axes + 4 Hard Gates)",
        "",
        "| Metric | Result | Target |",
        "|---|---|---|",
        f"| Hard Gate Pass Rate | **{gate_pass}/{len(rows)} ({gate_pass/len(rows)*100:.1f}%)** | 100% |",
        f"| Median Latency | **{med_lat:.2f} s** | < 4.5 s |",
        f"| Length & Pacing (5pt) | **{avg_len_s:.2f} / 5.0** | >= 4.5 |",
        f"| Helpfulness Structure (5pt) | **{avg_help_s:.2f} / 5.0** | >= 4.5 |",
        f"| Goal Alignment (5pt) | **{avg_align_s:.2f} / 5.0** | >= 4.5 |",
        "",
        "## Per-Scenario Inspection",
        "",
    ]
    for r in rows:
        sc = r["student_score"]
        md.append(f"### {r['idx']}. `{r['intent']}` — {r['question']}")
        md.append(f"- **Hard Gates:** `{'PASS' if sc['hard_gate_pass'] else sc['hard_gate_errors']}` | chars={sc['bubble_chars']} | latency={r['student_dt']:.2f}s")
        md.append(f"- **Student Bubble:** {r['student'].get('bubble_reply', '')}")
        md.append(f"- **Student Bullets:** {r['student'].get('detail_bullets', [])}")
        md.append(f"- **Student Next Chips:** {r['student'].get('next_chips', [])} | `suggest_routine={r['student'].get('suggest_routine')}`")
        if r["ref"]:
            md.append(f"- **Reference ({args.ref_model}) Bubble:** {r['ref'].get('bubble_reply', '')}")
        md.append("")

    out_path = ROOT / "eval" / f"rubric-{datetime.date.today()}.md"
    out_path.write_text("\n".join(md), encoding="utf-8")
    print(out_path)


if __name__ == "__main__":
    main()
