# CONTRACT v5 — 마감을 대신 챙기는 펫

핵심 문장: LMS·카톡·메일에 흩어진 내 마감을, 그 일을 준 사람의 캐릭터가 들고 와서, 마감까지 챙기고, 팀 회의 시간은 펫끼리 맞춘다.

모든 API는 기존 규칙을 따른다: 사용자 식별은 `nickname`(GET은 쿼리, 나머지는 JSON 본문), 응답은 `jsonOk`/`handleRouteError`(`@/lib/users`), 현재 시각은 `now()`(`@/lib/life/clock`). 시각은 ISO 문자열, 한국 시간(KST) 기준으로 계산한다.

## 에이전트 행동 원칙

- 읽기는 자동, 바깥으로 나가는 행동은 사람이 누른다. 카톡·메일에서 뽑은 마감은 `IngestionDraft`(승인 카드)로만 만들고 사용자가 [추가]해야 `Task`가 된다. 회의 확정, 메일 발송은 사람만 한다(메일은 `mailto:` 초안만).
- 날짜 계산은 코드가 한다. LLM은 문구만 만든다. LLM이 없으면 규칙 템플릿으로 동작한다.
- 후보의 `quote`는 원문에 그대로 있는 구절이어야 한다.

## 데이터 (apps/web/prisma/schema.prisma)

`Task`에 `sourceKind`, `sourceKey`(unique), `contactId`, `startAt` 추가. 새 모델 `Contact`, `CalendarFeed`, `IngestionDraft`, `MeetingPoll`, `MeetingResponse`.

## A. 데이터 유입·연락 상대

| 메서드·경로 | 입력 | 출력 |
|---|---|---|
| `GET /api/contacts?nickname=` | — | `{ contacts: ContactDto[] }` |
| `POST /api/contacts` | `{ nickname, name, role, clues?: string[] }` | `{ contact }` 201 |
| `PATCH /api/contacts/[id]` | `{ nickname, name?, role?, clues? }` | `{ contact }` |
| `DELETE /api/contacts/[id]` | `{ nickname }` | `{ ok: true }` |
| `POST /api/ingest/feeds` | `{ nickname, petId, url, label? }` | `{ feed, sync: SyncResult }` 201 (등록 즉시 1회 동기화) |
| `GET /api/ingest/feeds?nickname=` | — | `{ feeds: FeedDto[] }` |
| `POST /api/ingest/feeds/[id]/sync` | `{ nickname }` | `{ sync: SyncResult }` |
| `POST /api/ingest/ics` | multipart `nickname`, `petId`, `file` | `{ sync: SyncResult }` |
| `POST /api/ingest/kakao` | multipart `nickname`, `petId`, `file` | `{ drafts: DraftDto[] }` |
| `POST /api/ingest/mail` | `{ nickname, petId, text, from? }` | `{ drafts: DraftDto[] }` |
| `GET /api/ingest/drafts?nickname=&status=pending` | — | `{ drafts: DraftDto[] }` |
| `POST /api/ingest/drafts/[id]/accept` | `{ nickname, title?, dueAt?, contactId? }` | `{ draft, task }` |
| `POST /api/ingest/drafts/[id]/dismiss` | `{ nickname }` | `{ draft }` |

```ts
type ContactRole = "professor" | "ta" | "teammate" | "other";
type ContactDto = { id: number; name: string; role: ContactRole; clues: string[]; linkedUserId: number | null };
type FeedDto = { id: number; petId: number; url: string; label: string | null; lastSyncAt: string | null; lastError: string | null };
type SyncResult = { created: number; updated: number; unchanged: number; contactsCreated: number; changes: { taskId: number; title: string; kind: "new" | "moved"; dueAt: string }[] };
type DraftDto = { id: number; petId: number; source: "kakao" | "mail"; title: string; dueAt: string | null; quote: string; contactName: string | null; contactId: number | null; status: "pending" | "accepted" | "dismissed"; taskId: number | null };
```

