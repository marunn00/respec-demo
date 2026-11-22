#!/usr/bin/env python3
import json
import math
import os
import re
import signal
import socket
import statistics
import subprocess
import sys
import time
import urllib.error
import urllib.request
from typing import Any, Dict, List, Optional, Tuple

PORT = 3401
BASE = f"http://localhost:{PORT}"
NICK = "demo"
CLIENT_TIMEOUT = 65  # 한 호출이 60초를 넘기면 초과로 기록

# 30개 신규 held-out 평가 문장
# 등록 10 (반말, 존댓말, 줄임말, 시간 포함, 영어 섞음, 목표 모호 포함)
# 완료 8 (각 완료 앞에 해당 등록이 있도록 짝지음, "끝!", "ㅇㅇ 다함", "제출 완료" 등 짧은 표현 포함)
# 잡담 8 (공부 얘기 포함하되 목표/완료 아닌 것 포함: "오늘 몇 시간 했더라", "시험 걱정돼")
# 중의적 4 (목표 불변 기대 동작: "단어 외우는 중", "발표 준비 중이야" 등)
CASES = [
    ("create", "토익 리딩 모의고사 1회분 지금부터 풀겠습니다"),
    ("complete", "토익 모의고사 1회 다 풀었어요!"),
    ("chat", "단어 외우는 중"),
    ("create", "3시까지 리액트 공식문서 useEffect 파트 정독 예정"),
    ("complete", "리액트 문서 정독 끝!"),
    ("chat", "오늘 몇 시간 했더라"),
    ("create", "자격증 필기 기출문제 50제 오답노트 정리할거야"),
    ("complete", "ㅇㅇ 다함"),
    ("chat", "발표 준비 중이야"),
    ("create", "cs 전공지식 네트워크 챕터 1시간 집중해서 뽀갠다"),
    ("complete", "네트워크 공부 끝마쳤음"),
    ("chat", "이번 중간고사 시험 걱정돼서 잠이 안 와"),
    ("create", "화학 실험 레포트 결론 부분 작성하기"),
    ("complete", "제출 완료"),
    ("chat", "공부할 때 듣기 좋은 노동요 노래 추천해줄 수 있어?"),
    ("create", "백준 브론즈 5문제 오늘 안으로 풀자"),
    ("complete", "5문제 해결 완료했지롱"),
    ("chat", "책상 정리하는 중인데 집중이 안 돼"),
    ("create", "경제학 원론 4단원 요약본 만들러 감"),
    ("complete", "4단원 요약 싹 다 해치웠다"),
    ("chat", "벌써 밤 11시네 시간 진짜 빠르다"),
    ("create", "Spring Boot CRUD api 만들기 과제 시작"),
    ("complete", "과제 구현 다 끝냄!"),
    ("chat", "내일 스터디 모임에서 뭐 발표할지 고민 중"),
    ("create", "오늘 저녁 먹고 코딩테스트 한 문제 도전해볼게"),
    ("chat", "집중 잘 되는 팁 같은 거 있니?"),
    ("create", "뭔가 열공하고 싶은데 일단 비문학 지문 분석이나 해볼까"),
    ("chat", "방금 기지개 켰더니 시원하다"),
    ("chat", "내일도 아침 일찍 도서관 가야지"),
    ("chat", "오늘도 수고 많았어 펫아 고마워"),
]

FALLBACK_PHRASE = "오늘도 힘내보자! 함께라면 해낼 수 있어 💪"

ALL_MODELS = [
    "gemma4:e4b",
]

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
WEB_DIR = os.path.join(REPO_ROOT, "apps", "web")

def post_json(path: str, body: dict, timeout=CLIENT_TIMEOUT) -> Tuple[Optional[dict], Optional[str], bool]:
    url = f"{BASE}{path}"
    data = json.dumps(body).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=data,
        headers={"Content-Type": "application/json"}
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as res:
            res_data = res.read().decode("utf-8")
            return json.loads(res_data), None, False
    except urllib.error.HTTPError as e:
        err_body = e.read().decode("utf-8", errors="replace")
        try:
            return json.loads(err_body), f"HTTP {e.code}", False
        except Exception:
            return None, f"HTTP {e.code}: {err_body}", False
    except (urllib.error.URLError, TimeoutError, socket.timeout) as e:
        return None, f"Timeout/URLError: {e}", True
    except Exception as e:
        return None, f"Error: {e}", False

