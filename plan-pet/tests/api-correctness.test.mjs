import test from "node:test";
import assert from "node:assert/strict";
import { VirtualClock, createLinearizableClient } from "../../packages/pet-workframe/src/index.mjs";
import { createPlanApp } from "../apps/api/src/server.mjs";

function hangUntilAbort(_url, { signal }) {
  return new Promise((_, reject) => {
    const timer = setTimeout(() => {}, 30_000);
    const abort = () => {
      clearTimeout(timer);
      const error = new Error("Aborted");
      error.name = "AbortError";
      reject(error);
    };
    if (signal?.aborted) abort();
    else signal?.addEventListener("abort", abort, { once: true });
  });
}

async function boot(fetchImpl = hangUntilAbort) {
  const clock = new VirtualClock({ baseMs: Date.parse("2026-03-16T01:00:00.000Z") });
  const app = createPlanApp({
    dbPath: ":memory:",
    clock,
    fetchImpl,
    dev: true,
    llmTimeoutMs: 80,
    probeTimeoutMs: 80,
  });
  const info = await app.listen(0, "127.0.0.1");
  async function api(method, path, body, headers = {}, { token = true } = {}) {
    const res = await fetch(`${info.url}${path}`, {
      method,
      headers: {
        ...(body ? { "content-type": "application/json" } : {}),
        ...(token && method !== "GET" ? { "x-respec-token": app.csrfToken } : {}),
        ...headers,
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      json = text;
    }
    return { status: res.status, json, text, revision: res.headers.get("x-respec-revision") };
  }
  return { app, api, clock, info };
}

test("CSRF rejects a mutation without the local token", async () => {
  const ctx = await boot();
  try {
    const res = await ctx.api("POST", "/api/v1/profile", { petName: "하루" }, {}, { token: false });
    assert.equal(res.status, 403);
    assert.equal(res.json.code, "CSRF_TOKEN_INVALID");
  } finally {
    await ctx.app.close();
  }
});

test("Liveness: hung local probes and Ollama abort inside the bound and fall back", async () => {
  let attempts = 0;
  const fetchImpl = (url, opts) => {
    attempts += 1;
    return hangUntilAbort(url, opts);
  };
  const ctx = await boot(fetchImpl);
  try {
    const started = Date.now();
    const connectors = await ctx.api("GET", "/api/v1/connectors");
    assert.equal(connectors.status, 200);
    assert.equal(connectors.json.connectors.activityWatch.available, false);
    assert.equal(connectors.json.connectors.anki.available, false);
    assert.equal(connectors.json.connectors.neis.available, false);
    assert.ok(Date.now() - started < 1000, "probes must fail closed inside 1s");

    const configured = await ctx.api("POST", "/api/v1/llm/config", { ollamaModel: "gemma4:e4b" });
    assert.equal(configured.status, 200);
    const before = attempts;
    const tutorStarted = Date.now();
    const tutor = await ctx.api("POST", "/api/v1/tutor", { message: "그냥 답만 알려줘. 이차방정식", subject: "수학" });
    assert.equal(tutor.status, 200);
    assert.equal(attempts - before, 1);
    assert.equal(tutor.json.tutor.source ?? tutor.json.source, "template");
    assert.match(tutor.json.tutor.text, /개념/);
    assert.equal(tutor.json.tutor.text.includes("x="), false);
    assert.ok(Date.now() - tutorStarted < 1500);
  } finally {
    await ctx.app.close();
  }
});

test("Deadlock freedom and linearizable captures, completions, drift, and token bypass", async () => {
  const ctx = await boot();
  try {
    const health = await ctx.api("GET", "/api/v1/health");
    assert.equal(health.status, 200);
    assert.equal(health.json.service, "plan-pet");

    const profile = await ctx.api("POST", "/api/v1/profile", {
      studentRole: "high",
      petName: "하루",
      avatarStyle: "fox",
      answers: { q1: "two_weeks", q2: "standard", q3: "continue", q4: "math" },
      preferredWindow: "evening",
      isVacation: false,
    });
    assert.equal(profile.status, 200);
    assert.equal(profile.json.diagnosis.personality, "steady");
    const rev1 = profile.json.revision;

    const captured = await ctx.api("POST", "/api/v1/capture", {
      rawText: "월수 18:00-20:00 수학학원\n금요일 18시까지 자료구조 과제",
      referenceDate: "2026-03-16",
    });
    assert.equal(captured.status, 200);
    assert.ok(captured.json.revision > rev1);
    const draftId = captured.json.state.drafts[0].id;
    assert.equal(captured.json.state.drafts[0].status, "pending");
    assert.equal(captured.json.state.drafts[0].quoteSpan.includes("수학학원"), true);

    const generated = await ctx.api("POST", "/api/v1/blocks/generate", {});
    assert.equal(generated.status, 200);
    const block = generated.json.state.blocks[0];
    assert.ok(block);
    const started = await ctx.api("POST", `/api/v1/blocks/${block.id}/start`, {});
    assert.equal(started.status, 200);
    ctx.clock.advanceMs(20 * 60 * 1000);

    const stale = await ctx.api("POST", `/api/v1/blocks/${block.id}/complete`, {
      teachBack: "판별식 부호를 먼저 봤다",
      expectedRevision: 0,
    }, { "idempotency-key": "stale-1" });
    assert.equal(stale.status, 409);
    assert.equal(stale.json.code, "STALE_REVISION");
    const still = await ctx.api("GET", "/api/v1/state");
    assert.equal(still.json.state.blocks.find((item) => item.id === block.id).status, "running");

    const body = { teachBack: "판별식 부호를 먼저 봤다" };
    const calls = Array.from({ length: 8 }, () => ctx.api("POST", `/api/v1/blocks/${block.id}/complete`, body, { "idempotency-key": "grant-1" }));
    const done = await Promise.all(calls);
    assert.ok(done.every((res) => res.status === 200));
    const revisions = new Set(done.map((res) => res.json.revision));
    assert.equal(revisions.size, 1);
    const after = await ctx.api("GET", "/api/v1/state");
    assert.equal(after.json.state.growth.score, 23);
    assert.equal(after.json.state.blocks.find((item) => item.id === block.id).status, "completed");

    const drifted = await ctx.api("POST", `/api/v1/blocks/${block.id}/complete`, {
      teachBack: "다른 설명으로 바꿔 보냄",
    }, { "idempotency-key": "grant-1" });
    assert.equal(drifted.status, 422);
    assert.equal(drifted.json.code, "IDEMPOTENCY_PAYLOAD_MISMATCH");
    const afterDrift = await ctx.api("GET", "/api/v1/state");
    assert.equal(afterDrift.json.state.growth.score, 23);

    const approveCalls = Array.from({ length: 6 }, () => ctx.api("POST", `/api/v1/capture/${draftId}/approve`, {}, { "idempotency-key": "approve-1" }));
    const approved = await Promise.all(approveCalls);
    assert.ok(approved.every((res) => res.status === 200));
    assert.equal(new Set(approved.map((res) => res.json.revision)).size, 1);
    const classes = approved[0].json.state.classBlocks.filter((item) => item.title === "수학학원");
    assert.equal(classes.length, 1);

    const opposing = await Promise.all([
      ctx.api("POST", `/api/v1/capture/${captured.json.state.drafts[1].id}/approve`, {}, { "idempotency-key": "approve-2" }),
      ctx.api("POST", "/api/v1/blocks/generate", { date: "2026-03-17" }, { "idempotency-key": "gen-2" }),
      ctx.api("GET", "/api/v1/meeting/busy-free?date=2026-03-16"),
    ]);
    assert.ok(opposing.every((res) => res.status === 200));
    assert.equal(ctx.app.service.locks.stats.timeouts, 0);

    const busy = await ctx.api("GET", "/api/v1/meeting/busy-free?date=2026-03-16");
    assert.equal(JSON.stringify(busy.json.slots).includes("수학학원"), false);
    const ics = await ctx.api("GET", "/api/v1/calendar.ics");
    assert.equal(ics.status, 200);
    assert.match(ics.text, /BEGIN:VCALENDAR/);

    const meter = await ctx.api("GET", "/api/v1/llm/config");
    assert.equal(meter.json.meter.actualTokens, 0);
    assert.ok(meter.json.meter.reductionFactor >= 100);
    assert.equal(meter.json.meter.deterministicTurns > 0, true);

    const client = createLinearizableClient({
      initialState: { growth: { score: 23 } },
      initialRevision: after.json.revision,
    });
    const dropped = client.applyServerSnapshot({ growth: { score: 0 } }, 1);
    assert.equal(dropped.reason, "stale_revision");
    assert.equal(dropped.applied, false);
    assert.equal(client.getState().growth.score, 23);
  } finally {
    await ctx.app.close();
  }
});
