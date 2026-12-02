# ollama-kit

Local-model experiment: does a fine-grained question taxonomy (12 categories → 48 intents) work on `gemma4:e4b`?

```
taxonomy.json              12 categories, 48 intents (description, examples, routine allowed, reward type, answer style)
datasets/eval.jsonl        156 hand-written hold-out questions with intent + category labels (never train on these)
datasets/sft_seed.jsonl    104 chat-format answer-style pairs. A SEED only - not enough for LoRA
eval/run_eval.py           runs label schemes A / B / C, writes eval/results-<date>.md
Modelfile.respec-coach     rules + sampling for the model tag respec-coach:v1
rag/                       cards/cards.json -> index.py -> cards.sqlite -> query.py (top-3, refuses below threshold)
```

## Start Ollama
Ollama may stop by itself after a while. Check with `curl localhost:11434/api/tags`; if it fails, run `ollama serve` in a terminal and leave it open.
Needed models: `ollama pull gemma4:e4b` and `ollama pull nomic-embed-text`. Call models one at a time (24 GB RAM).

## Re-run the evaluation
```
python3 eval/run_eval.py            # all 3 schemes, ~4-5 min for 156 questions
python3 eval/run_eval.py --limit 10 --schemes B    # quick check
python3 eval/run_eval.py --model respec-coach:v1   # try another tag
```
Output: `eval/results-<date>.md` (accuracy, per-class errors, median/p90 latency, every wrong item). The prompts use only each intent's `desc_ko`, never its `examples`, so eval questions must not be copied into `taxonomy.json` examples.

## Edit things
- **Add/change a knowledge card**: edit `rag/cards/cards.json` (keep `id`, `title`, `text`, `tags`), then `python3 rag/index.py`. Test: `python3 rag/query.py "질문"`.
- **Change what the classifier knows**: edit `desc_ko` in `taxonomy.json`, then re-run the eval and compare with the previous results file.
- **Change coach behavior**: edit the `SYSTEM` text in `Modelfile.respec-coach`, then `ollama create respec-coach:v2 -f Modelfile.respec-coach` (use a new tag each time).

## Roll back a model tag
Tags are separate models. `ollama list` shows them; the app should point to one tag name. To roll back, set the app's model name back to the old tag (e.g. `respec-coach:v1`). Never overwrite a tag you may need; `ollama rm respec-coach:v2` removes only a bad one.

## RAG threshold
`rag/query.py` returns `refused: true` when the best cosine score is under `THRESHOLD` (0.765). `python3 rag/calibrate.py` re-measures with 14 in-domain and 8 out-of-domain questions. **Known weakness**: `nomic-embed-text` handles Korean poorly - scores sit in a narrow band (in-domain 0.73-0.81, out-of-domain 0.65-0.76) and top-1 card was right for only 8 of 14 questions. The threshold removes all 8 out-of-domain test questions but also refuses about 5 of 14 valid ones. Treat the RAG as a prototype; try a multilingual embedding model (for example `bge-m3`) with `calibrate.py` before relying on it.

## Optional: LoRA with mlx-lm (later, not required)
Prompting + the taxonomy may be enough; do this only if eval results stay too low after prompt/description fixes.
- The 104 pairs in `sft_seed.jsonl` are a seed to show the format. Realistic minimum: about 500-1,000 reviewed pairs per behavior (more for 48 intents - aim for at least 15-20 per intent), plus a separate validation file. Never include `eval.jsonl`.
- `pip install mlx-lm`, put `train.jsonl` and `valid.jsonl` (chat format, same as the seed) in a folder `data/`, then
  `python3 -m mlx_lm lora --model <HF gemma model> --train --data data --iters 600`.
  The Ollama tag `gemma4:e4b` is a GGUF; mlx-lm needs the original Hugging Face weights, and the tuned adapter must be fused and converted back before `ollama create`. This path was NOT tested here.
