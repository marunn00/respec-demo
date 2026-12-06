const test = require("node:test");
const assert = require("node:assert/strict");
const {
  DEFAULT_SERVER_URL,
  normalizeServerUrl,
  fetchChatHistory,
  extractRoutineSlot,
  resolveInitialServerUrl,
  createSseClient,
} = require("../connection.js");

test("default server URL is the tailnet demo origin and normalizes overrides", () => {
  assert.equal(DEFAULT_SERVER_URL, "https://macbookair-1.tail0934b6.ts.net");
  assert.equal(normalizeServerUrl(""), DEFAULT_SERVER_URL);
  assert.equal(normalizeServerUrl("ftp://x"), DEFAULT_SERVER_URL);
  assert.equal(normalizeServerUrl("http://localhost:3501/"), "http://localhost:3501");
});

test("resolveInitialServerUrl prefers env override, then saved config, then default", () => {
  assert.equal(
    resolveInitialServerUrl({ envUrl: "http://127.0.0.1:3501", savedUrl: "http://a.test" }),
    "http://127.0.0.1:3501"
  );
  assert.equal(resolveInitialServerUrl({ envUrl: "", savedUrl: "http://a.test/" }), "http://a.test");
  assert.equal(resolveInitialServerUrl({}), DEFAULT_SERVER_URL);
});

test("fetchChatHistory returns the last N messages oldest-first", async () => {
  const messages = Array.from({ length: 8 }, (_, i) => ({
    id: i + 1,
    role: i % 2 ? "assistant" : "user",
    content: `m${i + 1}`,
  }));
  let calledUrl = "";
  const res = await fetchChatHistory({
    serverUrl: "http://localhost:3501/",
    petId: 4,
    nickname: "테스터",
    limit: 5,
    fetchImpl: async (url) => {
      calledUrl = url;
      return { ok: true, status: 200, json: async () => ({ ok: true, messages }) };
    },
  });
  assert.equal(
    calledUrl,
    `http://localhost:3501/api/pets/4/chat?nickname=${encodeURIComponent("테스터")}`
  );
  assert.equal(res.ok, true);
  assert.deepEqual(
    res.messages.map((m) => m.id),
    [4, 5, 6, 7, 8]
  );

  const failed = await fetchChatHistory({
    serverUrl: "http://localhost:3501",
    petId: 4,
    nickname: "x",
    fetchImpl: async () => {
      throw new Error("ECONNREFUSED");
    },
  });
  assert.equal(failed.ok, false);
  assert.deepEqual(failed.messages, []);
});

test("extractRoutineSlot reads flat and nested life_state_changed payloads", () => {
  assert.equal(extractRoutineSlot({ payload: { routineSlot: "sleep" } }), "sleep");
  assert.equal(extractRoutineSlot({ payload: { state: { routineSlot: "rest" } } }), "rest");
  assert.equal(extractRoutineSlot({ state: { routineSlot: "morning" } }), "morning");
  assert.equal(extractRoutineSlot({ payload: { routineSlot: "bogus" } }), null);
  assert.equal(extractRoutineSlot(null), null);
});

test("createSseClient appends client=desktop to stream URL", async () => {
  let requestedUrl = "";
  const client = createSseClient({
    serverUrl: "http://localhost:3501/",
    nickname: "별님",
    fetchImpl: async (url) => {
      requestedUrl = url;
      return { ok: false, status: 500 };
    },
    setTimer: () => 1,
    clearTimer: () => {},
  });
  client.start();
  await new Promise((r) => setTimeout(r, 10));
  client.close();
  assert.equal(
    requestedUrl,
    `http://localhost:3501/api/events/stream?nickname=${encodeURIComponent("별님")}&client=desktop`
  );
});
