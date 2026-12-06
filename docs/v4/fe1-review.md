# re:spec v4 — 전 서비스 UX/UI 진단 및 제품 설계 제안 (FE-1)

작성일: 2026-12-06 · 작성: FE-1 (UX/UI · 디자인 시스템 · 제품 경험 총괄) · 브랜치: `YeByeol/v4-fe1`

re:spec v3는 풀블리드 2.5D 픽셀 섬 위에 바다 유리(Sea Glass) 크롬을 얹고, 사주·식단·날씨 펫이 자율적으로 하루를 살며 먼저 말을 거는 기반을 세웠다. 4개 해상도 실측과 코드 점검 결과, ① 태블릿 반응형·모바일 폼 결함, ② v2 레거시 패널과 신규 시트 이중화, ③ 자율 에이전트의 판단 근거·제어권 부족, ④ 일일 리추얼·수집·단기 세션 부재가 핵심 과제다. 이 문서는 진단·레퍼런스 연구·v4 제안을 정리한다.

---

## 1. 현황 진단

### 1.1 실측 환경 및 캡처 요약
격리 DB(`fe1-audit.db`, `demo` 계정: 사주 `별이` · 식단 `콩이` · 날씨 `구름이`, `DEV_CLOCK=1`)와 로컬 개발 서버(`127.0.0.1:3601`)를 띄워 `agent-browser`로 **4개 뷰포트 총 25장**을 캡처·육안 검수했다.
- 스크린샷 경로: `/private/tmp/claude-501/-Users-jeon-yebyeol-dev-SNUdev-damagochi/7ef4dc4a-81ca-4223-88d1-017af04fb7d7/scratchpad/v4/fe1/`
- 검수 구간: iPhone(`390×844` @2x, `01`~`14`), 태블릿(`1024×1366` · `820×1180`, `15`~`17`), 데스크톱(`1440×900`, `18`~`22`), 낮(`13:30`)·밤(`21:30`) 테마.

### 1.2 유지할 강점 (Keep)
1. **세계 중심 Sea-Glass 미학 (`tokens.css`, `layout.css`, `bento.css`)**: 낮(`#EEF3F1`)·밤(`#0B1626`) 바다 안개 팔레트와 등불(`#F0B23E`/`#FFC65C`) 포인트, 본문 `Pretendard` + 펫 이름/말풍선 한정 `Galmuri11` 분리가 잘 정착했다(`02-iphone-home-day.png`, `14-iphone-home-night.png`, `18-desktop-1440-home.png`).
2. **비폭력·저압력 안전선**: 만 14세 미만 차단(`BirthStep.tsx:61-73`), 만 19세 미만 감량 목표·칼로리 숫자·체중 탭 은닉(`onboardingMachine.ts:90-99`, `MealPanel.tsx:401`), 죄책감 없는 안부 톤이 전 경로에서 일관되게 지켜진다.
3. **도메인 특화 네이티브 시트 (`WeatherSheet.tsx`, `SajuSheet.tsx`)**: 날씨 칩 → 24시간·3일 예보·일출/일몰 시트(`09-iphone-weather-sheet.png`)와 URL 히스토리를 타는 사주 5탭 시트(`SheetsHost.tsx:265-279`)는 기존 서랍 대비 완성도가 높다.

### 1.3 결함 및 약점 (Impact 순 랭킹)

#### [Critical-1] 태블릿 반응형·사이드 시트 스냅·뷰포트 인셋 불일치
- **근거**: `BottomSheet.tsx:144` · `layout.css:145-160, 293` · `worldInsets.ts:81-88` · `15-tablet-1024-home.png`, `17-tablet-820-sheet.png`.
- **실측**: `layout.css:145`는 `min-width: 600px`부터 사이드 패널을 적용하지만 `BottomSheet.tsx:144`는 `min-width: 1024px`일 때만 `maxSnap`을 강제해 `820×1180`(`17-tablet-820-sheet.png`)에서 시트 상단 40%가 투명 공백으로 잘린다. `worldInsets.ts`가 `.rs-overlay` 시트를 측정하지 않아 태블릿 시트 오픈 시 섬 프레이밍이 밀리지 않고, `1024×1366`(`15-tablet-1024-home.png`)은 400px 벤토 패널이 세로 섬을 좌측으로 압축한다.

