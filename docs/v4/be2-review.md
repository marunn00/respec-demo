# re:spec v4 — BE-2 (게임 시스템 · 데이터 · 신뢰성) 현황 진단 및 제안

작성: BE-2 · 검증 기준: `YeByeol/v4-be2` 워크트리 격리 DB(`be2-dev.db`), `vitest` 66개 파일 655개 테스트 통과(38.38s), `:3604` `next dev (DEV_CLOCK=1)` 실측.

---

## 1. 현황 진단

### 잘 동작하는 기반
- **핵심 원장 및 트랜잭션 안전성**: `completeTaskWithProof`(`apps/web/src/lib/tasks.ts:299-450`)는 `PointLog.taskId @unique` 제약과 `runSqliteTx` 재시도로 중복 완료 지급을 막는다. `buyCatalogItem`(`apps/web/src/lib/inventory.ts:138-226`)은 `points >= price` 조건부 `updateMany`와 `PointLog` 기록으로 잔액 음수를 방지한다.
- **2-A 하이브리드 인벤토리·방 배치**: `mutatePetRoom`(`inventory.ts:787-906`)의 `batch` 액션은 단일 트랜잭션에서 룸 상태를 매 연산 재조회해 소유 수량(`ownedQty - usedQty`)과 `8×8` 타일 점유를 원자적으로 검증한다.
- **날씨 서비스 캐시·프라이버시**: `weather/service.ts:17-95`는 좌표를 `0.1°` 셀로 반올림해 `WeatherCache`에 30분 공유 캐시하고, `inflight` 맵으로 동시 요청을 1회로 합치며, 장애 시 `stale: true` 폴백을 반환한다. `openMeteo.ts:131-136`은 대기질 API 실패 시에도 예보를 살린다.
- **사주·식단 계산기 및 테스트 볼륨**: `@fullstackfamily/manseryeok` 기반 명리 엔진(`lib/saju/*`)과 식단 안전선(`lib/meal/targets.ts`, `lib/safety.ts`)이 결정론적으로 동작한다.

### 문제점 및 결함 (영향도 순)

#### [P0-1] 닉네임 단일 인증의 계정 덮어쓰기·스푸핑·무단 시계 조작
- **근거**: `enterUser`(`apps/web/src/lib/users.ts:276-338`)는 비밀번호·토큰 없이 닉네임만으로 기존 계정에 접근하며, 요청 본문에 `birthDate`·`birthHour`·`gender`가 있으면 기존 사용자 정보도 즉시 덮어쓴다(`L314-335`). `birthYear`와 `birthDate` 연도 일치 검사도 없다.
- **실측(`:3604`)**: `be2probe` 생성(`birthDate: "2000-05-05"`) 후 `POST /api/users/enter`에 `{"nickname":"be2probe","birthDate":"1995-01-01","gender":"male"}` 전송 시 **HTTP 200으로 생일·성별이 덮어써짐**. `POST /api/friends/be2probe/guestbook`(`friends.ts:197-245`)는 `authorNickname: "admin_spoof"`(미가입 닉네임)로도 **201 성공**.
- **위험**: 14세 이상 서비스에서 타인의 사주 명식·식단·체중 기록 열람 및 변조가 가능하고, `DEV_CLOCK=1` 환경에서는 비인증 요청으로 서버 전역 시계(`api/dev/clock/route.ts:26`)를 바꿀 수 있다.

