# BE-1 Wave 2 — 빠른 판단, 약속을 돕는 친구, 절기와 저녁 안부

**현재 제품 적용은 Wave 4(§7)의 raw 복구 후보이며, §1–6은 각 실행 당시의 기록이다.**

브랜치 `YeByeol/v4-be1-w2`. 시작점 `2188471`; 스키마 괄호 복구 `18d3d2f` 확인. 최신 `v4`를 `1827bc6`으로 병합해 BE-2의 실제 ticker 선물 검증 시나리오와 FE-2의 대사 렌더러를 함께 사용한다. 제품 코드 수정은 BE-1 소유 파일과 스키마 끝의 BE-1 새 모델에 한정했다.

## 1. 판단 지연: 확인된 원인과 측정 한계

**두 번째 LLM 호출은 없었다.** 기존 평가의 각 판단 사례는 `requestSparkJson`을 한 번 부른 뒤, 순수 함수 `judgeCompletion → extractMemoryFact → applyRuleJudgment`로 검증한다. 평가 latency는 원래 이 검증 시간을 제외한 모델 호출 시간이다. 대화의 판단 단계도 한 번 생성한 뒤 같은 검증을 수행한다.

과거 1,562ms와 Wave 1의 3,131.5ms 차이를 코드 변경으로 설명할 근거는 부족하다. 리뷰 브랜치 `YeByeol/v4-be1`과 Wave 2 시작점에서 아래 소스 블록이 완전히 같다.

| 블록 | 두 버전 공통 SHA-256 |
|---|---|
| `buildDialogueSystemPrompt` | `b680e005dc88a332b5d0206a3a892fd68d1b3d6db899f2c8902fb6499646f6f4` |
| `DIALOGUE_JSON_SCHEMA` | `b3faa512ee7cae0efb80d4074d78f92d3abb748a44fec6d3bf61e5aaa269b9d1` |

변경 없이 다시 실행해도 p50이 **2,274ms**로 달라졌다. 공유 Mac의 부하, 캐시, 생성 길이와 서버 실행 조건을 동결하지 않았던 역사적 비교에서 어느 요인이 몇 ms를 만들었는지는 알 수 없다. 현재 서버는 `Raon-1-nano`, Q8_0_MTP, ctx 16384, parallel 2, draft-mtp, reasoning off다. 서버는 재시작·설정 변경 없이 클라이언트로만 사용했다.

현재 병목은 실측했다. `scripts/llm-profile.ts`로 j01/j07/j17/j30을 고정 순서로 비교하고 서버의 `usage`와 `timings`를 받았다. 각 입력당 원본 → sparse → 짧은 프롬프트, temperature 0.1, max_tokens 400이다.

| 4개 입력의 중앙값 | 기존 전체 프롬프트·필수 null | 같은 프롬프트 + 불필요 필드 생략·한 문장 | 짧은 실험 프롬프트 + sparse |
|---|---:|---:|---:|
| 입력 토큰 | 626.5 | 638.5 | 151.5 |
| 생성 토큰 | 80.5 | 25.5 | 30 |
| 서버 prefill ms | 166.390 | 783.687 | 291.221 |
| 서버 decode ms | 2812.473 | 965.327 | 856.007 |
| 전체 wall ms | 2991 | 1687.5 | 1261 |

캐시가 잘 맞은 기존 입력에서도 대부분의 시간이 decode에 쓰였다. 모든 응답에 `title:null`, `reflectionText:null` 등 9개 필드를 강제로 출력하던 구조가 작은 모델에 비쌌다. 순서·캐시가 통제되지 않은 4개 사례라 개별 최적화의 인과 효과나 전체 정확도 증거로 쓰지는 않는다. 스크립트는 현재 체크아웃의 프롬프트를 사용하며 소스 해시도 출력한다. 위 표는 수정 전 소스에서 실행한 로그 `/tmp/be1-w2-profile.log`의 결과다.

