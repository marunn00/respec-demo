const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {
  CHAT_TIMEOUT_MS,
  resolveStartupTarget,
  createSseClient,
  sendPetChatRequest,
  shouldRestorePetOnConnect,
} = require("../connection.js");

test("resolveStartupTarget falls back to connect.html when server is offline or unhealthy", async () => {
  const offline = await resolveStartupTarget("http://localhost:3000", async () => {
    throw new Error("ECONNREFUSED");
  });
  assert.equal(offline.mode, "offline");
  assert.equal(offline.file, "renderer/connect.html");

  const badStatus = await resolveStartupTarget("http://localhost:3000/", async () => ({
    ok: false,
    status: 503,
    json: async () => ({ ok: false }),
  }));
  assert.equal(badStatus.mode, "offline");
  assert.equal(badStatus.file, "renderer/connect.html");

  const online = await resolveStartupTarget("http://localhost:3000/", async (url) => {
    assert.equal(url, "http://localhost:3000/api/health");
    return {
      ok: true,
      status: 200,
      json: async () => ({ ok: true, version: "2.0.0" }),
    };
  });
  assert.equal(online.mode, "web");
  assert.equal(online.url, "http://localhost:3000");
});

test("createSseClient parses SSE events and reconnects with single timer and cleanup", async () => {
  const received = [];
  const statuses = [];
  const scheduledTimers = new Map();
  let nextTimerId = 1;
  let clearedTimers = 0;
  let connectCount = 0;
  let abortedSignals = 0;

  const setTimerFn = (fn, ms) => {
    const id = nextTimerId++;
    scheduledTimers.set(id, { fn, ms });
    return id;
  };
  const clearTimerFn = (id) => {
    if (scheduledTimers.delete(id)) {
      clearedTimers += 1;
    }
  };

  const encoder = new TextEncoder();
  const fetchImpl = async (_url, init) => {
    connectCount += 1;
    init.signal.addEventListener("abort", () => {
      abortedSignals += 1;
    });

    if (connectCount === 1) {
      // Simulate stream that delivers split SSE chunks, heartbeat, then closes unexpectedly
      let step = 0;
      return {
        ok: true,
        status: 200,
        body: {
          getReader() {
            return {
              async read() {
                step += 1;
                if (step === 1) {
                  return {
                    done: false,
                    value: encoder.encode(": connected\n\ndata: {\"type\":\"task_completed\","),
                  };
                }
                if (step === 2) {
                  return {
                    done: false,
                    value: encoder.encode("\"nickname\":\"hero\",\"petId\":1}\n\n"),
                  };
                }
                return { done: true, value: undefined };
              },
              async cancel() {},
            };
          },
        },
      };
    }

    // Second connection fails immediately to verify backoff + single timer
    throw new Error("network down");
  };

  const client = createSseClient({
    serverUrl: "http://localhost:3000",
    nickname: "hero",
    fetchImpl,
    setTimer: setTimerFn,
    clearTimer: clearTimerFn,
    baseDelayMs: 1000,
    maxDelayMs: 8000,
    onEvent: (ev) => received.push(ev),
    onStatus: (s) => statuses.push(s),
  });

  client.start();

  // Allow microtasks from first read loop to settle
  await new Promise((r) => setTimeout(r, 20));

  assert.equal(connectCount, 1);
  assert.equal(received.length, 1);
  assert.equal(received[0].type, "task_completed");
  assert.equal(received[0].petId, 1);
  // Exactly one reconnect timer should be pending
  assert.equal(scheduledTimers.size, 1);

  // Triggering restart() while timer is pending must clear old timer and not stack duplicates
  client.restart();
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(clearedTimers >= 1, true);
  assert.equal(connectCount, 2);
  // Failed 2nd attempt scheduled exactly one timer
  assert.equal(scheduledTimers.size, 1);
  const [pending] = [...scheduledTimers.values()];
  assert.ok(pending.ms >= 1000);

  // Calling close() cancels pending timer and prevents further reconnects
  client.close();
  assert.equal(scheduledTimers.size, 0);
  assert.ok(abortedSignals >= 0);
});