#### [P0-2] 상태·기분·에너지 모델 3중 파편화 및 만료된 활동 노출
- **근거**: `Pet.mood`(문자열 `"calm"|"happy"|"serene"`, `tasks.ts:439`, `life.ts:576`), `PetLifeState.mood/energy`(`life/engine.ts:83`), `PetActivity.hunger/energy/fun/social`(`life/activity/engine.ts:92-100`)이 서로 동기화되지 않는다. `PetLifeState.energy`는 `energyFor(slot, mood)`(`routine.ts:85-95`)로만 계산돼 `PetActivity.energy`를 무시한다. 또한 `getActivityView`는 `endsAt`이 지났어도 만료 검사를 하지 않고 그대로 반환한다.
- **실측(`:3604`)**: `GET /api/pets/7/life-state?nickname=demo` 응답에서 동일 펫(`별이`)의 **`state.energy`는 `81`, `state.needs.energy`는 `52`** 로 모순되며, 현재 시각 11:23 KST에 `activity.endsAt`이 3시간 전(`08:14 KST`)인 `"책 읽는 중"`이 그대로 반환됨.
- **추가 결함**: `life/engine.ts:326-329`는 `agenda` 항목이 90분 이상 지나면 실제 실행 여부와 무관하게 `done: true`로 덮어쓴다. `:3604` 실측에서 `별이`는 아침 사주 메시지를 한 번도 안 보냈는데(`inbox` `lastMessage: null`), `08:00 오늘의 기운 전하기`가 `done: true`로 응답됨.

#### [P0-3] 펫 생성·삭제를 통한 무료 가구·테마 무한 복제 및 원장 불일치
- **근거**: `createPet`(`pets.ts:441-456`)은 스타터 가구(`tea_table`, `water_station` 등)를 `inventoryItem.quantity += 1`로 지급하지만, `deleteUserPet`(`pets.ts:479-524`)은 `PetRoom`/`PlacedFurniture`만 cascade 삭제하고 `InventoryItem`을 회수하지 않는다.
- **실측(`:3604`)**: `be2probe`로 `weather` 펫 생성 직후 `DELETE /api/pets/10` 호출 시 `camp_chair`·`globe_antique`·`plant_monstera`·`rug_woven`·`theme_rooftop`(합계 415P 상당)이 `availableQty: 1`로 그대로 잔존. 반복 시 무한 포인트·가구 획득 가능.

#### [P1-1] 성장·진화·스트릭·보상 루프가 v2 `Task`에만 묶여 있음
- **근거**:
  1. **레벨·시드 불일치**: `computeLevelFromXp`(`pets.ts:38-40`)는 `Math.floor(xp/50)+1`이지만, `seedLivingDemo`(`seed.ts:97-119`)의 `별이`는 `xp: 320, level: 5`(공식상 Lv.7), `콩이`는 `xp: 40, level: 2`(공식상 Lv.1)이며 `별이`는 `formStage: 2`인데 `EvolutionLog`가 `[]`이다(`GET /api/pets/7/evolve` 확인).
  2. **진화 가중치 편향**: `applyPetEvolution`(`evolution.ts:388-446`)은 `Task(status="done")`만 읽어 `nightCompletions`·`proofCount`를 계산한다. 식단(`MealLog`·`WaterLog`), 사주(`LifeReading`), 날씨, 펫 생활(`PetDiaryEntry`)은 진화 가중치에 전혀 반영되지 않는다.
  3. **날씨 펫 루프 부재**: `weather` 펫(`구름이`)은 XP·포인트·스트릭을 얻는 행동 엔드포인트가 전혀 없다.
  4. **무관용 스트릭**: `tasks.ts:394-413`의 `streak`은 `Task` 완료 시에만 증가하고, 하루만 빠져도 즉시 `1`로 초기화된다.

#### [P1-2] 타임존 혼용(OS 로컬 vs KST)과 `@updatedAt` 시계 불일치
- **근거**: `tasks.ts:368-383`, `users.ts:397-407`, `life.ts:107-129`, `evolution.ts:413`은 `new Date(now.getFullYear(), ...)` / `getHours()`를 써서 OS 로컬 타임존에 의존한다(UTC 서버 배포 시 사주 2회 보상 상한·스트릭·오늘 요약이 KST 09:00에 리셋됨). 반면 `life/clock.ts`와 `meal/service.ts`는 `+09:00` KST를 쓴다.
- 또한 `db.ts:12-44`는 `createdAt`만 `clockNow()`로 패치하고 Prisma `@updatedAt`은 DB/JS wall clock을 쓰므로, `life/engine.ts:134`의 `at.getTime() - row.updatedAt.getTime() < REPLAN_MIN_GAP_MS`가 `DEV_CLOCK` 점프 시 엇갈린다.