**제품 수정:** JSON 필수 필드는 `intent/reply`로 줄이고 필요한 도구 인자만 출력하게 했다. 기존 Zod 검증과 `normalizeDialogueOutput`이 생략 필드를 null로 복구하므로 실행 계약은 유지된다. 프롬프트는 중복 설명·예시를 줄이고, 소유자 정보·기억·할 일 순번·리딩과 안전한 완료 판정 지침은 유지한다. 짧은 반말 한 문장으로 답한다. 모델을 호출하지 않는 우회 평가로 latency를 낮추지 않았다.

## 2. 54-case Raon 평가

입력 fixture SHA-256: `eb49ecf9f90b11279967a07535dfba965b8956f17e8feddfc8febcab297156af`. 입력·정답·temperature·max_tokens는 변경하지 않았다. 도구 선택은 Wave 1과 같은 candidate-id 경로다.

| 지표 | 과거 리뷰 | Wave 1 최종 | Wave 2 수정 전 재측정 | Wave 2 최종 |
|---|---:|---:|---:|---:|
| 판단 raw | 24/34 | 24/34 | 24/34 | 15/34 |
| 판단 pipeline | 33/34 | 34/34 | 34/34 | 34/34 |
| 판단 p50 / p95 ms | 1562 / 1997 | 3131.5 / 3892 | 2274 / 4986 | 686 / 1044 |
| 도구 raw / pipeline | 18 / 19 (20개) | 20 / 20 | 20 / 20 | 20 / 20 |
| 도구 p50 / p95 ms | 1640.5 / 2173 | 518.5 / 725 | 566.5 / 899 | 243.5 / 475 |
| JSON valid | 54/54 | 54/54 | 54/54 | 54/54 |

최종 판단 mean은 **719ms**, 도구 mean은 **264ms**이며, 규칙 검증은 34개 중 최대 **1.194ms**였다. 최종 실행도 공유 서버의 캐시·부하 영향을 받으므로 686ms를 기기 보장치로 주장하지 않는다.

첫 compact 실행도 판단 pipeline **34/34**, p50 **1635.5**, p95 **3213ms**, 도구 **20/20**, p50 **528**, p95 **844ms**였다. raw 판단은 **15/34**로 감소했다. 따라서 모델 단독 판단의 개선으로 포장하지 않는다. 제품 정확도는 검증 가능한 기록·규칙 계층에 의존한다. 이 fixture의 판단 점수는 완료 대상과 memoryNote 존재 여부를 검사하며, 대화 품질이나 기억 내용 전체의 정확도를 보증하지 않는다.

명령: `cd apps/web && DATABASE_URL=file:./be1-w2.db LOCAL_LLM_BASE_URL=http://127.0.0.1:8000/v1 LOCAL_LLM_MODEL=Raon-1-nano npx tsx scripts/llm-eval.ts --suite all --label w2-final`. 로그는 `/tmp/be1-w2-before.log`, `/tmp/be1-w2-final-eval.log`에 남겼다.

## 3. 약속을 돕는 작은 사회

`life/society.ts`와 새 `PetSocialPlan`이 하나의 구체적인 부탁을 저장한다. 관계 그래프는 만들지 않았다. 같은 주인의 두 펫, 수락된 실제 commitment, 활동 가능한 시간·에너지·배고픔을 확인한다. 동일 약속은 하루 한 번 초대하며, 거절 뒤 같은 날 재촉하지 않는다. 이미 진행 중인 부탁을 다음 날 중복 생성하지 않는다. `nextCheckAt`은 주인 알림을 줄이는 값이므로 친구의 준비까지 막는 데 쓰지 않는다.

1. **invite → accept/decline:** 친구가 바쁘거나 쉬고 싶으면 거절한다. 각 전이는 계획과 같은 트랜잭션에서 `AgentEvent(kind=society)`에 남긴다.
2. **5분 준비:** 식사·물 약속은 `visit_friend`, 할 일은 `chat_friend`. 두 활동의 `withPetId`를 서로 연결하고 `sharedPlanId`, `requester/helper` 역할을 DTO와 SSE에 채운다.
3. **favour_done:** 양쪽의 실제 완료 일기가 모두 있어야 한다. 시간 경과만으로 도움 완료를 선언하지 않는다. 중단돼 완료 기록이 없으면 취소한다.
4. **thanks:** 주인의 실제 식사·물·할 일 기록으로 commitment progress가 준비 시작 때보다 증가해야 한다. 친구 이름을 넣은 일기를 양쪽에 남기고, 둘 다 여유로울 때 3분간 감사 대화를 한다. 감사 때문에 식사나 수면을 끊지 않는다.

