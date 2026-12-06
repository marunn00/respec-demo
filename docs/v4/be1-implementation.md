# BE-1 Wave 1 implementation ledger

Plan: docs/v4/plan.md, BE-1 row. Branch: YeByeol/v4-be1-impl, based on v4/ac9a57f.

Implementation is authorized by the Wave 1 dispatch. Work stays in BE-1 files; shared types are lead-owned and existing Prisma models are BE-2-owned. New scalar-linked models are appended only. No auth/PIN/session work. No helper agents. Raon and the live demo are client-only/protected.

1. Honest agenda statuses, one exposed energy source, expired activity end: write regression tests, RED, implement, GREEN, commit.
2. Persistent commitments and offline extraction: new scalar-linked PetCommitment, API, chat/ticker extraction, actual-record verification, derived agendas; RED/GREEN integration tests and commit.
3. Atomic decision receipts and after-commit outbox: AgentEvent/AgentOutbox, transactional effects/counters, receipt API, duplicate/rollback/retry tests; commit.
4. Memory relevance/separate reflections, memory CRUD and preference policy API: metadata/preferences in new models, RED/GREEN tests; commit.
5. Local-only bounded LLM jobs, finite candidate selection and owner initiative; RED/GREEN plus full regression suite/types, commit.
6. Optional same-owner society event/dialogue integration only after P0. Re-run the unchanged 54 case inputs and a 3-day commitment replay; report evidence, mocks and cuts.

Pre-flight: commitments feed agenda/observation and receipts; their IDs must be stable and JSON-backed old agenda items stay readable. Outbox uses existing runSqliteTx/publishUserEvent, no shared-file edits. Memory metadata is separate so existing model changes are unnecessary. Lead approved scalar models and added activity contract fields in ac9a57f.

Task 1: complete, three regressions RED→GREEN; life-v4 + life-engine + life-activity = 32/32 passing. Public energy is derived from activity needs; expired activities end in the read model, with normal tick rollover unchanged. Overdue unexecuted agenda items expose missed, never done.

Task 2: commitment persistence/API, deterministic intake (follow-up/task/memory), derived agenda and real-record verification implemented; 24/24 targeted tests pass after RED. Source-message keys deduplicate proposals; existing GoalPlan/Task models are reused without schema changes. Schema additions use scalar IDs only. Three-day replay fixture verifies progress 0→1→2→3 from actual meals, never passage of time.

Task 3: complete, receipt/outbox regressions RED→GREEN; 23/23 combined receipt/commitment/engine tests. Message, reading/task/memory effects, counters, receipt and outbox are transactional. Stale concurrent observations produce one message; conflicting outbox insert rolls all effects back. Delivery runs after commit. No external transaction API needed.

Task 4: complete, memory/policy regressions RED→GREEN; 27/27 targeted tests pass. Reflection retrieval is separate; keyword/kind/recency/importance recall, owner CRUD and preferences APIs are real, not mocked. Existing quiet-intent state is merged with preferences. Lead approved adapting existing Spark-specific tests to local-only while retaining non-Spark assertions.

Task 5: local text routing and vision are local-only; Spark paths removed. One failed generation falls straight back to templates. Local queue is capped at two with queue time inside the deadline. Tick agendas are derived without generation; a sleep reflection and action generation do not stack. Finite candidate IDs carry verified arguments. Owner initiative supports push/inbox_only/coalesce/defer/drop under 4/6 caps. API integration and transient outbox retry tests pass.

Ruling: policy/initiative decides whether to defer; the model cannot discard an already verified due action through an extra wait candidate. A first candidate run (14/20 tools) exposed that over-abstention; a new RED regression and finite-menu correction produced 20/20. Wait remains the only candidate when no action is valid. Cost if wrong: deterministic trigger timing may need tuning through preferences rather than model discretion.

Integration: merged BE-2/v4 in 40c35d0, resolving only appended-model conflict by preserving both blocks. Chat writes call recordChatProgressTx once and emit progression/ritual after commit. Completed activity diary+gift hook is transactional; gift emit follows commit. Existing Spark-only tests and the two contradictory status/seed tests were changed with lead approval. Meal vision ownership was explicitly assigned to BE-1 by the lead.

3-day HTTP replay: fresh worktree DB be1-replay.db, own server 3615, DEV_CLOCK=1, templates only. Same commitmentId=1: 2026-12-06 waiting 1/3; 12-07 waiting 2/3; 12-08 succeeded 3/3 with evidence `12:41 점심 기록`. Each meal was saved through the real meal API and state.energy equalled needs.energy. Server stopped afterwards. Replay script refuses any port except 3615 and never resets a DB.