#### [P1-3] SQLite 동시성 설정 미비 및 SSE 재전송 부재
- **근거**: `sqlite3 apps/web/be2-dev.db` 조회 결과 `journal_mode = delete`, `busy_timeout = 0`, `foreign_keys = 0`이다. 60초 ticker와 다중 유저 API가 겹칠 때 읽기/쓰기 락이 발생해 `db.ts:76-96`의 수동 backoff 루프에 전적으로 의존한다.
- `events.ts:9-48`과 `api/events/stream/route.ts`는 프로세스 내 `Map`만 사용하며 `Last-Event-ID` 버퍼/재전송이 없어 모바일 PWA 백그라운드 복귀·재연결 시 놓친 `proactive_message`·`meal_logged` 이벤트를 복구하지 못한다.

#### [P1-4] 입력 검증 틈새 및 테스트 커버리지 공백
- **실측(`:3604`)**: `POST /api/pets/8/meal/recognize`(`meal/recognize/route.ts:36`)는 `request.formData()`에 `try/catch`가 없어 잘못된 multipart 요청 시 **HTTP 500 `internal_error`** 발생(`tasks/[id]/complete/route.ts:36`과 불일치).
- **기타**: `GET /api/users/me`(`app/api/users/me/route.ts:8-11`)가 동일 유저를 2회 DB 조회한다. `DELETE /api/pets/[id]/meal/logs/[logId]`(`meal/logs/[logId]/route.ts`)는 API 테스트 import가 `0`건이며, 상점 동시 구매·가구 배치 경합·인증 우회 보안 테스트가 없다. `CATALOG_ITEMS`(`catalog.ts`) 39종에는 `meal`·`weather` 전용 카테고리/아이템과 싱크가 부족하다.

---

## 2. 레퍼런스 연구 → re:spec 고유 변주

| 레퍼런스 | 핵심 메커니즘 & 작동 원리 | re:spec v4 고유 번역 (오리지널 트위스트) |
|---|---|---|
| **Animal Crossing** (동물의 숲) | 실시간 시계 동기화 + 박물관/도감(“발견→기증→전시”의 시각적 축적) + 계절·명절 캘린더가 장기 복귀 앵커 역할 | **「별숲 도감 & 계절 관측실」**: 한국 **24절기**(`@fullstackfamily/manseryeok` `getSolarTermsByYear` 내장 활용)와 명절에 맞춘 절기 한정 물고기·별자리·제철 식재료·오행 부적 수집. 단순 카운터가 아니라 마을/방 전시와 펫 일기(“콩이가 입동 배추를 수확했어”)로 연결 |
| **Challengers!** (2022 보드게임) | 전투 중 조작 0(오토배틀러)으로 피로도 제거 + 라운드 간 **덱 빌딩·불필요 카드 정리(culling)** + **벤치 6종 제한**이라는 역설적 긴장감 | **「별숲 한판 (가칭)」**: 유저가 모은 **사주 기운 카드·제철 음식 카드·날씨 부적 카드**로 6장 이하 미니 덱을 짜면 서버가 비동기로 자동 승부(오행 상생·상극 + 날씨 시너지 보너스). P2W·과금 없이 일상 기록이 곧 카드 수급처이며, 벤치 제한 대신 **「오행 슬롯 과부하(같은 오행 3장 제한)」** 로 덱 압축의 재미 구현 |
| **Finch & Duolingo** | 엄격한 일일 스트릭은 실패 순간 "어차피 망했다(What-the-Hell Effect)" 이탈을 유발. **Streak Freeze**와 **무죄책감 복귀**(낮은 최소 기준 + 위로)가 장기 LTV를 방어 | **「따뜻한 온기(Warmth) & 유예의 부적」**: 스트릭을 0으로 꺾는 대신 주간 1~2회 자동/포인트 방어되는 **「쉬어가기 이불」** 도입. 사주 1회 보기·물 1잔·날씨 확인 중 하나만 해도 “오늘의 숨결” 인정, 3일 쉬어도 “다시 와서 반가워”로 2일 내 복귀 보너스 |
| **Neko Atsume & Pokémon Sleep** | 저마찰 비동기 보상(“앱을 닫아도 마당/수면이 굴러가고 아침에 결과 확인”) + 아이템 배치와 희귀 등장 시너지 | **「별숲 마당·방 방문 보상」**: 펫의 자율 활동(`garden`, `fish`, `stargaze`)과 방 가구 조합에 따라 아침에 작은 기억 조각·수집품·포인트 줍기를 발견. 식단·기상 루틴과 맞물려 “아침에 앱을 여는 설렘” 제공 |

