#!/usr/bin/env python3
"""Retrieve top-3 knowledge cards. Prints JSON; refuses (refused=true, no cards) if best cosine < THRESHOLD.

Usage: python3 rag/query.py "질문" [--threshold 0.6]
"""
import argparse, json, math, sqlite3, sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from index import DB, embed  # noqa: E402

THRESHOLD = 0.765  # just above the highest out-of-domain score (0.763) in rag/calibrate.py; see README


def cos(a, b):
    return sum(x * y for x, y in zip(a, b)) / (math.sqrt(sum(x * x for x in a)) * math.sqrt(sum(y * y for y in b)))


def search(question, threshold=THRESHOLD, k=3):
    q = embed([f"search_query: {question}"])[0]
    rows = sqlite3.connect(DB).execute("SELECT id, title, text, vec FROM cards").fetchall()
    scored = sorted(((cos(q, json.loads(v)), i, t, x) for i, t, x, v in rows), reverse=True)[:k]
    hits = [{"id": i, "title": t, "text": x, "score": round(s, 4)} for s, i, t, x in scored]
    if not hits or hits[0]["score"] < threshold:
        return {"refused": True, "best_score": hits[0]["score"] if hits else None, "threshold": threshold, "cards": []}
    return {"refused": False, "best_score": hits[0]["score"], "threshold": threshold, "cards": hits}


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("question")
    ap.add_argument("--threshold", type=float, default=THRESHOLD)
    a = ap.parse_args()
    print(json.dumps(search(a.question, a.threshold), ensure_ascii=False, indent=2))
