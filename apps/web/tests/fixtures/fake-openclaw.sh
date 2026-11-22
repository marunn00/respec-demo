#!/usr/bin/env bash

# Log argv if log path is provided
if [ -n "$FAKE_OPENCLAW_LOG" ]; then
  echo "$@" >> "$FAKE_OPENCLAW_LOG"
fi

MODE="${FAKE_OPENCLAW_MODE:-success}"

if [ "$MODE" = "sleep" ]; then
  sleep 3
  echo '{"payloads":[{"text":"느린 응답 🐾"}]}'
  exit 0
elif [ "$MODE" = "error" ]; then
  echo "Process failed with error" >&2
  exit 1
elif [ "$MODE" = "garbage" ]; then
  echo "<html>Not JSON</html>"
  exit 0
else
  echo '{"payloads":[{"text":"오늘도 열심히 해보자 🐾"}]}'
  exit 0
fi
