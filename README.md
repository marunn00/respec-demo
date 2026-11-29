# re:spec v2 (리스펙)

인사이드 아웃식 멀티 AI 펫 · 2.5D HD-2D 테라리움 · 실시간 현실 시간 연동 · macOS 바탕화면 동반자 펫 플랫폼.

사용자의 목표(`goal` 트랙: 공부·자격증·건강·여행·커스텀)와 일상(`life` 트랙: 사주·궁합·연애)마다 개별 AI 펫을 입양하고, 2.5D 마인드 허브와 8×8 개별 펫방에서 함께 성장·진화하며, 원하는 펫을 macOS 바탕화면 투명 창으로 꺼내 모바일/웹과 SSE로 실시간 동기화합니다.

---

## 📁 프로젝트 구성 (Monorepo Structure)

```text
damagochi/
├── packages/
│   └── pixel-engine/            # 공용 48×48 2D 픽셀 파츠 합성기 (웹 빌보드 + Electron 공용)
├── apps/
│   ├── web/                     # Next.js 15 + React 19 + Three.js 2.5D + Prisma 6 + SQLite
│   │   ├── src/app/             # 엔트리(/), 2.5D 허브·마이룸(/hub), REST/SSE API
│   │   ├── src/scene/           # 순수 Three.js 2.5D 디오라마, 실시간 4시간대 조명, 3D 가구
│   │   ├── src/lib/             # LLM 오케스트레이터(qwen3.8-27b/Ollama), 만세력, 진화, 상점, 안전 필터
│   │   ├── prisma/              # SQLite 스키마(schema.prisma) & v2 데모 시드(seed.ts)
│   │   └── tests/               # Vitest 단위/통합/API/UI 테스트 스위트
│   └── desktop/                 # Electron 기반 macOS Thin Client (메인 창 + 트레이 + 바탕화면 투명 펫)
│       ├── main.js              # 트레이, 서버 연결/재연결, 투명 펫 창 제어, SSE 구독
│       ├── fsm.js               # 바탕화면 펫 이동·휴식·수면·호버정지·드래그·축하 FSM
│       ├── connection.js        # 서버 헬스체크, SSE 지수 백오프 재연결, 타임아웃 가드
│       ├── renderer/            # 오프라인 연결 설정 화면 & 투명 펫 미니 말풍선/태스크 패널
│       └── test/                # Node test runner 기반 데스크톱 단위 테스트
├── scripts/
│   ├── demo-check-v2.sh         # v2 E2E API 스모크 검증 (재실행 가능, SSE/진화/상점/안전 포함)
│   ├── walkthrough-v2.mjs       # 헤드리스 Chromium 390/768/1440 반응형 & WebGL 시각 감사
│   └── measure-v2-llm.py        # qwen3.8-27b / Ollama(gemma4:e4b) + 429 폴백 실측 스크립트
└── docs/
    ├── demo-script-v2.md        # 5분 사전 점검 & 3분 라이브 시연 대본
    ├── model-comparison-v2.md   # v2 LLM 품질 및 폴백 실측 보고서
    ├── ui-shots/v2/             # 390/768/1440 반응형 시각 검증 스크린샷
    └── superpowers/specs/       # v2 설계서 (2026-11-30-respec-v2-design.md)
```

---

## 🚀 설치 및 실행 명령어

### 0. 의존성 및 Electron 바이너리 준비
```bash
npm install
# npm allowScripts 정책으로 Electron 바이너리가 생략된 호스트에서는 아래 명령으로 로컬 바이너리 설치:
node node_modules/electron/install.js
```

### 1. 환경변수 설정 (`apps/web/.env`)
```env
DATABASE_URL="file:./dev.db"
# DGX Spark qwen3.8-27b 연동 시 주입 (미설정 시 맥북 로컬 Ollama gemma4:e4b로 자동 폴백)
# LLM_API_KEY="<your-spark-api-key>"
```