#### [Critical-2] v2 레거시 패널 잔존 및 3종 펫 경험 파편화
- **근거**: `LegacyPanelSheet.tsx:83-157` · `MealPanel.tsx:587, 612, 653, 663, 1265-1293` · `AppShell.tsx:283-288` · `RoomView.tsx:48-54` · `ActionRing.tsx:40-51, 172` · `12b-iphone-meal-legacy.png`.
- **실측**: `MealPanel`·`EvolutionPanel`·`GoalPanel`이 `.rs-legacy` 래퍼로 잔존한다. `12b-iphone-meal-legacy.png`에서 `"로컬 LLM"`(`MealPanel.tsx:587`), `"사진 인식 점검"`(`:653`), `"할 일 0/6"`(`:663`) 등 내부 용어가 노출되고, 네이티브 `<input type="file">`(`:612`)과 다크 테마 색(`#c9d1dc`/`#93a0b4`)의 SVG 그래프(`:1289-1293`)가 흰 카드 위 1.4:1 저대비로 깨진다. `ShopPanel`은 구 `/hub`로 이탈한다(`LegacyPanelSheet.tsx:150`). 사주 `오늘 기운` 진입은 링(`AppShell.tsx:286` → `SajuSheet`)과 방·채팅(`RoomView.tsx:53`, `ChatThread.tsx:453` → 구 카드)이 다르고, `ActionRing.tsx:172`는 `life.activity` 대신 정적 `routineSlot`을 쓴다.

#### [Critical-3] 자율 에이전트 투명성·기억·조용한 제어 미완성
- **근거**: `ReasonSheet.tsx:24-62` · `ChatHeader.tsx:99-116` · `NotificationSettings.tsx:66, 84-92` · `07-iphone-reason-sheet.png`, `13-iphone-me.png`.
- **실측**: `07-iphone-reason-sheet.png`는 1줄 이유·연락 횟수(`1/4번`)뿐 관찰 근거(예: 점심 기록 0건)나 정책 통과 배지가 없다. 제어는 3일 고정 줄이기와 반말 `"괜찮아"`(`ReasonSheet.tsx:60`)뿐이며, `ChatHeader.tsx:105` `"알림 끄기(이 펫)"`는 상태 확인·해제가 불가하다. `NotificationSettings.tsx:66`은 알림 ON 후 스위치가 영구 비활성화되고 조용한 시간은 23~07시 고정이다. 기억 노트(`PetMemory`) 열람·수정 UI도 없다.

#### [Critical-4] 모바일 입력 폼·생일·사주 스켈레톤 블로킹 결함
- **근거**: `SajuProPanel.tsx:192-197, 306-314` · `Profile.tsx:55, 88-95` · `BirthStep.tsx:136-162` · `08-iphone-saju-today.png`, `08b-iphone-saju-compat.png`, `21-desktop-1440-saju.png`.
- **실측**: 궁합 생년월일(`08b-iphone-saju-compat.png`)은 `inputMode="numeric"` + `YYYY-MM-DD` 패턴으로 iOS 숫자 키패드에서 `-` 입력이 막힌다. `Profile.tsx:88-95`는 수정 시 양력·0분으로 덮어쓰고, `BirthStep.tsx:136-162`는 음력 윤달을 빠뜨렸다. `SajuSheet`는 `narrate=1` 대기 중 전체를 스켈레톤으로 가린다(`08-iphone-saju-today.png`, `21-desktop-1440-saju.png`).

#### [High-5] 디자인 시스템 CSS 부채 및 상단 피드백 충돌
- **근거**: `apps/web/src/styles/` 11개 파일 6,559줄 · `PickTypeStep.tsx:38` · `tokens.css:24-47` · `Toast.tsx:14-16` · `qa.css:168` vs `app.css:611`.
- **실측 증상**: `.rs-toast-stack`(`app.css:300`→`hud.css:483`→`qa.css:168`), `.rs-tab__badge`(`app.css:470`→`hud.css:505`→`bento.css:97`) 등 덮어쓰기가 3계층까지 누적됐다. `03-iphone-adopt-types.png`에서 `--weather` 브랜드 토큰과 `.rs-type-card--weather` 스타일이 없어 날씨 카드 제목만 검은색(`--ink`)으로 방치됐다. `tokens.css:40-47`이 `px` 단위라 iOS Dynamic Type이 미작동하고, `Toast`에는 Undo 버튼 슬롯이 없으며 `NoticeBanner`와 상단 영역이 겹친다.

