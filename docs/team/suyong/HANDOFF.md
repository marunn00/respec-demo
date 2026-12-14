# 합치는 사람을 위한 안내

> **respecDev 저장소 위치** · 이 프로젝트는 `LEESUYONG` 브랜치의 `study-pet/` 폴더에 있다. main 기준으로 만든 브랜치라 그대로 PR을 열 수 있다.
> main의 workspace(`apps/*`, `packages/*`)에 포함되지 않는 독립 폴더라서, 합쳐도 기존 `apps/web`·`apps/desktop`과 섞이지 않는다. 실행은 `cd study-pet` 뒤에 한다.

이 폴더는 re:spec **공부 펫 1차 MVP** 전체다. 이 폴더 하나만 저장소에 올리면 다른 사람이 받아서 바로 실행하고 합칠 수 있게 정리해 두었다.

## 1. 받아서 바로 확인하기 (5분)

```bash
nvm use            # .nvmrc: Node 24 (22.13 이상이면 동작)
npm ci             # package-lock.json 그대로 설치
npm test           # 35개 테스트
npm run typecheck
npm run dev        # http://127.0.0.1:5174
```

Ollama가 없어도 동작한다 (규칙 템플릿). Ollama를 켜고 앱의 **설정 → 모델**에서 고르면 이 기기 모델로 판단한다.

## 2. 무엇이 들어 있나

| 경로 | 내용 | 합칠 때 볼 점 |
|---|---|---|
| `공부펫_기획서_공부용.md` | 제품 기획서 (1차 최종본) | 제품 기준. 구현과 다른 점은 `docs/product-decisions.md` |
| `apps/api/` | Fastify 로컬 API, 공부 인정·성장 원장, LLM 라우터 | 포트 `8787`, 127.0.0.1에만 열림 |
| `apps/web/` | React + Vite 화면 | 개발 포트 `5174` |
| `packages/pet-domain/` | 성장·인정·복귀 규칙 (순수 함수) | 수치는 `DEFAULT_RULES` 한 곳에 |
| `packages/contracts/` | API·LLM 출력 Zod 스키마 | 화면과 API가 같이 씀 |
| `packages/pet-assets/` | 외형 catalog + **임시** 여우 스프라이트 | 덱 여우 그림이 오면 여기에 등록 |
| `db/migrations/` | SQLite 스키마 | 새 변경은 `002_*.sql`로 추가 (기존 파일 수정 금지) |
| `scripts/ollama-check.mts` | Ollama 구조화 응답 점검 | `OLLAMA_MODEL=모델명` 으로 바꿔 실행 |
| `.github/workflows/ci.yml` | push·PR 때 타입 검사·테스트·빌드 | 저장소 루트에 둘 때만 동작 (아래 3번) |

## 3. 다른 저장소에 합치는 두 가지 방법

**A. 이 폴더를 저장소 루트로 쓰기 (가장 간단)**
그대로 push 한다. CI도 바로 동작한다.

**B. 기존 저장소 안의 하위 폴더로 넣기** (예: `study-pet/`) — respecDev에는 이 방식으로 올렸다
- 폴더째 복사한다. 이 폴더의 `package.json`이 자체 workspace 루트라서 상위 저장소 설정과 섞이지 않는다.
- 상위 저장소에도 npm/pnpm workspace가 있으면, 상위 workspace 목록에 이 폴더를 **넣지 않는다** (중첩 workspace 충돌 방지). 이 폴더 안에서 따로 `npm ci` 한다.
- CI를 쓰려면 `.github/workflows/ci.yml`을 상위 저장소의 `.github/workflows/`로 옮기고, 파일 안의 `working-directory: .`를 `working-directory: study-pet`으로 바꾼다.

## 4. 겹칠 수 있는 것

| 항목 | 기본값 | 바꾸는 법 |
|---|---|---|
| API 포트 | 8787 | 환경변수 `STUDY_PET_API_PORT` |
| 웹 개발 포트 | 5174 | `apps/web/package.json`의 `--port` + `apps/api/src/main.ts`·`server.ts`의 5174 |
| DB 위치 | `~/Library/Application Support/respec-study-pet/study-pet.sqlite` | 환경변수 `STUDY_PET_DB` |
| Ollama 주소 | `http://127.0.0.1:11434` | 환경변수 `OLLAMA_URL` |
| 패키지 이름 | `@respec/api`, `@respec/web`, `@respec/contracts`, `@respec/pet-domain`, `@respec/pet-assets` | 상위 저장소에 같은 이름이 있으면 바꾼다 (tsconfig `paths`, vite·vitest alias도 함께) |
| 패키지 매니저 | npm workspaces | pnpm으로 옮겨도 구조는 같다 (`pnpm-workspace.yaml`만 추가) |

## 5. 올리지 않는 것 (`.gitignore`)

`node_modules/`, `dist/`, `*.sqlite*` (개인 공부 기록), `.env`, `.DS_Store`.
비밀값은 쓰지 않는다. API 토큰은 실행할 때마다 새로 만들어 메모리에만 둔다.

## 6. 아직 안 된 것 (이어서 할 일)

자세한 목록은 README의 "1차 범위와 아직 안 된 것". 우선순위:

1. **macOS 데스크톱 앱 (Electron)** — main/preload + API 자식 프로세스, DB를 `userData`로
2. 덱의 여우 스프라이트 등록 (`packages/pet-assets`)
3. 입양 후 커리큘럼 수정
4. 사진 판단 (기기 안 비전 모델) · 지정 폴더 수정 시각 (데스크톱 앱에서)
5. 자체 GPU 서버 어댑터 (주소·저장 기간·보내는 데이터가 정해진 뒤, 사용자 동의 화면과 함께)

## 7. 라이선스

아직 정하지 않았다. 공개 저장소에 올리기 전에 팀에서 라이선스를 정해 `LICENSE` 파일을 추가한다.