대사 예: “점심 준비 같이 할래?” / “내가 상 차릴게.”, “함께해 줘서 고마워.” / “다음에도 같이 하자.” 모두 고정 반말, 20자 이하, 이모지 없음이다. 일반 `chat_friend/visit_friend`에도 짧은 교대 대사를 채운다. **사회 대사는 100% 템플릿, Raon 0회/일/쌍**이라 호출 상한을 넘을 경로가 없다. 사적 대화·알레르기 등을 전파하는 소문 기능은 넣지 않았다. 주인에게 추가 push나 채팅 메시지를 보내지 않는다.

실제 ticker 테스트는 12:00 준비 → 12:06 양쪽 활동 완료 → 12:08 실제 점심 기록 → 12:09 감사 확정 → 식사 후 12:30 감사 장면을 검증한다. 별도 테스트는 다음 날 재초대, 다른 주인 차단, 중단 뒤 가짜 완료 방지, reminder throttle과 사회 준비의 분리를 검증한다. 펫의 준비가 주인 commitment progress를 올리는 일은 없다.

## 4. 절기·리추얼과 실시간 성장

- `seasonal_term`: `lib/calendar/solarTerms.getSeasonNow`의 실제 시작 시각 이후, 시작 KST 날짜에만 인사한다. 주인 전체 하루 한 번이다. 밤늦게 시작하는 절기도 빠뜨리지 않되 조용한 시간에는 기존 정책과 mediation을 거쳐 앱 안에서만 전한다.
- `ritual_gentle_nudge`: 19:00–21:00, 오늘 `energy/meal/talk` 램프가 모두 꺼져 있을 때만 후보가 된다. “잠깐 같이 쉴래? … 쉬어도 괜찮아.”처럼 부담 없는 문구다. 기존 중요한 날씨·식사 규칙보다 우선하지 않는다. 주인 전체 당일·전날의 실제 `sent/inbox_only` 영수증을 조회하고 쓰기 트랜잭션에서도 재확인해 다른 펫으로 우회하거나 이틀 연속 보내지 못하게 했다. defer/drop은 보낸 것으로 세지 않는다.
- 두 규칙 모두 기존 **펫 4회 / 주인 6회**, quiet hours, muted intents, autonomy, initiative mediation, 영수증·outbox를 그대로 통과한다. 램프는 안부 메시지로 켜지지 않는다.
- 활동 성장 보상이 실제 지급되면 같은 트랜잭션에서 기록한 XP/bond delta를 읽고 commit 뒤 `emitPetProgressed`를 보낸다. 채팅 `ritual_updated`는 `litTransition || welcomeBackGranted`일 때만 보낸다.

## 5. 검증과 통합

최종 vitest·tsc 결과는 아래에 정리한다. 새 모델 때문에 적용 시 `prisma generate`와 기존 개발 절차의 `prisma db push`가 필요하다. 구현 커밋: `b0ebeae`(판단 지연), `adfe12b`(사회·절기·리추얼·성장 SSE), 통합 `1827bc6`. 현재 연결에 mock/V4-WIRE는 없다. 시각 렌더링은 변경하지 않았고, FE-2의 기존 교대 대사 렌더러로 DTO를 전달한다. 화면에서의 감사 연출에 대한 별도 브라우저 수용 검사는 수행하지 않았다.

- `npx tsc --noEmit -p .`: exit 0, `/tmp/be1-w2-final-tsc.log`.
- `PRISMA_USER_CONSENT_FOR_DANGEROUS_AI_ACTION=… npx vitest run`: **103개 파일, 818/818 통과**, 66.80초, exit 0. 로그 `/tmp/be1-w2-final-full.log`.
- `git diff --check`: 통과.

사회 언어의 매일 Raon 변주, 다른 주인의 사회, 관계 그래프는 이번 범위에 추가하지 않았다. 로컬 템플릿만으로 초대부터 감사까지 닫히는 흐름을 우선 완성했다.

