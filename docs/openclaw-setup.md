# OpenClaw 설정 가이드 — 공부펫(respec-pet)

이 문서는 **이 맥에서 사용자가 직접 실행할 명령만** 정리한다. 작성 워커는 아래 명령을 실행하지 않았고, `~/.openclaw` 아래 파일도 수정하지 않았다. 근거는 OpenClaw 공식 문서와 로컬 설치본의 스킬 예시이며, URL은 문서 맨 아래에 있다.

## 0. 전제

- OpenClaw가 설치되어 있고 `openclaw` 명령이 `PATH`에 있다.
- 이 저장소를 `$REPO`라고 부른다. 예: `cd ~/respec-skill`.
- 통합 서버는 `http://localhost:3000`에서 실행된다. (`cd apps/web && npm run dev`)
- 게이트웨이가 이미 실행 중이면 설정 변경 뒤 `openclaw gateway restart`로 반영한다.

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
- `SKILL.md` 변경은 스냅샷 규칙에 따라 다음 세션에서 반영된다. 바로 확인하려면 새 대화를 열거나 `openclaw gateway restart`를 실행한다.
- 스킬 이름과 폴더 이름은 `respec-pet`으로 맞춘다.

근거: <https://docs.openclaw.ai/tools/creating-skills> (로컬 설치는 `SKILL.md`가 소스 루트에 있어야 함), <https://docs.openclaw.ai/cli/skills>.

## 2. 도구 2개 연결 (필수)

**먼저 알아둘 점:** OpenClaw의 스킬은 `SKILL.md` 지침 묶음이고, 도구는 스킬 파일에 선언해서 자동 등록되지 않는다. 공식 문서도 "스킬은 에이전트가 이미 가진 도구를 어떻게 쓸지 가르치는 것"이라고 구분한다. 따라서 이 저장소의 `tools.json`은 **계약 문서**이며, `create_quest` / `complete_quest`를 실제 도구로 쓰려면 MCP 서버나 플러그인으로 등록해야 한다.

### 권장: MCP stdio 서버로 노출

두 도구를 노출하는 MCP 서버를 준비한 뒤 등록한다. 서버는 `tools.json`의 요청/응답 계약대로 `http://localhost:3000`을 호출하면 된다.

```bash
openclaw mcp add respec-pet \
  --command node \
  --arg /ABS/PATH/respec-pet-mcp.mjs \
  --env RESPEC_API=http://localhost:3000
openclaw mcp doctor respec-pet --probe
openclaw mcp probe respec-pet --json
```

- `doctor --probe`가 연결과 도구 목록을 확인한다. `create_quest`, `complete_quest`가 보여야 한다.
- 서버 정의는 `~/.openclaw/openclaw.json`의 `mcp.servers.respec-pet`에 저장된다.
- 해제: `openclaw mcp unset respec-pet`

MCP 서버가 노출해야 하는 도구는 `tools.json`과 정확히 같다.

| MCP 도구 | 입력 | 서버 호출 |
| --- | --- | --- |
| `create_quest` | `nickname`, `title` | `POST /api/quests/create` |
| `complete_quest` | `nickname`, `questId?` | `POST /api/quests/complete` |

### 대안: 플러그인 도구

플러그인에서 `api.registerTool(...)`로 두 도구를 등록해도 된다. 스킬은 같은 이름의 도구를 지침에서 호출한다.

### 선택하지 않은 방법: exec + curl

`exec`로 `curl`을 실행하면 스킬만으로 API를 부를 수 있지만, 설계서 5쪽의 "터미널 실행 차단" 샌드박스 원칙과 충돌한다. 이 프로젝트에서는 쓰지 않는다.

근거: <https://docs.openclaw.ai/tools> (스킬·도구·플러그인 구분), <https://docs.openclaw.ai/tools/mcp>, <https://docs.openclaw.ai/cli/mcp/registry>.

## 3. 상용 모델로 개발할 때

도구 호출이 안정적인 상용 모델로 먼저 스킬/도구 계약을 검증하는 편이 좋다.

```bash
openclaw onboard
# 또는 provider 인증을 따로:
openclaw models auth login --provider anthropic
openclaw models set anthropic/claude-sonnet-4-6
openclaw models status
openclaw gateway restart
```

- `openclaw onboard`는 주요 provider의 모델과 인증을 한 번에 설정한다.
- 설정 키는 `agents.defaults.model.primary`이며 `provider/model` 형식이다.
- 모델을 바꿔도 **기존 세션의 모델 핀은 바뀌지 않는다.** 새 대화를 열거나 `/model`로 전환한다.
- `openclaw models set`은 알 수 없는 provider면 실패한다. `openclaw models status`로 실제 선택을 확인한다.

근거: <https://docs.openclaw.ai/concepts/models> (선택 순서, 세션 모델 핀), <https://docs.openclaw.ai/cli/models>.

## 4. LM Studio 로컬 모델로 전환할 때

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
- 온보딩은 도구 호출 학습이 되어 있고 유효 컨텍스트가 16K 이상인 모델을 자동 후보로 제안한다. 7B 모델은 도구 호출이 약할 수 있으므로 `SKILL.md`를 짧게 유지하고, 실패하면 3절의 상용 모델로 되돌린다.
- 발표 중 로컬 응답이 느리면 모델만 상용으로 바꾸고 스킬/도구는 그대로 둔다(설계서 6쪽 안전망 2번).

근거: <https://docs.openclaw.ai/providers/lmstudio> (서버 기동, 온보딩, 모델 키/ref, 16K·tool 학습 조건, `models list --provider lmstudio --refresh`).

## 5. 동작 확인 (사용자 실행)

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

## 6. 되돌리기

```bash
openclaw mcp unset respec-pet
openclaw models set <이전-provider/모델>
openclaw gateway restart
```

스킬을 빼려면 설치 폴더(`~/.openclaw/workspace/skills/respec-pet`)를 `trash`로 옮긴다. `rm -rf`는 쓰지 않는다.

## 문서 근거

- 스킬 = 지침, 도구는 별도: <https://docs.openclaw.ai/tools> ("Use a skill when the agent already has the tools it needs")
- SKILL.md 형식/로딩/스냅샷: <https://docs.openclaw.ai/tools/skills>
- 스킬 생성과 설치: <https://docs.openclaw.ai/tools/creating-skills>, <https://docs.openclaw.ai/cli/skills>
- MCP 서버 등록: <https://docs.openclaw.ai/tools/mcp>, <https://docs.openclaw.ai/cli/mcp/registry>
- 모델 선택/세션 핀/CLI: <https://docs.openclaw.ai/concepts/models>, <https://docs.openclaw.ai/cli/models>
- LM Studio: <https://docs.openclaw.ai/providers/lmstudio>
- 로컬 예시(읽기 전용 확인): `~/.openclaw/skills/*`, `~/.openclaw/runtime/current/lib/node_modules/openclaw/skills/*`

## 남은 문제

- 이 저장소에는 `create_quest` / `complete_quest`를 노출하는 MCP 서버(또는 플러그인)가 아직 없다. `tools.json`만으로는 도구가 등록되지 않는다.
- 게이트웨이 시작, 모델 전환, 스킬 설치는 이 문서를 보고 사용자가 직접 실행해야 한다.
- 통합 서버 API가 아직 없으면 5절의 curl 확인은 서버 구현 후에 가능하다.
