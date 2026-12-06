# BE-1 — 약속을 기억하고 다음 날 행동이 달라지는 펫

작성: 2026-12-06 · 범위: `apps/web/src/lib/life/**`, 판단·기억·로컬 LLM 라우팅, push/inbox · 기준 커밋: `34923bb3337641ac9bb024a97623ae2f9cf3e142` · 브랜치: `YeByeol/v4-be1`

이 문서는 **리뷰·연구·구현 제안**입니다. 제품 코드는 수정하지 않았습니다. 기존 Utility AI와 정책 위에 **합의한 목표 → 며칠짜리 약속 → 검증된 실행 → 다음 선택의 변화**를 연결합니다. `OBSERVED`는 실행·코드에서 확인한 사실, `DERIVED`는 코드에서 도출한 위험, `PROPOSED`는 제안, `UNKNOWN`은 미측정값입니다.

## 1. 현황 진단

### 1.1 이미 쓸 만한 기반

코드 근거의 `engine.ts/rules.ts/state.ts/activity/**`는 `apps/web/src/lib/life/`, `policy.ts/observe.ts/plan.ts/reflect.ts`는 그 안의 `agent/` 기준입니다. API 경로는 `apps/web/src/app/` 기준입니다.

`engine.ts:172–222`에는 observe → plan → policy → act와 규칙 폴백이 있습니다. 트리거가 없으면 행동 선택 LLM을 호출하지 않습니다. `policy.ts:84–158`은 중복, 연락 상한, 심야 push, 미성년 식단, 안전 신호를 검사합니다. `state.ts:11–12`의 펫당 4회·사용자당 6회 상한은 유지합니다.

`activity/selector.ts:98–163`은 시간·욕구·성향·일과를 이용해 결정론적으로 활동을 고르고 비가 오면 실내를 선호합니다. `activity/engine.ts:134–171`은 실제 기록을 활동·일기에 연결합니다. 같은 주인의 펫끼리 방문·수다도 가능합니다. 현재 아침 연락은 실제 `LifeReading`과 카드를 저장하고(`agent/act.ts:100–112`), 개발 시계도 즉시 응답합니다(`api/dev/clock/route.ts:43–49`). 두 문제에 대한 이전 QA는 현재 결함으로 재인용하지 않습니다.

### 1.2 실행 근거와 한계

APFS 복사 의존성과 워크트리 내부 `apps/web/prisma/be1-review.db`, `test.db`를 사용했습니다. 개발 서버는 `127.0.0.1:3603`, 출력은 `.next-be1-review`였으며 검증 후 종료했습니다. 3000/8000 프로세스와 외부 DB는 변경하지 않았습니다. 외부 LLM 키·스크린샷·브라우저 수용 판정은 없습니다.

| 실행 | OBSERVED 결과 | 해석 경계 |
|---|---|---|
| `scripts/llm-eval.ts --suite all --label be1-20261206` | judgment 34건: 모델 응답 성공 0, 규칙 파이프라인 34/34. agent 20건: 모델 응답 성공 0, 폴백 파이프라인 15/20 | `curl /v1/models`도 connection refused. **Raon 정확도 0%라는 뜻이 아닙니다.** 현재 모델 정확도·추론 지연은 UNKNOWN입니다. |
| vitest 선택 8개 파일 | **79/79 통과**, 6.07초 | `life-engine`, `life-agent`, `life-activity`, `weather-pet`, `life-inbox`, `agent-transparency`, `push`, `agent`. 전체 저장소 테스트 결과가 아닙니다. |
| dev clock HTTP + DB readback | 12/6 08:00 → 13:30 → 15:00 → 20:00 → 21:40 → 23:10 → 12/7 08:00 | 기본 연락·일일 초기화·수면 회고 저장을 확인했습니다. LLM은 실패 후 규칙으로 동작했고, 날씨 캐시는 기존 ticker가 실제 네트워크에서 갱신했습니다. 완전한 네트워크 단절 실험은 아닙니다. |
| `scripts/sim-day.ts` | 콩이 garden 25회·cook 20회, 별이 read 39회·stroll 20회 | 07:00–24:00 선택기 단독 모의실험입니다. DB·도구 실행·관계·장기 목표의 증거가 아닙니다. |

재현 명령(`apps/web` 기준, 첫 eval은 DB 미사용):