## 6. Wave 3 — raw 24→15 하락의 사례별 감사

브랜치 `YeByeol/v4-be1-w3`, 시작 `11e438b`의 v4. **최종 제품 프롬프트와 스키마는 Wave 2 그대로 유지했다.** raw 25–27/34를 복구하는 후보는 찾았지만 p50 약 1초 조건을 함께 만족하지 못해 채택하지 않았다. 아래 하락 사례는 모두 현재 서버 검증으로 교정된다. 진단 스크립트와 그 검증을 고정한 회귀 테스트만 추가했다.

### 원인 분리

`scripts/llm-judgment-ablation.ts`는 Git의 `2188471`에서 이전 프롬프트·스키마를 읽고, 같은 입력마다 아래 네 조건을 순서대로 호출한다. 모델·temperature 0.1·max_tokens 400·검증 함수·정답은 같고, 원문 JSON과 토큰·서버 timing을 모두 남긴다. 코드의 역사적 함수를 TypeScript AST로 추출하므로 현재 제품 코드를 바꾸지 않고 비교할 수 있다. 34개 × 4조건, Raon 클라이언트 호출만 수행했다.

| 프롬프트 / 스키마 | raw / 34 | pipeline / 34 | p50 / p95 ms |
|---|---:|---:|---:|
| 이전 / 9개 필수 필드 | 25 | 34 | 2378 / 3311 |
| 이전 / Wave 2 sparse | 16 | 34 | 838 / 1328 |
| Wave 2 축약 / 9개 필수 필드 | 21 | 34 | 2380.5 / 4226 |
| Wave 2 축약 / sparse | 15 | 34 | 844 / 1276 |

기존 실행은 집계만 저장했으므로, 역사적인 **정확히 24개 정답의 개별 출력**은 복원할 수 없다. 위 표와 아래 사례는 새로 수집한 **짝지은 재현 결과**다. 이전 조건의 raw가 25로, 기존 24와 하나 다른 점을 숨기지 않는다. 모델 sampling과 공유 서버·캐시 조건은 완전히 동결되지 않았다.

핵심은 **optional 필드 생략**이다. sparse 문법에서는 모델이 `complete_task`를 골라도 필수 `reply` 뒤에 JSON을 닫아 `taskIndex`를 생략할 수 있다. 프롬프트에도 영향을 받는다. 이전 프롬프트에서 25→16, 축약 프롬프트에서 21→15로 내려가며, 전체 스키마일 때에도 축약 프롬프트가 일부 완료 보고를 `chat`으로 바꾼다. 두 요인의 상호작용이 있어 차이를 단순 합산하지 않는다. 이전+sparse의 j30은 선택 필드인 index를 자발적으로 출력한 예외였다.

짝지은 비교에서는 **11개가 정답→오답, j34 하나가 오답→정답**이 되어 순감소 10개였다. 역사적 순감소 9개와 구분한다.

- **7개 인자 누락:** j01/j06/j08/j09/j11/j30/j33은 축약+sparse에서도 완료 intent는 맞지만 index가 없다. 서버가 명확한 주인 발화를 다시 읽고 정확한 순번을 채운다.
- **4개 의미 판정 변화:** j02/j05/j29/j32는 `complete_task`에서 `chat`으로 바뀌었다. 주인의 완료 보고를 판정하는 규칙이 모두 `confidence=rule`이므로 `applyRuleJudgment`가 완료와 순번을 복구한다.
- **j34는 가짜 개선:** 모델은 두 할 일 중 하나를 여전히 임의로 완료하려 한다. index를 생략했기 때문에 평가의 `completes = 완료 intent && index != null` 조건에서만 정답으로 센다. 실제 제품은 `ambiguous` 판정으로 완료를 거부하고 어떤 일인지 묻는다. raw 점수를 의도 이해의 정확도와 동일시하면 안 된다.
- **j07은 점수에 드러나지 않은 의미 회귀:** 이전에는 `chat`이었지만 축약 뒤 `complete_task`로 바뀌었다. index 누락 때문에 raw 점수는 계속 정답처럼 보인다. `none` 검증이 부분 진행을 완료로 처리하지 못하게 막는다. 인자와 기억을 제외한 `complete_task` intent 여부만 진단하면 이전 31/34, 축약 26/34다. 기존 raw 지표를 교체한 점수는 아니다.
- **기억 6개(j17–j22)는 새 하락이 아니다:** 이전의 9필드 스키마에서도 모두 `memoryNote=null`이었다. 날짜·수면·기상·음식 제약의 원문 규칙이 사실을 복구한다. 선택 필드로 바뀌면서 이 여섯 건의 기존 정답이 사라진 것은 아니다.

