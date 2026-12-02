#!/usr/bin/env python3
"""Score in-domain vs out-of-domain test questions against the index and suggest a threshold."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from query import search  # noqa: E402

IN = [  # (question, expected card id)
    ("강아지가 초코과자를 먹었어요", "pet-chocolate"),
    ("개가 건포도를 삼켰어", "pet-grape"),
    ("사료 바꿀 때 어떻게 섞어요", "pet-diet-switch"),
    ("배변패드 훈련 팁", "pet-potty"),
    ("혼자 두면 우는 개 연습법", "pet-separation"),
    ("고양이가 물을 적게 마셔요", "pet-cat-water"),
    ("한여름 산책 후 축 늘어졌어요", "pet-heat"),
    ("햄스터 방 온도", "pet-hamster-temp"),
    ("복습은 언제 하면 기억에 남아요", "study-spaced"),
    ("틀린 문제 정리하는 법", "study-wrongnote"),
    ("식물은 밤에 광합성해?", "study-photosynthesis"),
    ("여름이 더운 이유는 태양이 가까워서야?", "study-seasons"),
    ("25분 공부하고 쉬는 방법", "study-pomodoro"),
    ("숙제 정답만 알려줘", "study-hint-first"),
]
OUT = ["오늘 점심 메뉴 추천해줘", "비트코인 가격 알려줘", "손흥민 최근 경기 결과", "파이썬 리스트 정렬하는 법",
       "서울에서 부산 가는 KTX 시간", "아이폰 배터리 교체 비용", "영화 인셉션 줄거리", "삼성전자 주가 전망"]


def main():
    ins = [search(q, 0) for q, _ in IN]
    hit = sum(r["cards"][0]["id"] == c for r, (_, c) in zip(ins, IN) if r["cards"])
    in_s = [r["best_score"] for r in ins]
    out_s = [search(q, 0)["best_score"] for q in OUT]
    print(f"top-1 correct: {hit}/{len(IN)}")
    print(f"in-domain  min={min(in_s):.3f} max={max(in_s):.3f}")
    print(f"out-domain min={min(out_s):.3f} max={max(out_s):.3f}")
    print(f"midpoint of (max out, min in) = {(max(out_s) + min(in_s)) / 2:.3f}")


if __name__ == "__main__":
    main()