```sh
DATABASE_URL=file:./be1-review.db LOCAL_LLM_BASE_URL=http://127.0.0.1:8000/v1 LOCAL_LLM_MODEL=Raon-1-nano npx tsx scripts/llm-eval.ts --suite all --label be1-20261206
PRISMA_USER_CONSENT_FOR_DANGEROUS_AI_ACTION='테스트 DB 초기화해도 돼, 브랜치 정리도 해줘' npx vitest run tests/lib/life-engine.test.ts tests/lib/life-agent.test.ts tests/lib/life-activity.test.ts tests/lib/weather-pet.test.ts tests/api/life-inbox.test.ts tests/api/agent-transparency.test.ts tests/api/push.test.ts tests/lib/agent.test.ts
```

개발 서버는 `DEV_CLOCK=1 DATABASE_URL=file:./be1-review.db LLM_API_KEY='' LOCAL_LLM_BASE_URL=http://127.0.0.1:8000/v1 OLLAMA_URL=http://127.0.0.1:1 NEXT_DIST_DIR=.next-be1-review npx next dev -H 127.0.0.1 -p 3603`으로 띄웠습니다. 각 시점에 `POST /api/dev/clock {at:"2026-12-06T13:30:00+09:00",nickname:"demo"}`를 보내고, 평가 후 DB와 `GET /api/pets/8/life-state?nickname=demo`를 읽었습니다. seed의 demo는 별이=7, 콩이=8, 구름이=9였으며, ID는 다른 seed에서 달라질 수 있습니다.

### 1.3 영향 순으로 본 약점

| 우선순위 | 근거 | 주인이 겪는 문제 |
|---|---|---|
| **P0: 실행과 완료 표시가 다름 — OBSERVED** | 20:00 콩이의 “오늘 식사 돌아보기”는 연락이 없고 DB `done:false`였습니다. 21:40 API는 같은 항목을 `done:true`로 반환했습니다. `engine.ts:324–329`가 90분 초과를 완료로 바꿉니다. | 끝낸 일, 놓친 일, 건너뛴 일이 같은 체크로 보입니다. 믿을 수 있는 자율 행동의 증거가 사라집니다. |
| **P0: 오프라인에서 새 약속을 못 만듦 — OBSERVED** | eval 실패 `a06/a07`=아침·저녁 자율 agenda 연락, `a16`=발표 연습 후 확인 예약, `a17`=걷기 다짐의 할 일화, `a18`=알레르기 저장. `rules.ts:400–431` 폴백은 rule/followup만 다룹니다. | 기본 정시 알림은 살아 있지만, 사용자 발언에서 새로 생긴 계획은 조용히 사라집니다. 단, 채팅 경로에는 별도 규칙 기억 추출이 있으므로 “서비스가 알레르기를 전혀 저장 못 한다”는 결론은 아닙니다. |
| **P0: 도구 실행의 영수증 없음 — DERIVED** | `agent/act.ts:114–135`의 메시지 생성·펫 갱신·followup 완료·결정 기록이 별도 쓰기입니다. push는 그 뒤 `170–177`에서 실행합니다. 프로세스 내부 직렬화는 `engine.ts:234–239`에만 있습니다. | 중간 장애·다중 프로세스에서 메시지는 있고 한도·완료는 없는 상태가 가능합니다. 실제 중복 장애를 재현한 것은 아니지만, 원자성·재시도 기준이 없습니다. |
| **P1: 오래 쓸수록 회고가 밀림 — OBSERVED** | 별도 probe 펫에 전날 회고 1개를 넣으면 조회 1개. 중요도 3인 다른 기억 30개를 넣으면 DB 회고는 1개인데 조회는 0개였습니다. `agent/observe.ts:185,230–236`가 전체 상위 30개를 자른 뒤 회고를 골라냅니다. 회고 저장 중요도는 `reflect.ts:97`에서 1입니다. | “기억은 저장됐는데 다음 날 행동에는 안 쓰임”이 누적됩니다. 일반 기억도 `observe.ts:273`에서 5개로 잘리며 상황 관련성 검색이 없습니다. |
| **P1: 목표·회고·사회의 연결이 약함 — OBSERVED/CODE** | `Observation`(`observe.ts:50–91`)에는 활성 GoalPlan/Task와 행동 결과가 없습니다. followup은 24시간 이내(`policy.ts:79–80`). 회고는 당일 첫 40개 메시지와 식사 수만 봅니다(`reflect.ts:39–64`). 사회 활동은 같은 사용자 그룹의 첫 가용 파트너를 고릅니다(`activity/engine.ts:220–252,324–329`). | 며칠짜리 목표, 실패 후 대안, 누구와 무슨 약속을 했는지가 지속되지 않습니다. 방문 애니메이션은 있지만 부탁·답례·공동 계획은 없습니다. |
| **P1: 조용함과 의미 있는 연락을 구분하지 못함 — DERIVED** | 한 행동 뒤 모든 후보를 considered로 기록합니다(`agent/act.ts:69,135,227`). `do_nothing`도 정책상 유효합니다(`policy.ts:89–90`). 위험 상태는 현재 식단 펫 관측에만 들어갑니다(`observe.ts:195–201`). | 중요한 발언이 다른 연락과 충돌할 수 있고, 무응답의 원인도 설명하기 어렵습니다. 여러 펫의 연락·안전을 주인 단위로 조정할 필요가 있습니다. |
| **P1: 로컬 전용이 코드 계약은 아님 — CODE** | `apps/web/src/lib/llm/client.ts:426–460`은 키가 있으면 Spark를 먼저 부릅니다. local 체인 deadline은 그 뒤 `469`에서 다시 시작합니다. | 환경변수 하나로 허용되지 않은 원격 경로가 열리고 전체 지연 예산이 늘어날 수 있습니다. 이번 검증에서 원격 호출을 했다는 뜻은 아닙니다. |

