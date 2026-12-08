#!/usr/bin/env bash
# Runs KRAFTON Raon-1 nano behind llama-server (OpenAI-compatible /v1/chat/completions) for re:spec.
#
# Raon-1 nano does NOT run on stock Ollama / LM Studio ("unknown model architecture: 'raon1nano'").
# Build the KRAFTON llama.cpp fork once:
#
#   git clone -b raon-1-nano https://github.com/krafton-ai/llama.cpp
#   cd llama.cpp
#   rm -rf build/tools/ui            # UI asset build fails on this branch
#   cmake -B build -DLLAMA_CURL=OFF -DLLAMA_BUILD_UI=OFF -DLLAMA_USE_PREBUILT_UI=OFF
#   cmake --build build --config Release -j --target llama-server
#
# Model (verify against SHA256SUMS in https://huggingface.co/KRAFTON/Raon-1-nano-gguf):
#   curl -L -o raon-1-nano-Q8_0_MTP.gguf \
#     https://huggingface.co/KRAFTON/Raon-1-nano-gguf/resolve/main/raon-1-nano-Q8_0_MTP.gguf
#   shasum -a 256 raon-1-nano-Q8_0_MTP.gguf   # b324a8aa8d089f10d5672e8c8bef1c4a30caa93aa55571540037f5771b1a90b7
#
# Env:
#   RAON_LLAMA_DIR  llama.cpp checkout with build/bin/llama-server (required)
#   RAON_GGUF       model path (default: $RAON_LLAMA_DIR/../raon-1-nano-Q8_0_MTP.gguf)
#   RAON_PORT       default 8000;  RAON_HOST default 127.0.0.1 (never expose publicly)
#   RAON_MTP        1 (default when the file name contains _MTP) enables --spec-type draft-mtp
#
# Then point the web app at it: LOCAL_LLM_BASE_URL=http://127.0.0.1:8000/v1 LOCAL_LLM_MODEL=Raon-1-nano
set -euo pipefail

: "${RAON_LLAMA_DIR:?set RAON_LLAMA_DIR to the KRAFTON llama.cpp checkout}"
SERVER_BIN="$RAON_LLAMA_DIR/build/bin/llama-server"
RAON_GGUF="${RAON_GGUF:-$RAON_LLAMA_DIR/../raon-1-nano-Q8_0_MTP.gguf}"
RAON_HOST="${RAON_HOST:-127.0.0.1}"
RAON_PORT="${RAON_PORT:-8000}"

if [[ ! -x "$SERVER_BIN" ]]; then
  echo "llama-server not found at $SERVER_BIN (build it first, see header)" >&2
  exit 1
fi
if [[ ! -f "$RAON_GGUF" ]]; then
  echo "model not found: $RAON_GGUF" >&2
  exit 1
fi

default_mtp=0
[[ "$(basename "$RAON_GGUF")" == *_MTP* ]] && default_mtp=1
RAON_MTP="${RAON_MTP:-$default_mtp}"
RAON_THINKING="${RAON_THINKING:-0}"
RAON_REASONING_BUDGET="${RAON_REASONING_BUDGET:-512}"

extra=()
if [[ "$RAON_MTP" == "1" ]]; then
  extra+=(--spec-type draft-mtp --spec-draft-n-max 2)
fi
if [[ "$RAON_THINKING" == "1" ]]; then
  extra+=(--reasoning on --reasoning-budget "$RAON_REASONING_BUDGET" --chat-template-kwargs '{"enable_thinking": true}')
else
  extra+=(--reasoning off --chat-template-kwargs '{"enable_thinking": false}')
fi

exec "$SERVER_BIN" \
  -m "$RAON_GGUF" \
  --host "$RAON_HOST" \
  --port "$RAON_PORT" \
  --alias Raon-1-nano \
  --ctx-size 16384 \
  --parallel 2 \
  --temp 0.1 \
  --presence-penalty 1.5 \
  ${extra[@]+"${extra[@]}"}