### 2. 주요 실행 명령어 (저장소 루트 기준)
```bash
# 1) DB 초기화 및 v2 데모 시드 주입 (demo, jisu, minsu)
cd apps/web && npx prisma db push --force-reset && npm run seed && cd ../..

# 2) 통합 웹 서버 실행 (Next.js, 0.0.0.0:3000 바인딩)
npm run dev:web

# 3) macOS 데스크톱 펫 Thin Client 실행 (Electron)
npm run dev:desktop

# 4) macOS 설치 패키지(.app / .dmg) 빌드
npm run build:desktop:mac

# 5) 단위/통합 테스트 + 타입체크 + 린트 + 프로덕션 빌드
cd apps/web && npm test && npx tsc --noEmit && npm run lint && npm run build && cd ../..
node --test apps/desktop/test/*.test.js

# 6) v2 E2E 스모크 체크 (실행 중인 서버 대상, 연속 2회 재실행 가능)
npm run check -- http://localhost:3000

# 7) 반응형(390/768/1440) 헤드리스 Chromium 시각 감사 & LLM 실측
PORT=3000 node scripts/walkthrough-v2.mjs
python3 scripts/measure-v2-llm.py
```

---

## 🌟 v2 핵심 기능 및 아키텍처

1. **투트랙 멀티 펫 & 연령 게이트**:
   - 만 14세 미만 가입 차단(`birthYear` 필수, 403 `under_age`).
   - 사용자당 최대 8마리의 목표(`goal`) · 라이프(`life`) 펫을 입양하고 2.5D 마인드 허브에서 함께 관리.
2. **목표 플랜 · +50% 인증 보너스 · 원장 멱등성**:
   - `POST /api/pets/[id]/plan`으로 단계별 계획 설계 및 조정, 확정 시 할 일 자동 생성.
   - 한 줄 회고 또는 인증 사진 첨부 시 `+50%` 포인트/XP 보너스 지급, `PointLog.taskId` 유니크 제약으로 중복 완료 시에도 1회만 보상.
3. **행동 가중치 기반 진화 & Evolution Dex**:
   - Lv.5(200 XP) 또는 7일 연속 달성 시 Form II, Lv.10(450 XP) 시 Form III 진화 가능.
   - 야간 완료, 인증 횟수, 스트릭, 사주 오행이 희귀도(`common`~`shiny`)와 파츠 변형 확률에 반영되며 `EvolutionLog` 도감에 영구 기록.
4. **결정론적 만세력 사주·궁합 & 일일 보상 상한**:
   - 날짜·간지·오행 계산은 서버 결정론적 엔진(`saju.ts`)이 담당하여 LLM 계산 환각을 제거하고, 라이프 펫 보상은 하루 2회(`dailyRewardLimit = 2`)로 제한.
5. **혼합형 상점 · 8×8 3D 방 편집 & 실시간 시간대 조명**:
   - `room_theme`은 계정당 1회 해금(중복 구매 409 `already_owned`), `furniture`/`wearable`은 개수제(`quantity`) 소유 및 펫/방 간 회수·이동(`recall` / `move_place`) 지원.
   - 로컬 시계 연동(`[실시간 | 아침 | 낮 | 노을 | 밤]` 토글 포함)으로 밤 시간대 실내 `PointLight` 무드등 자동 점등.
6. **`qwen3.8-27b` + Ollama 자동 폴백 & 안전 사전 필터**:
   - Spark 동시성 세마포어(max 2) + 타임아웃/429 시 로컬 Ollama(`gemma4:e4b`) → 템플릿 자동 폴백.
   - 자살·자해·섭식장애 발화는 LLM 호출 전에 서버가 즉시 차단(109 / 1577-0199 / 1388 안내)하며 `ChatMessage` DB에 저장하지 않음.
7. **macOS Electron Thin Client & SSE 실시간 동기화**:
   - 웹 UI와 동일한 공용 2D 픽셀 파츠 합성기(`@respec/pixel-engine`)를 사용해 진화 형태·착용 악세서리를 100% 동일하게 바탕화면 투명 창에 렌더링하며 `/api/events/stream` SSE로 즉시 동기화.

---

## 📚 주요 문서 링크

- [v2 3분 라이브 시연 대본 및 런북 (docs/demo-script-v2.md)](docs/demo-script-v2.md)
- [v2 LLM 품질 및 폴백 실측 보고서 (docs/model-comparison-v2.md)](docs/model-comparison-v2.md)
- [v2 전체 설계서 (docs/superpowers/specs/2026-11-30-respec-v2-design.md)](docs/superpowers/specs/2026-11-30-respec-v2-design.md)
