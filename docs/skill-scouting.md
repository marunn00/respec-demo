# 안티그래비티 스킬 조사 및 안전·품질 검증 보고서 (Skill Scouting & Audit Report)

- **작성일**: 2026-11-22
- **작성자**: P8 스킬 조사·검증 담당 워커 (`task_4cbf35761bbf`)
- **프로젝트 대상**: `re:spec` (리스펙) — 2D 픽셀 게임 감성의 모바일 웹 앱(Next.js/React) + macOS Electron 투명 데스크톱 펫
- **검증 환경**: 격리 샌드박스 폴더 `/private/tmp/respec-skill-quarantine/` (스크립트 미실행, 순수 정적 코드/문서 분석 및 보안 감사 진행)
- **원칙**: 무료·로컬 우선 원칙, 외부 유료/클라우드 의존성 배제, 무단 네트워크 전송 차단, 프롬프트 주입 및 임의 명령어 실행 위험 차단

---

## 1. 개요 및 기존 보유 스킬 현황 (중복 방지 분석)

현재 사용자 환경(`~/.gemini/config/skills/` 및 원본 `~/.agents/skills/`)에 이미 심볼릭 링크로 연결되어 있는 5개 스킬의 영역을 분석하여 중복 조사를 배제하였습니다.

| 기존 스킬명 | 핵심 내용 및 특화 영역 | 우리 프로젝트 기준 한계점 (부족한 부분) |
|---|---|---|
| `frontend-design` | 상투적 템플릿 탈피, 타이포그래피 위계, 여백 및 브랜드 개성 확립 | 일반 웹 레이아웃 중심이며, 게임형 전체화면 캔버스, HUD 오버레이, 픽셀 렌더링 지침 없음 |
| `impeccable` | 폼/대시보드/카드/세팅 UI, 디자인 디렉터급 마이크로 인터랙션, 토큰 시스템 | SaaS/웹앱 제품 UI에 특화되어 게임 플레이필드 보호, 스프라이트 상태 머신, 픽셀 아트 팔레트 미지원 |
| `design-taste-frontend` (taste-skill) | 247개 수상 사이트 기반 랜딩/포트폴리오 페이지 아트 디렉션, no-slop 스타일 | 1페이지 마케팅/랜딩 웹사이트용이며, 2D 타일맵 그리드, 게임 루프, 데스크톱 펫 물리/창 제어 불가 |
| `ui-ux-pro-max` | 79개 스타일, 119개 UX 가이드라인(터치 44px, 대비 4.5:1, 반응형 레이아웃) | 모바일 터치 및 기본 반응형 수칙은 유용하나, 게임 엔진 중립적 HUD 스택, 정수 배율 픽셀 확대 규칙 부재 |
| `apple-design` | Apple HIG(Human Interface Guidelines), iOS/macOS 컴포넌트(SwiftUI, Flutter, Electron) | 표준 Apple OS 디자인 규격(SF Pro, Liquid Glass, Apple Pay) 중심이며, 레트로 픽셀 게임 룩앤필과 상충 |

**결론**: 기존 스킬들은 훌륭한 일반 웹/앱 UI 프레임워크를 제공하지만, **(1) 픽셀 아트 에셋 규격**, **(2) 게임형 플레이필드 HUD 오버레이**, **(3) 투명 데스크톱 펫 상태 머신**, **(4) 사운드 없는 펀치감 있는 게임 느낌(Juice)**의 4대 핵심 게임 요소를 채워주지 못합니다.

---

## 2. 후보 스킬 종합 비교 검증표

모든 후보 리포지토리는 로컬 격리 폴더(`/private/tmp/respec-skill-quarantine/`)에 `git clone --depth 1`로 다운로드한 후, 파일 구성, 라이선스, 네트워크 호출, 외부 유료 결제/API, 셸 훅, 프롬프트 주입 위험 등을 면밀히 검사하였습니다.

