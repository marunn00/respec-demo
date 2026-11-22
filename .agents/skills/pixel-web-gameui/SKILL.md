---
name: pixel-web-gameui
description: >-
  Guides designing, building, and reviewing full-screen pixel game web interfaces, HUD overlays,
  8x8 room tilemaps, and touch-first retro game UI in re:spec (Next.js/React). Use when implementing
  or refactoring mobile web game screens, separating the room scene from HUD overlays, applying
  integer pixel scaling and Korean pixel fonts, preventing generic AI-slop UI, tuning soundless
  juice animations, or verifying 390px mobile viewports.
---

# pixel-web-gameui

re:spec 프로젝트의 모바일 웹 전체 화면 게임 UI 및 HUD 설계·구현 지침서입니다.
일반 대시보드 카드 레이아웃을 배제하고, 플레이어가 몰입하는 2D 픽셀 게임 방 공간과 기능적 HUD를 구축합니다.

## 먼저 읽을 것 (상세 레퍼런스 및 외부 스킬)
- `references/scene-hud-layout.md`: 장면과 HUD의 완전 분리, 뷰포트 및 터치 안전 영역
- `references/pixel-rendering-font.md`: 정수 배율 렌더링, 폰트 라이선스(OFL-1.1), DPR 대응
- `references/grid-zindex-events.md`: 8×8 타일 좌표계, 가구 Z-Index 정렬, 3초 폴링 최적화
- `references/soundless-juice.md`: 사운드 없는 타격감/보상 연출 구체 수치
- `references/anti-slop-checklist.md`: 흔한 AI 스타일 UI 금지 체크리스트 및 픽셀 대안
- `references/verification-checklist.md`: 모바일 390px 4대 상태 검증 절차
- 외부 스킬 연계: `game-ui-ux`(HUD 앵커/스택), `game-feel`(피드백 티어), `respec-pixel-art`(팔레트/에셋), `frontend-design`, `ui-ux-pro-max`

## 1. 장면과 HUD의 분리 원칙
- **선택과 근거**: 8×8 격자 룸은 CSS Grid/DOM 레이어로 전체 화면을 채운다. 64타일 규모에서 DOM은 셀 단위 터치 이벤트, 접근성, 정수 배율 CSS 제어에 최적이다.
- **HUD 오버레이**: 방 장면 위에 `pointer-events: none` 래퍼로 띄우고, 실제 조작 요소만 `pointer-events: auto`를 적용한다.
- **플레이필드 보호**: 지속 노출 HUD(상단 상태 + 하단 액션 바)는 화면 전체 높이의 25% 이내로 제한하며 중앙 8×8 방을 가리지 않는다.
- **모바일 영역**: `env(safe-area-inset-top)`, `env(safe-area-inset-bottom)`을 필수 반영한다.
- **엄지 영역(Thumb Zone)**: 탭 전환, 인벤토리 서랍 등 빈번한 조작은 하단에 배치하며 최소 터치 영역은 44×44px 이상을 보장한다.

## 2. HUD 구성 및 상태 스택
- **상단 상시 HUD**: 목표 펫 상태(공부펫/무드), 보유 포인트(`{points}P`), 연속 달성일/진행 퀘스트 요약 배지.
- **하단 상시 HUD**: 오늘 할 일/목표 바, 내비게이션 바(내 마이룸, 가구 상점, 친구 방, 인벤토리 토글).
- **상시 vs 온디맨드 기준**: 핵심 상태(포인트/진행목표)만 상시 노출. 상점 목록, 전체 인벤토리, 방명록, 펫 대화 입력창은 서랍/모달로 호출.
- **모달 상태 스택**: 모달과 드로어는 스택 배열(`modalStack: string[]`)로 관리한다. 최상단 모달만 키보드/터치 입력을 받고, 배경 탭 또는 ESC 시 최상단부터 순차 pop된다.

