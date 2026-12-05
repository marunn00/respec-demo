---
name: respec-saju
description: Use when computing, extending, testing or explaining 사주(명리) features in the re:spec codebase — 원국, 대운, 세운/월운/일진, 신살, 공망, 합충형파해, 용신, 오늘/주간/월간/신년 운세, 궁합, or when writing saju pet copy. Covers where the code lives, the exact lookup tables, the simplified 용신/점수 models and their limits, and the safety tone rules for 14+ users.
---

# re:spec 사주 엔진

사주 펫의 모든 수치(간지, 점수, 대운 나이, 행운 아이템)는 **결정론적 서버 코드**가 만든다. LLM은 계산된 사실을 반말로 바꿔 말하기만 한다. 새 기능을 만들 때도 이 원칙을 지킨다.

Full research (Korean, with sources): `docs/superpowers/specs/2026-12-05-saju-research.md`.

## Where the code lives

| 무엇 | 파일 |
|---|---|
| 만세력·원국(4주, 지장간, 십성, 12운성, 신강약, 기존 궁합·일진) | `apps/web/src/lib/saju.ts` (+ client-safe types `lib/sajuMeta.ts`) |
| 공통 표·인덱스 도우미 (60갑자, 오행 생극, readGanzhi) | `lib/saju/core.ts` |
| 합충형파해·원진·귀문, 천간합·충 | `lib/saju/relations.ts` |
| 신살·공망 | `lib/saju/shinsal.ts` |
| 대운 | `lib/saju/daewoon.ts` |
| 용신 추정 | `lib/saju/yongsin.ts` |
| 세운·월운·일진, 분야별 점수, 주간·월간·신년 | `lib/saju/luck.ts` |
| 궁합 V2 | `lib/saju/compat.ts` |
| 원국 화면 데이터 | `lib/saju/chart.ts` |
| 펫 해설(반말) + LLM 검증 | `lib/saju/narrative.ts` |
| API 조립 | `lib/saju/view.ts`, `lib/life.ts`, `app/api/pets/[id]/life/reading/route.ts` |
| UI | `components/saju/*` (`SajuProPanel` 탭 컨테이너) |
| 테스트 | `apps/web/tests/lib/saju-v2.test.ts`, `tests/api/saju-v2.test.ts`, 기존 `tests/lib/saju.test.ts` |

Import note: `@/lib/saju` resolves to the file `lib/saju.ts`; the folder modules are imported by path (`@/lib/saju/daewoon`). There is no `lib/saju/index.ts` on purpose.

## Index conventions

- 천간 0=갑 … 9=계, 지지 0=자 … 11=해, 60갑자 0=갑자 … 59=계해 (`sexagenaryIndex`, `pillarFromIndex`).
- 양간 = 짝수 index. 지지 본기 = `HIDDEN_STEMS[b]` 마지막 원소.
- 십성은 `computeTenGod(dayStem, targetStem)`, 지지 십성은 본기로 본다. 12운성은 `computeTwelveStage(dayStem, branch)` (양순음역, 화토동법).

## API

`/api/pets/[id]/life/reading`

| 호출 | 결과 |
|---|---|
| `GET ?nickname=` | 기존 리딩 목록 (변경 없음) |
| `GET ?nickname=&kind=chart\|today\|week\|month\|newyear\|daewoon[&gender=M\|F&date=YYYY-MM-DD&year=&month=&narrate=1]` | `{ view: SajuV2Payload }` 읽기 전용, 저장·보상 없음 |
| `POST {nickname, kind, …}` | kind ∈ saju·love·compat(기존) + chart·daewoon·today·week·month·newyear. 새 kind는 `outcome.v2`에 payload, 2회/일 보상 상한 공유. `compat`은 기존 `compatibility`에 더해 `v2.compat` |
| `POST /api/friends/[nickname]/compat` | `compatibilityV2` 추가 |