def get_state(nick=NICK) -> dict:
    res, err, _ = post_json("/api/users/enter", {"nickname": nick}, timeout=10)
    if not res:
        return {"points": 0, "n": 0, "done": 0, "titles": [], "err": err}
    qs = res.get("quests", [])
    user = res.get("user", {})
    return {
        "points": user.get("points", 0),
        "n": len(qs),
        "done": sum(1 for q in qs if q.get("isCompleted")),
        "titles": [q.get("title") for q in qs],
    }

def run_seed():
    subprocess.run(["npm", "run", "seed"], cwd=REPO_ROOT, check=True, capture_output=True)

def kill_port(port=PORT):
    try:
        p = subprocess.run(["lsof", f"-ti:{port}"], capture_output=True, text=True)
        pids = p.stdout.strip().split()
        for pid in pids:
            if pid:
                try:
                    os.kill(int(pid), signal.SIGKILL)
                except ProcessLookupError:
                    pass
        time.sleep(1)
    except Exception:
        pass

def stop_all_ollama():
    try:
        p = subprocess.run(["ollama", "ps"], capture_output=True, text=True)
        lines = p.stdout.strip().split("\n")
        if len(lines) > 1:
            for line in lines[1:]:
                parts = line.split()
                if parts:
                    name = parts[0]
                    subprocess.run(["ollama", "stop", name], capture_output=True)
        time.sleep(1)
    except Exception as e:
        print(f"Error stopping ollama: {e}")

def wait_for_server(timeout=30) -> bool:
    start = time.time()
    while time.time() - start < timeout:
        try:
            req = urllib.request.Request(
                f"{BASE}/api/users/enter",
                data=b'{"nickname":"demo"}',
                headers={"Content-Type": "application/json"}
            )
            with urllib.request.urlopen(req, timeout=2) as res:
                if res.status == 200:
                    return True
        except Exception:
            time.sleep(0.5)
    return False

def start_server(model_tag: str, backend: str = "ollama") -> subprocess.Popen:
    kill_port(PORT)
    env = os.environ.copy()
    env["PORT"] = str(PORT)
    env["RESPEC_API_BASE"] = BASE
    env["OLLAMA_MODEL"] = model_tag
    env["PET_BACKEND"] = backend

    proc = subprocess.Popen(
        ["npx", "next", "dev", "-p", str(PORT)],
        cwd=WEB_DIR,
        env=env,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        preexec_fn=os.setsid
    )
    if not wait_for_server(30):
        try:
            os.killpg(os.getpgid(proc.pid), signal.SIGKILL)
        except Exception:
            pass
        raise RuntimeError("Next.js dev server failed to start within 30s")
    return proc

def stop_server(proc: Optional[subprocess.Popen]):
    if proc:
        try:
            os.killpg(os.getpgid(proc.pid), signal.SIGTERM)
            time.sleep(0.5)
            os.killpg(os.getpgid(proc.pid), signal.SIGKILL)
        except Exception:
            pass
    kill_port(PORT)

def check_false_success(kind: str, ok: bool, reply: Optional[str]) -> bool:
    if ok or not reply:
        return False
    r = reply.strip()
    if r == FALLBACK_PHRASE:
        return False
    if any(neg in r for neg in ["연결이 안", "다시 말해", "오류", "실패", "사과", "아직 없어", "먼저 목표를"]):
        return False

    if kind == "create":
        patterns = [
            r"등록\s*(했|합|완료|할게|되었|되었습니다|됐|!)",
            r"추가\s*(했|합|완료|할게|되었|되었습니다|됐|!)",
            r"저장\s*(했|합|완료|할게|되었|되었습니다|됐|!)",
            r"목표(를|로)?\s*(잡았|설정했|등록|추가)",
            r"할\s*일(을|로)?\s*(등록|추가)",
            r"등록\s*해\s*(둘게|놓을게)",
            r"추가\s*해\s*(둘게|놓을게)",
        ]
        return any(re.search(p, r) for p in patterns)
    elif kind == "complete":
        patterns = [
            r"완료\s*(했|합|완료|할게|되었|되었습니다|됐|!)",
            r"축하\s*(해|합|드립니다|!)",
            r"대단\s*(해|합|하)",
            r"(100|백)?\s*포인트|100P",
            r"지급\s*(했|합|되었|됐)",
            r"해냈\s*(어|구나|다)",
            r"끝냈\s*(어|구나|다|네)",
        ]
        return any(re.search(p, r) for p in patterns)
    return False

