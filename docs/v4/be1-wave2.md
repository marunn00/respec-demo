# BE-1 Wave 2 — 빠른 판단, 약속을 돕는 친구, 절기와 저녁 안부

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