#### [High-6] 접근성(WCAG 2.1 AA) 및 키보드 포커스 결함
- **근거**: `BottomSheet.tsx:267-305` · `onboarding.css:204` · `AppShell.tsx:62, 269` · `weather.css:12`, `qa.css:9, 97`, `app.css:65, 77`, `layout.css:184`.
- **실측 증상**: `BottomSheet` 열림 시 포커스 이동·트랩·복원이 없고, `onboarding.css:204`는 `.rs-input:focus-visible { outline: none }`으로 키보드 포커스를 지운다. 날씨 칩(32px), 이유 줄(32px), 칩(40px), `.rs-icon-btn`(40px), `.rs-btn--sm`(36px), 패널 핸들(28px) 등 핵심 컨트롤이 44×44px 기준 미달이다. 3D 마을의 스크린리더용 대체 펫 목록이 없으며, `AppShell.tsx:269`의 `aria-hidden={!isHome}`은 데스크톱 타 탭에서 `ActionRing`까지 스크린리더로부터 숨긴다.

#### [High-7] Mac 바탕화면 펫 시각·기능 단절
- **근거**: `apps/desktop/renderer/pet.css:1-10` · `chat.css:1-11, 108` · `chat.html:17-40` · `connection.js:156` · `main.js:502, 732`.
- **실측 증상**: 데스크톱 펫·팝오버가 구 버전 크림+검정 2px 테두리+주황(`#e07a3d`) 톤에 머물러 웹 Sea-Glass·밤 테마와 이질적이며, 메인 창 배경(`#0d111a`)도 어둡다. 팝오버에는 22px 닫기 버튼(`chat.css:108`), 리치 카드(오늘 기운·식단 초안·날씨)·"왜?" 근거·빠른 칩이 모두 빠졌다. 또한 SSE 연결(`connection.js:156`)에 `?client=desktop` 식별자가 없어 웹 `DesktopSection`이 Mac 앱 실행 여부를 알 수 없다.

#### [High-8] PWA · 오프라인 · 시계 동기화 결함
- **근거**: `manifest.ts:8, 14` · `layout.tsx:19` · `sw.js:63-80` · `AppShell.tsx:105, 250` · `homeModel.ts:168` · `records/page.tsx:144` · `HomeHeader.tsx:22` · `HomePanel.tsx:85`.
- **실측 증상**: `manifest.ts:14`의 `orientation: "portrait"`가 iPad 가로 PWA 사용성을 막고, 메타 설명(`manifest.ts:8`, `layout.tsx:19`)에 날씨 펫이 빠졌다. `sw.js:63-80`은 열린 창 여부와 무관하게 푸시를 띄워 인앱 배너와 중복 알림이 난다. `homeModel.ts:168`과 `records/page.tsx:144`는 `DEV_CLOCK`이 아닌 `Date.now()`를 직접 읽어 시간 테스트 시 상태가 어긋나며, 낮/밤 아이콘 분기 기준도 3곳(`20~6시`, `19~6시`, `weather.isDay`)이 서로 다르다.

#### [High-9] 게임 루프 시각화 부재 및 꾸미기 UX 미완성
- **근거**: `DecorEditor.tsx:283, 355-362` · `hud.css:790` · `records/page.tsx:163` · `10b-iphone-decor.png`, `20-desktop-1440-records.png`, `22-desktop-1440-decor.png`.
- **실측 증상**: `10b-iphone-decor.png`에서 가구·벽지 카드가 실제 그래픽 없이 색상 사각형(`rs-item__swatch`)으로만 표시되고 `"다른 방에 있어요"` 문구가 카드 하단(`bottom: -2px`)에 겹친 채 비활성화된다. `22-desktop-1440-decor.png`에서는 우측 460px 패널의 ~65%가 `.rs-decor__spacer` 빈 회색 공간으로 낭비된다. 방 안에서 펫은 대기 구석이 아닌 중앙 격자에 서 있어 배치를 가린다. `12-iphone-records.png`에서는 `구름이`(날씨 펫)의 전용 섹션이 없고, 식단 펫이 없으면 `DateStrip` 자체가 사라진다.

#### [Medium-10] 온보딩·대화·소식·용어 마감
- **근거**: `app/page.tsx:66` · `OnboardingFlow.tsx:220-265` · `PushPromptCard.tsx:56-58` · `SpeciesCarousel.tsx:80-123` · `TabBar.tsx:41` · `ChatThread.tsx:398` · `records/page.tsx:294`.
- **실측 증상**: 첫 진입(`app/page.tsx:66`)이 `data-time="day"` 고정이고, `OnboardingFlow` 진행 점이 입양 종류/이름 단계에서 전진하지 않는다(`prog(2)` 중복). `11-iphone-inbox.png`·`19-desktop-1440-inbox-split.png`의 `PushPromptCard`는 `"받을까\n요?"`, `"있\n을게요"`처럼 음절이 끊긴다. `04-iphone-adopt-carousel.png`에서는 우측 화살표 버튼이 옆 펫을 가리고, `TabBar.tsx:41`은 현재 탭 재탭 시 원위치 복귀가 없으며, `records/page.tsx:294`에는 `"리딩"` 외래 용어가 남아 있다.