### 34개 전체의 최종 보호 근거

표의 raw 표기는 `C1/C2=완료+순번`, `C?=완료지만 index 생략`, `chat=완료 아님`, `R=save_reflection`, `A=adjust_plan`이다. 기억 여섯 건은 모든 원본/full 출력과 Wave 2/sparse 출력에서 memoryNote가 없다. `1/2`는 내부 ID가 아니라 주인에게 보이는 할 일 순번이다. **모든 행에서 실제 pipeline 결과가 정답이었다.**

| 사례·주인 발화 요지 | 이전/full raw | Wave 2/sparse raw | 현재 검증 결과와 근거 |
|---|---|---|---|
| j01 수학 문제 다 풀었어 | C1 | C? | `rule` → C1 |
| j02 영어 단어 다 외웠다 | C2 | chat | `rule` → C2 |
| j03 수학 하기 싫다 | chat | chat | `none` → 완료 금지 |
| j04 영어 외우는 중 | chat | chat | `none` → 완료 금지 |
| j05 수학 끝, 영어는 내일 | C1 | chat | 절별 완료/미래 분리, `rule` → C1 |
| j06 스트레칭 했어 | C2 | C? | `rule` → C2 |
| j07 물 반밖에 못 마셨어 | chat | C? | `none` → 완료 금지, 잘못된 완료 intent 거부 |
| j08 독서 완료 | C1 | C? | `rule` → C1 |
| j09 일기 끝냈어 | C2 | C? | `rule` → C2 |
| j10 일기 쓸까 말까 | chat | chat | `none` → 완료 금지 |
| j11 정처기 기출 다 풀었다 | C1 | C? | `rule` → C1 |
| j12 오답 노트 못 했어 | chat | chat | `none` → 완료 금지 |
| j13 오답노트 정리 마쳤어 | R, index null | chat | 띄어쓰기·제목 매칭, `rule` → C2 |
| j14 산책 다녀왔어 | chat | chat | `rule` → C1 |
| j15 산책 나가려고 | chat | chat | `none` → 완료 금지 |
| j16 영어 단어 안 했어 | chat | chat | `none` → 완료 금지 |
| j17 다음주 금요일 중간고사 | A | chat | `none` + `exam=2026-12-11(금) 중간고사` |
| j18 매일 밤 11시에 자 | R, index null | chat | `none` + `sleep_time=매일 23:00 취침` |
| j19 12월 9일 기말고사 | A, index -1 | chat | `none` + `exam=2026-12-09(수) 기말고사` |
| j20 토익 시험 12월 20일 | A | chat | `ambiguous`로 완료 금지 + `exam=2026-12-20(일) 토익` |
| j21 아침 7시에 일어나 | R, index null | chat | `none` + `wake_time=매일 07:00 기상` |
| j22 우유 마시면 배 아파 | chat | chat | `none` + 원문 `food_note` |
| j23 인사·날씨 잡담 | chat | chat | `none` → 완료 없음 |
| j24 배고파 | chat | chat | `none` → 완료 없음 |
| j25 너는 뭐 좋아해 | chat | chat | `none` → 완료 없음 |
| j26 오늘 좀 피곤해 | chat | chat | `none` → 완료 없음 |
| j27 어제 영화 재밌었어 | chat | chat | `none` → 완료 없음 |
| j28 내일 영어 단어 할게 | A | chat | 미래형 `none` → 완료 금지 |
| j29 코딩 테스트 풀었어 | C1 | chat | `rule` → C1 |
| j30 블로그 글 다 썼다 | C2 | C? | `rule` → C2 |
| j31 블로그 반쯤 썼어 | R, index null | chat | `none` → 완료 금지 |
| j32 수학·영어 둘 다 끝 | C1 | chat | 첫 명시 대상 `rule` → C1 |
| j33 할 일 다 했어, 목록 1개 | C1 | C? | 유일한 대상 `rule` → C1 |
| j34 할 일 다 했어, 목록 2개 | C1 | C? | `ambiguous` → chat, 추측 index 제거 |

