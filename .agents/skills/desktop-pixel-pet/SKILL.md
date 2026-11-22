---
name: desktop-pixel-pet
description: >-
  Guides building, animating, and verifying the autonomous moving 2D pixel desktop pet on macOS
  Electron for re:spec. Use when implementing transparent frameless window movement, pet behavior
  state machines (idle, walking, resting, celebrating, dragging), pure CSS steps sprite animations,
  mouse click-through vs hitbox handling, or local API event integration.
---

# desktop-pixel-pet

re:spec 프로젝트의 macOS Electron 투명 2D 데스크톱 펫 구축 및 동작 제어 지침서입니다.
정적인 창에 머물지 않고 사용자의 화면 위를 자연스럽게 거니는 펫의 움직임, 행동 상태 머신(FSM), 마우스 이벤트 투과 및 연동 규칙을 정의합니다.

## 먼저 읽을 것 (상세 레퍼런스 및 외부 스킬)
- `references/window-movement-architecture.md`: 투명 창 생성, 메인 프로세스 창 이동 타이머, Dock/메뉴바 경계 클램프
- `references/pet-fsm-behavior.md`: 7대 행동 상태 머신(FSM), 전이 확률, 방해 금지 원칙
- `references/sprite-animation-spec.md`: CSS `steps()` 스프라이트 규격, 좌우 반전, 계약 에셋 연동
- `references/mouse-clickthrough-power.md`: `setIgnoreMouseEvents` 투과/히트박스 처리 및 절전 최적화
- `references/server-event-binding.md`: 8초 타임아웃 기본 대사, 목표 완료 축하 이벤트 연동
- `references/verification-guide.md`: `npm start` 실행 검증 체크리스트 및 단기 실행 안전 수칙
- 외부 스킬 연계: `respec-pixel-art`(256×256 펫 스프라이트), `game-feel`(무음 점프/바운스 연출), `game-ui-ux`

## 1. Electron 창 아키텍처 및 이동 방식
- **창 설정**: `{ width: 320, height: 380, transparent: true, frame: false, hasShadow: false, alwaysOnTop: true, resizable: false }`.
- **macOS 필수 API**: `win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })`, `win.setAlwaysOnTop(true, 'floating')`.
- **창 이동 책임 분리**:
  - **메인 프로세스**: 타이머 주기에 따라 `win.getPosition()`, `win.setPosition(newX, newY)`로 화면 내 실제 창 위치를 이동시킨다.
  - **렌더러 프로세스**: 스프라이트 시트 애니메이션 재생(`steps()`), 대화창 UI, 드래그/클릭 이벤트 감지 담당.
- **화면 경계 및 작업 영역(WorkArea)**:
  - `screen.getDisplayNearestPoint(win.getBounds())`와 `display.workArea`를 기준으로 macOS 상단 메뉴바와 하단 Dock 영역 안쪽으로 위치를 클램프한다.

## 2. 행동 유한 상태 머신 (FSM)
펫은 산만하게 화면을 어지럽히지 않도록 7가지 상태를 엄격한 시간/확률 규칙에 따라 전이한다.
1. `IDLE (대기)`: 숨쉬기 모션, 8~15초 유지. (전이: 70% 확률로 IDLE 유지, 30% 확률로 WALK)
2. `WALK (걷기)`: 좌우 목표 X좌표로 이동(속도 30~50px/s, 2~5초 지속). 경계 도달 시 즉시 반전.
3. `REST (쉬기/졸기)`: 3분 이상 사용자 조작 없을 시 수면 모션 전환.
4. `STUDY (공부/집중)`: 사용자가 퀘스트를 진행 중일 때 책상/책 모션 유지.
5. `DRAGGED (드래그됨)`: 몸체 마우스 클릭-이동 중 버둥거림. 자율 이동 즉시 중단.
6. `DIALOG (대화 중)`: 미니 대화창 또는 입력 폼 열림. 자율 이동 **완전 정지(Freeze)**.
7. `CELEBRATE (달성 축하)`: 목표 완료 IPC 수신 시 점프 및 하트 파티클 연출(3초간).

> [!IMPORTANT]
> **사용자 방해 금지 원칙**: 사용자가 펫 몸체에 마우스를 올리거나 대화창을 열었을 때는 어떠한 자율 이동도 일어나선 안 된다.

## 3. 스프라이트 시트 애니메이션 규격
- **에셋 파일 계약**: `apps/web/public/assets/pet_study_idle.png`, `pet_study_talk.png` (256×256px, `docs/CONTRACT.md`).
- **CSS Steps 재생**: `animation: pet-walk 0.8s steps(4) infinite;`.
- **방향 반전**: 좌측 이동 시 원본 에셋을 재사용하여 `transform: scaleX(-1)` 적용.
- **픽셀 렌더링**: `image-rendering: pixelated;` 필수.

## 4. 마우스 클릭 투과(Click-Through) 및 절전
- **투명 배경 투과**: 메인 창에 `win.setIgnoreMouseEvents(true, { forward: true })` 적용.
- **펫/대화창 히트박스 복원**: 렌더러의 인터랙션 요소(`el.pet`, `el.dialog`)에 `mouseenter` 시 `setIgnoreMouseEvents(false)`를 호출하고 `mouseleave` 시 투과 복원.
- **절전**: 화면 잠금(`powerMonitor.on('lock-screen')`) 또는 최소화 시 FSM 틱 정지.

## 5. 서버 연동 및 8초 타임아웃
- **대화 API (`POST /api/pet/chat`)**: 8초 초과 시 기본 문구("응답이 조금 늦네! 천천히 같이 하자 💪") 출력.
- **목표 완료 (`POST /api/quests/complete`)**: 성공 시 `CELEBRATE` 상태 호출 및 축하 말풍선 출력.

## 6. 검증 절차 및 안전 수칙 (Safety Rule)
- **실행**: `cd apps/desktop-pet && npm start`.
- **안전 수칙**: 이 맥(MacBook)에서 창을 띄우면 실제 화면을 가리므로, **검증 후 즉시(5초 이내) 프로세스를 정상 종료(`kill` 또는 `Ctrl+C`)**해야 한다.
- **증거 수집**: 메인 프로세스 기동 로그(`[pet] window ready — { transparent: true, frame: false, alwaysOnTop: true }`)를 확인하여 통과 판정한다.