Live Raon 54-case comparison (Q8_0, client only, unchanged input fixture):

| Metric | Before | Final |
|---|---|---|
| Judgment model / pipeline | 24/34 / 33/34 | 24/34 / 34/34 |
| Tool selection model / pipeline | 18/20 / 19/20 | 20/20 / 20/20 |
| JSON valid | 54/54 | 54/54 |
| Judgment p50 / p95 ms | 1562 / 1997 | 3131.5 / 3892 |
| Tool p50 / p95 ms | 1640.5 / 2173 | 518.5 / 725 |

Tool generation changed from free tool arguments to verified candidate IDs; raw choice scores are therefore not the same model task. Pipeline goals use the same 20 cases. Timing is a single pass on the shared Mac, not a controlled load comparison; judgment slowed and no cause is claimed. The first intermediate candidate run remains recorded: judgment 24/34 raw, 34/34 pipeline (p50/p95 3780.5/6116 ms), tools 14/20 raw/pipeline (377/728 ms); it was not silently discarded.

No V4-WIRE mocks are used. Push transport is mocked in unit tests; HTTP replay is offline/template mode; live Raon eval is separate. Optional society invite/accept/thanks and dialogueLine/sharedPlanId behavior are cut from this wave, with contract fields left untouched. No authentication/security-hardening work, deployment, protected-port changes, or external DB resets were performed.

Verification history: first full suite 686/689 (old done/seed expectations plus stale vision worker); next full suite 689/693, all BE-1/HTTP/API tests green but four untouched pixel lit timeout/performance failures under shared load. Isolated pixel lit: 27/27. Subsequent full run: 78 files, 694/694 in 48.04s. `npx tsc --noEmit -p .` passed after restoring Next's automatic tsconfig edit.

Final self-review (no helper agents permitted): found two explanation defects, not missing core side effects. A cap-suppressed contact was labelled waited, and a deterministically extracted owner fact lacked owner provenance metadata. Two added regressions failed, then passed after fixes; 9/9 receipt+memory tests and tsc green. Model-generated memory notes are now hypotheses in metadata and visibly qualified when recalled. One final whole-suite run verifies this fix pass. Minor deferred: optional society behavior and per-device cold/warm/load benchmarking; no other V4-WIRE or ownership changes are pending.

## 최종 전달 검증

- 전체 `npx vitest run`: **78개 파일, 696/696 통과**, 74.47초. 이전 pixel 성능 실패 이력과 단독 27/27 통과는 위에 보존했습니다.
- `npx tsc --noEmit -p .`: 종료 코드 0. `git diff --check`: 통과. 자체 개발 서버 3615 종료, 임시 `.next-be1-impl`·graft 캐시와 자동 설정 변경 정리, Raon `/health`는 계속 `ok`였습니다.
- 실제 API: commitments GET/POST, decisions GET, memories GET/POST/PATCH/DELETE, preferences GET/PATCH, 기존 life-state와 chat/meal 경로 연결. 과거 메시지의 영수증은 지어내지 않으며 신규 결정부터 제공합니다.
- 스키마 변경은 BE-1 구역에 신규 5개 모델만 추가했습니다. `contracts.ts/types.ts/db.ts/events.ts`는 총괄·BE-2 변경을 병합했을 뿐 직접 편집하지 않았습니다. 승인받은 테스트 및 `meal/vision.ts` 외의 소유권 변경 요청은 없습니다.
- 주요 커밋: `a529c29` 상태, `89911ee` 약속, `a6e469e` 영수증/outbox, `f934f85` 기억/선호, `40c35d0` BE-2 병합, `682aef8` 로컬 후보 선택, `bed19d6` 연락 중재·성장·선물·replay, `e4b6fa1` 설명 정확성.
- 구현은 전부 실제 어댑터입니다. `V4-WIRE` 목업 0개. push 기기 전달·UI 시각 수용·cold/warm 동시 부하 성능은 이번 검증에 포함하지 않았습니다. 선택 사항인 society 1단계는 후속 작업입니다.

Original measured baseline: judgment 24/34 raw, 33/34 pipeline; tools 18/20 raw, 19/20 pipeline; latencies p50/p95 1562/1997 ms and 1640.5/2173 ms respectively.