`daewoon` needs `gender` (`gender_required` 400). User 테이블에 성별 칼럼이 없어서 요청마다 받는다(UI는 localStorage에 기억). 신년운세 기본 연도: 12월이면 다음 해.

## How to compute (recipes)

- 원국 전체: `buildChartV2(computeFourPillars(date, hour, opts))`. Unknown hour → `hourPillar === null` → `threePillarMode`, 시주 칸 "모름".
- 대운: `computeDaewoon(profile, "M"|"F", {now})`. 방향 = 양년간·남 / 음년간·여 순행. 대운수 = round(절입까지 일수/3), 1~10 clamp. 절입 = `getJeolAround(…,{clock:"korea-legal"})`. 나이는 만 나이.
- 운 기둥 읽기: `computeYearLuck/computeMonthLuck/computeDayLuck` → 십성·12운성·`relations`(원국과)·`stars`·`gongmang`·`yongsinSupport`.
- 오늘 점수: `computeDailyFortuneV2(profile, "YYYY-MM-DD")` → `overall`, `scores{wealth,love,study,health,social}`, `factors[]`(근거), `lucky`, `advice`.
- 궁합: `computeCompatibilityV2(a, b)` (대칭) → `total`, `breakdown[4]`, `strengths/cautions` 키, `text`.

Tables and every score weight: `references/tables.md`. Interpretation phrases and tone: `references/interpretation.md`.

## Rules when changing the engine

1. **TDD with golden charts.** Add/adjust a case in `tests/lib/saju-v2.test.ts`; cross-check pillars with `calculateSaju` from the library and cite the published example in a test comment.
2. **Never invent numbers in text.** Pet copy goes through `narrateSaju` → `validateNarrative` (only 간지/숫자 that appear in `buildFacts`, banned words, no emoji, 반말). Template must always pass the validator — the test enforces it.
3. **Keep old shapes.** `computeDailyFortune`, `computeCompatibility`, kinds saju/love/compat and `LifeReadingSummary.sajuData` stay backward compatible; add fields, don't rename.
4. **자시**: 라이브러리 야자시(23:30~ 같은 날 일주 + 자시). 바꾸지 말 것 — 기존 테스트가 고정.
5. **학파 차이**는 코드 주석과 research doc에 적고 한 가지를 고른다 (예: 천을귀인 庚=丑未, 양인 양간만, 괴강 4간지, 천간충 4쌍).
6. Scores are clamped 25..97. Do not show 0 or 100 as fate.

## Safety & tone (users are 14+)

- 재미·자기이해 프레임. "운명이 정해졌다", "피할 수 없다", "팔자가 나쁘다" 금지.
- 사망·수명·질병·수술·사고·부상 예측 금지. 건강 점수는 "컨디션·휴식" 언어로만.
- 결혼 시기, 이혼·이별 권유, "헤어져야" 같은 관계 압박 금지. 궁합은 "둘이 만들어 가는 것".
- 충·형·원진·귀문·공망·백호는 공포 대신 행동 제안 ("여유를 두자", "말을 부드럽게", "쉬는 시간").
- 결과마다 바로 할 수 있는 작은 행동 하나.
- 펫은 반말, 이모지 없음. 앱 UI 문구는 해요체.
- 위기 신호(자해 등)는 사주로 답하지 말고 기존 `checkRisk` 경로를 따른다.

## Known limits (say so when asked)

용신은 억부(가중 세력 점수) + 극단 조후만 보는 단순 모델이다. 격국, 종격, 합화 성립, 통근·투출 세기는 보지 않는다. 월운은 양력 달 15일의 절월로 대표한다. 대운수 반올림 관례와 나이 표기(만 나이)는 앱마다 다를 수 있다. 1950년대처럼 서머타임·UTC+8:30 시기는 시주가 문헌 예시와 다를 수 있다(라이브러리 `korea-legal` 시계 기준).
