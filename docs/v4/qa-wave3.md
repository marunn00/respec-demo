# re:spec v4 Wave 3 재검증 QA 리포트 (`YeByeol/v4-qa3`)

- 기준 브랜치·커밋: `v4` (`4e439ac`) → 작업 브랜치 `YeByeol/v4-qa3`
- QA 환경: Next.js dev (`127.0.0.1:3611`, `DEV_CLOCK=1`), 클린 시드 SQLite DB (`demo`, `jisu`, `minsu`), `agent-browser` (Chromium)
- 검증 뷰포트: 모바일 `390×844` · 태블릿 `820×1180` · 데스크톱 `1440×900`
- 시각대 패스 (KST): `2026-12-06 08:00` (아침) · `13:30` (낮) · `21:30` (밤) · `2026-12-07 09:10` / `12:10` (대설)
- 스크린샷 경로: `/private/tmp/claude-501/-Users-jeon-yebyeol-dev-SNUdev-damagochi/7ef4dc4a-81ca-4223-88d1-017af04fb7d7/scratchpad/v4/qa3/`

## 1. 자동 검증 결과 (최종 수정 후)

| 검증 | 결과 | 세부 내역 |
|---|---|---|
| `npx tsc --noEmit -p .` (`apps/web`) | PASS | 오류 `0`건 (`TSC_OK`) |
| `npx vitest run` (`apps/web`) | PASS | `109` test files passed, `852` tests passed (`0` failed) |
| `npm --prefix apps/desktop test` | PASS | `48` tests passed (`0` failed) |

## 2. 이번 패스에서 수정한 `fe1a` 항목 (`YeByeol/v4-qa3`)

- **[P2 · Fixed · `fe1a`] `apps/web/src/components/game/RitualCard.tsx:53–58,115`**: 남은 `보호막` / `"보호됨"` 명칭을 제품 공식 명칭 **`쉬어가기 이불`** (`이불 {ritual.shields}`, `title="쉬는 날에도 온기를 지켜 주는 쉬어가기 이불"`, `"이불로 쉬었어요"`)로 통일했다. (`12-village-1440-0800.png`, `14-village-night-1440.png`에서 `이불 1` 노출 확인; `apps/web/src/components/game/` 내 `보호막|보호됨` 잔존 `0`건).

## 3. Wave 2 이슈 (#2–#10) 재검증 매트릭스

| Wave 2 # | 요약 | 담당 | 재검증 결과 | 근거 및 스크린샷 |
|---|---|---|---|---|
| **#2** | `/home?clash=1` 즉시 닫힘 + `TodaySheet` 중첩 | `fe1c` | **Fixed** | `01-clash-deeplink.png` (`3.5s` 후 `CLASH_DEEPLINK_SHEETS=1`), `02-clash-from-today.png` (`TODAY_OPEN=false`) |
| **#3** | 선물/도감/상점/꾸미기 64px 픽셀 썸네일 누락 | `fe2a` / `fe1c` | **Partial (선물·도감·마당 Fixed / 상점·방 꾸미기 Open)** | 선물(`03-gift-thumb.png`, `w:80`)·도감(`04-collection-thumbs.png`, `w:44` × 5)·마당(`21-yard-editor-390.png`, `14/14`)은 정상 픽셀 썸네일 표시. 단, `ShopSheet`(`05`, `05b`)·`DecorEditor`(`07`)는 여전히 단색 사각형 폴백 노출 → 아래 Open #1 |
| **#4** | `HonestAgendaList` 상태 배지 세로 줄바꿈·잘림 | `fe1c` | **Fixed** | `08-agenda-390.png`, `09-agenda-820.png` (`예정` `25px`·`완료` `23px`·`지나감` 1줄 가로 정렬, 잘림 없음) |
| **#5** | 마을 말풍선 한글 획 소실 (`징`/`띡`/`탁`) | `fe2c` | **Fixed** | `10-village-390-0800.png`, `11-village-820-0800.png`, `12-village-1440-0800.png`, `14-village-night-1440.png` (`간이 딱 맞아`, `한 장만 더 읽자`, `오늘 날씨 딱이야` 선명) |
| **#6** | `tests/api/v4-day-scenario.test.ts:321` 실패 | `be2` | **Fixed** | 전체 `vitest run` 109/109 파일, 852/852 테스트 통과 |
| **#7** | `BottomSheet` 열림 시 닫기(`×`) 포커스 링 | `fe1a` | **Fixed** | `01`, `03`, `04`, `05`, `16`, `19` 모두 닫기 버튼 초기 포커스 링 없음 |
| **#8** | 온보딩 카드 설명 어절 중간 끊김 | `fe1a` | **Fixed** | `15-adopt-keepall.png` (`/adopt` 3종 카드 모두 어절 단위 줄바꿈) |
| **#9** | `GrowthSheet` `/evolve` 블로킹 및 `390px` 줄바꿈 | `fe1c` | **Fixed** | `16-growth-390.png` (`236 XP / 다음 레벨까지 14 XP`, `Lv.4 / 10` 1줄 정렬) |
| **#10** | `"을(를)"` 조사, `?room=7` 지연, `GameProvider` 중복 fetch, `layout.tsx` 메타 | `be2`/`fe1c`/`fe2a`/`fe1a`/`shared` | **Fixed** | 선물·도감·상점 토스트 조사 정상 (`스튜디오 헤드셋을 샀어요`, `별숲 황금 솔방울을 주워 왔어`), `06a-room-day-2s.png` 2초 내 방 렌더링, `layout.tsx` `사주·식단·날씨`, `GameProvider` 단건 batch 로드 확인 |

