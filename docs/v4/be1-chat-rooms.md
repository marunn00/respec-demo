# v4.3 펫별 대화방 서버 구현

브랜치: `YeByeol/v43-be1`. 서버 커밋: `7d58e56`, `2f501c4`. `v4-chat`의 웹·Mac 렌더러와 총괄 디자인 수정도 합쳤다. 기존 v4.2 후속 수정 `8e59a5b`를 포함한다.

## 동작

`GET /api/pets/[id]/chat/home?nickname=`는 `ChatRoomHomeDto`를 반환한다. GET은 채팅 메시지·보상·할 일을 만들지 않는다. 숫자는 DB 기록, 기존 목표 계산, 사주 계산, 날씨 캐시에서 가져온다. 이 경로는 LLM을 호출하지 않는다.

- 식단: 오늘 MealLog의 끼니별 완료 상태, 미기록 현재 끼니의 `now`, 실제 WaterLog 합계와 개인 물 목표를 표시한다. 성인이면서 `showKcal`를 켠 경우만 목표 범위에서 실제 섭취량을 뺀 값을 표시한다. 프로필이 없으면 목표를 추정하지 않고 설정 버튼을 제공한다. 사진, 빠른 기록, 물, 음식 추천 도구가 있다.
- 날씨: 현재 캐시, 앞으로 12시간 중 3시간 간격 예보, 옷차림, 우산 안내, 저장된 외출 시각을 표시한다. 캐시가 없으면 빈 상태를 보여 주고 강수 확률을 0%로 채우지 않는다. 외출 시각, 내일·주말, 등록 도시 목록, 미세먼지 도구가 있다. 도시를 바꾸면 기존 위치 저장·날씨 서비스로 연결한다.
- 사주: 기존 FourPillars/DailyFortune 계산으로 오늘 카드와 어제·오늘·내일 띠를 만든다. 주간 띠는 한국 날짜를 기준으로 월요일부터 일요일까지 표시하며 과거 날짜를 완료로 표시하지 않는다. 날짜, 궁합, 고민, 주간 도구가 있다. 궁합은 기존 `createLifeReading(kind:compat)`을 쓰고 보상을 추가 발급하지 않는다. 고민은 일·공부·관계·돈별 행동 조언에 실제 당일 키워드와 주의점을 붙인다.

새 사주 카드는 한국어 날짜와 별도 일진 캡션을 쓴다. 키워드, 잘 맞는 일, 조심할 것 순으로 표시한다. 행동은 기존 시간별 선택기를 사용하므로 11시 이후 아침 산책을 권하지 않는다. Stat 값은 14자 이내, 주의 문장은 28자 이내로 줄였다. 당일 카드의 오늘 칩은 빼고 카드 칩은 최대 세 개다. 제안 상태 약속 카드는 제목, 기간 한 줄, 버튼 세 개만 둔다. 수락 뒤 알림 시각은 기존 서버 기본값을 사용한다.

## 액션과 저장

`POST /api/pets/[id]/chat/action`은 기존 액션 외에 다음을 지원한다.

| 이름 | 입력 | 결과 |
| --- | --- | --- |
| `log_meal_quick` | `foods:string[]`, `portions?:number[]` 또는 음식 코드별 양, `slot` | 기존 식사 저장과 반응, 보드 갱신 |
| `log_meal_quick` | 위 입력과 `action.context.stage:'draft'` | 음식별 Stepper, 끼니 선택, 저장 카드 |
| `log_slot` | `slot` | 해당 끼니가 미리 선택된 음식 검색 카드 |
| `set_city` | `city` | 등록 도시 검증 후 위치 저장과 실제 예보 |
| `show_date` | `date`와 선택적 `mode:today/caution/detail` | 그 날짜의 실제 사주 카드 |
| `compat` | `name`, `birthDate` | 기존 궁합 계산 결과를 말로 표시 |
| `worry` | `topic:일/공부/관계/돈` | 당일 풀이에 연결된 주제별 조언 |
| `show_week` | 없음 | 실제 7일 풀이 띠 |

기존 `send_message`는 정상 대화 및 안전 경로를 호출한다. `set_outing_time`은 다음 외출 시각이 속한 예보 시간의 실제 강수 확률로 확인한다. `log_water`, 기존 `meal_draft`의 `submit`, 사진 열기 `open_sheet`도 같은 경로에서 이어진다. 사진 인식·식사 보상은 v4.2 경로를 재사용한다.

홈 카드에는 메시지가 아직 없으므로 `messageId` 없이 `surfaceId`, `action`, `data`를 보낸다. ID 형식은 `home:<petId>:<toolId>:<uuid>`다. 서버는 현재 사용자와 펫의 해당 도구를 다시 구성하고 입력을 검증한다. 제출한 홈 카드의 닫힌 상태는 실제 사용자 메시지에 붙인다. 응답에는 답변 `messageId/surface/suggestions`와 `sourceSurfaceId/sourceMessageId/sourceSurface/sourceResolved/home`이 있다. 클라이언트는 마지막 `home`으로 보드를 갱신한다. 두 번째 식사 카드도 surfaceId만으로 저장할 수 있다. 카드 답변과 히스토리의 형식은 기존 계약과 같다.

`AgentEvent`에서 카드 ID와 액션 선택별로 먼저 처리권을 확보한다. 같은 요청은 저장된 결과를 돌려주고, 동시 처리에는 409를 반환한다. 수정 가능한 양·시각 값은 입력 검증 뒤 적용한다. 이미 닫힌 카드에서 다른 선택을 하면 거부한다. 서버의 버튼 context가 폼 기본 data보다 우선하므로 내일 버튼이 오늘 날짜로 되돌아가지 않는다. 기존 식사·물 도메인 서비스는 여러 트랜잭션을 사용하므로 예약 뒤 프로세스가 멈추면 자동으로 다시 저장하지 않는다. 이 경우 중복 기록 대신 처리 중 상태를 남기는 기존 v4.2 방식을 유지했다.

