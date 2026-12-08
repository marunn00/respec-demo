# v4.2 BE-1 — 대화 속 화면과 action API

브랜치 `YeByeol/v42-be1`, 시작 `v4-chat/f0b4fc0`. 계약은 `chat-a2ui-plan.md`와 `contracts.ts`의 `a2ui-lite/1`이다. [A2UI 프로젝트](https://github.com/a2ui-project/a2ui)의 선언형 데이터와 클라이언트 고유 렌더링 아이디어를 사용한다. 실제 화면 구성은 서버의 작은 고정 카탈로그로 만들며 모델 호출을 추가하지 않는다.

## 구현

- `lib/chat/surfaces/index.ts`: 사주 날짜/일진·키워드·잘 맞는 일·조심, 날씨 현재/12시간 예보/옷차림, 외출 시간 입력, 음식별 분량 Stepper·끼니 선택·저장/고치기/+1잔, 약속 제안, 문맥별 추천 2–3개를 만든다. 숫자는 계산된 사주, 캐시된 날씨, 음식 카탈로그, 저장 기록과 입력 제약에서 온다. 예보가 없으면 수치나 비 확률을 0으로 대체하지 않는다. 약속 기간은 KST로 표시하고 exclusive 종료일은 마지막 유효일로 표시한다.
- `lib/chat/surfaces/reply.ts`: 실제 펫/주인/식단 설정과 캐시에서 빌더 입력을 읽는다. 내일·모레 사주는 해당 날짜로 재계산한다. Raon이 UI JSON이나 컴포넌트를 고르지 않는다.
- `ChatMessage.surfaceJson` nullable 컬럼 **하나만** 기존 스키마에 추가했다. 안에는 공개 surface/suggestions와 서버 전용 식사 초안/사진 증빙/약속 ID가 들어간다. GET은 서버 전용 payload를 내보내지 않는다.
- 일반 답변은 `surface:null`과 suggestions만 반환한다. source identity는 서버에만 보관한다. 안전 차단 답변은 기존 대화 미저장 경로와 함께 surface:null/suggestions:[]를 유지한다.
- 새 `lib/chat/messages.ts`로 기존 대화 저장과 채팅 성장·리추얼을 유지한다. 구체적 미래 다짐을 추출하면 같은 펫 답변에 실제 약속 제안 surface를 붙인다. 기존 `cardJson`도 남아 이전 클라이언트의 카드 표시가 유지된다.
- `life/agent/act.ts`의 아침 사주·날씨 브리핑·점심 사진 요청에 맞는 surface와 추천을 같은 메시지 트랜잭션에서 저장하고 기존 outbox SSE에 실어 보낸다. 기존 4/6 caps, 중재, 조용한 시간, 안전 정책 경로를 통과한 뒤에만 붙인다.
- 사진 인식 `/meal/recognize`도 초안과 messageId/surface/suggestions를 저장·반환한다. 원본 사진의 검증된 파일 경로는 서버에 보관하고, action 저장 시 기존 사진 식사 보상 경로에 넘긴다. 비전 모델은 테스트에서만 대체했으며 실제 경로는 기존 로컬 비전 함수를 사용한다.

## API 연결

POST `/api/pets/[id]/chat`에는 기존 필드와 함께 `messageId`, `surface`, `suggestions`, `resolved`가 있다. GET 같은 경로의 `messages[]`에는 `id`, `surface`, `suggestions`, `resolved`가 있다. action의 messageId는 POST 응답의 messageId 또는 GET 메시지의 id다.

```json
{
  "nickname": "demo",
  "messageId": 123,
  "surfaceId": "응답으로 받은 surface.surfaceId",
  "action": {"name": "submit", "context": {"formId": "meal_draft"}},
  "data": {"slot": "lunch", "portion_0": 1.5}
}
```

POST `/api/pets/[id]/chat/action`은 문자열 action과 `ChatActionDto` 객체를 모두 받는다. 실제 카드에는 surfaceId가 필요하다. 일반 답변의 추천 chip은 surface가 null이므로 **surfaceId를 생략하고 messageId와 action만** 보낸다. form data는 저장된 초기값 → action context → 바뀐 data 순서로 합친다.

| action | 입력 | 실제 처리 |
|---|---|---|
| send_message | `text` | 기존 `runPetDialogue`, 위험 신호 사전 검사 포함 |
| show_day | 정수 `offset` (-31~31) | 그날의 계산된 사주 surface, 추가 리딩 보상 없음 |
| set_outing_time | 처음에는 값 없음 | 외출 시간 form 반환 |
| set_outing_time | `outing_time` 또는 `time`, HH:MM | 주인 외출 시간 저장; 다음 해당 시간대의 실제 hourly 강수 확률로 답변, 없으면 예보 없음 안내 |
| log_water | 없음 | 현재 설정의 컵 크기로 기존 addWater 서비스 실행 |
| submit | `formId:meal_draft`, `slot`, `portion_<index>` | 서버에 저장한 음식 코드로 기존 saveMeal 실행 후 기존 식사 반응 저장 |
| commitment | `id`, `action:accept/snooze/cancel` | 실제 제안 ID에 기존 약속 서비스 실행 |
| open_sheet | `sheet`, 선택적 mode | `clientAction:{name,context}`로 클라이언트에 전달 |

action 결과에는 새 답변의 `messageId/surface/suggestions` 외에 `sourceMessageId`, `sourceSurface`(nullable), `sourceResolved:{label,at}`가 있다. **원본 source 메시지의 surface와 resolved를 갱신하고 원본 추천도 비활성화**해야 한다. `clientAction.name === open_sheet`면 클라이언트의 해당 화면을 연다. `sheet:meal`은 기존 식단 패널로 연결한다. 입력 키는 **slot / portion_0, portion_1, … / outing_time**이다.

## 중복 실행과 미성년자

기존 `AgentEvent`의 unique dedupeKey를 이용해 메시지+action의 실행을 먼저 예약한다. 폼의 변한 입력값은 중복 키에 넣지 않아 재전송으로 분량·시간을 바꾸며 이중 저장할 수 없다. 반대로 send_message의 문구, show_day의 날짜, commitment의 선택처럼 서로 다른 고정 선택은 구분하여 닫힌 surface에서 다른 선택을 하면 400을 반환한다. 동시에 다른 동작을 눌러도 같은 원본은 한 동작만 실행한다. 완료 후 같은 요청은 저장된 응답을 그대로 반환한다. 확인한 분량·끼니도 원본의 resolved data에 저장해 새로고침 후 값이 바뀌지 않는다. 초안 안에서 물을 기록하면 선택 값을 유지한 새 초안을 답변으로 이어 주므로 식사 저장을 계속할 수 있다. 고치기 open_sheet에는 그 초안도 clientAction.context.draft로 전달한다.

단일 도메인 작업이 여러 기존 서비스 트랜잭션으로 구성돼 있어, 처리 중 프로세스가 종료되면 자동으로 다시 실행하지 않고 `409 action_in_progress`로 중복 부작용을 막는다. 성공 시 source resolved와 응답 영수증은 함께 커밋한다. 잘못된 분량·시간 등 입력 검증은 예약 전에 하므로 고친 값을 다시 제출할 수 있다.

19세 미만은 surface의 kcal/열량 Stat을 만들지 않으며, 기존 draft/card JSON의 kcal 키도 응답 직렬화에서 제거한다. 사진 초안과 저장 반응, 미성년자가 showKcal=true인 기존 데이터를 가진 경우도 검증한다. 내부 음식 영양 계산과 저장은 기존 서비스를 유지한다.

## 검증과 FE 인수

빌더·action·사진 테스트는 실제 DB와 기존 식사/물/약속 서비스를 사용한다. 사진 인식 모델만 테스트 double로 대체한다. 빌더 전부, 7 action 종류, 약속 3선택, 연속/동시 재시도, 다른 선택 거부, 기본 form data, 미성년자, 알 수 없는 action의 400, 안전 차단 미저장, 사주 날짜/날씨 시간대, 사진 증빙 및 3종 proactive를 검사한다.

- `DATABASE_URL=file:./be1-v42.db npx prisma generate` 및 `prisma db push --skip-generate`: 완료. 적용할 worktree에도 같은 절차가 필요하다.
- `npx tsc --noEmit -p .`: exit 0. 전체 vitest **117개 파일, 937/937 통과**, 68.75초, exit 0. 로그 `/tmp/be1-v42-final-{tsc,full}.log`. 신규 19개 테스트가 모든 builder와 action을 검사한다.
- 제품 mock/V4-WIRE: 없음. UI와 Mac 렌더러는 FE 소유다.
- 실제 Next 서버(3615) HTTP로 사주/날짜 이동/동일 요청 재실행/일반 답변 null surface/히스토리 resolved를 확인했다. 증거 `/tmp/be1-v42-http.json`.
- [390×844 기존 채팅 호환](/private/tmp/respec-v42-be1/web-390-legacy.png), [1440×900 기존 채팅 호환](/private/tmp/respec-v42-be1/web-1440-legacy.png)을 직접 확인했다. 이 이미지는 FE 병합 전의 legacy 카드이며 A2UI 렌더링 수용 증거가 아니다. 새 renderer와 Mac 대화창의 시각 검수는 FE 인수 항목으로 남긴다.
- own dev server와 browser는 종료했고 자동 생성 Next 설정/캐시는 정리했다.

변경은 서버 소유 범위, ChatMessage 컬럼 하나, 추가 배정된 meal/recognize route, 테스트와 이 문서에 한정했다. 다른 사용자 마을·관계 그래프·추가 LLM 생성은 이 기능에 넣지 않았다.