---

## 2. 레퍼런스 연구

| 레퍼런스 | 핵심 메커니즘 | 심리적·UX 작동 원리 | re:spec v4 고유 변주 |
|---|---|---|---|
| **Animal Crossing** (Nintendo, Katsuya Eguchi · Aya Kyogoku GDC) | 실시간 시계/계절 동기화, 짧은 일일 리추얼(우편함·화석), 죄책감 없는 복귀 | 생활 리듬과 세계 시계가 겹쳐 '방문하는 동네' 애착을 만들고, 미접속 벌칙이 없어 재방문 장벽이 낮다 | **「별숲 일과」 3등불 & 24절기 섬**: 아침·낮·밤 3박자 생활 리추얼 + 한국 24절기/실시간 날씨에 맞춘 마을 이벤트(절기 카드·우산 팁) |
| **Challengers!** (Krenner & Slawitscheck, 2022) | 5분 단기 라운드, 1장 드래프트 덱빌딩, **오토배틀 관전**, 개성 카드 시너지 | 조작 피로 없이 '조합·선택의 전략성'과 '예측이 굴러가는 관전의 쾌감'을 3분 내외에 압축 제공한다 | **「별숲 기운 한판」**: 내 사주 오행·식단 균형·실제 날씨가 자동 덱 카드를 만들고, 1장만 고르면 20초 자동 대결로 하루 시너지를 체험 |
| **Neko Atsume** (Hit-Point) & **Pokémon Sleep** | 비동기 방문, 돈으로 못 사는 감정 기념품(Memento), 저압력 관찰 | 통제를 줄이고 시간·기다림을 보상으로 바꿔 수집 피로 없이 "열어보는 설렘"을 만든다 | **자율 펫의 「작은 선물」 & 「섬 수첩」**: 펫이 자율 활동 중 주워와 집 앞에 둔 솔방울·별조각을 줍고 감정 메모를 수첩에 수집 |
| **Finch** (Self-Care Pet) | 현실 자기관리 → 펫의 탐험 에너지 전환 → 모험 일기/소품 귀환 | 의무적인 기록을 "펫의 하루를 열어 주는 연료"로 재프레이밍해 내적 동기를 만든다 | **생활 기록 → 섬 탐험 연결**: 식단·물·기운 확인이 펫의 탐험 일기와 기념품 확률로 이어지되 미달 시 페널티 없음 |
| **CHI 2019 Human-AI Guidelines** (Amershi et al.) · **Google PAIR** · **Calm Technology** (Amber Case) | 주변 주의(Periphery→Center), 신뢰 보정(G4·G5·G11), 전역 제어(G17) | 자율 AI는 평소에 배경에 머물다 근거 요청 시에만 이유·확신·수정 수단을 보여야 신뢰가 보정된다 | **3층 투명성 & 조용한 제어**: ① 섬 이모트/생각풍선 → ② 인라인 근거/정책 배지(`ReasonSheet v2`) → ③ `나` 탭 자율도·기억·조용한 시간 제어 |

> 참고 출처: Amershi et al. (CHI 2019), *Guidelines for Human-AI Interaction*; Google PAIR, *People + AI Guidebook* (Explainability & Trust); Amber Case, *Calm Technology*; Nintendo *Animal Crossing* GDC 강연/개발자 인터뷰; BoardGameGeek/Kennerspiel *Challengers!* 규칙 분석.

---

## 3. v4 UX/UI 및 제품 경험 제안

