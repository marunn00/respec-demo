# re:spec v2 (리스펙) — 공유 데모 버전

최종 통합 캐릭터 **루미(Lumi)** 와 함께 **반려동물 일상 케어 기록**과 **학습·일정 관리**를 하나의 2.5D/3D 디오라마 공간에서 즐기는 AI 동반자 데모 프로젝트입니다.

비개발자·팀원·심사위원 누구나 복잡한 설정 없이 **한 번의 클릭(또는 명령어 1줄)** 로 로컬에서 똑같이 실행해 볼 수 있도록 구성했습니다.

---

## 1. 30초 "딸깍" 실행 방법

> **사전 준비:** [Node.js 20 이상(LTS)](https://nodejs.org)만 설치되어 있으면 됩니다. 별도 DB 설치나 API 키가 없어도 바로 동작합니다.

### 방법 A. 더블클릭으로 실행 (추천)

1. GitHub 오른쪽 위 **`<> Code` → `Download ZIP`** 으로 내려받아 압축을 풉니다. (또는 `git clone`)
2. 운영체제에 맞는 파일을 **더블클릭**합니다.
   - **macOS:** `start-demo.command` 더블클릭
   - **Windows:** `start-demo.bat` 더블클릭
3. 터미널 창이 열리며 **패키지 설치 → `.env` 자동 생성 → 데모 DB 시드 → 서버 시작 → 브라우저 자동 열기(`http://localhost:3000`)** 까지 한 번에 진행됩니다.

> macOS에서 처음 실행할 때 보안 경고가 뜨면 `start-demo.command`를 **우클릭 → 열기**하거나, 아래 방법 B 명령어를 붙여 넣으세요.

### 방법 B. 터미널 명령어 1줄로 실행

```bash
git clone https://github.com/marunn00/respec-demo.git && cd respec-demo && npm run start:demo
```

이미 폴더를 내려받았다면 프로젝트 폴더 안에서 아래 한 줄만 실행하면 됩니다.

```bash
npm run start:demo
```

- 서버 종료: 실행 중인 터미널 창에서 `Ctrl + C`
- 데모 데이터를 처음 상태로 되돌리고 싶을 때: `npm run reset:db`
- 서버는 켜지 않고 초기 설치·DB 준비만 먼저 하고 싶을 때: `npm run setup`

### 방법 C. Render 클라우드 상시 호스팅 (무료 플랜)

Mac/PC를 꺼 두어도 웹 URL로 누구나 접속할 수 있도록 `render.yaml` Blueprint가 포함되어 있습니다.

1. [![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/marunn00/respec-demo)
2. Render 로그인(GitHub 연동) 후 **Apply** 를 클릭하면 자동으로 빌드 및 데모 DB 시드가 진행됩니다.
3. 무료 플랜 특성상 15분간 접속이 없으면 절전되며, 재접속 시 초기 로딩이 약 30초 소요될 수 있습니다(재시작 시 데모 계정 `demo`/`jisu`/`minsu`는 자동 복구됩니다).

---

## 2. 1분 체험 가이드

브라우저에서 `http://localhost:3000` 이 열리면 아래 **기본 데모 계정** 중 하나를 클릭해 바로 입장할 수 있습니다.

| 데모 계정 | 체험 포인트 |
| :--- | :--- |
| **`demo`** *(추천)* | 공부·다이어트·사주 펫, 반려동물 케어·학습 일정·외부연동 패널 전체 체험 |
| **`jisu`** | 친구 방 방문·방명록 데모 |
| **`minsu`** | 여행·천문대 테마 데모 |

### 화면별 둘러보기 순서

1. **최종 캐릭터 루미(Lumi) 확인 및 생성**
   - 첫 입장 화면에서 대표 캐릭터 **루미**를 바로 볼 수 있습니다.
   - 허브 상단 `+` 버튼으로 새 캐릭터를 만들 때도 `루미`가 대표 1순위로 제공됩니다.
2. **상단 `외부연동` → `반려동물` 탭**
   - 실시간 날씨 기반 **산책 안전 지수**(Open-Meteo 연동) 확인
   - **24시 동물병원 지도**(OpenStreetMap 연동) 바로가기
   - 보호자 관찰 기록을 병원 제출용 텍스트로 정리하는 **문진 요약표 복사**
   - 행동·훈련 도움 카드 조회 및 사용자 수락 시 루틴 편입
3. **상단 `외부연동` → `학습·일정` 탭**
   - 2025~2027 한국 공휴일 및 학기/시험/방학 모드 반영
   - 4문항 **학습 성향 진단**(벼락치기형·모범생형·과목 몰입형) 및 점진적 공부 보상
   - **iPad 필기 PDF 로컬 해시 인증**(파일 원본 업로드 없이 변경분만 검증)
   - Apple 캘린더·Google 캘린더 호환 **`.ics` 일정 파일 내보내기**
4. **상단 `스튜디오` → `월드` 탭 (3D 렌더링 고도화)**
   - **3종 레퍼런스 프리셋**(지브리 해안 / 동물의 숲 / 픽셀 디오라마) 전환
   - 하늘색을 해치지 않는 수채화 후처리, 2048 그림자, 해안 갈매기·전구 가랜드·원경 범선, 실내 창밖 해안 뷰와 **실시간 날씨 3D 배경 동기화** 체험
5. **기존 핵심 기능**
   - 목표 플랜 생성 & `+50%` 인증 보너스, KASI 만세력 사주·궁합(쉬운 일상 한국어 + 전문가 원국표 토글), 8×8 방 꾸미기, 행동 가중치 진화 도감

---

## 3. 화면 프리뷰

| 모바일 마인드 허브 (390px) | 낮 펫방 (390px) | 밤 무드등 펫방 (390px) | 데스크톱 마인드 허브 (1440px) |
| :---: | :---: | :---: | :---: |
| ![모바일 마인드 허브](docs/ui-shots/v2/02-hub-390.png) | ![낮 펫방](docs/ui-shots/v2/04-room-day-390.png) | ![밤 무드등 펫방](docs/ui-shots/v2/06-room-night-390.png) | ![데스크톱 마인드 허브](docs/ui-shots/v2/16-hub-1440.png) |

---

## 4. 외부 Ollama AI 서버 연결 (선택 사항)

기본 설정에서는 외부 AI 키나 로컬 Ollama가 없어도 **안전 템플릿 모드**로 모든 화면과 기능이 정상 동작합니다.

기존에 운영 중인 **외부 Ollama 서버**를 연결하려면 `apps/web/.env` 파일에서 아래 3줄만 수정한 뒤 서버를 다시 시작하세요.

```env
OLLAMA_URL=https://your-external-ollama.example.com
OLLAMA_API_KEY=your-bearer-token-if-needed
OLLAMA_MODEL=gemma4:e4b
```

- 연결 상태 확인: `http://localhost:3000/api/health` 또는 허브 상단 `외부연동 → 학습·일정` 하단 상태 배지(`외부 서버` / `로컬 대기`)

---

## 5. 안전 및 정책 원칙

| 원칙 | 적용 내용 |
| :--- | :--- |
| **수의학 지식 완전 제외** | 프롬프트·지식 카드·산책 안내·문진표 전체에서 진단·치료·처방 조언을 제거하고, **보호자 관찰 기록과 24시 동물병원 연결 전용**으로 제한합니다. |
| **응급 7대 신호 사전 차단** | 초콜릿 섭취·호흡곤란·경련 등 고위험 입력은 AI 호출 전에 규칙 기반으로 즉시 차단하고 응급 병원 방문을 안내합니다. |
| **결정론적 보상 & 연령 기준** | 포인트·XP는 서버 규칙과 중복 방지 트랜잭션으로만 지급하며, 만 14세 미만 가입 제한과 자해·위험 발화 사전 차단(109/1577-0199/1388 안내)을 적용합니다. |

---

## 6. 폴더별 모듈 구조 (팀원·AI 협업용)

기능별로 `packages/` 아래 독립 폴더로 분리되어 있어, 팀원이나 AI 에이전트가 자기 담당 폴더만 수정·검증한 뒤 병합할 수 있습니다.

```text
respecDev-work/
├── start-demo.command             # macOS 더블클릭 원클릭 실행기
├── start-demo.bat                 # Windows 더블클릭 원클릭 실행기
├── scripts/quickstart.sh          # 설치·.env·DB 시드·서버 실행 자동화 스크립트
├── packages/
│   ├── domain-pet-care/           # 반려동물 관찰 문진표, 훈련 카드 10종, 산책 안전 지수, 비수의학 가드
│   ├── domain-study-schedule/     # 한국 공휴일(2025~2027), 학습 성향 진단, PDF 해시 인증, .ics 내보내기
│   ├── open-connectors/           # Open-Meteo 기상, OSM 동물병원, NEIS/로컬 프로브 어댑터
│   ├── character-pack/            # 최종 캐릭터 루미(Lumi) 등 캐릭터 팩 정의
│   ├── pixel-engine/              # 64×64 4방향 Pure-TS 픽셀 스프라이트 합성기
│   ├── dialogue-director/         # 캐릭터 대화 톤·연출 디렉터
│   ├── feature-contract/          # 도메인 공통 타입·인터페이스 계약
│   └── ollama-kit/                # Ollama 모델파일·평가 데이터셋·분류 기준
├── apps/
│   ├── web/                       # Next.js 15 + Three.js + Prisma(SQLite) 통합 웹 서버
│   └── desktop/                   # macOS Electron 바탕화면 투명 펫 클라이언트 (선택)
└── docs/                          # 설계서, 시연 대본, 반응형 스크린샷
```

---

## 7. 개발자용 검증 명령어

```bash
# TypeScript 타입 검사
npm run typecheck

# 전체 자동 테스트 (Vitest 27개 파일 / 243개 테스트)
npm test

# macOS 데스크톱 펫 실행 / 빌드 (선택)
npm run dev:desktop
npm run build:desktop:mac
```

---

## 8. 자주 겪는 문제

- **`node: command not found`가 떠요:** [nodejs.org](https://nodejs.org)에서 Node.js 20 이상(LTS)을 설치한 뒤 터미널을 다시 열고 실행해 주세요.
- **이미 3000번 포트를 사용 중이라고 나와요:** 이미 데모 서버가 켜져 있다면 자동으로 `http://localhost:3000` 브라우저만 열립니다. 다른 앱이 3000번을 쓰는 경우 `PORT=3001 bash scripts/quickstart.sh` 로 다른 포트에서 실행할 수 있습니다.
- **데모 계정이 꼬였어요:** `npm run reset:db` 를 실행하면 SQLite DB를 깔끔하게 초기화하고 `demo` / `jisu` / `minsu` 계정을 다시 채웁니다.

