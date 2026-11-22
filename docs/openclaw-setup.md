# OpenClaw 설정 가이드 — 공부펫(respec-pet)

이 문서는 **이 맥에서 사용자가 직접 실행할 명령만** 정리한다. 작성 워커는 아래 명령을 실행하지 않았고, `~/.openclaw` 아래 파일도 수정하지 않았다.

## 0. 전제

- OpenClaw가 설치되어 있고 `openclaw` 명령이 `PATH`에 있다.
- 이 저장소를 `$REPO`라고 부른다. 실제 경로로 지정한다.

```bash
export REPO="$HOME/respec-skill"   # 실제 경로로 바꾼다
```

- 통합 서버는 `http://localhost:3000`에서 실행된다. (`cd apps/web && npm run dev`)
- 개발 중 OpenClaw 기본 모델은 이미 `exaone/k-exaone_v2.5`(사용자 지정 호환 API 프로바이더)로 설정되어 있다.

확인용(읽기만):

```bash
openclaw --version
openclaw skills list
openclaw models status
```

## 1. 스킬 설치

로컬 폴더 설치를 지원한다. `SKILL.md`가 소스 루트에 있어야 한다.

```bash
cd "$REPO"
openclaw skills install ./openclaw-skills/respec-pet --as respec-pet
openclaw skills info respec-pet
openclaw skills check
```

- 기본 설치 위치는 활성 워크스페이스의 `skills/`다(기본 `~/.openclaw/workspace/skills/respec-pet`). 모든 에이전트에 공유하려면 `--global`을 붙인다(`~/.openclaw/skills`).
- `SKILL.md` 변경은 다음 세션에서 반영된다. 바로 확인하려면 새 대화를 열거나 `openclaw gateway restart`를 실행한다.
- 스킬 이름과 폴더 이름은 `respec-pet`으로 맞춘다.

근거(로컬 설치본): `docs/tools/creating-skills.md`, `docs/cli/skills.md`.

## 2. 도구 2개 연결 (필수)

OpenClaw의 스킬은 `SKILL.md` 지침 묶음이고, 도구는 스킬 파일에 선언해서 자동 등록되지 않는다. 따라서 이 저장소의 `tools.json`은 **계약 문서**이며, `create_quest` / `complete_quest`를 실제 도구로 쓰려면 MCP 서버나 플러그인으로 등록해야 한다.

### 권장: MCP Streamable HTTP 서버로 노출 (웹 서버 내장 엔드포인트)

통합 웹 서버(`apps/web`) 내의 `/api/mcp` 엔드포인트를 MCP Streamable HTTP(상태 없는 모드)로 노출한다. 호출마다 stdio 프로세스를 새로 띄우지 않고 이미 기동된 웹 서버 프로세스에 바로 접속하므로 stdio 기동 오버헤드(약 1.4초)를 절감하고, 동일 프로세스에서 Prisma DB를 직접 접근한다.

기존 stdio 서버(`respec-pet`)가 등록되어 있다면 먼저 해제한 뒤 HTTP 방식을 등록한다.

```bash
# mcp add/doctor/unset 은 게이트웨이가 실행 중이면 거부하므로 먼저 중지한다.
openclaw gateway stop

# 기존 stdio 서버 해제 (등록되어 있는 경우)
openclaw mcp unset respec-pet

# HTTP Streamable MCP 서버 등록
openclaw mcp add respec-pet-http \
  --url http://localhost:3000/api/mcp \
  --transport streamable-http

openclaw mcp doctor respec-pet-http --probe
openclaw mcp probe respec-pet-http --json

openclaw gateway start
```

- 웹 서버가 다른 포트(예: 3201)에서 동작 중이면 `--url http://localhost:3201/api/mcp` 로 변경한다.
- HTTP 서버 해제: `openclaw gateway stop && openclaw mcp unset respec-pet-http && openclaw gateway start`

### 대안: MCP stdio 서버로 노출

두 도구를 노출하는 MCP stdio 서버는 `openclaw-skills/respec-pet/mcp/`에 있다. 먼저 의존성을 설치한다. `npm install`은 `mcp/node_modules`를 만들므로, 스킬 설치(1절)를 먼저 끝내면 이 폴더가 스킬 복사에 포함되지 않는다.

```bash
cd "$REPO/openclaw-skills/respec-pet/mcp" && npm install
cd "$REPO"

# mcp add/doctor --probe는 게이트웨이가 실행 중이면 거부한다. 먼저 중지한다.
openclaw gateway stop

openclaw mcp add respec-pet \
  --command node \
  --arg "$REPO/openclaw-skills/respec-pet/mcp/respec-pet-mcp.mjs" \
  --env RESPEC_API_BASE=http://localhost:3000
openclaw mcp doctor respec-pet --probe
openclaw mcp probe respec-pet --json

openclaw gateway start
```

- `RESPEC_API_BASE`를 생략하면 기본값 `http://localhost:3000`을 쓴다. 다른 포트면 이 값을 바꾼다.
- `doctor --probe`가 연결과 도구 목록을 확인한다. `create_quest`, `complete_quest`가 보여야 한다.
- 서버 정의는 `~/.openclaw/openclaw.json`의 `mcp.servers.respec-pet`에 저장된다.
- 해제: `openclaw gateway stop && openclaw mcp unset respec-pet && openclaw gateway start`