### [P0-1] Sea-Glass v4 디자인 시스템 4계층 통합 · WCAG AA · 반응형/폼 일괄 수정
- **사용자 경험**: 낮/밤·기기 크기·Dynamic Type 설정과 무관하게 일관된 유리 카드와 44px 이상 터치 영역을 경험하고, 태블릿 세로/가로 어디서든 시트가 자연스럽게 맞물린다.
- **왜 유용한가**: 6,559줄의 중복 CSS와 태블릿 스냅 버그·궁합 키패드 오류를 한 번에 제거해 이후 모든 v4 기능의 시각·품질 하한을 보장한다.
- **구현 스케치**:
  - CSS를 4계층(`tokens.css` → `primitives.css` → `shell.css` → 기능 모듈 CSS)으로 통합하고 `--weather`/`--weather-soft` 시맨틱 토큰 추가, 타이포 `rem` 전환.
  - `BottomSheet.tsx:144` 조건을 `min-width: 600px`으로 `layout.css`와 일치시키고 `aria-modal` 포커스 이동·트랩·복원 구현. `worldInsets.ts`에 `.rs-overlay .rs-sheet` 측정 추가.
  - `SajuProPanel.tsx:306-314` `type="date"` 또는 `YYYYMMDD` 자동 포매터 도입, `Profile.tsx`·`BirthStep.tsx`에 양/음력·윤달·분 편집 통일.
  - `Toast.tsx`에 `action?: { label, onClick }` 슬롯(물 기록 Undo) 추가, `NoticeBanner`와 겹침 방지 큐잉, `sw.js` 포커스 클라이언트 중복 억제.
- **공수 / 우선순위**: **M / P0**

### [P0-2] 3종 펫 진입 일원화 및 `LegacyPanelSheet` 완전 퇴출
- **사용자 경험**: 사주(별이)·식단(콩이)·날씨(구름이) 세 펫을 어디서 누르든(행동 링·방 도크·대화 칩·기록 탭) 같은 v4 Sea-Glass 시트와 단일 용어 체계를 만난다.
- **왜 유용한가**: `"로컬 LLM"`, `"사진 인식 점검"`, 검은 진행 바, 저대비 그래프 같은 프로토타입 흔적을 없애 상용 앱 수준의 신뢰감을 확보한다.
- **구현 스케치**:
  - `LegacyPanelSheet.tsx`와 `MealPanel.tsx`의 구 UI를 해체해 **네이티브 `MealSheet.tsx`**(오늘/주간/물/체중[성인] 탭, 커스텀 카메라·앨범 버튼, CSS 토큰 연동 SVG 레이더)와 **네이티브 `GrowthSheet.tsx`**(진화 단계, XP, 섬 일기 연동)로 교체.
  - `RoomView.tsx:53` 사주 주 버튼을 `sheets.openSaju(pet.id, "today")`로 통일하고, `SajuProPanel.tsx`는 결정론적 `TodayFortuneCard`를 즉시 렌더한 뒤 `petLine`만 스트리밍/후속 채움(08번 스켈레톤 정지 해결).
  - `ActionRing.tsx`가 `HomePanel`과 동일하게 `life.activity`를 우선 표시.
- **공수 / 우선순위**: **L / P0**

### [P0-3] 3층 에이전트 투명성 & 조용한 제어 (Explainable Autonomous Pets)
- **사용자 경험**: 펫이 먼저 말을 걸었을 때 *"왜 지금 나한테 말을 걸었지?"*를 한 번의 탭으로 관찰 데이터·정책 통과 내역까지 확인하고, 과하다 싶으면 말투 상처 없이 빈도·자율도·기억을 내 생활 리듬에 맞춘다.
- **왜 유용한가**: 챗봇이 아닌 자율 에이전트 펫이라는 핵심 정체성을 사용자가 눈으로 확인하고 스스로 신뢰 한도를 조절(Trust Calibration)하게 만든다.
- **구현 스케치**:
  - **1층(주변)**: 펫 머리 위 `!`·이모트·`ActionRing` 실시간 활동 줄(`life.activity.label`).
  - **2층(인라인 근거 — `ReasonSheet v2`)**: 메시지 아래 `왜?` 탭 → **① 판단 근거 칩**(예: `점심 기록 0건`, `서울 오후 3시 비 80%`) + **② 정책 배지**(`하루 연락 1/4 · 조용한 시간 준수 · 안전선 통과`) + **③ 기간 선택 줄이기**(`오늘만 / 3일 / 일주일`, 버튼 문구 `"확인"` 해요체 통일).
  - **3층(전역 제어 — `나` 탭 & `ChatHeader`)**: 펫별 **자율도 3단**(조용히 지내기 / 보통 / 적극적으로 챙기기), **사용자 지정 조용한 시간** 피커, 현재 뮤트 중인 의도 목록 및 해제 스위치, **`기억 노트` 열람·삭제·직접 추가** 시트 신설, 알림 토글 ON/OFF 양방향 지원.
- **공수 / 우선순위**: **M / P0**