## 4. 신규 Wave 3 기능 검증

### A. 주간 회고 (`WeeklyRecapCard` / `WeeklyRecapSheet`)
- `/api/recap/weekly?nickname=demo` HTTP 200 응답 및 `/records` 카드·시트(`17`, `18`, `19`, `19b`) 정상 렌더링 확인.
- `639eff1` 반영분 확인: 오늘 진행 중(`일 6`, 등불 1개)에서도 `현재 온기 7`로 하강 없이 표기되고 `수 2 이불` / `쉬어가기 이불 1일` 명칭이 통일됨.
- **경미 이슈 (Open #3)**: `2026-12-07` 시계에서 `이전 주` 클릭 시(`19c-weekly-recap-prevweek.png`), 본문 배지는 `"지난 주 보관 엽서"`로 바뀌지만 시트 상단 제목은 여전히 `"이번 주 펫들과의 기록"`으로 고정됨 (`fe1c`).

### B. 마당 꾸미기 (`YardEditor` + `HouseDecor`)
- `20-pet-quickview-yard-btn.png` (`마당 꾸미기` 버튼) → `21-yard-editor-390.png` / `22-yard-editor-1440.png` (3×2 마당 타일맵 + 14/14 픽셀 썸네일) 정상 진입.
- 전 단계 실사용 검증(별이 `petId: 7`):
  1. **집 외관 변경 (`skin`)**: `별빛 지붕 외관` → `기본 오두막 외관` 적용 (`23-yard-skin.png`, `skin_default`).
  2. **배치 (`place`)**: `별숲 우체통`을 빈 칸 `(1, 1)`에 배치 (`24c-yard-placed-3of6.png`, `소품 3/6`).
  3. **이동 (`move`)**: `마당 나무 벤치`를 `(1, 1)` → `(2, 1)`로 이동 (`25-yard-moved.png`).
  4. **회전 (`rotate`)**: `마당 나무 벤치` 회전 `0° → 90°` (`25-yard-moved.png`, `24c-yard-placed-3of6.png`).
  5. **빼기 (`remove`)**: `별숲 우체통` 빼기 후 `소품 2/6` 저장 확인 (`26b-yard-removed-reloaded.png`).
  6. **저장 (`save`)**: `"집 외관과 마당을 저장했어요"` 토스트 + `POST/PUT /api/pets/7/house-decor` HTTP 200.
  7. **새로고침 (`reload`)**: `/home` 재진입 후 `GET /api/pets/7/house-decor?nickname=demo` 및 재오픈 화면(`26-yard-after-reload.png`, `26b-yard-removed-reloaded.png`)에서 스킨·이동·회전·삭제 상태 모두 유지됨.
- 참고(UX): `집 외관` 탭과 달리 `마당 소품` 탭은 미보유 상점 소품(`들꽃 아치` 등) 인라인 구매를 제공하지 않고 보유 인벤토리 소품만 표시함 (`YardEditor.tsx` `filterYardInventoryProps`).

### C. 광장 `별숲 한판` 축하 연출 & 펫 간 대화 & 절기 인사 & Mac 데스크톱 펫
- **광장 `별숲 한판` 축하 (`27`, `28`, `29`)**: `/home?clash=1` 완주(`31 : 38`, `+15P / +1 네잎클로버 / +15 XP / +10 유대`) 후 시트를 닫으면 광장 게시판 위에 **별단지 유리병(별 입자)** + **보라색 깃발 페넌트**가 즉시 표시됨(`28-plaza-clash-celebration.png`, `29-plaza-clash-after.png`).
- **펫 간 대화 (`chat_friend` / `dialogueLine`)**: `13:30 KST` `GET /api/pets/7,8/life-state`에서 별이(`"오늘 같이 걸을래?"`) ↔ 콩이(`"좋아, 같이 가자."`) `chat_friend` 확인, 마을 광장에서 하트 이펙트와 말풍선 교차 출력 확인(`23-yard-skin.png`, `25-yard-moved.png`, `29-plaza-clash-after.png`). 단, 두 펫이 근접할 때 위아래 말풍선이 겹치는 경미한 시인성 이슈 존재 (Open #4).
- **절기 인사 (`대설`)**: `2026-12-07T12:10:00+09:00` (`대설` 시작 `11:53 KST` 이후) 확인 시 상단 `대설` 배지(`31b-true-daeseol-1210.png`) 및 `seasonal_term` 능동 메시지 발송 확인. **단, 한국어 받침 오탈자 발견**: `"오늘부터 대설래."` (`이래` 누락 → Open #2).
- **Mac 데스크톱 펫 (`apps/desktop`)**: `npm --prefix apps/desktop run bundle:pixels`(14종) + 라이브 `v4` 서버 스모크에서 `resolveStartupTarget(web)`, `GET /api/pets`(3펫 `genome`/`wearables`/`isOnDesktop`), `life-state`(`slot: rest`), `chat` GET/POST, `POST /api/pets/7/desktop` 토글, SSE `/api/events/stream?client=desktop`(`weather_updated`, `desktop_toggled`, `pet_progressed`, `ritual_updated`) 전부 통과 및 `npm --prefix apps/desktop test` `48/48` 통과.

## 5. 잔존 오픈 이슈 및 소유권 라우팅 (심각도순)

| # | 심각도 | 소유 | 위치 | 현상 및 원인 | 증거 스크린샷 |
|---|---|---|---|---|---|
| **1** | **P1** | **`fe1c`** (보완: `fe2c`) | `apps/web/src/components/room/ShopSheet.tsx:78,85`, `apps/web/src/components/room/DecorEditor.tsx:300,320` | `itemThumbnailer` 자체(`window.__fe2aThumb`)는 가구·테마·의상 PNG(`4.5KB~22KB`)를 정상 생성하지만, `ShopSheet`와 `DecorEditor`가 클래스 메서드 `village.api?.renderItemThumbnail`을 변수에 분리(`const fn = ...`)해 **unbound `this`**로 호출한다. `VillageApi.renderItemThumbnail` 내부 `this.disposed` 참조 시 `TypeError`가 발생해 `catch`에 삼켜지고, 상점·방 꾸미기 서랍 전부(`SHOP_TAB2_IMGS=0`, `DECOR_IMGS=0`) 단색 사각형 폴백으로 렌더링됨 (`YardEditor`는 `api.renderItemThumbnail(...)`으로 바인딩 호출해 14/14 정상). `ShopSheet`/`DecorEditor`에서 바인딩 호출(`village.api.renderItemThumbnail(id, 64)`) + `DecorEditor`의 `null` 영구 캐시 금지 필요 (또는 `VillageApi` 메서드 바인딩) | `05-shop-thumbs.png`, `05b-shop-furniture-thumbs.png`, `07-room-decor-thumbs.png` |
| **2** | **P1** | **`be1`** | `apps/web/src/lib/life/rules.ts:369` | `case "seasonal_term": return \`오늘부터 ${trigger.detail}래...\`;` 에서 받침 판별이 없어 `"대설"`일 때 `"오늘부터 대설래."`로 잘못 생성됨 (`josa(trigger.detail, "이/가")` 또는 받침 시 `이래` 처리 필요) | `31b-true-daeseol-1210.png`, `24c-yard-placed-3of6.png` |
| **3** | **P2** | **`fe1c`** (in-flight) | `apps/web/src/components/records/WeeklyRecapSheet.tsx:131` | `이전 주` 버튼으로 과거 엽서 조회 시 본문 배지는 `"지난 주 보관 엽서"`로 바뀌지만 시트 헤더 제목은 `"이번 주 펫들과의 기록"`으로 고정됨 (coordinator 언급 `recap naming` in-flight 항목) | `19c-weekly-recap-prevweek.png` |
| **4** | **P2** | **`fe2c`** | `apps/web/src/scene/village/activities.ts` (`clampBubblesToViewport`) | 광장에서 `chat_friend` 두 펫이 가까이 마주볼 때 위아래 말풍선(`아무 생각 안 하기` / `같이 있으니 좋다`)이 수직으로 일부 겹쳐 위 말풍선 하단이 가려짐 | `25-yard-moved.png`, `29-plaza-clash-after.png` |
| **5** | **P2** | **`fe2a` / `fe1c`** | `fe2a` (name-tag fonts in-flight) / `apps/web/src/components/yard/YardEditor.tsx` | (a) coordinator 언급 in-flight 항목: name-tag 폰트 (`fe2a`) 및 raw-accuracy 분석 (`be1`). (b) `YardEditor` `마당 소품` 탭에서 미보유 마당 소품(`들꽃 아치` 등) 인라인 구매 진입점이 없어 `ShopSheet`로 별도 이동해야 함 | `21-yard-editor-390.png` |

## 6. 주요 스크린샷 인덱스 (`.../scratchpad/v4/qa3/`)

- `#2–#10` 재검증: `01-clash-deeplink.png`, `02-clash-from-today.png`, `03-gift-thumb.png`, `04-collection-thumbs.png`, `05-shop-thumbs.png`, `05b-shop-furniture-thumbs.png`, `06a-room-day-2s.png`, `06b-room-day-4s.png`, `07-room-decor-thumbs.png`, `08-agenda-390.png`, `09-agenda-820.png`, `10-village-390-0800.png`, `11-village-820-0800.png`, `12-village-1440-0800.png`, `13-village-night-390.png`, `14-village-night-1440.png`, `15-adopt-keepall.png`, `16-growth-390.png`
- 주간 회고: `17-records-recap-card-390.png`, `18-records-recap-1440.png`, `19-weekly-recap-sheet.png`, `19b-weekly-recap-1440.png`, `19c-weekly-recap-prevweek.png`
- 마당 꾸미기(7단계): `20-pet-quickview-yard-btn.png`, `21-yard-editor-390.png`, `22-yard-editor-1440.png`, `23-yard-skin.png`, `24-yard-placed.png`, `24c-yard-placed-3of6.png`, `25-yard-moved.png`, `26-yard-after-reload.png`, `26b-yard-removed-reloaded.png`
- 광장 한판·대화·절기: `27-clash-result.png`, `28-plaza-clash-celebration.png`, `29-plaza-clash-after.png`, `31-seasonal-daeseol.png`, `31b-true-daeseol-1210.png`