| 후보 (리포지토리 / 스킬명) | 출처 URL | Star / Fork 수 | 라이선스 (LICENSE 원문 한 줄) | 상업/개인 사용 | 크기 | 위험 신호 (Red Flags) | 도움 되는 영역 | 최종 판정 |
|---|---|:---:|---|:---:|:---:|---|---|:---:|
| **gamedev-skills**<br>`game-ui-ux`<br>`game-feel` | [gamedev-skills/awesome-gamedev-agent-skills](https://github.com/gamedev-skills/awesome-gamedev-agent-skills) | 10,177 ★<br>1,040 ⑂ | `Apache License`<br>(Version 2.0, January 2004) | 가능 | 8.2 MB<br>(단일 스킬 각 ~10KB) | 위험 신호 없음.<br>순수 엔진중립 마크다운 가이드. 외부 의존성/스크립트 제로. | 영역 2 (HUD/레이아웃)<br>영역 4 (피드백/게임필) | **설치 강력 권장** |
| **openai/plugins**<br>`game-ui-frontend`<br>`sprite-pipeline` | [openai/plugins](https://github.com/openai/plugins) | 8,055 ★<br>1,051 ⑂ | `No LICENSE file found`<br>(루트에 라이선스 파일 없음) | 불확실<br>(비공식 배포 주의) | 96 MB<br>(Game-Studio: 180KB) | 루트 라이선스 부재.<br>파이썬 이미지 유틸 스크립트 내장. 플러그인 전반 API키 참조 다수. | 영역 2 (웹게임 DOM HUD)<br>영역 1 (스프라이트 정규화) | **조건부 권장**<br>(가이드 내용만 발췌) |
| **sorawit-w**<br>`pixel-art` | [sorawit-w/agent-skills](https://github.com/sorawit-w/agent-skills) | 2 ★<br>0 ⑂ | `MIT License` | 가능 | 23 MB<br>(스킬 폴더: 75KB) | 생성 모델 프롬프트 브리프 중심.<br>로컬 quantize 스크립트는 Pillow 라이브러리 필요. | 영역 1 (픽셀 아트 스타일/팔레트/안티패턴) | **조건부 권장**<br>(레퍼런스 문서 참고) |
| **Donchitos**<br>`ux-design`<br>`team-ui` | [Donchitos/Claude-Code-Game-Studios](https://github.com/Donchitos/Claude-Code-Game-Studios) | 40,555 ★<br>5,316 ⑂ | `MIT License`<br>(Copyright (c) 2025 Donchitos) | 가능 | 11 MB | **인라인 셸 훅 실행** (`!`bash ...``)<br>Claude Code 전용 구조, 49개 에이전트 결합 과도함. | 영역 2 (HUD 템플릿 체크리스트 문서) | **설치 비권장**<br>(HUD 가이드 문서만 발췌) |
| **sickn33**<br>`game-art` | [sickn33/antigravity-awesome-skills](https://github.com/sickn33/antigravity-awesome-skills) | 50,125 ★<br>7,264 ⑂ | `MIT License`<br>(Copyright (c) 2026 sickn33) | 가능 | 585 MB<br>(초대형 모노레포) | 초대형 리포지토리(9,877 스킬), 자동설치 스크립트 다수.<br>내용은 179줄짜리 일반적 개론. | 영역 1 (기초 아트 의사결정 트리) | **조건부 / 비권장**<br>(설치 불필요, 텍스트 미흡) |
| **SpriteCook**<br>`spritecook-generate-sprites`<br>`animate-assets` | [spritecook/skills](https://github.com/spritecook/skills) | 62 ★<br>6 ⑂ | `MIT License` | 가능 | 328 KB | **외부 유료 서비스/크레딧 필수**.<br>SpriteCook 상용 MCP 서버 연결 요구. 데이터 외부 전송. | 영역 1 (클라우드 생성형 픽셀아트) | **설치 비권장**<br>(무료·로컬 원칙 위반) |
| **tristanmuzzu**<br>`pet` | [tristanmuzzu/Pets-for-Claude-Code](https://github.com/tristanmuzzu/Pets-for-Claude-Code) | 2 ★<br>0 ⑂ | `MIT License`<br>(Copyright (c) 2025 Tristan Muzzu) | 가능 | 5.9 MB | **개발 가이드가 아닌 외부 바이너리 토글러**.<br>스킬 로드 시 임의 셸 커맨드 실행 (`!`...``). | 없음 (데스크톱 펫 개발에 도움 안 됨) | **설치 비권장** |
| **Firzus**<br>`unity-ui`<br>`gamification` | [Firzus/agent-skills](https://github.com/Firzus/agent-skills) | 5 ★<br>1 ⑂ | `MIT License` | 가능 | 3.8 MB | **후보로 언급된 `hud-system` 부존재**.<br>`unity-ui`는 C#/Unity UI Toolkit 전용으로 웹/Electron 불일치. | 영역 4 (게이미피케이션 로직 개념) | **설치 비권장** |

---

## 3. 후보별 상세 보안 감사 및 위험 신호 원문 인용

### 3.1 `SpriteCook/skills` — 유료 크레딧 및 상용 외부 클라우드 의존성
- **위험 평가**: 우리 프로젝트의 대원칙인 **"무료·로컬 원칙, 유료 서비스 금지"**를 정면으로 위반합니다. 스킬 실행 시 로컬 알고리즘이나 규칙이 아닌 외부 유료 MCP 서버와 크레딧 시스템을 호출합니다.
- **원문 인용 (`skills/spritecook-generate-sprites/SKILL.md`)**:
  ```markdown
  Line 10: **Requires:** A connected SpriteCook MCP server. If disconnected, explain that connection is needed and use the host's native connection flow when authorized. Do not install software or change authentication settings as part of an art task.
  Line 18: - Check `list_generation_models` for current availability and prices. Nano Banana 2.1 retains NB2's base 12 / 18 / 30 credits at 1K / 2K / 4K at release.
  ```
- **원문 인용 (`skills/spritecook-workflow-essentials/SKILL.md`)**:
  ```markdown
  Line 22: 1. Call `get_credit_balance` once when you start SpriteCook work, and again before a batch or multi-asset generation.
  Line 27: 6. `get_credit_balance` also returns `account_handle` and a masked `account_email`.
  Line 49: - A failed job's credits are normally refunded, but the failure response can still show the pre-refund balance.
  ```
- **판정**: **완전 배제 (설치 비권장)**. 로컬 환경에서 단독 구동이 불가능하며 지속적인 유료 결제를 유도함.

---

### 3.2 `tristanmuzzu/Pets-for-Claude-Code` — 임의 셸 실행 및 개발 지침 부재
- **위험 평가**: 데스크톱 펫의 애니메이션, 상태 머신, Electron 윈도우 관리 지침을 제공하는 개발용 스킬이 아니라, 사전에 컴파일된 상용 바이너리(`Pipsqueak.exe` 또는 AppImage)를 실행하고 토글하는 14줄짜리 셸 래퍼 스크립트입니다. 스킬 로딩 시 인라인 셸 명령어(`!`)를 통해 로컬 환경을 탐색하고 실행합니다.
- **원문 인용 (`claude-plugin/skills/pet/SKILL.md`)**:
  ```markdown
  Line 8: The command below runs while this skill expands, so the pet reacts immediately and no terminal window opens.
  Line 10: !`p="$LOCALAPPDATA/Pipsqueak/pipsqueak.exe"; [ -x "$p" ] || p="$HOME/.local/bin/pipsqueak"; [ -x "$p" ] || p="$(command -v pipsqueak)"; [ -x "$p" ] || p="$(ls -1 "$HOME"/Applications/Pipsqueak*.AppImage "$HOME"/.local/bin/Pipsqueak*.AppImage 2>/dev/null | head -1)"; if [ -x "$p" ]; then "$p" control "$ARGUMENTS"; else echo "Pipsqueak is not installed. Get it from https://github.com/tristanmuzzu/Pipsqueak-Agent-Pets/releases"; fi`
  Line 12: Report the line above to the user verbatim and stop. Do not run any other command, and do not explain what the pet is unless asked.
  ```
- **판정**: **완전 배제 (설치 비권장)**. 개발에 필요한 기술적 가치가 전무하며 불필요한 바이너리 실행 시도 위험 내포.

---

### 3.3 `Donchitos/Claude-Code-Game-Studios` — 셸 훅 결합 및 과도한 에이전트 오케스트레이션
- **위험 평가**: Claude Code CLI 환경에 특화되어 설계된 대형 프레임워크로, SKILL.md 파일 내에 백틱 인라인 셸 실행 구문(`!bash ... yaml-helper.sh`)이 고정되어 있습니다. 일반적인 에이전트 환경이나 Antigravity 환경에서 실행 시 의도치 않은 서브프로세스 호출 및 환경 변수 오류를 일으킬 수 있습니다.
- **원문 인용 (`.claude/skills/ux-design/SKILL.md`)**:
  ```markdown
  Line 10: allowed-tools: Read, Glob, Grep, Write, Edit, AskUserQuestion, Agent, Bash(bash "*/.claude/skills/ux-design/../../hooks/yaml-helper.sh" resolve_config *)
  Line 12: !`bash "${CLAUDE_SKILL_DIR}/../../hooks/yaml-helper.sh" resolve_config --keys automation,workflow,docs.density`
  ```
- **원문 인용 (`.claude/hooks/update-check.sh`)**:
  ```bash
  Line 133: if command -v curl >/dev/null 2>&1; then
  Line 134:   remote_version=$(curl -fsSL --max-time 3 "https://raw.githubusercontent.com/Donchitos/Claude-Code-Game-Studios/main/VERSION" 2>/dev/null)
  ```
- **판정**: **설치 비권장 (부분 참조 가능)**. 스킬 패키지 전체 설치는 환경 오염과 셸 훅 부작용이 크므로 비권장합니다. 단, 포함된 `.claude/docs/templates/guidance/hud-design-guide.md`의 HUD 기획 템플릿(HUD Philosophy, Hierarchy)은 순수 텍스트 문서로서 기획 단계에 참고 가치가 높습니다.

---

### 3.4 `openai/plugins` — 라이선스 부재 및 스크립트 격리 필요성
- **위험 평가**: 리포지토리 루트에 `LICENSE` 파일이 존재하지 않아 라이선스 조건(저작권 및 재배포 규정)이 명확하지 않습니다. 또한 `scripts/` 폴더 내에 이미지 변환용 파이썬 스크립트들이 포함되어 있어, 스크립트를 직접 실행하지 않고 마크다운 프롬프트 규칙만 활용해야 합니다.
- **원문 인용 (`plugins/game-studio/skills/game-ui-frontend/SKILL.md`)**:
  ```markdown
  Line 10: Default assumption: build the game world in canvas or WebGL, and build text-heavy UI in DOM.
  Line 30: - no always-on full-width header plus multi-card body plus full-width footer layout
  Line 31: - no large center-screen or lower-middle overlays during normal movement
  Line 32: - no more than roughly 20-25% of the viewport covered by persistent HUD on desktop
  Line 33: - on mobile, collapse to a narrow stack or contextual chips before covering the playfield
  ```
- **판정**: **조건부 권장 (스크립트 제외, 텍스트 가이드라인만 채택)**. 웹 브라우저 게임에서 DOM과 캔버스를 분리하고 플레이필드를 보호하는 규칙은 Next.js 웹 앱 개발에 매우 유용합니다.

---

### 3.5 `gamedev-skills/awesome-gamedev-agent-skills` — 무결성 및 순수 설계 규칙 확인
- **보안 감사 결과**:
  - 외부 네트워크 전송 코드 없음 (Zero telemetry).
  - API 키 요구 없음, 결제/크레딧 없음.
  - 실행 파일 및 셸 인라인 훅 없음 (순수 Markdown 지침 및 레퍼런스).
  - 프롬프트 주입 또는 에이전트 규칙 탈취 문장 없음.
- **원문 인용 (`skills/disciplines/game-ui-ux/SKILL.md`)**:
  ```markdown
  Line 4: Engine-neutral design rules for game HUDs and menus: anchors and containers, scaling, safe areas, gamepad focus, HUDs driven by events instead of polling, and accessibility minimums.
  Line 12: - Building a HUD, a menu, an inventory or shop screen, or any overlay.
  Line 13: - Fixing UI that breaks at other resolutions, ignores safe areas, strands a gamepad user, or polls game state every frame.
  ```
- **원문 인용 (`skills/disciplines/game-feel/SKILL.md`)**:
  ```markdown
  Line 4: Adds engine-neutral juice to a working mechanic: trauma-based screen shake, hit-stop, eased tweens, squash and stretch, and knockback. Use when the game feels flat, weightless or not punchy, or hits and jumps should feel satisfying.
  Line 24: 1. Find the event hooks. Juice attaches to discrete events (hit, landed, picked_up, died). If the mechanic emits none, add signals or C# events first; never poll for them.
  Line 26: 2. Assign each event a tier, then fire that tier's bundle from one feedback(tier, pos) call so the whole game stays proportional.
  Line 30: 4. Ease everything that moves. Overshoot (back) for pops, ease-out for settling, ease-in only for anticipation.
  ```
- **판정**: **설치 강력 권장 (Verified Safe & High Quality)**.

---

## 4. 부족한 4대 영역별 최종 추천 및 갭(Gap) 분석

### 영역 1: 픽셀 아트 (스프라이트 일관성, 팔레트, 정수 배율 확대, 타일링, 애니메이션 프레임)
- **최종 추천**:
  1. **`sorawit-w/agent-skills`의 `pixel-art` (지침/레퍼런스 채택, 조건부)**
     - **선정 이유**: `references/anti-patterns.md`, `references/palettes.md`, `references/density.md`에 정의된 픽셀 아트 원칙이 매우 정교합니다. 인접 픽셀 색상 번짐(pillow shading) 방지, 고정 팔레트 램프 준수, 정수 배율 그리드(128~256 band) 준수 등 규칙이 명문화되어 있습니다.
  2. **`openai/plugins`의 `sprite-pipeline` (워크플로우 원칙 채택, 조건부)**
     - **선정 이유**: 단일 승인 프레임(Seed frame)을 기준으로 전신 스프라이트 스트립을 한 번에 추출하고, 바닥-중앙(bottom-center) 앵커를 고정하여 애니메이션 흔들림을 방지하는 정규화 워크플로우를 제공합니다.
- **갭(Gap) 분석**:
  - 기존 후보들은 생성 모델 프롬프트 또는 파이썬 후처리 스크립트에 치중되어 있어, **Web 프론트엔드(Next.js/React)에서의 픽셀 아트 렌더링 CSS(`image-rendering: pixelated`)**, **CSS 스프라이트 시트 애니메이션(`steps()`)**, **8x8 룸 타일맵 좌표계 매핑**에 대한 구체적 코딩 지침은 누락되어 있습니다.

---

### 영역 2: 게임형 화면과 HUD (전체 화면 장면 위에 HUD 오버레이, 모바일 터치 목표 크기, 가독성, 상태 표시, 메뉴 구조)
- **최종 추천**:
  1. **`gamedev-skills`의 `game-ui-ux` (1순위, 설치 권장)**
     - **선정 이유**: 앵커 기반 반응형 컨테이너 레이아웃, 모바일 노치/홈인디케이터 Safe-Area 계산 공식, 화면/메뉴 상태 스택(State Stack: Title → Room → Shop/Inventory 모달)을 체계적으로 규정합니다. 특히 매 프레임 폴링을 금지하고 이벤트 기반(`on_points_changed`, `on_quest_complete`)으로 HUD를 갱신하게 하는 규칙이 우리 프로젝트의 3초 주기 API 폴링과 완벽히 호환됩니다.
  2. **`openai/plugins`의 `game-ui-frontend` (2순위, 가이드 채택)**
     - **선정 이유**: 웹 브라우저 게임 환경에 특화되어 일반 대시보드 카드 레이아웃을 금지하고, 뷰포트의 20~25% 이하로 지속적 HUD 크기를 제한하며, 게임의 핵심 플레이필드(방 및 펫 영역)를 침범하지 않도록 보호하는 규칙이 명시되어 있습니다.

---

### 영역 3: 2D 스프라이트 애니메이션과 데스크톱 펫 (상태 머신, 창 이동, 경계 처리, 투명 윈도우)
- **최종 판정**: **"맞는 스킬이 없다 (No Matching Skill Exists)"**
- **근거**:
  - `tristanmuzzu/pet`: 외장 바이너리 토글러에 불과함.
  - `SpriteCook`: 외부 유료 MCP API 의존.
  - `gamedev-skills`: Godot/Unity 2D 물리 엔진 규칙만 존재할 뿐, macOS Electron 투명 프레임리스 윈도우(`transparent: true, frame: false`), 마우스 이벤트 통과(`setIgnoreMouseEvents`), 데스크톱 화면 경계(Screen bounds) 반사, Electron 메인-렌더러 IPC 창 이동(`win.setPosition()`)을 다루는 스킬은 전무합니다.
- **대안 제안**: 아래 **5.1절의 자체 지침(스킬 초안 목차)**을 수립하여 에이전트 지침으로 활용할 것을 권장합니다.

---

### 영역 4: 게임 느낌 (Juice — 피드백, 보상 연출, 사운드 없이도 되는 마이크로 인터랙션)
- **최종 추천**:
  1. **`gamedev-skills`의 `game-feel` (단독 1순위, 설치 강력 권장)**
     - **선정 이유**: 사운드가 없는 환경에서도 시각적 피드백만으로 극적인 타격감과 만족감을 주는 **트라우마 모델(Trauma-based screen shake: $trauma^2$ 감쇠 곡선)**, **히트스톱(Hit-stop / 마이크로 멈춤)**, **스쿼시 & 스트레치(Squash & Stretch)**, **오버슈트 이징(Back ease-out 팝 연출)**, **보상 숫자 팝업(+100P)** 레시피를 완벽하게 제공합니다.
     - 퀘스트 완료나 아이템 획득 시 진동/흔들림, 반동 이징, 팝업 텍스트 연출에 즉시 적용 가능합니다.

---

## 5. 부족한 영역 보완을 위한 자체 지침 초안 목차 (Project Custom Blueprint)

후보 스킬들이 충족하지 못하는 2개 영역에 대해 우리 프로젝트가 직접 구축해야 할 스킬 규격서의 목차를 제안합니다.

### 5.1 자체 지침 1: `desktop-pixel-pet` (macOS Electron 투명 데스크톱 펫)
```markdown
# desktop-pixel-pet: macOS Electron Transparent Pet Guide

1. Electron Transparent Window Architecture
   - Window config: { transparent: true, frame: false, alwaysOnTop: true, hasShadow: false }
   - Drag & Click-Through strategy:
     - Drag handle: -webkit-app-region: drag
     - Pet body click event vs transparent background pass-through: win.setIgnoreMouseEvents(true, { forward: true })
   - Multi-display and notch/dock bounds awareness: electron.screen.getPrimaryDisplay().workArea

2. 2D Sprite Animation Engine without Heavy Runtimes
   - Pure CSS Steps-based playback: animation: walk 0.8s steps(4) infinite;
   - Crisp pixel scaling: image-rendering: pixelated; transform: scale(2);
   - Direction flip: transform: scaleX(-1) (왼쪽/오른쪽 전환 시 원본 에셋 재사용)

3. Pet Behavior State Machine
   - Finite State Machine (FSM):
     - IDLE (숨쉬기, 두리번거리기, 타임아웃 10~20초)
     - WALK (목표 좌표 이동, 화면 좌우 경계 도달 시 반전)
     - STUDY / FOCUS (책상/노트북 모션, 작업 중 모드)
     - SLEEP (비활성 5분 이상 시 수면 모션)
     - DRAGGED (마우스 드래그 중 버둥거리는 프레임)
     - CELEBRATE (퀘스트 달성 알림 수신 시 점프 및 하트 파티클)
   - Edge collision & gravity: 바닥 작업표시줄/독(Dock) 상단 경계선 감지 및 안착

4. IPC & REST Gateway Binding
   - Local OpenClaw / Web API 연동:
     - 8초 타임아웃 방어 및 기본 대사 캐시
     - 퀘스트 완료 이벤트 IPC 전달 및 말풍선 오버레이
```

### 5.2 자체 지침 2: `pixel-web-gameui` (Next.js 모바일 룸 & HUD 규격)
```markdown
# pixel-web-gameui: React/Next.js Pixel Game View & HUD

1. Pixel-Perfect Canvas & DOM Rendering Rules
   - CSS globals: image-rendering: pixelated; (크롬/사파리 일관성)
   - 뷰포트 고정 및 터치 확대 방지: meta viewport user-scalable=no
   - 정수 배율(Integer Scaling): 16x16 / 32x32 타일을 2x, 3x, 4x 정수 배율로만 확대

2. 8x8 Grid Isometric/Orthographic Room Placement
   - 타일 그리드 좌표계 (0~7, 0~7) 수학 및 중복 배치 방지 규칙
   - Z-Index 정렬: zIndex = y * 8 + x (앞쪽 가구가 뒤쪽 가구를 덮도록 보장)
   - 모바일 터치 타겟: 1칸 터치 영역 최소 44x44px 가상 히트박스 확보

3. Playfield-Protecting Event-Driven HUD
   - 상단 칩: 포인트, 펫 상태 미니 바 (화면 면적 15% 이내)
   - 하단 내비게이션: 방명록, 상점, 배치 모드 토글 (모바일 safe-area-inset-bottom 반영)
   - 3초 폴링 최적화: 변경 감지 시에만 DOM 리렌더링 (shallow equal)

4. Soundless Juice (무음 타격감/보상 연출)
   - 포인트 획득 시 CSS @keyframes pop-overshoot (scale 1.0 -> 1.25 -> 1.0)
   - 룸 아이템 배치 완료 시 스쿼시 바운스 (scale 1.15, 0.85 -> 1.0)
   - 퀘스트 완료 시 화면 테두리 골드 플래시 및 부유 텍스트 (+50P float up & fade)
```

---

## 6. 총괄 관리자(Coordinator) 의사결정 권고안

1. **설치 승인 추천 (즉시 설치)**:
   - **`gamedev-skills`** 리포지토리에서 **`game-ui-ux`** 및 **`game-feel`** 2개 스킬.
   - *사유*: 안전성 무결점(순수 마크다운, 외부 의존성 없음), 10,000+ 스타로 검증됨, HUD 앵커링과 사운드 없는 피드백 연출에 즉시 적용 가능.

2. **발췌 참조 추천 (스킬 설치 없이 가이드 문서만 인용)**:
   - **`openai/plugins`**의 **`game-ui-frontend`**: 웹 브라우저 게임의 플레이필드 보호 수칙 (지속 HUD 25% 이하, 중앙부 보호).
   - **`sorawit-w/agent-skills`**의 **`pixel-art`** 중 `references/` (팔레트, 밀도, 안티패턴 규칙).
   - *사유*: 전체 스킬 설치 시 불필요한 이미지 생성기 훅이나 라이선스 불확실성을 피하고 알짜 설계 원칙만 취할 수 있음.

3. **도입 불허 대상 (절대 설치 금지)**:
   - **`SpriteCook/skills`**: 외부 유료 클라우드 크레딧 모델로 무료/로컬 프로젝트 원칙 위배.
   - **`tristanmuzzu/pet`**: 외장 바이너리 실행 래퍼로 보안 위험 및 개발 가치 전무.
   - **`Firzus/agent-skills`**: 후보 `hud-system` 부존재 및 Unity 종속.
   - **`sickn33`** 및 **`Donchitos`** 전체 리포지토리: 인라인 셸 스크립트 실행 위험 및 500MB+ 모노레포 비대화로 인한 환경 오염.

4. **자체 스킬 지침 수립 (권장)**:
   - 위 5절에서 제시한 `desktop-pixel-pet` 및 `pixel-web-gameui` 목차를 바탕으로, 우리 프로젝트 저장소 내 `docs/` 또는 `skills/`에 경량 지침을 작성하여 워커들에게 배포할 것을 건의합니다.
