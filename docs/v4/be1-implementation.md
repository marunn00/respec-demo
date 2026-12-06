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

Original measured baseline: judgment 24/34 raw, 33/34 pipeline; tools 18/20 raw, 19/20 pipeline; latencies p50/p95 1562/1997 ms and 1640.5/2173 ms respectively.
