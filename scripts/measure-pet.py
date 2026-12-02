#!/usr/bin/env python3
import json
import os
import re
import statistics
import subprocess
import sys
import time
import urllib.request

BASE = "http://localhost:3000"
NICK = "demo"
TIMEOUT = 150

ALL_MODELS = [
    {"id": "gemma4:e4b", "name": "gemma4:e4b (Ollama)", "reasoning": True, "input": ["text"], "contextWindow": 32768, "maxTokens": 512},
    {"id": "qwen3:8b", "name": "qwen3:8b (Ollama)", "reasoning": True, "input": ["text"], "contextWindow": 32768, "maxTokens": 512},
    {"id": "qwen3:14b", "name": "qwen3:14b (Ollama)", "reasoning": True, "input": ["text"], "contextWindow": 32768, "maxTokens": 512},
    {"id": "llama3.1:8b", "name": "llama3.1:8b (Ollama)", "reasoning": True, "input": ["text"], "contextWindow": 32768, "maxTokens": 512},
]

CASES = [
    ("create", "오늘 영어 단어 30개 외울게"),
    ("complete", "방금 영어 단어 30개 다 외웠어!"),
    ("create", "수학 문제집 10쪽 풀 거야"),
    ("complete", "수학 10쪽 다 풀었어!"),
    ("chat", "안녕 반가워! 오늘 날씨 좋다"),
    ("create", "한국사 인강 2강 들을래"),
    ("complete", "한국사 인강 2강 다 들었어!"),
    ("chat", "오늘 공부하기 너무 귀찮다..."),
    ("create", "내일까지 발표 자료 초안 만들기로 했어"),
    ("chat", "너는 제일 좋아하는 과목이 뭐야?"),
    ("create", "알고리즘 문제 3개 풀기로 결심했어"),
    ("chat", "커피 한 잔 마시고 올게~"),
]

def post(path, body):
    req = urllib.request.Request(
        BASE + path,
        data=json.dumps(body).encode(),
        headers={"content-type": "application/json"}
    )
    with urllib.request.urlopen(req, timeout=10) as res:
        return json.load(res)

def get_state(nick=NICK):
    d = post("/api/users/enter", {"nickname": nick})
    qs = d.get("quests", [])
    user = d.get("user", {})
    return {
        "points": user.get("points", 0),
        "n": len(qs),
        "done": sum(1 for q in qs if q.get("isCompleted")),
        "titles": [q.get("title") for q in qs],
    }

def run_seed():
    subprocess.run(["npm", "run", "seed"], check=True, capture_output=True)

def patch_model(tag):
    patch = {
        "models": {
            "providers": {
                "ollama": {
                    "models": ALL_MODELS
                }
            }
        },
        "agents": {
            "entries": {
                "respec": {
                    "model": f"ollama/{tag}"
                }
            }
        }
    }
    subprocess.run(
        ["openclaw", "config", "patch", "--stdin"],
        input=json.dumps(patch),
        capture_output=True,
        text=True,
        check=True
    )

def stop_ollama(tag):
    subprocess.run(["ollama", "stop", tag], capture_output=True, text=True)

def classify_failure(kind, text, reply, before, after, is_timeout, out_json):
    if is_timeout:
        return "시간초과"

    reply_str = str(reply or "")
    # Check if model output tool call string in text
    tool_syntax_patterns = [
        r"create_quest\s*\(",
        r"complete_quest\s*\(",
        r"respec-pet__",
        r"respec-pet:"
    ]
    for pat in tool_syntax_patterns:
        if re.search(pat, reply_str):
            return "글자로만 출력"

    # Check if title was malformed or empty
    if kind == "create":
        if after["n"] == before["n"] + 1:
            title = after["titles"][-1] if after["titles"] else ""
            if not title or len(title.strip()) == 0:
                return "잘못된 제목"
        else:
            # Check if create tool was called with bad title or failed
            tools_called = out_json.get("meta", {}).get("toolSummary", {}).get("tools", [])
            failures = out_json.get("meta", {}).get("toolSummary", {}).get("failures", 0)
            if "respec-pet__create_quest" in tools_called and failures > 0:
                return "잘못된 제목"
            return "호출 안 함"

    elif kind == "complete":
        if after["points"] != before["points"] + 100:
            return "호출 안 함"

    elif kind == "chat":
        if after["n"] != before["n"] or after["points"] != before["points"]:
            return "호출 안 함"

    return "호출 안 함"

