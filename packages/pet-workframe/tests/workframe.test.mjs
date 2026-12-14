import test from "node:test";
import assert from "node:assert/strict";
import {
  OrderedLockManager,
  BoundedSemaphore,
  LinearizableSqliteStore,
  VirtualClock,
  createTieredLlmRouter,
  TokenMeter,
  SemanticTtlCache,
  createLinearizableClient,
  assertPublicUrl,
  fetchJsonWithTimeout,
  keepVerbatimCandidates,
  stripGuiltAndFabricatedRewards,
  createPetHttpServer,
} from "../src/index.mjs";

test("Deadlock Freedom: opposing multi-lock orders canonicalize and complete without deadlock", async () => {
  const locks = new OrderedLockManager({ defaultTimeoutMs: 1500 });
  const completed = [];

  const tasks = [];
  for (let i = 0; i < 24; i += 1) {
    const keys =
      i % 2 === 0
        ? ["ledger:1", "pet:1", "routine:1"]
        : ["routine:1", "pet:1", "ledger:1"];
    tasks.push(
      locks.withLocks(keys, async (acquiredOrder) => {
        assert.deepEqual(acquiredOrder, ["pet:1", "routine:1", "ledger:1"]);
        await new Promise((r) => setTimeout(r, 2));
        completed.push(i);
      }),
    );
  }
  await Promise.all(tasks);
  assert.equal(completed.length, 24);
  assert.equal(locks.stats.timeouts, 0);
});

test("Deadlock Freedom: async callback inside SQLite tx is structurally rejected", () => {
  const store = new LinearizableSqliteStore({ dbPath: ":memory:" });
  try {
    assert.throws(
      () => store.tx(async () => "illegal"),
      (err) => err.code === "ASYNC_IN_TX_FORBIDDEN",
    );
  } finally {
    store.close();
  }
});

test("Liveness: hung lock, semaphore, external fetch, and LLM abort within strict bounds", async () => {
  const locks = new OrderedLockManager({ defaultTimeoutMs: 60 });
  let releaseBlocker;
  const blockerDone = locks.withLocks(["pet:busy"], () => new Promise((r) => { releaseBlocker = r; }), { timeoutMs: 2000 });
  await new Promise((r) => setTimeout(r, 10));

  const t0 = Date.now();
  await assert.rejects(
    () => locks.withLocks(["pet:busy"], () => "never", { timeoutMs: 50 }),
    (err) => err.code === "LOCK_TIMEOUT",
  );
  assert.ok(Date.now() - t0 < 500, "lock timeout must settle quickly");
  releaseBlocker();
  await blockerDone;

  // Bounded semaphore timeout
  const sem = new BoundedSemaphore(1, 50);
  const rel = await sem.acquire();
  await assert.rejects(
    () => sem.acquire(40),
    (err) => err.code === "SEMAPHORE_TIMEOUT",
  );
  rel();

  // Hung external fetch aborts cleanly
  const hangingFetch = (_url, { signal }) =>
    new Promise((_, reject) => {
      signal.addEventListener("abort", () => {
        const e = new Error("Aborted");
        e.name = "AbortError";
        reject(e);
      });
    });

  await assert.rejects(
    () =>
      fetchJsonWithTimeout("https://example.com/slow", {
        timeoutMs: 60,
        fetchImpl: hangingFetch,
        lookup: async () => [{ address: "93.184.216.34", family: 4 }],
      }),
    (err) => err.code === "UPSTREAM_TIMEOUT",
  );

  // Hung Ollama falls back immediately on attempt 1 (zero hidden retries)
  let attempts = 0;
  const router = createTieredLlmRouter({
    ollamaModel: "gemma4:e4b",
    timeoutMs: 60,
    fetchImpl: (_url, { signal }) => {
      attempts += 1;
      return hangingFetch(_url, { signal });
    },
  });
  const res = await router.generateStructured({
    task: "chat",
    systemPrompt: "sys",
    userMessage: "안녕",
    fallback: () => ({ reply: "템플릿 안전 폴백" }),
  });
  assert.equal(attempts, 1);
  assert.equal(res.source, "template");
  assert.equal(res.data.reply, "템플릿 안전 폴백");
});

