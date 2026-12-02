# 공통 계약 (모든 워커가 지킬 것)

원본 설계서: `respec-mvp-simple.pdf`, `respec-mvp-detailed.pdf`. 이 문서는 병렬 작업용 요약이며 충돌 시 설계서가 우선한다.

## 소유 영역 (다른 영역 파일은 수정 금지)
| 영역 | 경로 | 비고 |
|---|---|---|
| 서버/API | `apps/web/src/app/api/**`, `apps/web/src/lib/**`, `apps/web/prisma/**` | 스키마 변경은 코디네이터 승인 |
| 모바일 UI | `apps/web/src/app/room/**`, `apps/web/src/components/**`, `apps/web/src/app/page.tsx`, `apps/web/src/app/globals.css` | API는 호출만 |
| 데스크톱 펫 | `apps/desktop-pet/**` | Electron |
| OpenClaw 스킬 | `openclaw-skills/respec-pet/**` | SKILL.md, tools.json |
| 에셋 | `apps/web/public/assets/**` | 파일명은 아래 규격 고정 |

## 에셋 파일명 (고정)
`pet_study_idle.png`, `pet_study_talk.png` (256x256), `tile_floor.png`, `item_desk.png`, `item_bed.png`, `item_lamp.png`, `item_plant.png`, `item_rug.png`, `item_cat.png` (128x128). 디자이너 에셋 도착 전에는 단색 플레이스홀더를 쓴다.

## 실행
- `cd apps/web && npm run dev` (0.0.0.0:3000), `npm run seed` (1초 초기화)
- 시드: 가구 6종, 친구 `jisu`/`hyunwoo`(방+방명록), 시연 계정 `demo`(0P, 빈 방)

## 데이터 모델
- `User`: `id, nickname, points, petType, birthYear?, activeGoalId?, starterGranted(Boolean, default false), createdAt`
- `Goal`: `id, userId, title, category, petSpecies, petName, status, deadline?, interviewJson, planJson, createdAt, updatedAt` (category: diet|study|cert|custom, status: interview|planning|active|done|archived)
- `Task`: `id, goalId, title, phase, dueDate, difficulty(1|2|3), points(10|20|30), status(todo|done|skipped), completedAt?, createdAt`
- `ChatMessage`: `id, goalId, role(user|pet), content, createdAt`
- `PointLog`: `id, userId, delta, reason, taskId? unique, createdAt`
- `Quest`, `ItemCatalog`, `RoomItem`, `Guestbook` (기존 유지)

## 규칙 및 제약
- 만 14세 미만 가입 제한: 새 사용자 등록 시 `birthYear` 필수(없으면 400 `birthyear_required`, 14세 미만 403 `under_age`).
- 사용자당 활성 목표 최대 3개, 임시 목표(draft: interview|planning) 최대 2개.
- 목표별 API에서 `goalId` 생략 시 `User.activeGoalId`로 처리.
- 다른 사용자의 `goalId`, `taskId` 접근 차단(404).
- 할 일 완료 포인트 지급은 `PointLog.taskId` 유니크 제약 기반 단 1회(중복/동시 완료 시 1번만 지급, 이후 `alreadyCompleted: true`).
- 계획 확정 시 50P 축하 보너스 1회 지급.
- **시작 가구 정책**: 사용자가 최초로 목표 계획을 확정할 때(해당 사용자의 `RoomItem`이 없고 `starterGranted`가 false일 때), 책상(`desk`, x=3, y=4)과 조명(`lamp`, x=4, y=4)을 무료로 생성하여 방에 자동 배치한다. 포인트를 차감하지 않으며, `confirm` 응답에 `starterItems: [{id, itemCode, x, y}]`를 포함한다. 두 번째 목표 확정이나 이미 가구가 있는 경우 빈 배열(`[]`)을 반환하며, 중복 호출 시에도 가구가 중복 지급되지 않는다(`User.starterGranted`로 멱등성 보장).