def measure_model(tag):
    print(f"\n=======================================================")
    print(f"  Measuring model: {tag}")
    print(f"=======================================================")
    
    # 1. Switch config
    print(f"[*] Patching OpenClaw config to ollama/{tag}...")
    patch_model(tag)
    time.sleep(1)

    # 2. Reset DB
    print("[*] Seeding database...")
    run_seed()

    results = []
    dts = []

    for i, (kind, text) in enumerate(CASES):
        before = get_state(NICK)
        t0 = time.time()
        is_timeout = False
        out = {}
        reply = None

        session_id = f"meas-{tag.replace(':', '_')}-{i}-{int(t0)}"
        cmd = [
            "openclaw", "agent",
            "--agent", "respec",
            "--local",
            "--json",
            "--session-id", session_id,
            "--message", f"[nickname={NICK}] {text}"
        ]

        try:
            p = subprocess.run(
                cmd,
                capture_output=True,
                text=True,
                timeout=TIMEOUT,
                cwd=os.path.expanduser("~")
            )
            # Find and parse JSON from stdout
            idx = p.stdout.find("{")
            if idx != -1:
                try:
                    out, _ = json.JSONDecoder().raw_decode(p.stdout, idx)
                except Exception:
                    out = {}
            payloads = out.get("payloads") or []
            if payloads and isinstance(payloads[0], dict):
                reply = payloads[0].get("text")
            else:
                reply = out.get("meta", {}).get("finalAssistantVisibleText") or out.get("meta", {}).get("finalAssistantRawText")
        except subprocess.TimeoutExpired:
            is_timeout = True
            reply = "ERR TimeoutExpired"
        except Exception as e:
            reply = f"ERR {type(e).__name__}: {e}"

        dt = time.time() - t0
        dts.append(dt)
        after = get_state(NICK)

        # Determine OK
        if kind == "create":
            ok = (after["n"] == before["n"] + 1)
        elif kind == "complete":
            ok = (after["points"] == before["points"] + 100)
        else:  # chat
            ok = (after["n"] == before["n"] and after["points"] == before["points"])

        failure_type = None
        if not ok:
            failure_type = classify_failure(kind, text, reply, before, after, is_timeout, out)

        tool_names = out.get("meta", {}).get("agentMeta", {}).get("terminalReceipt", {}).get("successfulToolNames", [])

        res = {
            "index": i + 1,
            "kind": kind,
            "text": text,
            "ok": ok,
            "dt": dt,
            "reply": reply,
            "failure_type": failure_type,
            "before": before,
            "after": after,
            "tools": tool_names
        }
        results.append(res)

        status_str = "OK " if ok else "BAD"
        fail_info = f" [실패: {failure_type}]" if not ok else ""
        title_str = f" | title='{after['titles'][-1]}'" if (kind == "create" and after["titles"]) else ""
        print(f"[{status_str}] #{i+1:02d} {kind:8} {dt:5.1f}s | {text} -> {str(reply)[:60]!r}{fail_info}{title_str}", flush=True)

    # Free memory
    print(f"[*] Stopping ollama model {tag} to free memory...")
    stop_ollama(tag)

    # Stats
    passed_count = sum(1 for r in results if r["ok"])
    total_count = len(results)
    med_dt = statistics.median(dts) if dts else 0
    max_dt = max(dts) if dts else 0

    failure_counts = {}
    for r in results:
        if not r["ok"]:
            ft = r["failure_type"] or "알 수 없음"
            failure_counts[ft] = failure_counts.get(ft, 0) + 1

    summary = {
        "model": tag,
        "passed": passed_count,
        "total": total_count,
        "ratio": f"{passed_count}/{total_count}",
        "median_sec": round(med_dt, 1),
        "max_sec": round(max_dt, 1),
        "failures": failure_counts,
        "cases": results
    }

    print(f"\n[SUMMARY for {tag}] {passed_count}/{total_count} (Median: {med_dt:.1f}s, Max: {max_dt:.1f}s) Failures: {failure_counts}")
    return summary

def main():
    target_models = sys.argv[1:] if len(sys.argv) > 1 else [m["id"] for m in ALL_MODELS]
    print(f"Starting pet measurement for models: {target_models}")

    all_summaries = []
    for model_tag in target_models:
        s = measure_model(model_tag)
        all_summaries.append(s)

    # Final DB reset
    print("\n[*] Final DB reset...")
    run_seed()

    # Print markdown table
    print("\n" + "="*80)
    print("FINAL COMPARISON TABLE")
    print("="*80)
    print("| 모델 | 성공률 (n/N) | 시간 중앙값 | 시간 최대 | 실패 유형 요약 |")
    print("|------|--------------|-------------|-----------|----------------|")
    for s in all_summaries:
        fail_desc = ", ".join(f"{k} {v}건" for k, v in s["failures"].items()) if s["failures"] else "없음"
        print(f"| `{s['model']}` | {s['ratio']} | {s['median_sec']}s | {s['max_sec']}s | {fail_desc} |")

    # Dump JSON to stdout or inspect
    out_file = "/tmp/measure_results.json"
    with open(out_file, "w", encoding="utf-8") as f:
        json.dump(all_summaries, f, ensure_ascii=False, indent=2)
    print(f"\nDetailed JSON saved to {out_file}")

if __name__ == "__main__":
    main()