## 3. 픽셀 렌더링 및 타이포그래피 규칙
- **정수 배율(Integer Scaling)**: 타일(128px) 및 아이콘은 2x, 3x, 4x 등 정수 배율로만 확대한다. 부동소수점 스케일링 금지.
- **CSS 속성**: 캔버스 및 이미지에 `image-rendering: pixelated; image-rendering: -webkit-optimize-contrast;` 필수.
- **한글 픽셀 폰트 (라이선스 확인 완료)**:
  - `갈무리(Galmuri 9/11/14)`: SIL Open Font License 1.1 (이민서 제작, 상업/비상업 무료 임베딩 가능, 단독 판매 금지).
  - `Neo둥근모(NeoDunggeunmo)`: SIL Open Font License 1.1 (Dalgona/DCC 제작, 상업/비상업 무료).
  - 본문 크기(11px/12px)와 줄바꿈 정수 배율을 준수해 흐릿해짐(anti-aliasing)을 방지한다.
- **레터박스 대응**: 기준 뷰포트(390×844) 외의 와이드/태블릿 화면에서는 중앙 정렬 후 게임 테마 레터박스(격자 또는 어두운 픽셀 패턴)로 처리한다.

## 4. 8×8 격자 및 Z-Index 정렬
- **좌표 체계**: (0,0) ~ (7,7) 총 64칸.
- **앞줄 가림 Z-Index 수식**: `zIndex = y * 8 + x + 1`. 아래쪽 행(y가 큰 앞쪽)의 가구가 뒤쪽 가구를 자연스럽게 덮는다.
- **폴링 리렌더 방지**: 3초 폴링(`GET /api/room/[nickname]`) 시 `placedItems`와 `points`의 실제 변경 여부를 얕은 비교(shallow equal)하여 변경 시에만 DOM을 갱신한다.
- **접근성 최소 기준**: 텍스트-배경 대비 4.5:1 이상, `prefers-reduced-motion` 감지 시 바운스/플래시 연출 비활성화.

## 5. 무음 연출(Juice) 레시피 (game-feel 기반)
- **포인트 팝업**: `@keyframes popOvershoot` (scale 1.0 -> 1.25 -> 1.0, 250ms cubic-bezier(0.34, 1.56, 0.64, 1)).
- **가구 배치 착지**: `@keyframes placeSquash` (scale 1.15, 0.85 -> 0.95, 1.05 -> 1.0, 200ms).
- **목표 완료 축하**: 상단 HUD 골드 테두리 플래시(`box-shadow` 400ms) + `+100P` 부유 텍스트(위로 24px 이동 및 페이드아웃 800ms).

## 6. AI 스타일 UI 금지 체크리스트 (No-Slop)
- ❌ **금지**: 보라색 그라디언트(`linear-gradient(#6366f1, #a855f7)`), 반복되는 흰색 둥근 카드(`border-radius: 16px`), 생 이모지 아이콘(`🐾`, `🏠`, `🛍️`), 시스템 기본 산세리프 폰트.
- ✅ **대안**: 16색 제한 레트로 팔레트(잉크 `#222034`, 크림 `#f2f0e6`, 원목 `#8a4836` 등), 2px 테두리 픽셀 HUD 프레임, 정수 배율 픽셀 아트 아이콘, Galmuri11 폰트.

## 7. 검증 절차 및 통과 기준
- **검증 환경**: Chromium 모바일 에뮬레이션 (폭 390px, 높이 844px, DPR 3).
- **4대 상태 스크린샷 검사**:
  1. 기본 마이룸 화면 (중앙 8×8 타일 온전 노출, 지속 HUD 면적 <= 25%)
  2. 상점 모달 오픈 (배경 오버레이 딤 처리, 닫기/구매 터치 타겟 44px 이상)
  3. 서버 연결 실패 배너 노출 (방 조작 차단하지 않고 상단 인라인 경고)
  4. 빈 인벤토리 상태 (배치 유도 안내 문구 표시, 레이아웃 깨짐 없음)
- **통과 판정**: 가로 스크롤(overflow-x) 0, 픽셀 뭉개짐(blur) 없음, 터치 타겟 44px 이상 충족.