---

## 3. 시스템 · 스키마 · API 제안

### [제안 1 · P0] 통합 성장·유대감(Bond)·진화 엔진 (`Progression v4`)
- **사용자 경험**: 사주 보기, 식단·물 기록, 날씨 외출 체크, 펫과의 대화·자율 활동이 **하나의 펫 성장 루프**로 합쳐진다. 레벨과 별개로 **유대감(Bond, Lv.1~10)** 이 올라 말투·속마음 해금과 진화 형태(Form I→II→III)가 자연스럽게 열린다. 진화할 때는 “최근 네가 밤에 자주 기록해서 별빛 형질이 붙었어”처럼 행동 근거가 뱃지로 남는다.
- **왜 재미있고 유용한가**: 현재 `weather` 펫은 성장이 불가능하고 `meal` 펫은 숨겨진 `Task` 3개에만 묶여 있다. 모든 펫 카테고리가 일상 행동에 반응해야 3마리 마을 시너지가 산다.
- **구현 스케치**:
  - `Pet` 모델에 `bondXp Int @default(0)`, `bondLevel Int @default(1)`, `lastActiveDate String @default("")`, `streakShields Int @default(1)`, `graceUsedWeek String @default("")` 추가. `Pet.mood` 문자열 제거하고 `PetLifeState`로 일원화(단기 기분 `mood` + 4욕구 `needs` 동기화).
  - 통합 보상 함수 `grantPetProgress(tx, { petId, source: "saju"|"meal"|"water"|"weather"|"chat"|"task", xp, bondXp, points, idempotencyKey })` 신설(`PointLog`에 `petId Int?`, `source String`, `idempotencyKey String? @unique` 추가).
  - `evolution.ts`의 `computeBehaviorWeights`가 `Task`뿐 아니라 `MealLog`(아침/야식 비율), `LifeReading`(사주/궁합 비율), `PetDiaryEntry`(야외/실내 활동 비율)까지 집계하고 KST 시간(`kstTime`)을 사용하도록 개선.
  - **API**: `POST /api/pets/[id]/weather-checkin` (오늘 날씨 확인/우산 챙기기 응답 → 일 1회 보상 + XP/Bond), `GET /api/pets/[id]/progression` (레벨·유대감·진화 조건 요약).
- **공수 / 우선순위**: **M / P0**

### [제안 2 · P0] 관용 있는 루틴·스트릭 & 데일리/위클리 리추얼
- **사용자 경험**: 매일 **「오늘의 작은 리추얼 3개」**(예: 아침 기운 또는 날씨 보기, 한 끼/물 기록, 펫에게 한마디)가 열리고, 하루 중 하나만 채워도 **연속 온기(Streak)** 가 유지된다. 바쁜 날 빠지면 보유한 `streakShields`(“쉬어가기 이불”, 주 1회 자동 충전·최대 2개)가 소모되어 스트릭이 깨지지 않고 “푹 쉬었구나, 오늘부터 다시 이어가자” 메시지가 뜬다. 주간 5일 이상 참여 시 주간 리추얼 상자(포인트+희귀 도감 조각)를 연다.
- **왜 재미있고 유용한가**: 14세 이상 웰니스·생활 앱에서 처벌형 스트릭은 이탈의 주원인이다. 반대로 무제한 면제는 성취감이 없으므로 **주간 자동 방어권 1~2회 + 복귀 보너스**가 최적의 균형이다.
- **구현 스케치**:
  - 신규 모델 `DailyRitualProgress { id, userId, date String (KST), sajuChecked Boolean, mealChecked Boolean, weatherChecked Boolean, chatChecked Boolean, claimedWeekly Boolean, @@unique([userId, date]) }`.
  - 모든 스트릭·일일 상한 날짜 계산을 `kstDateKey(clockNow())`로 통일(`tasks.ts`, `life.ts`, `users.ts` 로컬 TZ 제거).
  - **API**: `GET /api/rituals/today?nickname=` (오늘·이번 주 현황 + 방어권 잔여), `POST /api/rituals/weekly-claim` (주 5일 달성 보상 수령, 멱등성 보장).