## REST API (JSON, 항상 `{ ok: boolean, ... }`, 에러는 `{ ok:false, error:string }` + 4xx)
1. `POST /api/users/enter` `{nickname, birthYear?}` → `{ok,user:{nickname,points,petType,birthYear,activeGoalId},activeGoalId,goals:[...],quests:[...]}`
2. `GET /api/goals?nickname=` → `{ok, goals: GoalSummary[]}`
3. `POST /api/goals` `{nickname,category,petSpecies,petName,title?}` → `{ok, goal}`
4. `POST /api/goals/delete` `{nickname,goalId}` → `{ok}`
5. `POST /api/goals/active` `{nickname,goalId}` → `{ok, activeGoalId}`
6. `GET /api/goals/[id]?nickname=` → `{ok, goal: {..., interviewJson: string|null, interview: Record<string, string>, plan, tasks}}`
7. `POST /api/goals/[id]/interview` `{nickname, key?, answer?}` → `{ok, next: {key,question,options}|null, done, interview?: Record<string, string>, interviewJson?: string, safety?: {kind, message}}` (위기/섭식 신호 감지 시 DB 저장 없이 safety 응답 반환)
8. `POST /api/goals/[id]/plan` `{nickname}` → `{ok, plan, source}`
9. `POST /api/goals/[id]/plan/adjust` `{nickname, instruction}` → `{ok, plan, source}`
10. `POST /api/goals/[id]/confirm` `{nickname, plan?}` → `{ok, goal, bonusPaid, starterItems: [{id,itemCode,x,y}]}`
11. `GET /api/tasks?nickname=&goalId?=&date?=` → `{ok, tasks, summary:{done,total}}`
12. `POST /api/tasks/complete` `{nickname, taskId}` → `{ok, points, reward, alreadyCompleted, streak}`
13. `POST /api/tasks/add` `{nickname, goalId?, title, difficulty, dueDate?}` → `{ok, task}`
14. `POST /api/tasks/update` `{nickname, taskId, title?, difficulty?, status?}` → `{ok, task}`
15. `GET /api/room/[nickname]` → `{ok, user, placed, inventory, guestbook, pets:[{goalId,petSpecies,petName,status,zone:{x,y}}], activeGoalId, streak, todaySummary:{done,total}}`
16. `POST /api/pet/chat` `{nickname,message,goalId?}` → `{ok,reply,replyParts,points,quests,tasks?,intent?,action?}`
    - `replyParts`: 말풍선 대사 표시용 2문장 이내 분할 배열 (`string[]`)
    - `tasks`: 활성 목표의 할 일 목록 (`Task[]`, 목표가 없으면 생략)
    - `intent`: 의도 분류 (`chat | complete_task | add_task | adjust_plan | start_goal | answer_interview`)
    - `action`: UI 오버레이 제어 액션 (`{ type: "open_goal_create" | "open_plan" | "open_tasks" } | null`)
17. `POST /api/quests/create` `{nickname,title}` → `{ok,quest}`
18. `POST /api/quests/complete` `{nickname,questId?}` → `{ok,points,reward,alreadyCompleted?}`
19. `GET /api/shop` → `{ok,items:[{code,name,price,imageUrl}]}`
20. `POST /api/shop/buy` `{nickname,itemCode}` → `{ok,points}`
21. `POST /api/room/place` `{roomItemId,x,y,isPlaced}` → `{ok}`
22. `POST /api/guestbook` `{ownerNickname,authorName,message}` → `{ok,guestbook}`

## 규칙
- 모바일은 3초 폴링으로 `GET /api/room/[nickname]`을 갱신한다.
- 로그인 없음. 닉네임만 사용.
- 한국어 UI 문구. 공부펫 말투는 반말+이모지, 2문장 이내.
- 작업 끝나면 변경 파일 목록, 실행해 본 명령과 결과(증거)를 보고한다.
