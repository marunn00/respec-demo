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

## REST API 9종 (JSON, 항상 `{ ok: boolean, ... }`, 에러는 `{ ok:false, error:string }` + 4xx)
1. `POST /api/users/enter` `{nickname}` → `{ok,user:{nickname,points,petType},quests:[...]}` (없으면 생성)
2. `POST /api/pet/chat` `{nickname,message}` → `{ok,reply,points,quests}` (OpenClaw 호출, 8초 타임아웃 시 기본 응원 문구)
3. `POST /api/quests/create` `{nickname,title}` → `{ok,quest}` (OpenClaw 스킬 전용)
4. `POST /api/quests/complete` `{nickname,questId?}` → `{ok,points,reward,alreadyCompleted?}` (questId 없으면 가장 최근 미완료 목표. 이미 완료면 중복 지급 금지)
5. `GET /api/room/[nickname]` → `{ok,user,placed:[{id,itemCode,x,y}],inventory:[{id,itemCode}],guestbook:[...최신순]}`
6. `GET /api/shop` → `{ok,items:[{code,name,price,imageUrl}]}`
7. `POST /api/shop/buy` `{nickname,itemCode}` → 잔액 확인 → 차감+RoomItem 생성을 한 트랜잭션으로 → `{ok,points}`. 부족하면 400.
8. `POST /api/room/place` `{roomItemId,x,y,isPlaced}` → 좌표 0~7, 같은 칸 중복 배치 차단, `isPlaced:false`면 회수
9. `POST /api/guestbook` `{ownerNickname,authorName,message}` → `{ok,guestbook:[...최신순]}`

## 규칙
- 모바일은 3초 폴링으로 `GET /api/room/[nickname]`을 갱신한다.
- 로그인 없음. 닉네임만 사용.
- 한국어 UI 문구. 공부펫 말투는 반말+이모지, 2문장 이내.
- 작업 끝나면 변경 파일 목록, 실행해 본 명령과 결과(증거)를 보고한다.