- **공수 / 우선순위**: **M / P0**

### [제안 3 · P0] 비과금(No-P2W) 이중 순환 경제 & 인벤토리 무결성
- **사용자 경험**: 현금 결제나 확률형 과금 없이, 오직 **실생활 행동**으로만 재화를 얻는다. 기본 화폐 **별조각(기존 `points`)** 외에, 펫이 마을 활동·리추얼·절기 이벤트에서 모아 오는 **네잎토큰(가칭 `clover`, 희귀 꾸미기·도감·카드 팩 전용)** 을 추가한다. 펫을 분양 보내더라도(`deleteUserPet`) 기본 스타터 아이템은 펫 귀속으로 처리해 편법 복제를 차단한다.
- **왜 재미있고 유용한가**: 현재 `points`는 39개 상점 아이템을 다 사고 나면 쓸 곳이 없다. 가구·의상·방 확장·마당 소품(`CatalogItem` `meal`/`weather` 테마 포함) + 주간 로테이션 상점(“오늘의 반짝 가판대”)을 두면 매일 들어올 경제적 이유가 생긴다.
- **구현 스케치**:
  - `User`에 `clovers Int @default(0)` 추가. `PointLog`에 `currency String @default("points")`, `source String`, `petId Int?`, `idempotencyKey String? @unique`.
  - `InventoryItem`에 `starterOwned Int @default(0)` 또는 `createPet` 시 스타터 가구를 유저 공용 인벤토리에 합산하지 않고 **해당 펫 방 귀속 기본 가구(`isStarter Boolean`)** 로 구분해 `deleteUserPet` 시 복제 불가능하게 수정.
  - `CATALOG_ITEMS` 확장: `meal` 테마(`theme_kitchen`), `weather` 테마(`theme_greenhouse`), 마당 야외 가구(`yard_prop` 타입 추가 → `contracts.ts:127` `yard`와 연결).
  - **API**: `GET /api/shop?nickname=`에 `dailyDeals`(KST 날짜 시드 기반 3종 할인/한정 순환 품목) 추가, `POST /api/shop/buy`에 `currency` 지원 + 멱등키 옵션.
- **공수 / 우선순위**: **M / P0**

### [제안 4 · P1] 인증·입력 검증·SQLite·SSE 신뢰성 하드닝
- **사용자 경험**: 닉네임을 입력해 들어온 기기에는 **로컬 세션 토큰**이 자동 발급되어 타인이 내 닉네임만으로 생일·식단을 덮어쓸 수 없다. 새 기기에서 이어하기 할 때는 온보딩에서 설정한 **간편 4자리 PIN** 또는 복구 코드로 안전하게 전환한다. 앱을 잠시 백그라운드에 두었다 켜도 놓친 펫 알림이 즉시 동기화된다.
- **왜 재미있고 유용한가**: 보안과 데이터 무결성은 상용 서비스의 전제다. 또한 `WAL` 모드와 SSE 리플레이는 모바일 PWA 체감 속도와 직결된다.
- **구현 스케치**:
  - **인증/보안**: `User`에 `pinHash String?`, `sessionSecret String` 추가. `enterUser` 시 최초 생성이면 `HttpOnly` 서명 쿠키(`respec_session`) 또는 `Authorization: Bearer` 토큰 발급. 기존 닉네임 재진입은 토큰/PIN 일치 시에만 프로필 수정 허용(하위 호환을 위해 `pinHash == null`인 기존 데모 계정은 읽기 전용 전환 전 PIN 설정 유도 가능). `guestbook`은 세션 유저의 `nickname`을 서버에서 강제 주입(`authorNickname` 바디 신뢰 금지).
  - **입력 검증 & 버그 수정**: `meal/recognize/route.ts` `formData()` `try/catch` 추가; `users.ts` `birthDate` 연도 vs `birthYear` 정합성 검증; `life/activity/engine.ts` `getActivityView`에서 `endsAt <= at`이면 경량 활동 롤오버 또는 만료 플래그 처리; `life/engine.ts` `agenda` 90분 초과 시 `done: true` 대신 `missed: true` 분리; `db.ts`에 `updatedAt`도 `clockNow()` 훅 적용.
  - **SQLite & SSE**: `db.ts` 초기화 시 `PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON;` 실행. `events.ts`에 유저별 최근 50건 링 버퍼(`eventId` 증가 시퀀스)를 두어 `/api/events/stream?since=<lastId>` 재연결 시 유실 이벤트를 즉시 재전송.
  - **날씨 백오프**: `weather/service.ts`에 셀 단위 `backoffUntil`을 두어 Open-Meteo 장애 시 매 요청 5초 타임아웃 대기를 방지.