`GET /api/foods/search?nickname=&q=`는 음식 카탈로그와 본인 CustomFood의 이름·별명을 검색한다. 이름의 정확 일치와 접두 일치를 우선하고 최대 여덟 개의 `{code,name,servingLabel}`을 반환한다. 검색 결과에 영양·체중 필드는 없다. 미성년에게는 홈, 식사 초안, 저장 응답에서 kcal를 보내지 않는다.

## 검증

추가 통합 테스트는 모든 홈 빌더와 신규 액션, 미성년, 개인 음식 검색, 데이터 없는 날씨, 양 수정, 기존 저장 반응, 요청 재전송, 동시 저장, 잘못된 날짜·음식·도시·액션, 안전 응답 비저장, 버튼 context 우선순위를 검사한다. 작은 모델의 구조 선택이나 외부 AI API를 추가하지 않았다.

실제 앱은 본 작업트리의 `be1-v43.db`, `127.0.0.1:3615`, `.next-be1-v43`으로 확인했다. Mac은 별도 프로필 `/private/tmp/respec-v43-be1/electron-profile`을 둔 이 작업트리의 Electron을 같은 서버에 연결했다. 실서비스와 Raon 서버는 건드리지 않았다.

직접 확인한 흐름은 음식 검색 후 김치볶음밥 1.5인분 점심 저장, 물컵 증가, 외출 시각 저장, 부산으로 도시 변경, 내일 예보, 사주 날짜 선택과 내일 띠다. DB의 점심 기록과 화면의 끼니 완료 상태, 물 총량, 저장된 외출 시각을 대조했다. 서버/FE 불일치 두 건을 고쳤다. 첫째는 두 번째 식사 카드의 messageId 생략이다. 둘째는 폼 기본 날짜가 버튼의 날짜를 덮던 문제다.

통합 화면에서 발견한 Slots 접근성 역할, 초안 카드 중복, 홈 send_message의 액션 경로 우회는 총괄이 클라이언트에서 수정했고 해당 커밋을 합쳤다. 클라이언트 소유 파일은 직접 수정하지 않았다. 기존에 저장한 대화 카드는 당시 스냅샷을 유지하며 새 문구는 새로 생성되는 카드에 적용한다.

최종 테스트 수와 스크린샷은 아래에 기록한다.

- 웹: **124개 파일, 1009/1009 통과**. 최종 웹 로그 `/tmp/be1-v43-merged-full.log`, 93.05초. 이후 변경은 Mac Chips 표시와 TypeScript include 경로뿐이며 해당 데스크톱 검사와 타입 검사를 다시 통과했다.
- 타입: `npx tsc --noEmit -p .` 종료 코드 0. `/tmp/be1-v43-shipped-tsc.log`.
- Mac: `node --test test/*.test.js`, **55 통과, 0 실패, 기존 1 생략**. `/tmp/be1-v43-latest-desktop.log`.
- 새 홈 API 통합 테스트 23개와 순수 빌더 테스트 6개가 있다. v4.2 액션·날씨 회귀를 함께 실행한 55개도 통과했다.
- 실제 HTTP 응답: `/private/tmp/respec-v43-be1/http-final.json`. DB 대조: `/private/tmp/respec-v43-be1/db-evidence.json`. 김치볶음밥 코드 `F46` 1.5인분, 물 750mL, 외출 20:00, 완료된 홈 액션 영수증 15개를 확인했다. 이 수치는 QA 작업트리 DB의 기록이다.

| 펫 | 웹 390×844 | 웹 1440×900 | 실제 Mac 창 |
| --- | --- | --- | --- |
| 사주 | `/private/tmp/respec-v43-be1/saju-390.png` | `/private/tmp/respec-v43-be1/saju-1440.png` | `/private/tmp/respec-v43-be1/mac-saju.png` |
| 식단 | `/private/tmp/respec-v43-be1/meal-390.png` | `/private/tmp/respec-v43-be1/meal-1440.png` | `/private/tmp/respec-v43-be1/mac-meal.png` |
| 날씨 | `/private/tmp/respec-v43-be1/weather-390.png` | `/private/tmp/respec-v43-be1/weather-1440.png` | `/private/tmp/respec-v43-be1/mac-weather.png` |

추가 화면은 `saju-week-390.png`, `mac-saju-tool.png`, `mac-weather-tool.png`, `weather-night-390.png`이며 같은 폴더에 있다. 밤 화면은 작업트리의 개발 시계를 한국 시각 22시로 바꿔 확인했다. Mac PNG는 348×504 창의 Retina 캡처다. 카드 안에 보이는 이전 형식의 기록은 QA 도중 문구를 수정하기 전에 저장한 기록이다.

Mac의 카드 안 칩 표시 차이도 실제 캡처와 코드 경로를 전달해 총괄이 `9563df5`에서 수정했고, 해당 회귀 테스트 `bc8d2cb`까지 합쳤다. 최종 Mac 사주 캡처는 그 수정 후 다시 촬영했다. 서버 기능의 mock이나 `V4-WIRE` 어댑터는 없으며 새 스키마 변경도 없다. 알림 시각 선택 카드를 추가하지 않은 것은 총괄이 허용한 서버 기본 시각을 사용했기 때문이다. 배포·푸시·실서비스 DB 변경은 하지 않았다.