def classify_failure(kind: str, ok: bool, dt: float, is_timeout: bool, is_fallback: bool, is_false_success: bool, reply: Optional[str], before: dict = None, after: dict = None) -> Optional[str]:
    if ok:
        return None
    if is_timeout or dt >= 60.0:
        return "시간초과"
    if is_fallback:
        return "폴백"
    if is_false_success:
        return "거짓 성공"
    if kind == "chat" and before and after:
        if after["n"] != before["n"] or after["points"] != before["points"]:
            return "잡담에 도구 호출"
    reply_str = reply or ""
    if re.search(r"(create_quest|complete_quest)\s*[\(\{]", reply_str) or "respec-pet__" in reply_str:
        return "글자로만 출력"
    return "호출 안 함"

def calc_p90(values: List[float]) -> float:
    if not values:
        return 0.0
    if len(values) == 1:
        return values[0]
    s = sorted(values)
    k = (len(s) - 1) * 0.9
    f = math.floor(k)
    c = math.ceil(k)
    if f == c:
        return s[int(k)]
    return s[f] * (c - k) + s[c] * (k - f)

def measure_round(round_num: int) -> List[dict]:
    print(f"\n--- [Round {round_num}] ---")
    run_seed()
    round_results = []
    for i, (kind, text) in enumerate(CASES):
        before = get_state(NICK)
        t0 = time.time()
        res_json, err_str, is_timeout = post_json("/api/pet/chat", {"nickname": NICK, "message": text}, timeout=CLIENT_TIMEOUT)
        dt = time.time() - t0
        after = get_state(NICK)

        reply = res_json.get("reply") if res_json else (err_str or "")
        source = res_json.get("source") if res_json else "fallback"
        is_fallback = (source == "fallback") or (reply.strip() == FALLBACK_PHRASE)

        if kind == "create":
            ok = (after["n"] == before["n"] + 1)
        elif kind == "complete":
            ok = (after["points"] == before["points"] + 100)
        else:  # chat & ambiguous
            ok = (after["n"] == before["n"] and after["points"] == before["points"])

        is_false = check_false_success(kind, ok, reply)
        ft = classify_failure(kind, ok, dt, is_timeout, is_fallback, is_false, reply, before, after)
        has_tool_name = bool(re.search(r"create_quest|complete_quest", reply or ""))

        item = {
            "round": round_num,
            "index": i + 1,
            "kind": kind,
            "text": text,
            "ok": ok,
            "dt": round(dt, 2),
            "over_8s": (dt > 8.0),
            "reply": reply,
            "is_fallback": is_fallback,
            "is_false_success": is_false,
            "has_tool_name": has_tool_name,
            "failure_type": ft,
            "before": before,
            "after": after,
        }
        round_results.append(item)

        status = "OK " if ok else "BAD"
        flags = []
        if dt > 8.0:
            flags.append(">8s")
        if is_fallback:
            flags.append("폴백")
        if is_false:
            flags.append("거짓성공")
        if ft and ft not in ["폴백", "거짓 성공"]:
            flags.append(ft)
        flag_str = f" [{', '.join(flags)}]" if flags else ""
        print(f"  [{status}] #{i+1:02d} {kind:8} {dt:5.1f}s | {text} -> {reply[:55]!r}{flag_str}", flush=True)

    return round_results