- **공수 / 우선순위**: **L / P0** (인증 분리 적용 시 S+M)

### [제안 5 · P1] 「별숲 도감」 & 24절기·한국 명절 시즌 이벤트 시스템
- **사용자 경험**: 사주 펫이 **24절기(입춘·춘분·하지·추분·동지 등)** 와 설날·추석·정월대보름마다 “오늘은 소한이야, 따뜻한 국물이 잘 어울려” 같은 계절 인사 + **절기 한정 도감 카드/아이템**을 건넨다. 펫이 마을에서 낚시(`fish`), 텃밭(`garden`), 별보기(`stargaze`)를 끝낼 때마다 확률적으로 **별숲 도감(생물·별자리·절기·사주 60갑자 카드)** 이 한 칸씩 채워진다.
- **왜 재미있고 유용한가**: 동물의 숲 박물관처럼 “시간이 흐르면서 빈 칸이 채워지는 시각적 자산”은 유저가 앱을 지우지 못하게 만든다. 특히 `manseryeok`의 정확한 절입 시각이 이미 서버에 있어 한국적 맥락과 완벽하게 맞는다.
- **구현 스케치**:
  - 신규 모델 `CollectionEntry { id, userId, kind ("creature"|"constellation"|"saju_card"|"seasonal"), itemKey, rarity, discoveredAt, count Int, metaJson String?, @@unique([userId, kind, itemKey]) }`.
  - `lib/calendar/solarTerms.ts`: `getSolarTermsByYear` 래핑 + 음력 명절(설날/정월대보름/단오/추석) 매핑 → 현재 활성 시즌/절기 DTO 반환 + 펫 일기/마을 날씨·계절 버프 연결.
  - `life/activity/engine.ts` 활동 완료 시 `CollectionEntry` 드롭(유저당 일 상한 적용, 중복 획득 시 `clover` +1).
  - **API**: `GET /api/collections?nickname=`, `GET /api/season/now` (현재 절기·다음 절기 D-day·시즌 보너스).
- **공수 / 우선순위**: **M / P1**

### [제안 6 · P2] Challengers! 스타일 비동기 카드 라운드 「별숲 한판」 평가 및 설계
- **기획 평가**:
  - **적합성**: 펫을 1:1 싸움(폭력적 PvP)으로 붙이는 것은 코지 톤에 어긋난다. 대신 *Challengers!* 의 핵심 재미인 **“수집한 카드로 작은 덱 짜기 → 관전형 자동 대결 → 시너지 터지는 손맛”** 만 차용해 **「오늘의 기운 한판 (별숲 카드 라운드)」** 으로 번역하면 re:spec 정체성에 완벽히 부합한다.
  - **핵심 메커니즘**: 유저는 도감·사주·식단·날씨에서 모은 카드(예: `갑목 정령`, `김치찌개 에너지`, `소나기 우산`, `천을귀인`) 중 **6장**으로 덱을 짠다. **오행 슬롯 제약**(같은 오행 최대 2장, 벤치 초과 시 라운드 종료)이 덱을 압축하게 만든다. 친구 또는 오늘의 NPC 도전자(그날 일진 기반 덱)를 골라 버튼을 누르면 서버가 0.1초 만에 시드 기반 자동 라운드 로그를 생성해 클라이언트가 애니메이션으로 관전한다. 승패와 무관하게 참여 보상(`clover`), 3연승 시 기념 트로피 지급(무한 파밍 방지를 위해 일 3회 보상 상한).