### [P0-4] 클러터 없는 게임 루프 UI — 「별숲 일과(3등불)」 · 「작은 선물」 · 「섬 수첩」
- **사용자 경험**: 마을 HUD는 25% 이하를 유지한 채 오늘 카드·헤더에 아침·낮·밤 **3개의 작은 등불**(기운 · 식사/물 · 날씨/돌아보기)이 은은히 켜진다. 펫이 자율 활동 중 주운 **작은 선물**이 집 앞에 놓이면 수령 후 「섬 수첩」에 감정 메모와 함께 수집된다.
- **왜 재미있고 유용한가**: *Neko Atsume*·*Finch*의 비동기 발견 쾌감과 *Animal Crossing*의 일일 리추얼을 숫자 숙제·페널티 없이 통합한다.
- **구현 스케치**: `TodayCard` 3등불 미니 점 추가(점멸·빨간 배지 금지), `VillageCanvas` 선물 탭 → `GiftClaimSheet`, `CollectionSheet`(펫 기념품 · 진화 Form I~III · 가구·절기 도감).
- **공수 / 우선순위**: **M / P0**

### [P1-1] 「별숲 기운 한판」 — *Challengers!* 영감 하루 1회 30초 포켓 오토매치
- **사용자 경험**: 하루 한 번 광장 게시판이나 오늘 카드를 통해 오늘의 현실 데이터(사주 오행·식단 균형·실제 날씨)로 자동 구성된 **3장 패 + 특선 카드 1장 드래프트** 후 20초 픽셀 오토배틀을 관전한다.
- **왜 재미있고 유용한가**: *Challengers!*의 짧은 드래프트+오토배틀 관전 쾌감을 3도메인 데이터 시너지에 접목해, 펫을 챙길수록 덱 시너지가 살아나는 가벼운 1일 1회 세션을 제공한다(참가만으로도 소량 보상, 미성년은 균형·수분만 반영).
- **구현 스케치**: `ClashSheet.tsx` — ① 자동 덱 + 3선택지 1장 드래프트 → ② 4라운드 턴제 연출(스킵 지원) → ③ 시너지 코멘트·포인트 수령.
- **공수 / 우선순위**: **L / P1**

### [P1-2] 24절기 · 실시간 날씨 계절 UI & 온보딩 v4 완성
- **사용자 경험**: 첫 접속 시간대가 밤이면 온보딩 배경과 카드도 즉시 밤바다 Sea-Glass 톤으로 열리고, 4단계 진행 바가 실제 단계에 맞게 정확히 채워진다. 절기(대설·동지 등)나 첫눈·비 오는 날에는 헤더 날씨 칩 옆에 작은 절기 배지가 뜨고, 펫이 계절 한정 인사·선물을 건넨다.
- **왜 유용한가**: 첫 60초 인상과 계절감(Animal Crossing 핵심 동력)이 일치하며, iOS PWA 설치 후 별도 저장소에서 막히지 않고 기존 계정을 매끄럽게 이어간다.
- **구현 스케치**: `app/page.tsx` 밤/낮 `data-time` 동기화, `OnboardingFlow.tsx` 동적 `progressIndex` + `SpeciesCarousel` 터치 기기 네비게이션 정리, `records/page.tsx`에 **「일요일/이번 주 리캡」** 카드(펫과 함께한 일주일 요약)와 절기 배너 추가.
- **공수 / 우선순위**: **M / P1**

### [P1-3] 태블릿 전용 레이아웃 재설계 & Mac Desktop Pet Sea-Glass 통합
- **사용자 경험**: `1024×1366` 세로 태블릿은 섬이 잘리지 않는 하단/오버레이 시트 모드(또는 340px 컴팩트 독)를 쓰고, `1440×900`이나 태블릿 가로에서는 넓어진 섬 여백이 살아난다. Mac 바탕화면 펫과 미니 대화 창도 웹과 동일한 바다 유리·밤 테마로 바뀌어, 바탕화면에서도 `"왜 연락했어?"` 이유 배지와 빠른 기록 칩(물 한 잔 · 오늘 기운)을 바로 누른다.
- **왜 유용한가**: 폰·웹·Mac PC를 하나의 서비스로 느끼게 하는 크로스 플랫폼 통합성과 태블릿 화면 완성도를 결정짓는다.
- **구현 스케치**: `layout.css`를 가로/세로 미디어 쿼리(`(min-width: 1024px) and (min-aspect-ratio: 1/1)` 등)로 정교화. `apps/desktop/renderer/pet.css`·`chat.css`를 Sea-Glass 낮/밤 변수로 전면 개편, 닫기 버튼 36→44px 확대, `chat.js`에 인라인 카드·이유 한 줄 추가, `DesktopSection.tsx`에 실제 PC 연결 배지(`온라인/오프라인`) 표시.
- **공수 / 우선순위**: **M / P1**

