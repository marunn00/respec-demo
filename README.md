# re:spec v2 (리스펙)

인사이드 아웃식 멀티 AI 펫 · 2.5D HD-2D 테라리움 · KASI 만세력 사주/목표 코칭 · macOS 바탕화면 동반자 펫 플랫폼.

사용자의 목표(`goal`: 공부·독서·운동·자격증·건강·여행·커스텀)와 일상(`life`: 사주·궁합·연애)마다 개별 AI 펫을 최대 8마리까지 입양할 수 있습니다. 2.5D 마인드 허브와 8×8 개별 펫방에서 64×64 4방향 픽셀 펫과 함께 성장·진화하며, 원하는 펫을 macOS 바탕화면 투명 창으로 꺼내 웹과 SSE로 실시간 동기화합니다.

---

## 👥 팀이 함께 만든 부분

| 팀원 | 맡은 부분 |
| :--- | :--- |
| Yujin (KYJ131) | 처음 시작하는 흐름과 마을 UI: 섬 인사 그림, 마을 이름, 별숲 라디오, 알과 날개, 자라는 마을, 메뉴 구조 |
| marunn00 | 마감을 대신 챙기는 펫: 마감 가져오기·알림, 회의 잡기, 시간표 (아래 v5 섹션) |
| 이수용 (LeesuY008) | 공부 펫(여우): 진단·커리큘럼, 가르치기, 미니 선생님, 복귀 퀘스트, 일용 → 이룡 → 삼룡 |
| 은지 (eunji) | 운동 펫(시바): 하루 버튼 하나, 3분 플랜 B, 아파서 쉬기, 연속 '주', 세 겹 안전장치 |
| [Anita909](https://github.com/Anita909/Projects/tree/4d9f44fa9c2a8c23f203d974856bcfb69dbc5089/ReSpec) | [독서 펫 책콩](docs/team/anita909/README.md) · 안경 쓴 토끼 그림, 하루 분량과 알림, 감상·사진 인증, 독서 퀴즈, 문장 기억과 완독 책장 |

누가 무엇을 어디에 만들었는지와 원본 설계 문서는 [`docs/team/README.md`](docs/team/README.md)에 있습니다.

---

## 🗓️ v5 추가 기능: 마감을 대신 챙기는 펫 (marunn00)

marunn00이 [marunn00/respec-demo](https://github.com/marunn00/respec-demo)에서 `main`(`e0ad5bc`) 위에 새 폴더로 붙여 만든 기능이며, 커밋 작성자를 그대로 두고 이 저장소로 합쳤습니다. API 규칙은 `docs/CONTRACT-v5.md`에 있습니다.

| 기능 | 새 폴더 |
| :--- | :--- |
| LMS 캘린더 피드·`.ics`·카톡 대화·메일에서 마감 가져오기, 승인 카드 | `apps/web/src/lib/ingest/`, `apps/web/src/app/api/ingest/`, `apps/web/src/components/connect/`, `apps/web/src/app/(app)/connect/` |
| 연락 상대(교수·조교·팀원) 캐릭터 | `apps/web/src/lib/contacts/`, `apps/web/src/app/api/contacts/` |
| 마감 알림·아침 브리핑·시작 시각·미루기·메일 초안 | `apps/web/src/lib/deadlines/`, `apps/web/src/app/api/{deadlines,brief}/`, `apps/web/src/app/api/tasks/[id]/{start-slots,start-at,snooze}/`, `apps/web/src/components/deadlines/` |
| 팀 회의 시간 잡기(펫끼리 바쁨/빔만 교환) | `apps/web/src/lib/meeting/`, `apps/web/src/app/api/{meetings,meet}/`, `apps/web/src/components/meeting/`, `apps/web/src/app/meet/` |
| 원클릭 실행·Render 배포 | `deploy/`, `render.yaml` |

기존 파일은 연결에 필요한 곳만 고쳤습니다: `prisma/schema.prisma`(새 모델과 `Task` 선택 필드), 홈 화면(`components/home/*`), 에이전트 루프(`lib/life/*`), `lib/tasks.ts`, `lib/apiClient.ts`.

### 원클릭 실행

```bash
npm run start:demo        # macOS: deploy/start-demo.command 더블클릭, Windows: deploy/start-demo.bat
npm run reset:db          # 데모 데이터 초기화
```

### Render 무료 호스팅 (marunn00/respec-demo 기준)

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/marunn00/respec-demo)

Render 로그인 후 **Apply**를 누르면 빌드와 데모 시드(`demo`/`jisu`/`minsu`)가 자동으로 진행됩니다. 무료 플랜은 15분간 접속이 없으면 절전되고, 다시 접속하면 첫 로딩에 약 30초가 걸립니다.

---

## 🖼️ 프리뷰 (v2 반응형 UI)

| 모바일 마인드 허브 (390px) | 낮 펫방 (390px) | 밤 무드등 펫방 (390px) | 데스크톱 마인드 허브 (1440px) |
| :---: | :---: | :---: | :---: |
| ![모바일 마인드 허브](docs/ui-shots/v2/02-hub-390.png) | ![낮 펫방](docs/ui-shots/v2/04-room-day-390.png) | ![밤 무드등 펫방](docs/ui-shots/v2/06-room-night-390.png) | ![데스크톱 마인드 허브](docs/ui-shots/v2/16-hub-1440.png) |

---

## 🌟 핵심 기능

1. **64×64 4방향 픽셀 펫 & 포켓봉크식 카메라 상대 방향 전환 (`@respec/pixel-engine`)**
   - 6종(`fox`, `cat`, `owl`, `dragon`, `shiba`, `spirit`) × 3진화 형태(Form I~III) × 4방향(`front`/`back`/`left`/`right`) 고디테일 64×64 스프라이트를 지원합니다.
   - 착용품 13종과 진화 파츠가 방향별로 레이어링되며(`back` 뷰에서는 얼굴 장식을 숨기고 망토·가방·날개·꼬리를 등 위로 배치), 웹 3D 카메라 yaw와 펫 이동 방향에 따라 `0.175 rad` 히스테리시스로 4방향이 자연스럽게 전환됩니다.
   - SSR·브라우저·Electron 모두 동일한 pure-TS PNG 인코더를 사용해 Hydration 불일치 없이 픽셀 100% 일관성을 유지합니다.

2. **HD-2D 테라리움 · 마인드 허브 · 실시간 4시간대 조명**
   - 스카이 돔 셰이더, 코너 트림/걸레받이, 창문 빛줄기·바닥 빛 고임·환경 입자 44개 풀링으로 아늑한 디오라마 공간을 구성합니다.
   - `[실시간 | 아침 | 낮 | 노을 | 밤]` 시간대 토글과 연동해 밤 시간대 조도 및 실내 `PointLight` 무드등을 자동 조절합니다.
   - 마인드 허브는 다층 아일랜드·회로 도관·카테고리별 회전 기억 구슬(Memory Orbs)로 구성되며, 허브↔방 카메라 줌 전환, 단일 rAF 말풍선 앵커 동기화, 세로 모바일(`390px`) 프레이밍을 지원합니다.

3. **투트랙 멀티 펫 · 목표 플랜 · +50% 인증 보너스**
   - 만 14세 미만 가입을 차단(`birthYear` 필수, 403 `under_age`)하고, 사용자당 최대 8마리의 `goal`/`life` 펫을 운영할 수 있습니다.
   - `POST /api/pets/[id]/plan`으로 단계별 목표 플랜을 설계·조정하고 확정 시 할 일을 자동 생성합니다.
   - 한 줄 회고 또는 인증 사진 첨부 완료 시 `+50%` 포인트/XP 보너스를 지급하며, `PointLog.taskId` 유니크 제약으로 중복 보상을 방지합니다. 반응형 리포트 시트, 말풍선 CTA, 대화 기록 패널(`ChatHistoryPanel`)을 제공합니다.

4. **KASI 만세력 정밀 사주·궁합 엔진 (`@fullstackfamily/manseryeok`)**
   - KASI 양/음력 변환과 진태양시 `-30분` 보정을 적용한 결정론적 서버 엔진(`saju.ts`)이 간지·오행을 정확히 계산해 LLM 날짜/명식 환각을 제거합니다.
   - 사주·궁합 리포트와 펫 대사는 이해하기 쉬운 일상 한국어로 작성되며, 원할 때 전문가용 원국 명식표 토글로 세부 간지를 확인할 수 있습니다. 라이프 펫 보상은 하루 2회(`dailyRewardLimit = 2`)로 제한됩니다.

5. **행동 가중치 진화 & Evolution Dex · 혼합형 상점 & 8×8 방 편집**
   - Lv.5(`200 XP`) 또는 7일 스트릭 달성 시 Form II, Lv.10(`450 XP`) 달성 시 Form III 진화가 열리며, 야간 완료·인증 횟수·스트릭·오행 가중치가 희귀도(`common`~`shiny`)와 변형에 반영되어 `EvolutionLog` 도감에 영구 기록됩니다.
   - `room_theme`은 계정당 1회 해금, `furniture`/`wearable`은 개수제 소유로 여러 방·펫 간 회수(`recall`) 및 이동(`move_place`)이 가능하며 친구 방 방문을 지원합니다.

6. **로컬 우선 LLM 오케스트레이터 & 안전 사전 필터**
   - Primary로 DGX Spark `qwen3.8-27b`(동시성 max 2)를 호출하고, 타임아웃·`429`·API 키 미설정 시 로컬 Ollama(`gemma4:e4b`) → 템플릿 순으로 자동 폴백합니다.
   - 자살·자해·섭식장애 위험 발화는 LLM 호출 전에 서버가 즉시 차단해 도움 기관(109 / 1577-0199 / 1388)을 안내하고 `ChatMessage` DB에 저장하지 않습니다.

7. **macOS Electron Thin Client & 바탕화면 투명 펫**
   - 메뉴바 트레이, 서버 연결 설정/복구, `/api/events/stream` SSE 지수 백오프 재연결을 지원합니다.
   - Dock 회피 바탕화면 투명 펫 창(`128×128` 캔버스)이 웹과 동일한 64×64 4방향 스프라이트로 이동·휴식·수면·호버 정지·드래그·축하 FSM을 실행합니다.

---

## 🛠️ 기술 스택

| 영역 | 기술 스택 |
| :--- | :--- |
| **Web / Frontend** | Next.js `15.5`, React `19.1`, TypeScript `5`, Three.js `0.187` |
| **Backend / DB** | Next.js Route Handlers, Zod `4`, Prisma `6`, SQLite |
| **Pixel Engine** | 공용 64×64 4방향 Pure-TS PNG 합성기 (`@respec/pixel-engine`) |
| **Saju Engine** | `@fullstackfamily/manseryeok` (KASI 양/음력 · 진태양시 `-30m` 보정) |
| **AI / LLM** | OpenAI 호환 API (DGX Spark `qwen3.8-27b`) + Ollama (`gemma4:e4b`) 폴백, `@modelcontextprotocol/sdk` |
| **Desktop** | Electron `45`, `electron-builder` (macOS `.app` / `.dmg`) |
| **Testing** | Vitest `5` (웹 + 픽셀 엔진), Node `node --test` (데스크톱), Bash/Chromium 감사 스크립트 |

---

## 📁 프로젝트 구조 (Monorepo Structure)

```text
damagochi/
├── packages/
│   └── pixel-engine/            # 공용 64×64 4방향 픽셀 합성기 (웹 빌보드 + Electron 공용)
│       └── src/
│           ├── primitives.ts    # 음영·곡선·팔레트 램프·외곽선 래스터 프리미티브
│           ├── speciesSprites.ts# 6종 × 3진화 × 3기준 뷰(front/back/side) 64×64 드로잉
│           ├── parts.ts         # 4방향 표정·13종 착용품·진화 파츠·이펙트 레이어링
│           └── compositor.ts    # Pure-TS PNG Data URL & 캔버스 프레임 합성
├── apps/
│   ├── web/                     # Next.js 15 + Three.js + Prisma 6 통합 웹 서버
│   │   ├── src/app/             # 엔트리(/), 2.5D 허브·마이룸(/hub), REST/SSE API
│   │   ├── src/scene/           # Three.js HD-2D 디오라마, 4방향 빌보드, 4시간대 조명
│   │   ├── src/components/      # HUD, 모달, Goal/Life/ChatHistory/Shop/RoomEditor 패널
│   │   ├── src/lib/             # LLM 오케스트레이터, KASI 만세력 사주, 진화, 상점, 안전 필터
│   │   ├── prisma/              # SQLite 스키마(schema.prisma) & v2 시드(seed.ts)
│   │   └── tests/               # Vitest 단위/통합/API/UI 테스트 스위트
│   └── desktop/                 # Electron 기반 macOS Thin Client & 바탕화면 투명 펫
│       ├── main.js              # 트레이, 투명 펫 창 제어, SSE 구독
│       ├── fsm.js               # 이동·휴식·수면·호버 정지·드래그·축하 FSM
│       ├── connection.js        # 헬스체크, SSE 지수 백오프 재연결, 타임아웃 가드
│       ├── renderer/            # 연결 화면 & 128×128 4방향 투명 펫 미니 패널
│       └── test/                # Node test runner 단위 테스트
├── scripts/
│   ├── demo-check-v2.sh         # v2 E2E API 스모크 검증 (SSE/진화/상점/안전)
│   ├── walkthrough-v2.mjs       # 390/768/1440 반응형 & WebGL 헤드리스 시각 감사
│   └── measure-v2-llm.py        # qwen3.8-27b / Ollama(gemma4:e4b) 폴백 실측
└── docs/
    ├── demo-script-v2.md        # 5분 사전 점검 & 3분 라이브 시연 대본
    ├── model-comparison-v2.md   # v2 LLM 품질 및 폴백 실측 보고서
    ├── ui-shots/v2/             # 390/768/1440 반응형 시각 검증 스크린샷
    └── superpowers/specs/       # v2 설계서 및 상용 고도화 로드맵 스펙
```

---

## 🚀 빠른 시작 & 환경변수 설정

### 1. 의존성 설치
```bash
npm install
# npm allowScripts 정책으로 Electron 바이너리가 생략된 환경에서는 아래 명령을 실행하세요:
node node_modules/electron/install.js
```

### 2. 환경변수 설정 (`apps/web/.env`)
루트의 `.env.example`을 복사한 뒤 환경에 맞게 수정합니다.

```bash
cp .env.example apps/web/.env
```

| 변수명 | 기본값 (`.env.example`) | 설명 |
| :--- | :--- | :--- |
| `DATABASE_URL` | `"file:./dev.db"` | Prisma SQLite 데이터베이스 경로 |
| `PORT` | `3000` | Next.js 웹 서버 포트 |
| `PUBLIC_HOST` | `localhost` | QR 코드·클라이언트 접속용 공개 호스트 |
| `LLM_BASE_URL` | `https://spark-b451.tail93f700.ts.net/v1` | Primary OpenAI 호환 LLM 엔드포인트 |
| `LLM_API_KEY` | *(빈 값)* | Spark API 키 (미설정 또는 장애 시 Ollama로 자동 폴백) |
| `LLM_MODEL` | `qwen3.8-27b` | Primary LLM 모델명 |
| `OLLAMA_URL` | `http://localhost:11434` | 로컬 폴백 Ollama 서버 주소 |
| `OLLAMA_MODEL` | `gemma4:e4b` | 로컬 폴백 Ollama 모델명 |

### 3. DB 초기화 및 실행
```bash
# 1) SQLite 스키마 반영 및 v2 데모 시드 주입 (demo, jisu, minsu)
cd apps/web && npx prisma db push --force-reset && npm run seed && cd ../..

# 2) 통합 웹 서버 실행 (Next.js, 0.0.0.0:3000)
npm run dev:web

# 3) macOS 데스크톱 펫 Thin Client 실행 (Electron)
npm run dev:desktop

# 4) macOS 설치 패키지(.app / .dmg) 빌드
npm run build:desktop:mac
```

---

## 🧪 테스트 및 검증

```bash
# 웹 + 픽셀 엔진 전체 테스트 (Vitest 18개 파일 / 107개 테스트) · 타입체크 · 린트 · 빌드
cd apps/web && npm test && npx tsc --noEmit && npm run lint && npm run build && cd ../..

# 데스크톱 클라이언트 테스트 (Node test runner, 16개 테스트)
npm --prefix apps/desktop test

# v2 E2E API 스모크 체크 (웹 서버 실행 상태에서 수행)
npm run check -- http://localhost:3000

# 390/768/1440 반응형 헤드리스 시각 감사 & LLM 실측
PORT=3000 node scripts/walkthrough-v2.mjs
python3 scripts/measure-v2-llm.py
```

---

## 🗺️ 상용 런칭 준비 로드맵

- [x] **Step 1:** 64×64 4방향 고디테일 픽셀 펫 · 카메라 상대 방향 전환 · HD-2D 테라리움 & 마인드 허브 고도화
- [ ] **Step 2:** 상용 UX/UI 리파인 · 상점/옷장 실제 픽셀 썸네일 & 3D 방 편집 고스트 배치 미리보기
- [ ] **Step 3:** 진화 시네마틱 & 미파괴 시뮬레이터 · 인터랙티브 가구/터치 AI & Web Audio 효과음
- [ ] **Step 4:** 3계층 AI 장기 기억 & 멀티 액션 비서 엔진 · OpenClaw MCP 브리지 연동

---

## 📚 주요 문서

- [상용 고도화 마스터플랜 및 Step 1 설계서](docs/superpowers/specs/2026-11-30-commercial-step1-design.md)
- [re:spec v2 전체 설계서](docs/superpowers/specs/2026-11-30-respec-v2-design.md)
- [v2 3분 라이브 시연 대본 및 런북](docs/demo-script-v2.md)
- [v2 LLM 품질 및 폴백 실측 보고서](docs/model-comparison-v2.md)
