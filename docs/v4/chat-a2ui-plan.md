# 대화 UI v4.2: A2UI-lite (총괄 결정)

브랜치 `v4-chat` (main 기준). 계약: `contracts.ts` 하단 "A2UI-lite" 블록.

## 주인 요구
대화창(앱 안 채팅, Mac 바탕화면 대화창)을 A2UI처럼: 펫이 글만 보내지 않고, 대화 안에 바로 쓸 수 있는 화면 조각(카드, 선택지, 버튼, 입력)을 보낸다. 진짜 사람처럼, 구체적으로.

## 원칙
- Google A2UI의 구조만 차용: 에이전트는 선언형 JSON(정해진 부품 목록)만 보내고, 앱이 자기 부품으로 그린다. 코드 전송 없음. 웹과 Mac이 같은 서피스를 각자 그린다.
- 작은 로컬 모델(Raon)에게 UI를 통째로 만들게 하지 않는다. 서버가 실제 데이터로 서피스를 만들고(결정론), Raon은 말투 한 줄과 어떤 서피스를 붙일지 고르는 데만 쓴다.
- 서피스는 한 번 행동하면 `resolved`로 닫혀 읽기 전용이 된다(같은 버튼 두 번 누르기 방지).
- 버튼을 누른 결과도 대화로 남는다(사용자 말풍선으로 "우산 알림 08:30" 같은 짧은 기록 + 펫 답).
- 문구: 짧은 해요체(UI) / 반말(펫), 상투어·느낌표 남발 금지, 숫자는 데이터에 있는 것만.

## 펫별 서피스 (P0)
| 펫 | 언제 | 서피스 |
|---|---|---|
| 사주 | 운세·풀이·내일·조심 질문, 아침 연락 | 카드: 날짜·일진 제목, Stat(키워드 / 잘 맞는 일 / 조심), Chips(오늘 · 내일 · 조심할 것 · 자세히) |
| 날씨 | 날씨 질문, 아침·외출 알림 | 카드: 지금 기온·상태, Timeline(앞으로 12시간 3시간 간격 기온·비 확률), Stat(최저/최고, 옷차림), Button(외출 시간 우산 알림) → ChoicePicker(시간) + 저장, Chips(내일은? · 뭐 입을까 · 미세먼지) |
| 식단 | 음식 한 줄·사진 인식 초안, 점심 알림 | 초안 카드: 음식 줄마다 Stepper(양 0.5~2인분), ChoicePicker(끼니), Button(저장 · 고치기), 물 Button(+1잔). 미성년은 칼로리 없음 |
| 공통 | 약속 제안 | 카드: 약속 제목·기간·진행, Button(할래 · 조금 미루기 · 안 할래) |
| 공통 | 모든 펫 답 아래 | 다음에 할 말 Chips 2~3개(맥락 기반, 결정론) |

## 소유권
| ID | 담당 | 파일 |
|---|---|---|
| be1 (Codex Sol xhigh) | 서피스 빌더(lib/chat/surfaces/**), ChatMessage에 surfaceJson 저장(기존 모델 컬럼 추가는 이번에 be1에게 허용), POST /api/pets/[id]/chat/action, 대화 응답·히스토리에 surface/suggestions, 사주·날씨·식단·약속 액션 처리, 데스크톱이 쓰는 API 동일 | `src/lib/chat/**`(신규), `src/lib/llm/agent.ts`, `src/lib/llm/**`, `src/lib/life/**`, `src/app/api/pets/[id]/chat/**`, `prisma/schema.prisma`의 ChatMessage 컬럼 1개 |
| fe1a (Antigravity Neon) | 웹 채팅 렌더러(components/chat/surface/**), 기존 InlineCards를 서피스로 대체, Mac 대화창 렌더러(apps/desktop/renderer/chat.*), 입력 바인딩·resolved 상태·접근성 | `src/components/chat/**`, `apps/desktop/**` |


## v4.3 펫 주제별 대화방 (주인 요구 재정의)
대화창 자체가 펫 주제의 도구가 된다. 구조: 위 "오늘 판"(고정, 접기 가능) · 가운데 대화(+카드) · 아래 펫 전용 도구 줄(누르면 그 자리에서 입력 카드가 열림). 앱·PC 동일 설계.

| 펫 | 오늘 판(board) | 도구(tools) |
|---|---|---|
| 식단 | Slots(아침·점심·저녁·간식: done/empty/now, 탭=그 끼니 기록), Cups(물, 탭=+1잔), 성인만 남은 섭취 Stat | 사진 기록(open camera) · 빠른 기록(SearchSelect foods → Stepper 양 → ChoicePicker 끼니 → 저장) · 물 한 잔 · 뭐 먹지 |
| 날씨 | 지금 하늘·기온, Timeline 12시간, 우산·옷차림 한 줄, 외출 시각 Stat | 외출 시간(TimeField → 저장, 그 시각 비 확률로 답) · 내일/주말 · 지역 바꾸기(ChoicePicker 도시) · 미세먼지 |
| 사주 | 일진 카드(키워드/잘 맞는 일/조심), Slots 날짜 띠(어제·오늘·내일, 탭=그 날 카드) | 날짜 골라 보기(DateField) · 궁합(TextField 이름 + DateField 생년월일 → 궁합 카드) · 고민 주제(ChoicePicker 일·공부·관계·돈 → 맞춤 답) · 이번 주 흐름(7일 Slots) |

- board는 데이터 이벤트마다 다시 받아 즉시 갱신. 도구 카드는 제출하면 resolved + 대화에 결과.
- 숫자는 데이터에서만. 미성년은 칼로리·체중 없음. 문구는 짧게.
- 소유권 동일: be1 서버(lib/chat/**, chat/home·foods/search 라우트, 액션), fe1a 렌더러(앱 components/chat/**, PC apps/desktop/**).
