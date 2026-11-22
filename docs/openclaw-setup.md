# OpenClaw 설정 가이드 — 공부펫(respec-pet) 스킬 운용

이 문서는 **이 맥에서 사용자가 직접 실행할 명령만** 정리한다. 작성 워커는 명령을 실행하지 않았고, `~/.openclaw` 는 읽기 전용으로만 확인했다. 근거는 OpenClaw 공식 문서(docs.openclaw.ai)와 로컬 설치본(스킬 예시 파일)이다. 문서 URL은 맨 아래.

## 공통 전제

- 설정 파일: `~/.openclaw/openclaw.json` (키 단위 수정은 `openclaw config set ... [--strict-json]`).
- 모델 지정: `agents.defaults.model.primary` = `provider/model` 참조. 모델/자격 변경 시 영향받는 provider 카탈로그를 다시 수집하고, **새 세션**이 새 기본을 쓴다. 기존 세션은 모델이 핀(pin)되어 있을 수 있으니 새 대화를 시작하거나 `/model` 로 전환한다(문서: "Changing the global or per-agent primary does not rewrite existing session pins").
- 스킬(SKILL.md) 변경도 스냅샷 규칙에 따라 새 세션/갱신 시 반영된다(문서: Skills — Snapshots and refresh). 필요 시 `openclaw gateway restart` 로 갱신을 명시적으로 트리거할 수 있다.

## (1) 상용 모델로 개발할 때

1. 대화형 온보딩: `openclaw onboard` — 모델+인증을 설정하고 주요 provider 를 고른다. (docs: "Onboarding — openclaw onboard ... Sets up model and auth for common providers")
2. 비대화형/스크립트: `openclaw onboard --non-interactive ... --auth-choice <provider>` 패턴(정확한 플래그/값은 이력의 provider 문서 참조 — 예: `--auth-choice` 값은 provider 별로 다름). 모델 자격 하위명령: `openclaw models auth ...`.
3. 기본 모델 지정/전환: `openclaw models set <provider/model>` · 목록 `openclaw models list` · 상태 `openclaw models status`.
4. 정책(선택): 모델 제한을 걸 때만 `openclaw config set agents.defaults.modelPolicy.allow '["provider/*"]' --strict-json`. 생략/빈 배열 = 제한 없음.
5. 확인: 새 세션에서 동작 확인(위 공통 전제의 핀 주의).

## (2) LM Studio 로컬 모델로 전환할 때

1. LM Studio 준비(사용자 환경): 데스크톱 앱 또는 헤드리스 CLI(lmstudio.ai 참고), 서버 기동 `lms server start --port 1234` (데스크톱 앱은 앱 안에서 로컬 서버 활성화). 모델 로드(데스크톱에서, 또는 JIT 사용). 인증을 켠 경우 `export LM_API_TOKEN="..."` (셸 세션 한정).
2. OpenClaw 는 번들 provider `lmstudio` 를 쓴다 — 기본 `http://localhost:1234/v1`, 네이티브 `/api/v1/models`(+로드) 로 디스커버리.
3. 온보딩: `openclaw onboard` → `LM Studio` 선택 → 기본 모델 선택. 비대화형 대안:
   `openclaw onboard --non-interactive --accept-risk --skip-health --auth-choice lmstudio --custom-base-url http://localhost:1234/v1 --lmstudio-api-key "$LM_API_TOKEN" --custom-model-id <모델키>`
   (인증 없으면 키 생략; `--custom-model-id` 는 `lmstudio/` 접두 없는 키.)
4. 모델 키 확인: `curl http://localhost:1234/api/v1/models` → `key` 필드 (예: `qwen/qwen3.5-9b` → ref `lmstudio/qwen/qwen3.5-9b`).
5. 기본 모델 지정/전환: `openclaw models set lmstudio/<author>/<model>`; 모델 추가 후 재검색 `openclaw models list --provider lmstudio --refresh`.
6. (대안) 설정에 직접: `models.providers.lmstudio` = `{ baseUrl: "http://localhost:1234/v1", api: "openai-completions", models: [{ id: ... }] }` + `agents.defaults.model.primary`. 기본은 디스커버리+프리로드 경로이며 `params.preload: false` 로 JIT/TTL 위임 가능(문서).
7. 반영: 새 세션부터 적용. 확실히 반영하려면 게이트웨이 재시작 또는 새 대화 사용. 기존 세션 핀 주의.
8. LAN/테일넷 바인드 시: `baseUrl` 을 도달 가능한 주소로 두고 LM Studio 쪽 바인딩을 확인한다(문서: "LAN or tailnet host"). 서버 미응답 시 `lms server start --port 1234` 와 `curl http://localhost:1234/api/v1/models` 로 점검, 401 이면 토큰 확인.

## 하이브리드 전환 메모(설계서 6쪽 안전망 2번)

발표 중 로컬 응답이 느리면 모델 프로바이더 설정만 경량 클라우드 API 로 번갈아 적용하고, 동일한 커스텀 스킬(respec-pet)과 도구 2개는 그대로 유지한다. 위 (1)/(2) 절차를 그대로 재사용.

## 문서 근거 (접근 확인)

- 스킬 포맷/로딩/게이트/스냅샷: https://docs.openclaw.ai/tools/skills · https://docs.openclaw.ai/tools/skills-config · https://docs.openclaw.ai/tools/creating-skills
- 모델 선택/CLI: https://docs.openclaw.ai/concepts/models · https://docs.openclaw.ai/cli/models
- 커스텀/로컬 provider: https://docs.openclaw.ai/concepts/model-providers/custom-providers
- LM Studio: https://docs.openclaw.ai/providers/lmstudio
- 로컬 설치 예시(읽기 전용 확인): `~/.openclaw/skills/*` · `~/.openclaw/runtime/2026.11.2-release-b556fdf457b0-2026-11-08T12-22-47.000Z/lib/node_modules/openclaw/skills/*` · `.../dist/extensions/*/skills/*`

## 주의

- 위 명령은 사용자가 직접 실행·검증한다. 워커는 아무것도 실행하지 않았고 사용자 `~/.openclaw` 설정은 변경하지 않았다.
- 버전에 따라 플래그/동작이 다를 수 있으니 `--help` 와 최신 공식 문서로 재확인.