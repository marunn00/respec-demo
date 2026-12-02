# 서버 연동 이벤트, 8초 타임아웃 및 축하 연출 규격

## 1. REST API 연동 및 IPC 프록시
Electron 렌더러는 보안 및 CORS 격리를 위해 메인 프로세스의 IPC 프록시(`pet:http`)를 통해 웹 서버와 통신한다.

- `POST /api/users/enter`: 닉네임 등록/조회 및 포인트·퀘스트 목록 수신.
- `POST /api/pet/chat`: 사용자와 펫 간 실시간 대화.
- `POST /api/quests/complete`: 진행 중인 목표 완료 처리 및 포인트 지급.

## 2. 8초 타임아웃 방어 및 기본 대사 캐시
OpenClaw LLM 게이트웨이나 네트워크 지연으로 인해 8초(`HTTP_TIMEOUT_MS = 8000`)를 초과할 경우, 에러 화면으로 멈추지 않고 미리 준비된 따뜻한 기본 응원 대사를 출력한다.

```javascript
const FALLBACK_SLOW = '응답이 조금 늦네! 천천히 같이 하자 💪';
const FALLBACK_OFFLINE = '서버에 연결할 수 없어 😢 서버 상태를 확인하고 다시 시도해줄래?';

// 8초 초과 시 프롬프트 폴백 처리
function handleChatTimeout() {
  addMessage('pet', FALLBACK_SLOW);
  setSprite(false);
}
```

## 3. 목표 달성(Quest Complete) 이벤트 및 CELEBRATE 연출
1. 사용자가 퀘스트 완료 버튼(`btnComplete`)을 누르거나 OpenClaw 도구에 의해 목표가 완료되면 서버로부터 `{ ok: true, reward: 100, points: ... }` 응답을 수신한다.
2. 렌더러는 즉시 펫의 상태를 `CELEBRATE`로 전이한다.
3. 펫은 3초 동안 제자리 점프 모션을 취하며 머리 위에 `+100P 적립 완료! 🎉` 말풍선을 표시한다.
4. 중복 완료 시(`alreadyCompleted: true`): "이미 완료된 목표야! 중복 지급은 안 돼~ 새 목표를 해볼래?" 안내 문구를 출력하고 포인트를 중복 가산하지 않는다.