- **구현 스케치**:
  - 신규 모델 `CardDeck { id, userId, name, cardKeysJson, updatedAt }`, `CardMatch { id, userId, opponentType ("day"|"friend"), seed, result ("win"|"draw"|"loss"), roundsJson, createdAt }`.
  - 순수 결정론적 오토배틀 엔진 `lib/cards/engine.ts` (상생 +2, 상극 -1, 날씨 일치 보너스, 벤치 4슬롯 초과 시 패배).
  - **API**: `GET /api/cards/deck?nickname=`, `PUT /api/cards/deck`, `POST /api/cards/play` (일 3회 보상 상한, 로그 반환).
- **공수 / 우선순위**: **L / P2** (핵심 생활·성장·도감 루프 안정화 후 도입)

---

## 4. 다른 팀에게 (인터페이스 & 계약 제안)

### FE-1 (UX/UI · 디자인 시스템 · HUD)
- **제안 계약**:
  - `PetLifeStateDto`(`contracts.ts:13-31`) 정리: `energy`를 단일 소스(`needs.energy`와 일치)로 통일할지, `routineEnergy`와 `needs.energy`를 분리 표기할지 합의 필요. `agenda[].done` 외에 `missed?: boolean` 필드를 추가해 “건너뜀”과 “완료”를 UI에서 구분 표시하도록 제안한다.
  - 신규 API 소비: `GET /api/rituals/today`, `GET /api/collections`, `GET /api/season/now`, `GET /api/pets/[id]/progression`.
  - 인증 전환 대비: `apiClient.ts`가 `credentials: "include"`(또는 발급된 세션 헤더)를 전달하고, 401/403(`pin_required`) 시 간편 PIN 모달을 띄우는 흐름을 요청한다.

### FE-2 (마을/방 픽셀 렌더링 · 게임 필)
- **제안 계약**:
  - `setHouseDecor`(`contracts.ts:125-128`)의 `yard` 배치가 아직 백엔드 모델이 없다. `PetRoom`에 `yardJson` 또는 `PlacedFurniture.zone ("room"|"yard")` 확장이 필요하므로 야외 타일 좌표 규격(`x, z, rotation` 범위)을 알려주면 서버 검증을 맞추겠다.
  - `GET /api/season/now`의 `solarTermKey`·`season`(`spring|summer|autumn|winter`)·`isHoliday`를 내려줄 테니, 마을 배경(벚꽃·반딧불·단풍·눈)과 절기 오브제 렌더링에 연결하자.
  - 도감 드롭/레벨업/유대감 상승 SSE 이벤트(`collection_unlocked`, `pet_progressed`)를 받으면 `playReaction(petId, "levelup" | "happy")` 및 수집 토스트를 재생해 달라.

### BE-1 (자율 에이전트 아키텍처)
- **제안 계약**:
  - `lib/life/agent/observe.ts`에 `season` (오늘 절기/명절), `ritualStatus` (오늘 미완료 리추얼 1순위), `bondLevel`을 컨텍스트로 제공하겠다. 반대로 BE-1의 에이전트가 **절기 인사**·**스트릭 격려(무죄책감)** 를 발화할 수 있도록 `RuleId`에 `"seasonal_term"`, `"ritual_gentle_nudge"` 추가를 협의하자.
  - `db.ts`에서 `updatedAt`까지 `clockNow()`를 동기화하고 `life/engine.ts`의 90분 자동 `done` 마킹을 제거해 에이전트 계획(`PetAgenda`) 신뢰도를 함께 높이자.
  - 날씨 펫(`weather`)의 행동 도구(`check_weather_prep` 등)로 유저가 응답했을 때 `grantPetProgress`를 호출하는 훅 연결을 제안한다.

---

## 5. 다음 단계 구현 계획 (파일 소유권 기준 병렬 태스크)

충돌을 막기 위해 BE-2 영역을 **트랙 A(스키마·인프라·보안)**, **트랙 B(성장·리추얼·경제)**, **트랙 C(도감·절기·카드·테스트)** 로 분리해 병렬 실행한다.