피드·`.ics`의 일정 하나는 `Task` 하나(`sourceKind` `ics_feed`/`ics_file`, `sourceKey` = `ics:<userId>:<UID>` (같은 수업의 팀원이 같은 UID를 받으므로 사용자별로 구분), `dueDate` = 마감). 과목명(일정 분류 또는 제목의 대괄호)마다 `professor` 연락 상대를 자동으로 만들고 `contactId`로 붙인다. 같은 UID의 마감이 바뀌면 `moved`로 보고하고 펫 인박스에 알린다.

## B. 마감 에이전트·회의 잡기

| 메서드·경로 | 입력 | 출력 |
|---|---|---|
| `GET /api/deadlines?nickname=&days=7` | — | `{ deadlines: DeadlineDto[] }` (미완료, 마감 오름차순) |
| `GET /api/tasks/[id]/start-slots?nickname=` | — | `{ slots: string[] }` (추천 시작 시각 3개) |
| `POST /api/tasks/[id]/start-at` | `{ nickname, startAt: string \| null }` | `{ task }` |
| `POST /api/tasks/[id]/snooze` | `{ nickname }` | `{ task, remainingToday: number }` (30분 뒤, 하루 2회) |
| `GET /api/brief?nickname=` | — | `{ brief: BriefDto }` (오늘의 아침 브리핑) |
| `POST /api/contacts/[id]/mail-draft` | `{ nickname, taskId?, purpose }` | `{ subject, body, mailto }` |
| `POST /api/meetings` | `{ nickname, title, taskId?, durationMin?, days?, participants: string[] }` | `{ poll: PollDto }` 201 |
| `GET /api/meetings/[id]?nickname=` | — | `{ poll: PollDto, candidates: CandidateDto[] }` |
| `POST /api/meetings/[id]/confirm` | `{ nickname, start }` | `{ poll, ics: string }` |
| `GET /api/meet/[token]` | — (공개) | `{ title, slots: string[], durationMin, responders: string[], status }` |
| `POST /api/meet/[token]` | `{ name, freeSlots: string[] }` (공개) | `{ ok: true }` |
| `GET /api/meetings/[id]/ics?nickname=` | — | `text/calendar` |

```ts
type DeadlineDto = { taskId: number; petId: number; title: string; dueAt: string; startAt: string | null; contact: { id: number; name: string; role: string } | null; sourceKind: string | null; hoursLeft: number };
type BriefDto = { date: string; lines: string[]; deadlines: DeadlineDto[]; meetings: { id: number; title: string; start: string }[] };
type PollDto = { id: number; title: string; token: string; shareUrl: string; durationMin: number; status: "open" | "confirmed"; confirmedStart: string | null; responders: string[] };
type CandidateDto = { start: string; free: string[]; busy: string[]; line: string };
```

회의 슬롯은 30분 간격 시작 시각, 범위는 기본 앞으로 3일 9~22시. 앱 사용자(본인 포함)의 바쁜 시간은 그 사람의 `startAt`이 있는 미완료 작업(60분)과 확정된 회의에서만 계산한다. 일정 제목은 응답에 넣지 않는다. 후보는 모두 가능한 슬롯 우선, 없으면 가능 인원이 많은 순으로 3개. `line`은 펫이 말하는 한 줄(예: "민준이는 수요일 3시에 비어 있대").

## 알림 일정 (과제 1건, 에이전트 루프)

| 시점 | 조건 | 채널 |
|---|---|---|
| 마감 3일 전 9시 | `startAt` 없음 | 인박스 |
| `startAt` | 미완료 | 푸시 |
| `startAt` + 30분 | 미완료, 시작 안 함 | 푸시(바탕화면 펫이 켜져 있으면 바탕화면 이벤트) |
| 마감 1일 전 20시 | 미완료 | 푸시 |
| 마감 지남 | 미완료 | 인박스 |
| 매일 방해 금지 종료 후 첫 평가 | 오늘·내일 마감 또는 회의가 있음 | 인박스(아침 브리핑) |

기존 정책(하루 상한, 방해 금지, 중복 방지, 죄책감 표현 차단)을 그대로 통과한다. 한 과제의 알림은 하루 2회까지.