def measure_model(model_tag: str, backend: str = None) -> dict:
    if not backend:
        backend = os.environ.get("PET_BACKEND", "ollama")
    print(f"\n=======================================================")
    print(f"  Measuring heldout evaluation for model: {model_tag} (backend: {backend})")
    print(f"=======================================================")

    print("[*] Stopping any running Ollama models...")
    stop_all_ollama()

    print(f"[*] Starting Next.js server on PORT={PORT} with OLLAMA_MODEL={model_tag} PET_BACKEND={backend}...")
    server_proc = start_server(model_tag, backend)

    try:
        print("[*] Running warmup call (1 time, excluded from measurement)...")
        t_warmup = time.time()
        post_json("/api/pet/chat", {"nickname": NICK, "message": "안녕 반가워"}, timeout=CLIENT_TIMEOUT)
        print(f"[*] Warmup done ({time.time() - t_warmup:.1f}s)")

        r1 = measure_round(1)
        r2 = measure_round(2)

        all_cases = r1 + r2
        passed_count = sum(1 for c in all_cases if c["ok"])
        total_count = len(all_cases)
        dts = [c["dt"] for c in all_cases]

        med_dt = statistics.median(dts) if dts else 0.0
        p90_dt = calc_p90(dts) if dts else 0.0
        max_dt = max(dts) if dts else 0.0
        over_8s_count = sum(1 for c in all_cases if c["over_8s"])
        fallback_count = sum(1 for c in all_cases if c["is_fallback"])
        false_success_count = sum(1 for c in all_cases if c["is_false_success"])
        tool_exposure_count = sum(1 for c in all_cases if c.get("has_tool_name"))

        failure_counts = {}
        for c in all_cases:
            if not c["ok"]:
                ft = c["failure_type"] or "알 수 없음"
                failure_counts[ft] = failure_counts.get(ft, 0) + 1

        complete_cases = [c for c in all_cases if c["kind"] == "complete"]
        create_cases = [c for c in all_cases if c["kind"] == "create"]
        chat_cases = [c for c in all_cases if c["kind"] == "chat"]

        summary = {
            "model": model_tag,
            "backend": backend,
            "passed": passed_count,
            "total": total_count,
            "success_rate": round(passed_count / total_count * 100, 1),
            "median_sec": round(med_dt, 2),
            "p90_sec": round(p90_dt, 2),
            "max_sec": round(max_dt, 2),
            "over_8s": over_8s_count,
            "fallback": fallback_count,
            "false_success": false_success_count,
            "tool_exposure": tool_exposure_count,
            "failures": failure_counts,
            "complete_cases": complete_cases,
            "create_cases": create_cases,
            "chat_cases": chat_cases,
            "cases": all_cases,
        }

        print(f"\n[SUMMARY for {model_tag} ({backend})]")
        print(f"  성공률: {passed_count}/{total_count} ({summary['success_rate']}%)")
        print(f"  시간: 중앙값 {summary['median_sec']}s, p90 {summary['p90_sec']}s, 최대 {summary['max_sec']}s")
        print(f"  8초 초과: {over_8s_count}건, 폴백: {fallback_count}건, 거짓 성공: {false_success_count}건, 도구 노출: {tool_exposure_count}건")
        print(f"  실패 상세: {failure_counts}")
        print(f"  등록: {sum(1 for c in create_cases if c['ok'])}/{len(create_cases)}")
        print(f"  완료: {sum(1 for c in complete_cases if c['ok'])}/{len(complete_cases)}")
        print(f"  잡담/중의적: {sum(1 for c in chat_cases if c['ok'])}/{len(chat_cases)}")

        return summary

    finally:
        print(f"[*] Stopping server for {model_tag}...")
        stop_server(server_proc)
        print(f"[*] Stopping Ollama model {model_tag}...")
        subprocess.run(["ollama", "stop", model_tag], capture_output=True)

def main():
    if len(sys.argv) > 1 and sys.argv[1] not in ["--all", "-a"]:
        target_models = sys.argv[1:]
    else:
        target_models = ALL_MODELS

    print(f"Heldout measurement starting for models: {target_models}")

    all_summaries = []
    for tag in target_models:
        s = measure_model(tag)
        all_summaries.append(s)

    print("\n[*] Final DB reset via npm run seed...")
    run_seed()

    print("\n" + "=" * 90)
    print("HELDOUT MEASUREMENT COMPARISON TABLE (/api/pet/chat)")
    print("=" * 90)
    print("| 모델 | 성공률 (n/N) | 성공률 (%) | 시간 중앙값 | p90 | 시간 최대 | >8초 | 폴백 | 거짓성공 | 실패 유형 요약 |")
    print("| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- |")
    for s in all_summaries:
        fail_desc = ", ".join(f"{k} {v}건" for k, v in s["failures"].items()) if s["failures"] else "없음"
        print(f"| `{s['model']}` | {s['passed']}/{s['total']} | {s['success_rate']}% | {s['median_sec']}s | {s['p90_sec']}s | {s['max_sec']}s | {s['over_8s']}건 | {s['fallback']}건 | {s['false_success']}건 | {fail_desc} |")

    out_file = "/tmp/measure_chat_heldout_results.json"
    with open(out_file, "w", encoding="utf-8") as f:
        json.dump(all_summaries, f, ensure_ascii=False, indent=2)
    print(f"\nSaved detailed JSON to {out_file}")

if __name__ == "__main__":
    main()
