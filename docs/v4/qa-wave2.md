# re:spec v4 Wave 2 전체 서비스 QA 리포트 (`YeByeol/v4-qa`)

- 기준 브랜치·커밋: `v4` (`2188471`) → 작업 브랜치 `YeByeol/v4-qa`
- QA 환경: Next.js dev (`127.0.0.1:3611`, `DEV_CLOCK=1`), 클린 시드 SQLite DB (`demo`, `jisu`, `minsu`), `agent-browser` (Chromium)
- 검증 뷰포트: 모바일 `390×844` · 태블릿 `820×1180` · 데스크톱 `1440×900`
- 시각대 패스 (KST): `08:00` (아침) · `13:30` (낮) · `21:30` (밤)
- 스크린샷 저장 경로: `/private/tmp/claude-501/-Users-jeon-yebyeol-dev-SNUdev-damagochi/7ef4dc4a-81ca-4223-88d1-017af04fb7d7/scratchpad/v4/qa/`

## 1. 자동 검증 결과 (`fe1a` 수정 후)

| 검증 | 결과 | 세부 내역 |
|---|---|---|
| `npx tsc --noEmit -p .` (`apps/web`) | PASS | 오류 `0`건 |
| `npx vitest run` (`apps/web`) | `97 passed \| 1 failed` (`98` files) | `782 passed \| 1 failed` (`783` tests). `tests/ui/v4-game-loop.test.ts` 포함 `97`개 파일 통과. 단일 실패는 사전 존재 BE-2 통합 테스트 `tests/api/v4-day-scenario.test.ts:321` (아래 #6 참고) |
| `npm --prefix apps/desktop test` | PASS | `45 passed, 0 failed` |

## 2. Top 10 이슈 (심각도순)

### 1. [P0 · Fixed (`fe1a`)] 별숲 도감(`CollectionSheet`)에서 획득한 조각이 전부 숨겨지고 `?` 미발견 카드만 노출됨
- **소유**: `fe1a` (`apps/web/src/components/game/CollectionSheet.tsx`, `apps/web/src/components/game/gameModel.ts`)
- **원인**: BE-2 `GET /api/collections` (`apps/web/src/lib/collections.ts:221-225`)는 이미 발견한 `entries`(5종)를 `catalog`(27종)에서 제외해 서로소 배열로 반환한다. 그러나 `CollectionSheet.tsx`와 `collectionStats()`가 `collections.catalog`만 순회해 `모은 조각 5 / 27`을 표시하면서도 상단부터 전부 `? 아직 못 찾은 조각` 27장만 렌더링했다.
- **재현**: `/home?collection=1` 진입 → 상단 카운트는 `5 / 27`이나 카드 목록에 `별숲 황금 솔방울` 등 5개 보유 항목이 전혀 없음.
- **조치 (`YeByeol/v4-qa`에서 수정 완료)**:
  - `gameModel.ts`에 `mergeCollectionCatalog()` 추가 및 `collectionStats()`/`CollectionSheet.tsx` 적용 (`5 / 32`, 보유 항목 상단 우선 노출).
  - `apps/web/tests/ui/v4-game-loop.test.ts`에 서로소 BE-2 응답 검증 단위 테스트 추가.
- **증거**: `18-collection.png`, `18b-collection-scrolled.png` → 수정 후 `36-fix-collection-owned.png` (`별숲 황금 솔방울`, `무지개 물방울 프리즘`, `조개껍질 풍경`, `청목(木) 시작의 부적`, `북두칠성 조각` 정상 표시).

### 2. [P0 · Open → `fe1c`] `/home?clash=1` 딥링크 진입 시 별숲 한판 시트가 즉시 닫힘 (+ `TodaySheet`와 중첩)
- **소유**: `fe1c` (`apps/web/src/components/shell/SheetsHost.tsx` lines `141–180`, `197–226`)
- **원인**:
  1. `sheetUrl.ts:59`은 `?clash=1`을 `{ kind: "clash", petId: null }`로 파싱하고 `GameProvider.tsx:146`이 마운트 직후 `clash` 시트를 연다. 그러나 `pets` 로딩 완료 후 실행되는 `SheetsHost.tsx`의 `applyUrl(s)` (`lines 141–180`)에는 `collection`과 `gift` 분기만 있고 `clash` 분기가 없어 `line 160`의 `closeGameIfOpen()`을 타면서 열린 `ClashSheet`를 약 100ms 만에 강제 종료한다.
  2. `TodaySheet` → `오늘의 한판` 버튼으로 열 때는 `SheetsHost.tsx:225` (`if (nextKind === "clash") village.selectPet(null);`)가 `setActive(...)`를 호출하지 않아 `TodaySheet`가 `ClashSheet` 뒤에 그대로 열려 남는다.
- **재현**: `http://127.0.0.1:3611/home?clash=1` 직접 열기(로그인 상태 `demo`) → 시트가 닫히고 빈 마을 화면 노출.
- **증거**: `12-clash-hand.png` (`?clash=1` 닫힘) vs `12b-clash-hand.png` / `38-clash-complete.png` (버튼 클릭 시 정상 동작 확인).

### 3. [P1 · Open → `fe2a`] `renderItemThumbnail`이 도감·선물 키 및 비활성/헤드리스 컨텍스트에서 3D/픽셀 썸네일 미반환
- **소유**: `fe2a` (`apps/web/src/scene/village/itemThumbnailer.ts:380–428`)
- **원인**:
  1. `contracts.ts:159`은 도감·서랍용 64px 픽셀 썸네일을 약속하나, `itemThumbnailer.ts:390`은 상점 `getCatalogItem(itemId)`만 조회하므로 `starwood_pinecone`, `weather_prism` 등 모든 도감/선물 키에 대해 `null`을 반환한다.
  2. `ShopSheet`와 `DecorEditor`에서도 가구·테마 카드가 실제 가구 아이소메트릭 프리뷰가 아닌 단색 둥근 사각형 스와치(`renderFallbackSwatch` 또는 단색 배경)로 렌더링되며, 브라우저 콘솔 프로브 `window.__fe2aThumb?.("bookcase_tall", 64)`도 `null`을 반환했다.
- **재현**: `/home?gift=3`, `/home?collection=1`, `/home?panel=shop&pet=7`, `/home?room=7` 꾸미기 서랍 진입 후 썸네일 확인.
- **증거**: `17-gift-claim.png`, `21-shop-wallet.png`, `22-room-decor.png`, `22b-room-decor-placed.png`, `36-fix-collection-owned.png`.

### 4. [P1 · Open → `fe1c`] `HonestAgendaList` 상태 배지(`완료`, `예정`) 세로 1글자 줄바꿈 및 하단 잘림
- **소유**: `fe1c` (`apps/web/src/components/chat/HonestAgendaList.tsx`, `apps/web/src/components/chat/agentUi.module.css`)
- **원인**: 타임라인 일정 행의 상태 태그(`.agendaStatusTag`)가 좁은 그리드 열 폭에 눌려 `완료` → `완\n료`, `예정` → `예\n정`으로 모든 뷰포트(`390×844` 바텀시트, `820×1180` 사이드시트)에서 1글자씩 세로 줄바꿈되며, 리스트 하단 행 배지가 스크롤 끝에서 일부 잘린다.
- **재현**: `TodaySheet`(`오늘 펫들의 계획`) 열기 (`390×844` 또는 `820×1180`).
- **증거**: `09-tablet-sidesheet-820.png`, `38b-clash-result.png`.

### 5. [P1 · Open → `fe2a` / `fe2c`] 마을 캔버스 말풍선 한글 모음 획 소실/왜곡 (`"장"`→`"징"`, `"딱"`→`"띡"`/`"탁"`)
- **소유**: `fe2a` / `fe2c` (`VillageCanvas` / 말풍선 픽셀 텍스트 렌더링 계층)
- **원인**: DOM UI 텍스트(`별이 · 오늘 하루 어땠어?`)는 선명하나, 마을 캔버스 위 말풍선 텍스트는 소형 픽셀 스케일 래스터화 과정에서 한글 중성 세로 획이 탈락·왜곡되어 `"한 장만 더 읽자"`가 `"한 징만 더 읽자"`로, `"간이 딱 맞아"`가 `"간이 띡 맞아"`로, `"오늘 날씨 딱이야"`가 `"오늘 날씨 탁이야"`로 보인다.
- **재현**: `/home` (`390×844`, `820×1180`, `1440×900`, 낮/밤 모두 동일).
- **증거**: `07-village-390-0800.png`, `08-village-820-0800.png`, `32-night-390.png`, `33-night-820.png`, `34-night-1440.png`.

### 6. [P1 · Open → `be2`] `tests/api/v4-day-scenario.test.ts:321` 전일 시나리오 API 테스트 상시 실패
- **소유**: `be2` (`apps/web/tests/api/v4-day-scenario.test.ts:313–324`, `apps/web/src/lib/gifts.ts:138–143`)
- **원인**: BE-1 활동 엔진이 아침 완료 활동(`08:12 KST` = 전날 `23:12 UTC`)에 대해 `onActivityCompleted`를 호출해 당일 KST 선물 상한(`DAILY_GIFT_CAP = 2`)을 채운 뒤, 테스트 `line 313`이 KST 기준이 아닌 UTC ISO 접두사 `foundAt.startsWith(today)`로 당일 선물 여부를 판정한다. 결과적으로 아침 KST 선물을 못 찾은 것으로 오인하고 `onActivityCompleted`를 재호출해 `hookRes.giftCreated === false`로 실패한다 (`expected false to be true`). `kstDateKey(new Date(g.foundAt)) === today` 비교로 수정 필요.
- **재현**: `PRISMA_USER_CONSENT_FOR_DANGEROUS_AI_ACTION='테스트 DB 초기화해도 돼, 브랜치 정리도 해줘' npx vitest run tests/api/v4-day-scenario.test.ts`.
- **증거**: `step 903` 전체 실행 (`782 passed | 1 failed`) 및 단독 재실행(동일 `line 321` 실패).

### 7. [P2 · Fixed (`fe1a`)] 모든 `BottomSheet` 열릴 때 닫기(`×`) 버튼에 초기 포커스 링 노출
- **소유**: `fe1a` (`apps/web/src/components/shell/BottomSheet.tsx:189`)
- **원인**: 시트 오픈 직후 `requestAnimationFrame`이 `getFocusables()[0]`(항상 `.rs-sheet__close` 버튼)에 `.focus()`를 호출해 터치/마우스 오픈에서도 닫기 버튼 주변에 두꺼운 초록 `:focus-visible` 링이 표시되었다.
- **조치 (`YeByeol/v4-qa`에서 수정 완료)**: `BottomSheet.tsx:189`의 기본 포커스 대상을 `auto ?? sheet`(`tabIndex={-1}`, `role="dialog"`, `.rs-sheet:focus { outline: none }`)로 변경해 `Tab`/`Escape`/ARIA 포커스 트랩은 유지하면서 초기 닫기 버튼 링 플래시를 제거했다.
- **증거**: `18-collection.png`, `23b-why-loaded.png`, `28-saju-today.png` → 수정 후 `36-fix-collection-owned.png`, `37c-saju-compat-result.png`, `40-me-memories-sheet.png`.

### 8. [P2 · Fixed (`fe1a`)] 온보딩 펫 유형 설명(`.rs-type-card__text > span`) 한글 어절 중간 끊김
- **소유**: `fe1a` (`apps/web/src/styles/screens.css:566–570`)
- **원인**: `word-break: keep-all` 누락으로 `"하루 흐\n름을"`, `"끼니와 물\n을"`, `"옷 입기 전\n에"`처럼 한글 단어가 음절 중간에서 줄바꿈되었다.
- **조치 (`YeByeol/v4-qa`에서 수정 완료)**: `.rs-type-card__text > span`에 `word-break: keep-all;` 추가.
- **증거**: `02-onboard-type.png` → 수정 후 `41d-fix-onboard-type.png` (`/adopt` 3종 카드 모두 어절 단위 줄바꿈 확인).

### 9. [P2 · Open → `fe1c`] `GrowthSheet`가 느린 `/evolve` 응답 대기로 XP/유대감 바까지 스켈레톤으로 블로킹 + `390px` 라벨 줄바꿈
- **소유**: `fe1c` (`apps/web/src/components/growth/GrowthSheet.tsx:58–61`, `growthSheet.module.css`)
- **원인**:
  1. `GrowthSheet.tsx:58`이 `Promise.all([fetchPetProgression, getPetEvolution])`로 두 API를 한 번에 묶어 기다린다. 첫 진입 시 `/api/pets/7/evolve` 콜드 컴파일·응답이 ~3.7s(`3.69s` 실측) 걸리는 동안, 이미 응답이 와도 무방한 XP/유대감 카드까지 빈 스켈레톤 박스로 오래 멈춰 있다(`19-growth-sheet.png`, `19b-growth-loaded.png`). 워밍 후에는 정상 렌더링된다(`19c-growth-warm.png`).
  2. `390×844` 폭에서 좌측 라벨 `"유대감 · 익숙해진 사\n이"`와 우측 수치 `"(107 · 다음까지\n13)"`가 각각 끝 글자에서 어색하게 줄바꿈된다.
- **증거**: `19-growth-sheet.png`, `19b-growth-loaded.png`, `19c-growth-warm.png`.

### 10. [P2 · Open → `be2` / `fe1c` / `fe2a` / `fe1a` / `shared`] 기타 Wave 2 다듬기 항목 모음
- **`be2` (`apps/web/src/lib/gifts.ts:62–69`, `prisma/seed.ts:402–426`) & `fe1c` (`ShopSheet.tsx:115`)**: 선물 노트·도감 메모·상점 토스트에 조사 헬퍼(`josa`) 대신 `"별숲 황금 솔방울을(를)"`, `"${item.name}"을(를) 샀어요` 같은 기계적 `"을(를)"` 표기가 남아 있다 (`17-gift-claim.png`, `36-fix-collection-owned.png`).
- **`fe2a` (`rooms.ts` / 방 전환 연출)**: `/home?room=7` 딥링크 콜드 진입 시 방 캔버스가 그려지기 전까지 보라색 전환 오버레이가 `1.8s` 시점까지 화면 전체를 덮고 있다가(`20-room-day-1330.png`) 뒤늦게 방 화면으로 전환된다(`20b-room-day-4s.png`).
- **`fe1a` (`apps/web/src/components/game/GameProvider.tsx:101–121`)**: 초기 마운트 시 `devClock.overridden`이 `false → true`로 갱신되면서 `refreshGame()`(6개 API 묶음)을 2회 연달아 호출한다.
- **`shared/lead` (`apps/web/src/app/layout.tsx:19`)**: `<meta name="description">`이 `"먼저 말을 거는 AI 펫들이 사는 작은 섬 마을. 사주와 식단을 함께 챙겨요."`로 남아 있어 `manifest.ts`와 달리 `날씨`가 빠져 있다.

## 3. 영역별 라우팅 요약

| 담당 (`docs/v4/plan.md`) | 이슈 및 권장 조치 |
|---|---|
| **`fe1a`** | #1(`CollectionSheet` 서로소 `entries` 머지), #7(`BottomSheet` 초기 닫기 버튼 포커스), #8(`PickTypeStep` `word-break: keep-all`) **`YeByeol/v4-qa`에서 수정 완료**. #10(`GameProvider` 초기 `devClock` 중복 fetch)만 후속 선택 개선. |
| **`fe1c`** | #2 `SheetsHost.tsx` `applyUrl`에 `"clash"` 분기 추가 및 `openClash` 시 `TodaySheet` 닫기 처리 (**P0**); #4 `HonestAgendaList` `완\n료`/`예\n정` 세로 줄바꿈 및 하단 클리핑 수정 (**P1**); #9 `GrowthSheet` progression/evolve 병렬 분리 렌더 및 `390px` 2열 래핑 개선; #10 `ShopSheet` `"을(를)"` 조사 치환. |
| **`fe2a` / `fe2c`** | #3 `itemThumbnailer.ts` 도감·선물 키 지원 및 3D 가구/테마 오프스크린 썸네일 누락 수정 (**P1**); #5 마을 말풍선 픽셀 한글 획 탈락(`징`/`띡`/`탁`) 개선 (**P1**); #10 `?room=7` 초기 보라색 전환 막 지연 개선. |
| **`be2`** | #6 `tests/api/v4-day-scenario.test.ts:313` KST 일자 비교(`kstDateKey`) 수정 (**P1**); #10 `lib/gifts.ts` & `seed.ts` `"을(를)"` 조사 치환. |
| **`shared / lead`** | #10 `apps/web/src/app/layout.tsx:19` 메타 description에 `날씨` 반영. |

## 4. 정상 동작 검증 플로우 (Pass)

- **온보딩 & 만 14세 가드 (`390×844` 낮 `08:00` / 밤 `21:30`)**: 신규 사용자 `qa_new_1` 만 14세 미만 차단(`2020`) → 재시작 → 사주(`?welcome=10`)·식단·날씨 3펫 순차 입양 성공, 밤 진입 시 야간 팔레트 반영 확인 (`01`, `01b`, `01c`, `04`, `05`, `06`).
- **마을 3 뷰포트 & HUD 예산**: `390×844` HUD `208px / 844px (24.6%, <= 25%)`, 가로 오버플로 없음, `820×1180` 사이드 레일 및 `394×1148` 사이드시트, `1440×900` 데스크톱 벤토 우측 패널 모두 정상 (`07`, `08`, `09`, `10`, `32`, `33`, `34`).
- **3등불 리추얼 & 온기**: `/api/pets/8/meal/water` + `/api/pets/8/meal` 후 `기운 · 끼니 · 한마디` 3/3 등불 모두 점등(`warmth: 7`, `shields: 1`, `weeklyClaimable: true`) 및 배지 반영 (`11`, `32`).
- **선물 수령 & 상점 & 지갑 정합성**: 구름이 선물(`id: 3`, `별숲 황금 솔방울`) 수령 후 `650P/5네잎 → 690P/6네잎` 즉시 반영(`17`, `21`); 이후 **별숲 한판** 완주 보상으로 `705P/7네잎`, `ShopSheet`에서 `스튜디오 헤드셋(90P)` 구매 후 `615P` 정확 차감 검증 (`38`, `38a`).
- **별숲 한판(버튼 진입)**: Phase 1 기본 패(`12b`) → Phase 2 도감 동료(`38`) → Phase 3 드래프트(`38a`, 오행 2장 상한 비활성화 사유 포함) → Phase 4 관전(`38`) → 보상 적립 확인.
- **방 낮·밤 전환 & 꾸미기**: `13:30 KST` 창밖 파란 낮 하늘(`20b`, `22b`) vs `21:30 KST` 창밖 달·별 밤 하늘(`35`) 및 가구 고스트 배치 UI(`22b`) 확인.
- **대화('왜?' 영수증) · 기록 · 날씨 · 사주(오늘/궁합) · 나 탭**: `'왜?'` 결정 영수증 3일/일주일 줄이기 UI(`23b`, `24b`), `/records` 390/1440 (`25`, `26`), `WeatherSheet` (`27`), `SajuSheet` 오늘 운세 + 궁합 `1998-05-14` 실제 제출(`58 보통 궁합`, `37c`), `/me` 프로필·자율도 3단계·기억 노트(`2개`)·위치(`서울`, `08:30`)·DevClock (`39`, `40`) 전부 콘솔/런타임 에러 없이 통과.

## 5. 주요 스크린샷 인덱스

- 온보딩: `01-onboard-day.png`, `02-onboard-type.png` → `41d-fix-onboard-type.png`, `04-onboard-birthday.png`, `05-onboard-weather-loc.png`, `06-onboard-night.png`
- 마을/리추얼: `07-village-390-0800.png`, `08-village-820-0800.png`, `09-tablet-sidesheet-820.png`, `10-village-1440-0800.png`, `11-ritual-3lamps-lit.png`, `32-night-390.png`, `33-night-820.png`, `34-night-1440.png`
- 게임 루프: `12-clash-hand.png` (`?clash=1` 버그), `12b-clash-hand.png`, `38-clash-complete.png`, `38a-clash-draft.png`, `17-gift-claim.png`, `18-collection.png` → `36-fix-collection-owned.png`
- 성장/방/상점: `19-growth-sheet.png`, `19b-growth-loaded.png`, `19c-growth-warm.png`, `20-room-day-1330.png`, `20b-room-day-4s.png`, `21-shop-wallet.png`, `22-room-decor.png`, `22b-room-decor-placed.png`, `35-room-night-2130.png`
- 대화/기록/날씨/사주/나: `23b-why-loaded.png`, `24b-chat-loaded.png`, `25-records-390.png`, `26-records-1440.png`, `27-weather-sheet.png`, `28-saju-today.png`, `29-saju-compat.png`, `37c-saju-compat-result.png`, `38b-clash-result.png`, `39-me-full-loaded.png`, `40-me-memories-sheet.png`