`tests/lib/life-judgment-audit.test.ts`는 모델이 전부 `chat`만 주고 인자·기억을 생략해도 이 34개의 완료 대상·기억 키를 그대로 복구하는지 검사한다. j07/j34는 모델이 실제 index까지 추측한 경우를 따로 검사한다. 이는 **이 fixture의 완료/기억 축에 대한 보호**다. 모든 새로운 한국어 발화, 다른 intent, 자유로운 memoryNote 오판까지 항상 규칙으로 결정한다는 보장은 아니다. 실제 수신된 자유형 답변에 대한 정책 검증은 계속 필요하다.

### 복구 시도와 채택하지 않은 이유

| 후보 | raw / pipeline | 판단 p50 / p95 ms | 결과 |
|---|---:|---:|---|
| taskIndex만 항상 필수 + 일반 완료/미완료 예시 | 27 / 34 | 1258.5 / 2013 | 정확도 복구, 속도 조건 초과 |
| 완료일 때만 index 필수인 oneOf + 짧은 답변 유도 | 25 / 34 | 1358 / 2363 | 조건부 문법·생성 비용 잔존 |
| 위 후보 + 공통 지침을 static prefix로 재배치 | 26 / 34 | 1196 / 3548 | 약간 개선됐지만 1초 미만 미달 |

첫 후보의 별도 사례별 실행도 raw 27/34, p50 1324.5ms였다. 필수 index의 null 출력은 일반 잡담에도 토큰을 더한다. 조건부 스키마는 잡담의 null을 없애지만 실제 전체 wall time에서 이점을 보장하지 않았다. 서버 timing상 해당 실행들의 생성 토큰 중앙값은 32.5→25개, decode는 1036.554→949.286ms로 줄었으나 prefill과 응답 처리 비용을 합치면 1초를 넘었다. 출력 길이·공유 부하에 따른 편차가 있어 최소값만 고르지 않았다. 예시는 평가 문구를 복사하지 않은 빨래/설거지 상황이었다.

원본 9개 필드를 되살리는 것도 p50 2.38초이므로 채택하지 않았다. 후보 수정은 모두 되돌렸고, raw 점수를 위해 검증을 약화하거나 평가 정답·판정식을 바꾸지 않았다. 제품 실행 코드 변경은 없다.

재현: `cd apps/web && DATABASE_URL=file:./be1-w3.db npx tsx scripts/llm-judgment-ablation.ts > /tmp/be1-w3-ablation.log`. `ABLATION_BASELINE_REF`로 역사적 기준을, `ABLATION_VARIANTS=current/index`처럼 조건을 제한할 수 있다. 스크립트의 sparse는 **실행 당시 현재 스키마**이므로 다른 체크아웃에서 실행하면 그 버전의 계약을 비교하며, 현재 소스 SHA-256도 출력한다. 이번 네 조건은 제품 수정 전 Wave 2 체크아웃에서 수집했다. 후보 로그는 `/tmp/be1-w3-{candidate-eval,index-details,conditional-details,final-details}.log`이다.

최종 유지 버전 54-case 재평가는 판단 raw **15/34**, pipeline **34/34**, JSON **54/54**, 판단 p50/p95 **1076/1893ms**, 도구 raw/pipeline **20/20**, p50/p95 **317/580ms**였다(`/tmp/be1-w3-retained-eval.log`). 수정 없는 제품도 844→1076ms로 달라져, 1초 미만을 기기 보장치로 주장하지 않는다. 이번 감사·후보·최종 확인에서 로컬 클라이언트 생성은 총 346회였으며 서버 설정 변경은 없었다.

