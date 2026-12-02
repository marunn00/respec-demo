#!/usr/bin/env python3
"""Embed every card in rag/cards/*.json with nomic-embed-text into rag/cards.sqlite (rebuilt each run)."""
import json, sqlite3, urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
DB = HERE / "cards.sqlite"
MODEL = "nomic-embed-text"


def embed(texts):
    req = urllib.request.Request("http://localhost:11434/api/embed",
                                 json.dumps({"model": MODEL, "input": texts}).encode(),
                                 {"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=300) as r:
        return json.load(r)["embeddings"]


def main():
    cards = []
    for p in sorted((HERE / "cards").glob("*.json")):
        data = json.load(open(p))
        cards += data if isinstance(data, list) else [data]
    vecs = embed([f"search_document: {c['title']}\n{c['text']}" for c in cards])
    DB.unlink(missing_ok=True)
    db = sqlite3.connect(DB)
    db.execute("CREATE TABLE cards (id TEXT PRIMARY KEY, title TEXT, text TEXT, tags TEXT, vec TEXT)")
    db.executemany("INSERT INTO cards VALUES (?,?,?,?,?)",
                   [(c["id"], c["title"], c["text"], json.dumps(c.get("tags", []), ensure_ascii=False), json.dumps(v))
                    for c, v in zip(cards, vecs)])
    db.commit()
    print(f"indexed {len(cards)} cards -> {DB}")


if __name__ == "__main__":
    main()