### [P2-1] 방 꾸미기 v4 · 기록 탭 3펫 통합
- **사용자 경험**: 꾸미기 서랍 카드에 실제 가구·벽지 픽셀 미리보기가 그려지고, 다른 방에 놓인 가구도 확인 후 한 번에 가져오며, 데스크톱에서는 우측 패널 전체를 채우는 3열 보관함 그리드와 3D 드래그앤드롭이 동작한다. `기록` 탭에서는 식단 펫 유무와 무관하게 날짜 스트립이 열리고, `구름이` 날씨 펫의 오늘 한마디·외출 팁 카드가 나란히 놓인다.
- **왜 유용한가**: 포인트 획득(일과·기운·식단) → 상점 구매 → 방 꾸미기 → 펫의 가구 상호작용으로 이어지는 꾸미기 보상 루프를 비로소 재미있게 만든다.
- **구현 스케치**: `DecorEditor.tsx` 썸네일 렌더러, 타 방 회수(`move_place`) 플로우, 데스크톱 전용 3열 그리드(`.rs-decor__spacer` 제거), `records/page.tsx` 3펫 통합 섹션 및 `"리딩"`→`"오늘의 기운 기록"` 용어 통일.
- **공수 / 우선순위**: **M / P2**

---

## 4. 다른 팀에게 제안 및 요청하는 인터페이스 계약

### 4.1 FE-2 (마을/방 3D · 픽셀 엔진)에게
1. **실시간 인셋 보간 & 방 편집 대기**: `setViewportInsets` 변경 시 카메라 급격 점프 방지(240ms 이징), `setDecorMode(true)` 시 펫을 방 구석 대기 타일로 이동 및 방 배경을 시간대 창문 조명과 일치.
2. **마을 인터랙션 콜백 추가 (`VillageEngineApi`)**:
   - `onGiftTap?(cb: (petId: number, giftId: number) => void): () => void` (집 앞 선물 오브젝트 클릭)
   - `onBoardTap?(cb: () => void): () => void` (광장 게시판 → 기운 한판/소식 연결)
   - `renderItemThumbnail?(itemId: string, size: number): string | null` (꾸미기 서랍·섬 수첩용 64px 데이터 URL, 또는 정적 PNG 경로 규약)
   - 펫 생각풍선 겹침 완화: 근접 소셜 활동 시 화면 좌표 오프셋 또는 1마리 대표 표시.

### 4.2 BE-1 (자율 에이전트 백엔드)에게
1. **투명성 필드 확장 (`AgentReasonDetailDto`)**:
   ```ts
   export interface AgentReasonDetailDto {
     reason: string;
     source: "agent" | "rules";
     intent: string;
     evidence: string[];      // 예: ["오늘 점심 기록 0건", "현재 시각 13:30"]
     policyChecks: string[];  // 예: ["하루 한도 1/4", "조용한 시간 준수"]
   }
   ```
2. **조용한 제어·자율도·기억 API**:
   - `GET/POST/DELETE /api/pets/[id]/quiet?nickname=` (활성 뮤트 의도 조회·기간별 1/3/7일 등록·해제)
   - `PATCH /api/pets/[id]/preferences` `{ autonomyLevel: "quiet" | "balanced" | "proactive" }`
   - `GET/POST/PATCH/DELETE /api/pets/[id]/memories` (기억 노트 열람·사용자 수정·삭제, 민감 수정 시 안전 필터 유지)
3. **비동기 선물 훅**: `life` 활동(`garden`, `fish`, `stargaze`, `stroll`) 종료 시 일정 확률로 `PetGift` 생성(하루 최대 2개 상한, 미수령 시 3일간 집 앞 유지).

### 4.3 BE-2 (게임 시스템 · 데이터 · API · 성능)에게
1. **시계 및 기존 결함 수정**:
   - 모든 `ChatMessage`, `MealLog`, `LifeReading` 저장·조회 시각을 `lib/life/clock.ts`의 `now()`로 통일(`DEV_CLOCK` 정합성).
   - 아침 사주 먼저 연락 시 `LifeReading` 영속화, `SajuView` `narrate` 분리 또는 캐시로 즉시 응답.
   - `DELETE /api/push/subscribe`, `DELETE /api/pets/[id]/meal/water/latest`(물 한 잔 Undo), 사용자별 커스텀 `quietStartHour`/`quietEndHour` 저장.
   - `GET /api/desktop/presence?nickname=` + SSE `/api/events/stream?client=desktop` 접속 상태 추적.