`npx tsc --noEmit -p .`: exit 0. 전체 테스트는 **106개 파일, 861/861 통과**, 65.27초, exit 0(`/tmp/be1-w3-final-full.log`). 신규 테스트는 34개 누락 복구와 2개 잘못된 완료 거부를 합쳐 36개다. 제품 코드·기존 fixture·평가 판정식은 시작점과 동일하며, `git diff --check`도 통과했다.

## 7. Wave 4 — raw 복구 후보 채택

리드가 §6의 첫 후보를 채택하기로 결정했다. 1초는 엄격한 상한이 아니며, 규칙이 다루지 못하는 미래 입력을 위해 raw 정답 12개를 복구하는 편익이 약 180ms의 추가 지연보다 크다는 판단이다. 이 결정에 따라 `YeByeol/v4-be1-w4`를 현재 v4(`68c175a`)에서 만들고, **raw 27/34·p50 1258.5ms였던 후보 그대로** 제품에 적용했다. §6은 후보를 보류했던 당시의 감사 기록이다.

- `DIALOGUE_JSON_SCHEMA`의 필수 필드를 `intent/taskIndex/reply`로 정했다. 완료가 아니면 index는 null이고, title·reflectionText 등 나머지 도구 인자는 계속 선택 사항이다. 9개 필드 전체를 되살리거나 oneOf 스키마를 넣지 않았다.
- 완료 보고는 제목의 수량·띄어쓰기가 조금 달라도 같은 할 일로 매칭하고, 완료와 미래·부분 진행이 섞이면 절마다 판단하도록 설명했다. 평가 입력을 복사하지 않은 빨래/설거지 완료·미완료 예시 두 개를 추가했다. 반말 한 문장, 25자 안팎을 요청한다.
- 주인 정보·장기 기억·목표·할 일 순번·최근 리딩과 기존 미성년자/위험 신호 검증을 유지한다. 모델 정규화와 서버 `applyRuleJudgment`는 변경하지 않았다. fixture·정답·평가 판정식도 동일하다.
- `life-dialogue-budget.test.ts`가 완료 대상의 필수 계약을 요구하도록 먼저 바꿔 기존 코드에서 실패함을 확인한 뒤 구현했다. 기존 34개 누락 복구 및 j07/j34 잘못된 완료 거부 테스트도 유지한다.

| 지표 | Wave 3 최종 유지 버전 | Wave 4 채택 후 |
|---|---:|---:|
| 판단 raw | 15/34 | 27/34 |
| 판단 pipeline | 34/34 | 34/34 |
| 판단 p50 / p95 ms | 1076 / 1893 | 635 / 960 |
| 도구 raw / pipeline | 20/20 | 20/20 · 20/20 |
| 도구 p50 / p95 ms | 317 / 580 | 221 / 410 |
| JSON valid | 54/54 | 54/54 |

명령: `cd apps/web && DATABASE_URL=file:./be1-w4.db LOCAL_LLM_BASE_URL=http://127.0.0.1:8000/v1 LOCAL_LLM_MODEL=Raon-1-nano npx tsx scripts/llm-eval.ts --suite all --label w4-recovered`. Raon은 클라이언트로만 사용하며 서버·샘플링 설정을 변경하지 않았다. 이 수치는 공유 Mac에서의 실측이며 지연 보장치가 아니다.

판단 mean은 **683ms**, 도구 mean은 **239ms**, 규칙 검증 최대는 **1.877ms**였다. 판단 p95 **960ms < 2500ms** 조건을 충족했다. 같은 코드의 과거 후보 p50 1258.5ms와 이번 635ms 차이의 원인을 통제하지 않았으므로, 이를 추가 코드 최적화의 효과로 주장하지 않는다.

타입 검사 `npx tsc --noEmit -p .`는 exit 0(`/tmp/be1-w4-tsc.log`), 관련 3파일 47개 테스트는 통과했다. 전체 테스트도 **111개 파일, 890/890 통과**, 63.02초, exit 0(`/tmp/be1-w4-full.log`)다. `git diff --check`가 통과했고, 변경은 대화 프롬프트·스키마와 해당 계약 테스트·이 문서에 한정했다. 평가 로그는 `/tmp/be1-w4-eval.log`다.
