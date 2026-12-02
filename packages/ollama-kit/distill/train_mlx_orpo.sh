#!/usr/bin/env bash
# Apple Silicon 24GB RAM SFT -> ORPO -> Fuse -> GGUF -> Ollama pipeline
# Strictly Apache 2.0 open-weight student track (Qwen3-8B-4bit).
# Never train on hold-out datasets/eval.jsonl or commercial LLM outputs.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BASE_MODEL="${BASE_MODEL:-mlx-community/Qwen3-8B-4bit}"
SFT_DATA="${SFT_DATA:-$ROOT_DIR/datasets/sft_curated}"
ORPO_DATA="${ORPO_DATA:-$ROOT_DIR/datasets/orpo_pairs}"
TAG="${TAG:-respec-coach-ft:v1}"

echo "[1/4] Running SFT on $BASE_MODEL (Apache 2.0)..."
mlx_lm_lora.train \
  --model "$BASE_MODEL" \
  --train --train-mode sft \
  --data "$SFT_DATA" \
  --iters 600 --batch-size 2 --max-seq-length 2048 \
  --adapter-path "$ROOT_DIR/adapters/sft"

echo "[2/4] Running Reference-Free ORPO (24GB RAM optimal)..."
mlx_lm_lora.train \
  --model "$BASE_MODEL" \
  --train --train-mode orpo --beta 0.1 \
  --resume-adapter-file "$ROOT_DIR/adapters/sft/adapters.safetensors" \
  --data "$ORPO_DATA" \
  --iters 300 --batch-size 1 --max-seq-length 2048 \
  --adapter-path "$ROOT_DIR/adapters/orpo"

echo "[3/4] Fusing adapter..."
python3 -m mlx_lm.fuse \
  --model "$BASE_MODEL" \
  --adapter-path "$ROOT_DIR/adapters/orpo" \
  --save-path "$ROOT_DIR/fused/lumi-v1" --de-quantize

echo "[4/4] Next: convert $ROOT_DIR/fused/lumi-v1 to GGUF (Q4_K_M) via llama.cpp and run:"
echo "  ollama create $TAG -f $ROOT_DIR/Modelfile.respec-coach-v2"
echo "  python3 $ROOT_DIR/eval/run_eval.py --model $TAG --schemes B"
echo "  python3 $ROOT_DIR/distill/benchmark_rubric.py --student-model $TAG"