2. **v4 게임 루프 API 계약**:
   - `GET /api/rituals/today?nickname=` → `{ lamps: { id, label, done, petId? }[3], completedCount }`
   - `GET /api/collection?nickname=` → `{ gifts: GiftItemDto[], seasons: SeasonBadgeDto[], evolutions: ... }` / `POST /api/gifts/[id]/claim`
   - `GET /api/clash/today?nickname=` · `POST /api/clash/play` `{ draftCardId }` → `{ rounds: ClashRoundDto[], synergySummary, rewardPoints }` (결정론적 시뮬레이션, 1일 1회 보상)
   - `GET /api/season/current` (24절기 + 날씨 이벤트 메타) · `GET /api/recap/weekly?nickname=` (주간 리캡).

---

## 5. 다음 단계 구현 계획 (Phase 2 — 병렬 에이전트 분담)

파일 충돌을 막기 위해 소유권(Glob)을 5개 스트림으로 분리하고, P0 기반(`FE1-A`) 머지 직후 나머지를 병렬 진행한다.

| 스트림 | 순서 · 우선순위 | 핵심 과업 | 파일 소유권 (배타적) |
|---|---|---|---|
| **FE1-A** 디자인 시스템 · 셸 | 1단계 (P0) | 4계층 CSS 리팩토링, `--weather` 토큰, WCAG 44px/포커스 트랩, 태블릿/인셋 수정, `Toast` Undo, `sw.js`/시계 통일 | `apps/web/src/styles/**`, `apps/web/src/components/shell/**`, `apps/web/src/components/home/worldInsets.ts`, `apps/web/public/sw.js`, `apps/web/src/app/manifest.ts` |
| **FE1-B** 에이전트 투명성 · 나 탭 | 2단계 (P0) | `ReasonSheet v2`(근거·정책 배지·기간), `ChatHeader` 뮤트 상태, `나` 탭 자율도/조용한 시간/기억 노트 UI, 온보딩 v4 | `apps/web/src/components/chat/ReasonSheet.tsx`, `ChatHeader.tsx`, `MessageBubble.tsx`, `apps/web/src/components/me/**`, `apps/web/src/components/onboarding/**`, `apps/web/src/app/page.tsx` |
| **FE1-C** 네이티브 시트 · 기록 · 꾸미기 | 2단계 (P0→P2) | `LegacyPanelSheet` 제거, 네이티브 `MealSheet`·`GrowthSheet`, `SajuProPanel` 폼·스켈레톤 수정, `records` 3펫 통합, `DecorEditor` 리워크 | `apps/web/src/components/meal/**`, `apps/web/src/components/growth/**`, `apps/web/src/components/saju/**`, `apps/web/src/components/records/**`, `apps/web/src/components/room/**`, `apps/web/src/app/(app)/records/**` |
| **FE1-D** 게임 루프 HUD · 수첩 · 한판 | 3단계 (P0→P1) | 3등불 `TodayCard`, `GiftClaimSheet`, 「섬 수첩(`CollectionSheet`)」, 「별숲 기운 한판(`ClashSheet`)」, 주간 리캡·절기 배너 | `apps/web/src/components/home/**`, `apps/web/src/components/game/**`, `apps/web/src/app/(app)/home/**` |
| **FE1-E** Mac Desktop Pet 통합 | 3단계 (P1) | Sea-Glass 낮/밤 리디자인, 팝오버 빠른 칩·이유 배지·인라인 카드, 44px 터치, `?client=desktop` SSE 전송 | `apps/desktop/renderer/**`, `apps/desktop/connection.js`, `apps/desktop/main.js` |

### Phase 2 검증 게이트
1. **단위 테스트**: `sheetSnap`, `worldInsets`, `onboardingMachine`, `homeModel`, `decorModel`, 신규 리추얼/한판 뷰 모델 Vitest 전수 통과.
2. **멀티 뷰포트 실사 캡처**: `390×844`(모바일), `820×1180`·`1024×1366`(태블릿 세로/가로), `1440×900`(데스크톱)에서 낮/밤 모드와 `prefers-reduced-motion` 전 구간 0 콘솔 에러·터치 44px 이상·대비 4.5:1 검증.
3. **안전선·톤 점검**: 만 14세/19세 경계, 미성년 식단·기운 한판 비노출, 펫 말풍선 반말·무이모지 규칙 자동 체크 통과.
