#!/usr/bin/env python3
"""Run label schemes A (12 categories), B (48 intents), C (category -> intent) on datasets/eval.jsonl.

Usage: python3 eval/run_eval.py [--model gemma4:e4b] [--limit N] [--schemes ABC]
Prompts use only taxonomy descriptions (never the examples) so eval.jsonl stays hold-out.
"""
import argparse, datetime, json, statistics, sys, time, urllib.request
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
HOST = "http://localhost:11434"


def chat(model, system, user, labels):
    body = {
        "model": model, "stream": False, "think": False,
        "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}],
        "format": {"type": "object", "properties": {"label": {"type": "string", "enum": labels}},
                   "required": ["label"]},
        "options": {"temperature": 0, "num_ctx": 4096},
    }
    req = urllib.request.Request(HOST + "/api/chat", json.dumps(body).encode(),
                                 {"Content-Type": "application/json"})
    t = time.perf_counter()
    with urllib.request.urlopen(req, timeout=300) as r:
        out = json.load(r)
    dt = time.perf_counter() - t
    return json.loads(out["message"]["content"])["label"], dt


def system_prompt(title, items):
    lines = "\n".join(f"- {code}: {desc}" for code, desc in items)
    return (f"너는 한국어 학생/반려동물 보호자 질문을 분류한다. 질문의 주된 의도에 가장 맞는 {title} 하나를 고른다.\n"
            f"{lines}\nJSON {{\"label\": 코드}} 로만 답한다.")


def pct(xs, p):
    xs = sorted(xs)
    return xs[min(len(xs) - 1, int(round(p * (len(xs) - 1))))]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--model", default="gemma4:e4b")
    ap.add_argument("--limit", type=int, default=0)
    ap.add_argument("--schemes", default="ABC")
    a = ap.parse_args()

    tax = json.load(open(ROOT / "taxonomy.json"))
    cats = tax["categories"]
    cat_items = [(c["code"], c["desc_ko"]) for c in cats]
    intents_by_cat = {c["code"]: [(i["code"], i["desc_ko"]) for i in c["intents"]] for c in cats}
    all_intents = [x for c in cats for x in intents_by_cat[c["code"]]]
    intent_cat = {i: c for c, its in intents_by_cat.items() for i, _ in its}
    rows = [json.loads(l) for l in open(ROOT / "datasets/eval.jsonl")]
    if a.limit:
        rows = rows[:a.limit]

    sysA = system_prompt("카테고리", cat_items)
    sysB = system_prompt("의도", all_intents)
    sysC2 = {c: system_prompt("의도", its) for c, its in intents_by_cat.items()}
    chat(a.model, sysA, "안녕", [c for c, _ in cat_items])  # warm-up, not measured

    results = {}
    for s in a.schemes:
        recs = []
        for n, r in enumerate(rows, 1):
            if s == "A":
                cat, dt = chat(a.model, sysA, r["text"], [c for c, _ in cat_items])
                intent = None
            elif s == "B":
                intent, dt = chat(a.model, sysB, r["text"], [i for i, _ in all_intents])
                cat = intent_cat[intent]
            else:
                cat, d1 = chat(a.model, sysA, r["text"], [c for c, _ in cat_items])
                intent, d2 = chat(a.model, sysC2[cat], r["text"], [i for i, _ in intents_by_cat[cat]])
                dt = d1 + d2
            recs.append({"id": r["id"], "text": r["text"], "tags": r["tags"], "true_intent": r["intent"],
                         "true_cat": r["category"], "pred_intent": intent, "pred_cat": cat, "lat": dt})
            print(f"{s} {n}/{len(rows)}", file=sys.stderr, flush=True)
        results[s] = recs

    names = {"A": "A: 12 categories", "B": "B: 48 intents", "C": "C: two-stage (category -> intent)"}
    out = [f"# Eval results {datetime.date.today()}", "",
           f"model `{a.model}`, n={len(rows)}, temperature 0, think false, JSON-schema enum `format`, num_ctx 4096.",
           "Latency is per question (C = both calls summed), sequential, after one warm-up call.", "",
           "| scheme | category acc | intent acc | median s | p90 s |", "|---|---|---|---|---|"]
    for s, recs in results.items():
        ca = sum(x["pred_cat"] == x["true_cat"] for x in recs) / len(recs)
        ia = "-" if s == "A" else f"{sum(x['pred_intent'] == x['true_intent'] for x in recs) / len(recs):.3f}"
        lat = [x["lat"] for x in recs]
        out.append(f"| {names[s]} | {ca:.3f} | {ia} | {statistics.median(lat):.2f} | {pct(lat, .9):.2f} |")
    trap = lambda x: "trap" in x["tags"]
    out += ["", "Trap/ambiguous/multi subsets (accuracy on the scheme's own label level):", "",
            "| scheme | tag | n | acc |", "|---|---|---|---|"]
    for s, recs in results.items():
        for tag in ("trap", "typo", "multi", "ambiguous"):
            sub = [x for x in recs if tag in x["tags"]]
            if not sub:
                continue
            k = "cat" if s == "A" else "intent"
            out.append(f"| {s} | {tag} | {len(sub)} | {sum(x['pred_' + k] == x['true_' + k] for x in sub) / len(sub):.3f} |")
    for s, recs in results.items():
        k = "cat" if s == "A" else "intent"
        out += ["", f"## Per-class errors, scheme {s} ({'category' if k == 'cat' else 'intent'} level)", "",
                "| true class | n | errors | confused with |", "|---|---|---|---|"]
        by = defaultdict(list)
        for x in recs:
            by[x["true_" + k]].append(x)
        for cls in sorted(by):
            wrong = [x for x in by[cls] if x["pred_" + k] != cls]
            if wrong:
                conf = ", ".join(f"{p}×{c}" for p, c in Counter(x["pred_" + k] for x in wrong).most_common())
                out.append(f"| {cls} | {len(by[cls])} | {len(wrong)} | {conf} |")
    out += ["", "## Misclassified items", ""]
    for s, recs in results.items():
        k = "cat" if s == "A" else "intent"
        for x in recs:
            if x["pred_" + k] != x["true_" + k]:
                out.append(f"- {s} {x['id']} `{x['text']}` true={x['true_' + k]} pred={x['pred_' + k]}")
    path = ROOT / "eval" / f"results-{datetime.date.today()}.md"
    path.write_text("\n".join(out) + "\n")
    (ROOT / "eval" / f"raw-{datetime.date.today()}.json").write_text(json.dumps(results, ensure_ascii=False))
    print(path)


if __name__ == "__main__":
    main()