MCP 서버가 노출해야 하는 도구는 `tools.json`과 정확히 같다.

| MCP 도구 | 입력 | 서버 호출 |
| --- | --- | --- |
| `create_quest` | `nickname`, `title` | `POST /api/quests/create` |
| `complete_quest` | `nickname`, `questId?` | `POST /api/quests/complete` |

### 대안: 플러그인 도구

플러그인에서 `api.registerTool(...)`로 두 도구를 등록해도 된다. 스킬은 같은 이름의 도구를 지침에서 호출한다.

### 선택하지 않은 방법: exec + curl

`exec`로 `curl`을 실행하면 스킬만으로 API를 부를 수 있지만, 설계서 5쪽의 "터미널 실행 차단" 샌드박스 원칙과 충돌한다. 이 프로젝트에서는 쓰지 않는다.

근거(로컬 설치본): `docs/tools/index.md`, `docs/tools/mcp.md`, `docs/cli/mcp/registry.md`.

## 3. LM Studio 로컬 모델로 전환

```bash
lms server start --port 1234
curl http://localhost:1234/api/v1/models
openclaw onboard
# 온보딩에서 LM Studio 선택 → Default model 선택
```

비대화형으로 한 번에 설정하려면:

```bash
openclaw onboard \
  --non-interactive \
  --accept-risk \
  --skip-health \
  --auth-choice lmstudio \
  --custom-base-url http://localhost:1234/v1 \
  --custom-model-id qwen/qwen3.5-9b
```

인증을 켠 LM Studio라면 `export LM_API_TOKEN="..."` 후 `--lmstudio-api-key "$LM_API_TOKEN"`를 추가한다. 인증이 없으면 키를 생략한다.

이후 기본 모델 지정과 확인:

```bash
openclaw models set lmstudio/qwen/qwen3.5-9b
openclaw models list --provider lmstudio --refresh
openclaw models status
openclaw gateway restart
```

- LM Studio 모델 키는 `author/model` 형식이고, OpenClaw 참조는 `lmstudio/author/model`이다. 정확한 키는 `curl http://localhost:1234/api/v1/models`의 `key` 필드에서 확인한다.
- 온보딩은 도구 호출 학습이 되어 있고 유효 컨텍스트가 16K 이상인 모델을 자동 후보로 제안한다.
- 7B 모델은 도구 호출이 약할 수 있으므로 `SKILL.md`를 짧게 유지한다. 잘 안 되면 LM Studio에서 더 큰 로컬 모델로 바꾼다.

근거(로컬 설치본): `docs/providers/lmstudio.md`.

## 4. 동작 확인 (사용자 실행)

서버를 먼저 띄운다.

```bash
cd "$REPO/apps/web" && npm run dev
```

API 계약만 직접 확인:

```bash
curl -s -X POST http://localhost:3000/api/quests/create \
  -H 'content-type: application/json' \
  -d '{"nickname":"demo","title":"영어 단어 30개 외우기"}'

curl -s -X POST http://localhost:3000/api/quests/complete \
  -H 'content-type: application/json' \
  -d '{"nickname":"demo"}'
```

에이전트 대화로 확인:

```bash
openclaw agent --message "내 닉네임은 demo야. 오늘 영어 단어 30개 외울게"
openclaw agent --message "다 외웠어!"
openclaw agent --message "ㅎㅇ 뭐 해?"
```

기대 결과:

1. 첫 메시지: `create_quest` 호출, 목표 등록, 2문장 이내 응원.
2. 두 번째: `complete_quest` 호출, +100P 지급, 칭찬. 같은 목표를 다시 완료하면 중복 지급 없이 안내.
3. 세 번째: 도구 호출 없이 잡담 응답.

안전망: 응답이 8초를 넘거나 오류면 서버가 기본 응원 문구를 반환하고, 사용자는 대화창 상단 [완료 체크] 버튼으로 수동 완료할 수 있다.

## 5. 되돌리기

```bash
openclaw gateway stop
openclaw mcp unset respec-pet
openclaw gateway start
```

스킬을 빼려면 설치 폴더(`~/.openclaw/workspace/skills/respec-pet`)를 `trash`로 옮긴다. `rm -rf`는 쓰지 않는다.

## 문서 근거 (로컬 설치본)

`~/.openclaw/runtime/current/lib/node_modules/openclaw/docs/` 아래:

- `tools/skills.md`, `tools/creating-skills.md`, `cli/skills.md`
- `tools/index.md`, `tools/mcp.md`, `cli/mcp/registry.md`
- `providers/lmstudio.md`, `concepts/models.md`, `cli/models.md`

## 남은 문제

- MCP 서버(`openclaw-skills/respec-pet/mcp/`)는 포함되어 있지만, 사용자가 `npm install` 후 `openclaw mcp add`로 등록해야 OpenClaw가 도구를 본다.
- 게이트웨이 시작, 모델 전환, 스킬 설치는 이 문서를 보고 사용자가 직접 실행해야 한다.
- 통합 서버 API가 아직 없으면 4절의 curl 확인은 서버 구현 후에 가능하다.