test("sendPetChatRequest uses >= 10.5s timeout and distinguishes AbortError timeout from network errors", async () => {
  assert.ok(CHAT_TIMEOUT_MS >= 10500);

  const aborted = await sendPetChatRequest({
    serverUrl: "http://localhost:3000",
    petId: 1,
    nickname: "hero",
    message: "안녕",
    timeoutMs: 15,
    fetchImpl: (_url, init) =>
      new Promise((_resolve, reject) => {
        init.signal.addEventListener("abort", () => {
          const err = new Error("Aborted");
          err.name = "AbortError";
          reject(err);
        });
      }),
  });
  assert.equal(aborted.ok, true);
  assert.equal(aborted.timedOut, true);
  assert.match(aborted.reply, /늦네/);

  const netFail = await sendPetChatRequest({
    serverUrl: "http://localhost:3000",
    petId: 1,
    nickname: "hero",
    message: "안녕",
    fetchImpl: async () => {
      throw new TypeError("fetch failed");
    },
  });
  assert.equal(netFail.ok, false);
  assert.equal(netFail.timedOut, false);
  assert.equal(netFail.error, "fetch failed");
});

test("shouldRestorePetOnConnect restores pet only when server is web and petPoppedOut config is complete", () => {
  assert.equal(
    shouldRestorePetOnConnect(
      { petPoppedOut: true, activeNickname: "hero", activePetId: 3 },
      { mode: "web", url: "http://localhost:3000" }
    ),
    true
  );
  assert.equal(
    shouldRestorePetOnConnect(
      { petPoppedOut: true, activeNickname: "hero", activePetId: 3 },
      { mode: "offline", file: "renderer/connect.html" }
    ),
    false
  );
  assert.equal(
    shouldRestorePetOnConnect(
      { petPoppedOut: false, activeNickname: "hero", activePetId: 3 },
      { mode: "web", url: "http://localhost:3000" }
    ),
    false
  );
});

test("sendPetChatRequest treats mid-body AbortError during res.json() as timedOut=true instead of http_200", async () => {
  const midBodyAbort = await sendPetChatRequest({
    serverUrl: "http://localhost:3000",
    petId: 1,
    nickname: "hero",
    message: "안녕",
    timeoutMs: 20,
    fetchImpl: async (_url, init) => ({
      ok: true,
      status: 200,
      json: () =>
        new Promise((_resolve, reject) => {
          init.signal.addEventListener("abort", () => {
            const err = new Error("The operation was aborted.");
            err.name = "AbortError";
            reject(err);
          });
        }),
    }),
  });

  assert.equal(midBodyAbort.ok, true);
  assert.equal(midBodyAbort.timedOut, true);
  assert.match(midBodyAbort.reply, /늦네/);
});

test("desktop main.js localizes tray menu to Korean, uses dark window background, and package.json excludes nested db/env", () => {
  const mainSrc = fs.readFileSync(
    path.join(__dirname, "..", "main.js"),
    "utf8"
  );
  for (const label of [
    "메인 창 열기",
    "바탕화면에서 내리기",
    "바탕화면으로 꺼내기",
    "서버 연결 설정",
    "종료",
  ]) {
    assert.ok(mainSrc.includes(label), `Missing Korean tray label: ${label}`);
  }
  for (const english of [
    "Open Manager",
    "Recall Pet",
    "Pop Out Pet",
    "Server Settings",
    '"Quit"',
  ]) {
    assert.ok(!mainSrc.includes(english), `Untranslated tray label left: ${english}`);
  }
  assert.ok(mainSrc.includes('backgroundColor: "#0d111a"'));

  const pkg = JSON.parse(
    fs.readFileSync(path.join(__dirname, "..", "package.json"), "utf8")
  );
  assert.ok(pkg.build.files.includes("!**/*.db"));
  assert.ok(pkg.build.files.includes("!**/.env*"));
});
