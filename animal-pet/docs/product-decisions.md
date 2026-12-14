# 반려동물 케어 펫 구현 결정 기록

## 구조와 경계

- **단독 실행 폴더(`animal-pet/`)**: `study-pet`의 독립 폴더 구조를 따르고, `exercise-pet`의 도트 방·1층 집중 UI 구성을 warm sunlit terrarium 디자인으로 재설계했습니다.
- **무의존성 Node 22/24 실행**: `node:sqlite`, `node:http`, `node:crypto`, `node:test`만 사용해 추가 패키지 설치 없이 `npm start`와 `npm test`가 즉시 실행됩니다.
- **외부 연동 프라이버시**: Open-Meteo(산책 안전 지수)와 OpenStreetMap Overpass(반경 3km 24시 동물병원)에는 정확한 집 주소 대신 구/시 단위 근사 좌표만 보냅니다.

## 내부 정확성 설계 및 검증

| 항목 | 설계 방식 | 검증 방법 |
|---|---|---|
| **활성성 (Liveness)** | Open-Meteo·OSM(`3000ms`), Ollama(`8000ms`), 잠금(`2500ms`)에 `AbortController`·타이머 상한을 두고 숨은 재시도 없이 1회 시도 후 즉시 오프라인·템플릿 폴백 | `tests/api-correctness.test.mjs`에서 응답 없는 외부 서버·Ollama를 모의 주입해 제한 시간 내 폴백 검증 |
| **교착 상태 부재 (Deadlock Freedom)** | 모든 비동기 네트워크 I/O를 SQLite `BEGIN IMMEDIATE` 트랜잭션 바깥에서 실행(트랜잭션 내 `Promise` 반환 시 즉시 롤백·예외). 다중 리소스 직렬화는 `OrderedLockManager`로 `pet < routine < ledger` 고정 순서만 허용 | `tests/api-correctness.test.mjs`에서 역순 다중 잠금 동시 요청 20건 교착 0건 검증 |
| **선형 가능성 (Linearizability)** | 모든 상태 변경 API에 `Idempotency-Key`와 SQLite `BEGIN IMMEDIATE` 단일 직렬 커밋 + 단조 증가 `revision` 부여. 클라이언트는 `createLinearizableClient`로 오래된 `revision` 응답 폐기 | `tests/api-correctness.test.mjs`에서 동시 중복 기록·페이로드 불일치(`422`)·단조 버전·클라이언트 스테일 응답 폐기 검증 |

**기준 충돌 시 선택**: 돌봄 보상, 응급 판정, 일일 상한 도달처럼 정확성이 중요한 행동은 빠르게 보이게 하려고 포인트를 먼저 올리지 않고(`authoritative: true`), 서버 원장 커밋 응답을 받은 뒤 확정 배지를 띄웁니다.

## 감각·안전 수치 기본값 (`packages/pet-domain/src/tuning.mjs`)

| 수치 항목 | 기본값 | 선택 이유 |
|---|---|---|
| `UI_LOADING_HINT_MS` | `400ms` | 0.4초 미만 빠른 응답에서는 불필요한 스피너 깜빡임을 막고, 지연될 때만 진행 단서를 표시 |
| `UI_TOAST_MS` | `2400ms` | 한 문장 완료 확인을 읽기 충분하면서 다음 조작을 가리지 않는 시간 |
| `UI_PET_WALK_INTERVAL_MS` | `4200ms` | 방 안에서 펫이 자연스럽게 거닐되 산만하지 않은 간격 (설정 서랍에서 2000~8000ms 조정 가능) |
| `WALK_HEAT_C` / `WALK_HEAT_BRACHY_C` | `28°C` / `25°C` | 아스팔트 발바닥 화상 주의선과 단두종 열 발산 한계를 분리 반영 |
| `CURIOSITY_MIN_LENGTH` / `SIMILARITY_DEDUPE_THRESHOLD` | `15자` / `0.70` | 단순 인사·도배를 걸러 내면서 실제 호기심 질문은 막지 않는 경계 |

## 확인하지 못한 항목 (솔직한 기록)

- 로컬 Ollama 실모델(`gemma4:e4b` 등)이 현재 기기에서 실행 중이지 않아, LLM 경로는 모의 `fetch`와 규칙 템플릿 폴백으로만 검증했습니다.
- Open-Meteo 및 OSM Overpass 실서버 호출은 오프라인/타임아웃 모의 환경에서 검증했으며, 실제 외부 네트워크 지연은 사용자 네트워크 상태에 따라 달라집니다.
- 사진 업로드는 매직바이트(JPEG/PNG/GIF/WEBP)와 SHA-256 중복 해시만 검증하며, 사진 속 사물·증상을 판독하는 온디바이스 비전 모델은 아직 연결하지 않았습니다.