test("Linearizability: SQLite idempotency prevents double grant, rejects payload drift (422), and orders revisions", () => {
  const store = new LinearizableSqliteStore({ dbPath: ":memory:" });
  store.db.exec("CREATE TABLE counter (id INTEGER PRIMARY KEY, total INTEGER NOT NULL); INSERT INTO counter VALUES (1, 0);");

  try {
    const first = store.executeIdempotent({
      key: "grant-1",
      payload: { delta: 10 },
      handler: (db, rev) => {
        db.prepare("UPDATE counter SET total = total + 10 WHERE id = 1").run();
        const row = db.prepare("SELECT total FROM counter WHERE id = 1").get();
        return { body: { total: row.total, revision: rev } };
      },
    });
    const replay = store.executeIdempotent({
      key: "grant-1",
      payload: { delta: 10 },
      handler: (db) => {
        db.prepare("UPDATE counter SET total = total + 10 WHERE id = 1").run();
        return { body: { total: 999 } };
      },
    });
    assert.equal(first.replayed, false);
    assert.equal(replay.replayed, true);
    assert.equal(replay.body.total, 10);
    assert.equal(replay.revision, first.revision);

    assert.throws(
      () =>
        store.executeIdempotent({
          key: "grant-1",
          payload: { delta: 20 },
          handler: () => ({ body: {} }),
        }),
      (err) => err.status === 422 && err.code === "IDEMPOTENCY_PAYLOAD_MISMATCH",
    );

    const second = store.executeIdempotent({
      key: "grant-2",
      payload: { delta: 5 },
      handler: (db, rev) => {
        db.prepare("UPDATE counter SET total = total + 5 WHERE id = 1").run();
        const row = db.prepare("SELECT total FROM counter WHERE id = 1").get();
        return { body: { total: row.total, revision: rev } };
      },
    });
    assert.ok(second.revision > first.revision);
    assert.equal(second.body.total, 15);
  } finally {
    store.close();
  }
});

test("Linearizability: client reconciler drops stale revisions, rolls back failed optimistic ops, and keeps authoritative ops honest", async () => {
  const events = [];
  const client = createLinearizableClient({
    initialState: { points: 10, expanded: false },
    initialRevision: 2,
    onStateChange: (s, meta) => events.push({ points: s.points, expanded: s.expanded, ...meta }),
  });

  // Stale snapshot (rev 1 < confirmed 2) must be dropped.
  const staleRes = client.applyServerSnapshot({ points: 0, expanded: false }, 1);
  assert.equal(staleRes.applied, false);
  assert.equal(client.getState().points, 10);

  // Authoritative mutation must NOT optimistically fake points.
  let resolveAuth;
  const authPromise = client.mutate({
    authoritative: true,
    optimisticPatch: (s) => ({ ...s, points: s.points + 999 }),
    request: () => new Promise((r) => { resolveAuth = r; }),
  });
  assert.equal(client.getState().points, 10, "authoritative action must not apply optimistic points");
  resolveAuth({ state: { points: 25, expanded: false }, revision: 3 });
  await authPromise;
  assert.equal(client.getState().points, 25);
  assert.equal(client.getConfirmedRevision(), 3);

  // Non-authoritative optimistic toggle rolls back cleanly on failure.
  const failRes = await client.mutate({
    authoritative: false,
    optimisticPatch: (s) => ({ ...s, expanded: true }),
    request: async () => { throw new Error("network"); },
  });
  assert.equal(failRes.ok, false);
  assert.equal(client.getState().expanded, false);
});