1. **[Track A-1 · P0] SQLite WAL · KST 시계 일원화 · SSE 리플레이** (공수 S)
   - 소유 파일: `apps/web/src/lib/db.ts`, `apps/web/src/lib/events.ts`, `apps/web/src/app/api/events/stream/route.ts`, `apps/web/src/lib/weather/service.ts`
   - 작업: `PRAGMA journal_mode=WAL; busy_timeout=5000;` 적용, `updatedAt` dev-clock 훅, SSE `since` 링버퍼 재전송, 날씨 장애 백오프.
2. **[Track A-2 · P0] 닉네임 인증 하드닝 & 입력 검증 보완** (공수 M)
   - 소유 파일: `apps/web/src/lib/users.ts`, `apps/web/src/lib/friends.ts`, `apps/web/src/app/api/users/**`, `apps/web/src/app/api/friends/**`, `apps/web/src/app/api/pets/[id]/meal/recognize/route.ts`
   - 작업: 세션 쿠키/토큰 + 선택 PIN 검증, `enterUser` 기존 유저 프로필 보호, `guestbook` 작성자 위조 차단, `meal/recognize` multipart `try/catch`, `GET /api/users/me` 중복 쿼리 제거.
3. **[Track B-1 · P0] Prisma 스키마 확장 & 통합 성장·유대감·진화 v4** (공수 M)
   - 소유 파일: `apps/web/prisma/schema.prisma`, `apps/web/prisma/seed.ts`, `apps/web/src/lib/progression.ts`(신규), `apps/web/src/lib/evolution.ts`, `apps/web/src/lib/tasks.ts`, `apps/web/src/lib/life.ts`, `apps/web/src/app/api/pets/[id]/weather-checkin/route.ts`(신규)
   - 작업: `Pet` 유대감·이불 보호권 필드, `PointLog` 구조화, `seedLivingDemo` 레벨·진화 로그 정합성 수정, 모든 `getLocalDayBounds` KST 전환, `evolution.ts` 식단·사주·일기 가중치 통합.
4. **[Track B-2 · P0] 관용 스트릭·데일리 리추얼·이중 경제 & 스타터 복제 차단** (공수 M)
   - 소유 파일: `apps/web/src/lib/rituals.ts`(신규), `apps/web/src/lib/pets.ts`, `apps/web/src/lib/inventory.ts`, `apps/web/src/lib/catalog.ts`, `apps/web/src/app/api/rituals/**`(신규), `apps/web/src/app/api/shop/**`
   - 작업: `DailyRitualProgress` & 주간 방어권, `deleteUserPet` 가구 복제 차단(`isStarter`), `meal`/`weather`/`yard` 카탈로그 확충, `clover` 재화 및 일일 가판대 로테이션.
5. **[Track C-1 · P1] 상태 정합성 수정 & 24절기·별숲 도감 시스템** (공수 M)
   - 소유 파일: `apps/web/src/lib/calendar/solarTerms.ts`(신규), `apps/web/src/lib/collections.ts`(신규), `apps/web/src/lib/life/activity/engine.ts`, `apps/web/src/lib/life/engine.ts`, `apps/web/src/app/api/collections/**`(신규), `apps/web/src/app/api/season/**`(신규)
   - 작업: `life-state` `energy` 모순 및 만료 `activity` 롤오버 해결, `agenda` `missed` 분리, 24절기·명절 서비스 및 활동/사주 도감 드롭 구현.
6. **[Track C-2 · P2 & QA] 별숲 카드 한판(Challengers! 변주) & 미커버 API/동시성 테스트** (공수 L)
   - 소유 파일: `apps/web/src/lib/cards/**`(신규), `apps/web/src/app/api/cards/**`(신규), `apps/web/tests/api/security-economy.test.ts`(신규), `apps/web/tests/api/meal-delete.test.ts`(신규)
   - 작업: 결정론적 오토배틀 엔진·API, 누락된 `meal/logs/[logId]` DELETE 테스트 및 인증·복제 차단·동시 구매 경합·리추얼 회귀 테스트 추가.
