# re:spec (리스펙)

AI 갓생 펫 소셜 플랫폼 — 7일 완성 MVP.

설계서: `docs/respec-mvp-simple.pdf`, `docs/respec-mvp-detailed.pdf`

---

## 🚀 실행 스크립트

저장소 루트에서 다음 명령어를 사용할 수 있습니다:

- `npm run seed`: DB 초기화 및 시연 시드 데이터 주입 (`apps/web` Prisma 시드 실행)
- `npm run dev:web`: 통합 웹 서버 실행 (`apps/web`, 기본 포트 `0.0.0.0:3000`)
- `npm run dev:pet`: 데스크톱 펫 실행 (`apps/desktop-pet`, Electron 앱 시작)
- `npm run check`: E2E 데모 시나리오 스모크 체크 검증 (`scripts/demo-check.sh [BASE_URL]`, 기본값 `http://localhost:3000`)

---

## 📋 MacBook 시연 당일 5분 세팅 순서 (Slide 8 Demo Runbook)

발표 10분 전, MacBook 터미널에서 아래 5단계를 순서대로 실행하면 현장 네트워크 변수 없이 완벽한 라이브 시연 상태가 준비됩니다.

| 단계 | 세팅 항목 | MacBook 실행 명령 및 확인 사항 |
|---|---|---|
| **1단계** | **개인 핫스팟 통일** | 발표자 휴대폰의 개인용 핫스팟을 켜고, 시연용 MacBook과 스마트폰을 모두 동일 핫스팟 Wi-Fi에 연결합니다. |
| **2단계** | **MacBook 로컬 IP 확인** | 터미널에서 `ipconfig getifaddr en0`를 실행해 확인한 내부 IP(예: `172.20.10.2`)를 `.env`의 `PUBLIC_HOST`에 입력합니다. |
| **3단계** | **Ollama · OpenClaw 예열** | `OLLAMA_KEEP_ALIVE=-1` 옵션으로 Ollama와 OpenClaw 게이트웨이를 실행하고, `respec-pet` 스킬만 활성화되었는지 확인합니다. |
| **4단계** | **DB 초기화 & 서버 실행** | `npm run seed`로 리허설 흔적을 1초 만에 초기화한 뒤, `npm run dev:web`으로 통합 서버(포트 3000)를 띄웁니다. |
| **5단계** | **투명 펫 실행 & QR 점검** | `npm run dev:pet`으로 MacBook 바탕화면에 펫을 띄우고, 테스트 인사 1회와 스마트폰 QR 접속(1초 이내 로딩)을 확인합니다. |

---

## 🔍 E2E 스모크 체크 (Smoke Check)

통합 API 및 페이지 응답을 자동으로 검증합니다:

```bash
# 기본 로컬 서버 검증 (http://localhost:3000)
npm run check

# 포트 지정 또는 LAN IP 대상 검증
npm run check -- http://localhost:3104
npm run check -- http://$PUBLIC_HOST:3000
```