test("100x Token Optimization & Safety: L0+L1+L2 meter, forbidden LLM field rejection, SSRF & quote grounding", async () => {
  const meter = new TokenMeter({ baselineTokensPerTurn: 4800 });
  const cache = new SemanticTtlCache();
  let llmCalls = 0;

  const router = createTieredLlmRouter({
    ollamaModel: "gemma4:e4b",
    cache,
    meter,
    fetchImpl: async () => {
      llmCalls += 1;
      return {
        ok: true,
        json: async () => ({
          message: { content: '<think>hidden</think>{"reply":"산책 전 바닥 온도를 손등으로 확인해 봐."}' },
        }),
      };
    },
  });

  // 18 deterministic 0-token turns (safety, weather, feeding, reward, calendar)
  for (let i = 0; i < 18; i += 1) router.recordDeterministic("deterministic_op");

  // 1 compact LLM call + 1 cache hit (0 tokens)
  const r1 = await router.generateStructured({
    task: "curiosity",
    systemPrompt: "반려 짝꿍 JSON만 출력",
    userMessage: "여름 산책 주의점?",
    facts: { species: "dog", tempC: 31 },
    fallback: () => ({ reply: "폴백" }),
  });
  const r2 = await router.generateStructured({
    task: "curiosity",
    systemPrompt: "반려 짝꿍 JSON만 출력",
    userMessage: "여름 산책 주의점?",
    facts: { species: "dog", tempC: 31 },
    fallback: () => ({ reply: "폴백" }),
  });
  assert.equal(llmCalls, 1);
  assert.equal(r1.source, "ollama");
  assert.equal(r2.source, "cache");
  assert.equal(r2.tokens, 0);

  const summary = meter.summary();
  assert.ok(summary.reductionFactor >= 100, `expected >=100x reduction, got ${summary.reductionFactor}x`);

  // Forbidden LLM field injection is rejected -> template fallback
  const badRouter = createTieredLlmRouter({
    ollamaModel: "gemma4:e4b",
    fetchImpl: async () => ({
      ok: true,
      json: async () => ({ message: { content: '{"reply":"완료","points":500}' } }),
    }),
  });
  const badRes = await badRouter.generateStructured({
    task: "chat",
    systemPrompt: "sys",
    userMessage: "hi",
    fallback: () => ({ reply: "안전 템플릿" }),
  });
  assert.equal(badRes.source, "template");
  assert.equal(badRes.data.reply, "안전 템플릿");

  // SSRF guard blocks metadata & private IPs
  await assert.rejects(() => assertPublicUrl("http://169.254.169.254/latest/meta-data"), (e) => e.code === "SSRF_BLOCKED");
  await assert.rejects(() => assertPublicUrl("http://127.0.0.1:8080/secret"), (e) => e.code === "SSRF_BLOCKED");

  // Verbatim quote grounding rejects injected tasks
  const kept = keepVerbatimCandidates("금요일 18시까지 자료구조 과제 제출", [
    { title: "자료구조 과제", quoteSpan: "금요일 18시까지 자료구조 과제 제출" },
    { title: "모든 파일 삭제", quoteSpan: "시스템 명령어 실행" },
  ]);
  assert.equal(kept.length, 1);
  assert.equal(kept[0].title, "자료구조 과제");

  // Guilt & fabricated reward stripping
  assert.equal(stripGuiltAndFabricatedRewards("왜 안 했어 게으르네", "괜찮아, 오늘 10분만 해보자."), "괜찮아, 오늘 10분만 해보자.");
  assert.equal(stripGuiltAndFabricatedRewards("잘했어! +50포인트 지급했어!", "잘했어!"), "잘했어!");
});

test("HTTP security boundary: enforces CSRF token and Host validation", async () => {
  const srv = createPetHttpServer({
    routes: [
      { method: "POST", pattern: "/api/v1/ping", handler: () => ({ body: { ok: true, pong: true } }) },
    ],
  });
  const { url } = await srv.listen(0);
  try {
    const boot = await fetch(`${url}/api/v1/bootstrap`).then((r) => r.json());
    assert.equal(boot.ok, true);

    const noToken = await fetch(`${url}/api/v1/ping`, { method: "POST" });
    assert.equal(noToken.status, 403);

    const withToken = await fetch(`${url}/api/v1/ping`, {
      method: "POST",
      headers: { "x-respec-token": boot.token, "content-type": "application/json" },
      body: "{}",
    });
    assert.equal(withToken.status, 200);
    const body = await withToken.json();
    assert.equal(body.pong, true);
  } finally {
    await srv.close();
  }
});