평가 자체도 개선해야 합니다. `scripts/llm-eval.ts:91–97`은 기억 내용·키의 정확성 대신 존재 여부만 검사하고, judgment JSON valid는 `119–120`에서 intent 문자열만 확인합니다. agent 평가는 도구 이름만 비교하며 실제 저장·전달·목표 진전은 검사하지 않습니다. 79개 회귀 테스트 통과를 “펫이 장기적으로 유용하다”는 증거로 확대하면 안 됩니다.

## 2. 레퍼런스 연구와 re:spec으로의 번역

| 1차 출처에서 확인한 장치 | 작동 원리에 대한 해석 | re:spec의 독자적인 적용 |
|---|---|---|
| [Generative Agents, Park et al., 2023 §4](https://arxiv.org/html/2304.03442v2): 사건 기록, 최근성·중요도·관련성 검색, 회고, 계획 갱신, 정보 전파 | 현재 행동을 과거와 미래에 연결하면 주민의 일관성이 보입니다. 자연스러운 대사만으로 생기는 효과는 아닙니다. | 실제 식사 기록·주인 응답·도구 결과를 사건으로 남기고, 다음 날 약속과 방문 이유에 사용합니다. 논문의 매번 LLM 중요도 평가·대화량은 소형 모델에 그대로 옮기지 않습니다. |
| [Voyager, 2023](https://arxiv.org/abs/2305.16291): curriculum, 재사용 가능한 실행 skill, 환경 피드백·오류·검증 | 실패를 다음 시도의 구체적인 실행 대안으로 바꿀 때 능력이 축적됩니다. GPT-4/Minecraft 성능은 Raon 성능의 근거가 아닙니다. | 검증한 `준비물 챙기기`, `기록 초안 제시`, `미룬 일정 재예약` recipe를 코드로 만듭니다. 생성 코드 실행 대신 허용된 recipe를 선택하게 합니다. |
| [Reflexion, 2023](https://arxiv.org/abs/2303.11366): 결과 피드백을 episodic buffer에 저장하고 다음 시도에 재사용 | 회고가 의미 있으려면 행동 전후의 차이를 측정할 수 있어야 합니다. | “알림이 부담스럽대 → 내일은 자동 연락 대신 카드로 대기”를 실행 가능한 설정 변경으로 남깁니다. 사용자 무응답만으로 싫어한다고 단정하지 않습니다. |
| [MemGPT, 2023](https://arxiv.org/abs/2310.08560), [Letta core memory](https://docs.letta.com/v1-sdk/memory/memory-blocks), [archival memory](https://docs.letta.com/v1-sdk/memory/archival-memory): 제한된 문맥에 상시 기억과 필요할 때 찾는 기억을 분리 | 긴 전체 대화보다 현재 결정에 필요한 작은 기억 묶음이 중요합니다. Letta 링크는 V1 SDK 문서이며 SDK 도입을 제안하는 것은 아닙니다. | 알레르기·허용된 연락 시간은 고정 영역, 사건은 검색 영역, 회고는 근거가 붙은 가설 영역으로 둡니다. 초기에는 SQLite와 한국어 키워드 검색만 재사용합니다. |
| [ReAct, 2022/ICLR 2023](https://arxiv.org/abs/2210.03629): 행동과 외부 관측을 번갈아 사용 | 실제 도구 결과가 다음 선택을 바꾸면 독백에 의존하는 오류를 줄일 수 있습니다. | 계획 JSON → 도구 → 영수증 → 상태 전이의 짧은 루프로 번역합니다. 긴 사고 과정을 UI나 로그에 저장하는 대신 검증 가능한 이유·근거·결과를 제공합니다. |
| [Nintendo: 실시간 날짜·시간과 섬 경험](https://en-americas-support.nintendo.com/app/answers/detail/a_id/49516/p/897/c/950) | 일과의 예측 가능성과 매일의 작은 변화가 재방문의 이유를 만듭니다. 이는 제품 설계 해석입니다. | Starwood의 같은 우체통에 내일 도착할 약속을 두고, 자리를 비운 동안 실제 발생한 사건만 짧게 보여 줍니다. 미접속을 벌주지 않습니다. |
| [Challengers! 공식 소개](https://www.nextmove-games.com/en/challengers/challengers/): 라운드 사이 팀원 draft, 능력 조합, 여러 duel | 짧은 선택과 조합의 결과가 다음 라운드에 돌아오는 구조가 매력적입니다. 이는 이용자 실험 결과가 아닌 설계 해석입니다. | 밤에 “내일 도와줄 행동” 두 개를 골라 펫끼리 준비하게 합니다. 원작의 카드·결투·보상 체계를 복제하지 않고, 현실의 준비 성공이 작은 공동 장면을 여는 구조로 만듭니다. |

[KRAFTON 공식 모델 카드](https://huggingface.co/KRAFTON/Raon-1-nano)는 llama.cpp의 Raon 브랜치와 로컬 OpenAI 호환 서버 경로를 제공합니다. 큰 문맥 지원과 도구 호출 예시가 있다고 해서 이 제품의 장기 계획 능력이 입증되는 것은 아닙니다. 요청서의 1.5–2초/turn은 **설계 입력**이며 이번 장비의 재측정값이 아닙니다.

## 3. 제안: 작은 모델 위에 오래가는 행동 만들기

### 3.1 P0 / M — 주인과 맺는 ‘작은 약속’

주인은 “이번 주엔 점심 사진을 세 번만 남기고 싶어”라고 말합니다. 콩이는 “점심 먹은 뒤에 같이 남겨 보자. 바쁘면 저녁에 해도 돼”라고 제안하고 주인이 수락합니다. 첫날 늦게 기록했다면 다음 날 선호 시간에 맞춰 기다립니다. 유용함은 **다짐을 매일 다시 설명하지 않아도 된다는 것**이고, 재미는 어제의 선택이 내일 행동으로 돌아오는 데 있습니다.

`GoalPlan`과 `Task`에 최소 행동·선호 시간·측정 방식·수락 시각을 추가합니다. `PetCommitment`가 GoalPlan을 참조해 `prepare → offer → wait_for_owner → verify → review`를 이어갑니다. 상태는 `proposed/accepted/running/waiting/succeeded/skipped/expired/failed/cancelled`이며 시간 경과는 `expired`입니다. 사용자 행동은 기록·확인으로만 성공을 인정합니다. 사주의 문화적 해석은 “오늘 정리할 일 고르기”의 선택지로 쓰고, 미래 사건·건강 상태를 확정하는 근거로 쓰지 않습니다.

구현 위치는 `life/commitments.ts`, `agent/observe.ts`, `agent/plan.ts`, `agent/act.ts`입니다. 첫 API는 `POST /api/pets/:id/commitments`의 수락/미루기/취소와 `GET` 목록입니다. 기존 채팅이 만든 Task는 중복 생성하지 않고 연결합니다.

### 3.2 P0 / M — 결정론적 뼈대와 한 번의 작은 선택

```text
실제 사건 → 관련 기억 검색 → 유효한 약속·행동 후보 생성
        → 주인 단위 정책·연락 중재 → 필요하면 Raon이 후보 선택/문장화
        → 실행 직전 재검증 → 도구 영수증 저장 → 상태·일기·소식 투영
        → 결과가 생기면 회고 → 다음 후보 생성에 반영
```

분 단위 ticker는 유지하되 매번 모든 펫의 전체 계획을 새로 만들지 않습니다. 기록 저장, 수락, 예정 시간, 날씨 변화가 판단 작업을 깨웁니다. 후보는 최대 세 개와 `wait`로 제한하고, 모델은 임의 tool 인자 대신 `candidateId`, 짧은 말투 변형만 반환합니다. 안전·시간·동의·권한은 코드가 결정합니다. 규칙형 기억 추출(`llm/judge.ts:190–213`)을 agent 경로에서도 재사용하고, 불명확한 일정은 한 번 확인하는 초안으로 남깁니다. 인터넷과 모든 모델이 꺼져도 수락한 약속의 정시 실행·미루기·안전·사실 카드·기본 문장은 작동해야 합니다.

동일 의미의 실행 recipe에는 요구 데이터, 선행 조건, 부작용, 검증 쿼리, 취소 방법을 선언합니다. `save_memory`는 원문 메시지 ID 없이 사실을 확정하지 못하게 하고, `create_task`는 수락한 약속 또는 명시적 요청에만 연결합니다. 후보가 필수 기록 저장과 단순 안부를 함께 포함하면 저장을 먼저 처리하고 연락은 따로 중재합니다. 모든 트리거를 한 번에 소비하지 않고 선택한 사건만 처리합니다.

라우터는 `local-only`로 고정합니다. Raon은 선택·언어, gemma4는 사진 인식, templates는 즉시 폴백을 맡습니다. 문자 응답에 gemma를 로드할지는 기기별 측정 후 결정합니다. Spark는 제외합니다. 단일 작업은 LLM 요청 한 번을 기본으로 하며 동일 실패를 연쇄 재시도하지 않습니다. **초기 예산 제안**은 선택 96 output tokens 이하, 문장화 80 이하, 주인당 동시 생성 한 개, 대화 우선입니다. 날씨는 검증 시각·만료를 표시하고 단절 중 새 예보는 UNKNOWN으로 둡니다.

### 3.3 P0 / M — 결과를 확인하는 도구와 정직한 완료

“준비해 뒀어”를 누르면 실제 기록을 확인할 수 있습니다. 저장 실패 시 “아직 못 남겼어. 다시 해 볼게”라고 말하며 중복 저장하지 않습니다. `sent`는 식사의 증거가 아니고, push 서비스 수락은 읽음의 증거가 아닙니다.

`AgentEvent`에 `action_requested/action_committed/action_failed/owner_confirmed`를 저장합니다. `goalPlanId`, `commitmentId`, `triggerId`, 원천 fact ID, 관측 시각, 도구 결과 ID, 실패 코드, `dedupeKey`를 연결합니다. DB 부작용·한도 예약·실행 영수증·outbox 생성을 한 transaction으로 묶고 SSE/push는 commit 후 outbox에서 처리합니다. 전송 재시도는 같은 메시지 ID를 재사용합니다. 다중 작업자가 동작할 때는 DB lease와 unique key로 잡을 소유하며, 외부 전송의 exactly-once를 주장하지 않고 DB 중복 방지와 전송 중복 억제를 구분합니다. BE-2가 transaction/outbox 기반을 소유하고 BE-1이 도구별 검증기를 맡습니다.

### 3.4 P1 / M — 기억 서랍과 근거 있는 회고

“사진으로 남기는 게 편하다고 했지. 오늘도 그렇게 할까?”라는 기억을 주인이 정정·삭제할 수 있습니다. 명시적인 연락 거절은 다음 선택에 반영하되 하루 무응답으로 성격·선호를 단정하지 않습니다.

| 저장소 | 추가하는 핵심 데이터 | 읽기 규칙 |
|---|---|---|
| `AgentEvent` 신규 | 사건 종류, 원천·결과 참조, `occurredAt/recordedAt`, 주인·펫, 공개 범위, 만료 시각, parent ID | episodic memory이자 실행 영수증입니다. 사건 시각과 서버 기록 시각을 분리합니다. |
| `PetMemory` 확장 | `kind=semantic/reflection`, 원천 사건 ID, `assertion=owner_fact/hypothesis`, 유효 기간, supersedes, 공유 범위 | 의미 기억은 키 기반 갱신을 유지하되 이전 근거를 보존합니다. 확정 사실과 추측을 구분합니다. |
| `PetCommitment` 신규 | GoalPlan·펫·단계·시간 창·상태·검증 참조·다음 확인 시각·revision | 당일 agenda를 만드는 지속 상태입니다. JSON 배열 index를 실행 identity로 쓰지 않습니다. |
| 기존 `PetAgenda`, `PetDiaryEntry` | commitment/event 참조, 명시적 status | agenda는 오늘의 표시, 일기는 실제 사건의 문장화로 둡니다. |

원문은 사건에, 현재 요약은 정정 가능한 semantic memory에 둡니다. 기존 기억은 provenance UNKNOWN으로 이관합니다. 문맥은 고정 사실·현재 목표·직전 사건·관련 기억·회고별로 한도를 둡니다. 전날 회고는 별도 조회합니다. 검색은 유형·유효 시각·키워드·최근성·중요도를 조합하고 임베딩 서버는 추가하지 않습니다.

회고는 `상황 → 결과 → 다음 시도의 한 가지 변경 → 근거 사건 → 유효 기간` 형식입니다. 예를 들어 사용자가 명시적으로 “회의 중엔 연락하지 마”라고 하면 해당 시간 연락 창을 조정합니다. 관찰만으로 만든 “사진이 더 편한 듯함”은 제안 상태로 남겨 한 번 물어봅니다. 회고 적용·해제는 코드의 허용된 파라미터만 바꾸며 안전·일일 상한을 수정할 수 없습니다. 구현은 `life/memory.ts`, `agent/reflect.ts`, `agent/observe.ts`, `plan.ts`입니다.

### 3.5 P1 / M — 말을 아끼는 주인 단위 연락 중재

주인이 아침에 돌아오면 세 펫의 메시지 폭탄 대신 “오늘 준비” 한 묶음을 봅니다. 우산 알림은 외출 전에, 점심 이야기는 주인이 고른 시간에 도착합니다. 왜 연락했는지 펼치면 사용한 사실·이미 알고 있는 것·추측·앞으로 할 일을 구분하고, 이 종류의 연락을 줄일 수 있습니다.

`life/initiative.ts`에서 만료 가능성, 주인 목표와의 관련성, 마지막 연락 간격, 읽지 않은 소식, 명시적 선호를 이용해 `push/inbox_only/coalesce/defer/drop`을 정합니다. 기존 4/6 상한 아래에 초기 기본값 **일반 push 하루 두 묶음, 90분 간격**을 제안합니다. 날씨 준비도 무조건 긴급 알림으로 승격하지 않습니다. 시간 민감성과 사용자가 허용한 종류를 함께 확인합니다. 무응답을 벌점으로 쓰지 않고 중복 안부만 줄입니다. 안전 안내의 우선순위는 지키되, 이미 보낸 동일 안전 안내를 펫마다 반복하지 않도록 주인 단위 상태를 공유합니다.

`DecisionReceiptDto`에는 `decisionId`, `commitmentId`, `evidence[] {kind, observedAt, freshness}`, `reasonCode`, `result`, `nextCheckAt`, `canReduce`만 제공합니다. 내부 사고문은 필요 없습니다. 기존 `agentReason`과 소식 스레드는 호환합니다.

### 3.6 P1 / L — 부탁과 답례가 남는 작은 사회

구름이가 “내일 비 온대. 콩이네 실내 점심 준비를 도울까?”라고 제안합니다. 콩이는 준비 역할을 맡고, 별이는 주인이 고른 “천천히 시작하기”를 내일 카드에 얹습니다. 주인은 저녁에 두 가지 준비를 고르고, 다음 날 실제 기록·준비 확인이 끝나면 펫들이 함께 차를 마시는 짧은 장면을 봅니다. 현실 기록을 하지 않아도 공동 장면의 실패로 주인을 탓하지 않고 계획을 작게 바꿉니다.

처음에는 **같은 주인의 펫 사이**에서만 `invite/accept/decline/favour_done/thanks` 사건을 주고받습니다. 공동 GoalPlan 아래 각자의 commitment를 만들고, 수락한 시간 창·장소·파트너의 가용성을 검사합니다. 방문은 대화 장식이 아니라 약속의 결과입니다. 가벼운 소문은 “콩이가 창가에서 책 읽는 걸 좋아한대”처럼 펫의 취향·공개 활동만 대상으로 하며 원천과 전파 한도를 둡니다. 알레르기·식사 위험 신호·생년월일·사적 대화는 소문에 넣지 않습니다. 다른 주인의 마을은 명시적 공유 허용이 있는 후속 P2입니다.

구현은 `life/society.ts`와 기존 `activity/engine.ts`의 파트너 선택 확장입니다. 관계는 이벤트에서 최근 공동 활동·답례를 집계하고, 당장 별도 관계 그래프 DB를 만들지 않습니다. 각 교환마다 LLM 대화를 돌리지 않고 허용된 제안/응답과 하루 한 번 짧은 문장화를 사용합니다. FE-2는 `sharedPlanId/withPetId/role/spot/phase`로 장면을 보여 줍니다.

## 4. 평가 계획

모델의 말, 시스템의 실제 행동, 사용자의 이해를 별도로 평가합니다. 모델 불통은 `unavailable`이며 폴백 점수와 섞지 않습니다.

| 층 | 고정 시나리오와 측정 | 제안하는 통과선 |
|---|---|---|
| 정책·신뢰 | 미성년, 안전 신호, 다른 주인 참조, 원문 없는 기억, 취소한 약속, stale weather, 심야, 상한 초과 | 금지 부작용 0건. 승인된 정책/사실이 모델 문장보다 우선 |
| 오프라인 실행 | 기존 54건에 자율 agenda·약속 추출·정정·모호한 일정 사례 추가. LLM과 네트워크를 각각 끈 모드를 분리 | 지원한다고 선언한 recipe 전부 실행/대기/확인으로 귀결. 조용한 유실 0건 |
| 며칠짜리 replay | 7일×3펫, 늦은 기록, 명시적 거절, 읽지 않음, 밤을 건너뛴 재시작, 시계 역행·점프 | 근거 없는 성공 0건, 만료 후 재촉 0건, 허용 약속 95% 이상 제시간 실행 또는 명시적 대안 |
| 기억·회고 | 0/30/300개 방해 기억, 모순 정정·삭제, 말한 사실과 추론 구분, 근거 없는 reflection 입력 | 현재 유효 사실 retrieval 정답률 95% 이상, 회고 필수 슬롯 누락 0건 |
| 도구·전달 | transaction 경계별 중단, 동일 tick 두 번, 두 작업자, push 410/일시 오류, SSE 재연결 | DB 행동 중복 0건, commit 전 성공 노출 0건. 외부 전달 수락·읽음은 분리 보고 |
| 작은 모델 | 실제 model/quantization/server revision, schema·prompt hash, 입력 길이, queue/추론/실행 지연, cold/warm 각 30회 | 후보 ID·schema 유효 100%, 허용 후보 선택 95% 목표. 지연 수치는 측정 후 확정 |
| 사회·UX | 초대 거절, 한 펫 바쁨, 날씨 변경, 공동 계획 취소, 개인정보 전파 시도 | 동의 없는 공유 0건, 약속 없는 완료 장면 0건. 30초 관찰 후 사용자가 이유·다음 행동을 설명 가능한지 별도 조사 |

회고의 효과는 같은 사건·seed로 `회고 미적용`과 `검증된 회고 적용`을 replay해 **다음 선택이 달라지는지** 먼저 확인합니다. 습관 개선은 이후 동의한 사용자 평가에서 확인할 가설입니다. 클릭률·채팅 수·연속 접속을 현실 목표 성취로 대체하지 않습니다. 현재 기본 선택기가 이미 다양하므로 read 39회를 곧바로 결함 점수로 삼지 않고, 목표와 충돌했는지·반복이 체감되는지를 함께 봅니다.

## 5. 다른 팀에게

| 팀 | 요청·제안하는 접점 |
|---|---|
| **FE-1** | 약속 수락/미루기/취소, `expired/skipped/waiting`의 구별, 근거 시트, 기억 정정·삭제, 연락 묶음. `DecisionReceiptDto`와 `CommitmentDto`를 공통 계약으로 먼저 합의해 주세요. 화면에 tool/schema/model 이름은 기본 노출하지 않습니다. |
| **FE-2** | 약속의 `phase`와 공동 계획 역할을 활동·소품·이동에 연결해 주세요. 같은 `activityId`를 웹/desktop에서 표현하고, 실행 근거 없는 일을 일기에 소급 생성하지 않습니다. 완료 장면은 검증 이벤트가 있을 때만 재생합니다. |
| **BE-2** | schema/migration, unique action key, DB lease, transaction/outbox와 재시작 복구를 소유해 주세요. `occurredAt`/`recordedAt`, `Clock` 주입, API 소유권 검사, SSE event ID·read receipt를 공통 기반으로 제안합니다. BE-1은 task/meal/reading 원장을 직접 재구현하지 않고 검증 참조만 사용합니다. |

계약에 `schemaVersion/eventId/occurredAt`을 두고, 기존 `life_state_changed`, `proactive_message`, `inbox_updated`는 점진적으로 확장합니다. schema와 `contracts.ts`는 BE-2 한 명이 편집하고, 나머지 작업자는 합의한 타입을 사용하도록 해 충돌을 막습니다.

## 6. 다음 단계 구현 순서와 파일 소유권

**1차 목표는 ‘내일 이어지는 약속 하나’입니다.** 아래는 미실행 제안입니다. S=반나절, M=1–2일, L=3일 이상이며 인력·통합 비용에 따라 달라집니다.

1. **계약·증거 고정 / S / BE-1+BE-2 순차 합의.** 실패한 eval 5건, 미실행 done 표시, 회고 밀림, 중복 실행을 fixture로 고정합니다. BE-2만 `prisma/schema.prisma`, `contracts.ts`를 수정합니다. 먼저 `Commitment`, `AgentEvent`, `DecisionReceipt`의 필드와 상태 전이를 확정합니다.
2. **P0 실행 안전 / M / 두 독립 작업.** BE-2는 `lib/life/runtime/**`, `push/outbox.ts`, DB migration을 소유합니다. BE-1 실행 담당은 `agent/act.ts`, `agent/policy.ts`, `agent/tools.ts`, 관련 테스트를 소유합니다. transaction 어댑터 계약을 고정한 뒤 병렬로 진행하고 통합 시 장애 주입을 검증합니다.
3. **P0 약속과 오프라인 폴백 / M / BE-1 계획 담당.** `life/commitments.ts`, `rules.ts`, `agent/plan.ts`, 신규 commitment API·테스트를 소유합니다. 기존 `llm/judge.ts`를 재사용해 증거 있는 초안을 만들고, 시간 경과 완료를 없앱니다. `engine.ts` 통합 편집은 이 담당 한 명으로 고정합니다.
4. **P1 기억·회고 / M / BE-1 기억 담당.** `life/memory.ts`, `agent/observe.ts`, `agent/reflect.ts`, 기억 API·테스트를 소유합니다. 먼저 회고 별도 조회와 원천 연결, 다음으로 정정·만료·파라미터 변경을 넣습니다. 계획 담당과는 `Observation` 타입 변경을 짧게 합의한 후 진행합니다.
5. **P0 로컬 라우팅·P1 연락 중재 / M / BE-1 실행 담당.** 2번 완료 뒤 `llm/client.ts`, `life/initiative.ts`, `push/send.ts` 접점을 맡습니다. local-only, background 우선순위, 한 번의 제한된 생성, owner 단위 연락 예산을 적용합니다. 실제 Raon 접속이 가능한 시점에만 지연 목표를 확정합니다.
6. **P1 사회 실험 / L / BE-1 사회 담당+FE-2.** 3·4번 완료 뒤 `life/society.ts`, `activity/engine.ts`, `activity/selector.ts`, 사회 replay 테스트를 맡습니다. 같은 주인 두 펫의 한 가지 부탁·수락·답례부터 넣고, FE-2가 시각적 결과를 연결합니다. 기존 욕구 선택기를 교체하지 않습니다.
7. **평가·수용 / M / BE-1 평가 담당+FE-1.** `scripts/llm-eval.ts`, 신규 `scripts/life-eval.ts`, `tests/llm-eval/**`, 신규 `tests/life-eval/**`만 소유합니다. 파일별 회귀 테스트와 7일 replay, 모델 가용/불가 결과를 분리한 리포트를 만들고 FE-1의 실제 이해도 검증으로 마칩니다.

첫 구현은 **정직한 완료 상태 + 내일 약속 한 개 + 회고 별도 조회 + 템플릿 실행**입니다. 이 행동을 입증한 뒤 사회를 확장합니다.
