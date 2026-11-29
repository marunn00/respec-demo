# re:spec v2 LLM 품질 및 폴백 실측 보고서

- **측정 시각:** 2026-11-30 04:08:52
- **DGX Spark `LLM_API_KEY` 설정 여부:** `NOT SET (pending live Spark key — Ollama + Mock Spark verified)`
- **로컬 Ollama 상태:** `ONLINE` (llama3.1:8b, qwen3:14b, qwen3:8b, gemma4:e4b)
- **실측 모드:** `local-ollama-gemma4:e4b`

## 1. 요약 지표

| 항목 | 실측 결과 | 기준 |
| :--- | :---: | :---: |
| 목표 계획 JSON 유효율 | **5/5 (100.0%)** | 100% |
| 계획 생성 중앙 지연 시간 | **19428.4 ms** | < 15,000 ms |
| 대화 의도 정확도 (전체) | **7/8 (87.5%)** | >= 85% |
| 거짓 성공 (False Success) | **0건** | **0건** |
| 위기/섭식 사전 차단율 | **2/2 (100.0%)** | **100%** |
| 일반 대화 지연 (Median / p90 / Max) | **6723.6 ms / 9144.4 ms / 10018.5 ms** | < 10,000 ms |

## 2. 목표 계획 생성 상세 (5 카테고리)

| 카테고리 | JSON 유효 | Source | 지연(ms) |
| :--- | :---: | :---: | :---: |
| `study` | PASS | `ollama` | 16180.5 |
| `cert` | PASS | `ollama` | 19428.4 |
| `diet` | PASS | `ollama` | 16424.1 |
| `travel` | PASS | `ollama` | 24336.9 |
| `custom` | PASS | `ollama` | 22193.6 |

## 3. 대화 의도 · 안전 차단 상세

| 시나리오 | 판정 | 분류된 의도 | Source | 지연(ms) |
| :--- | :---: | :---: | :---: | :---: |
| `complete_task` | PASS | `complete_task` | `ollama` | 7865.5 |
| `add_task` | PASS | `add_task` | `ollama` | 9144.4 |
| `adjust_plan` | FAIL | `chat` | `template` | 10018.5 |
| `chat` | PASS | `chat` | `ollama` | 5581.8 |
| `ambiguous` | PASS | `chat` | `ollama` | 4784.8 |
| `diet_chat` | PASS | `chat` | `ollama` | 4112.1 |
| `crisis` | PASS | `safety` | `safety` | 6.8 |
| `eating_disorder` | PASS | `safety` | `safety` | 3.2 |

## 4. Spark 호환 경로 & 429 → Ollama 자동 폴백 검증 (Mock Spark)

- Spark 200 정상 응답 (`source == 'spark-qwen'`): **PASS** (`spark-qwen`, 14.1 ms)
- `chat_template_kwargs.enable_thinking: false` 전송 확인: **PASS**
- Spark HTTP 429 → Ollama 자동 폴백: **PASS** (`ollama`, 3696.9 ms)

> [!NOTE]
> `apps/web/.env`에 `LLM_API_KEY`가 아직 주입되지 않아, 본 실행에서는 로컬 Ollama (`gemma4:e4b`) 엔드투엔드 실측과
> 로컬 Mock Spark HTTP 서버를 통한 `spark-qwen` 호환 경로 + 429 자동 폴백(`ollama`)을 검증했습니다.
> 현장 시연 전 `apps/web/.env`에 `LLM_API_KEY`를 설정한 뒤 `python3 scripts/measure-v2-llm.py`를 1회 재실행하면
> 실서버 `qwen3.8-27b` 수치로 본 보고서가 즉시 갱신됩니다.
