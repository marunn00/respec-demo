const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { createSseClient } = require("../connection.js");

test("v4 event bubble copy covers gift_found and collection_unlocked without emoji", async () => {
  const { eventBubbleText } = await import("../renderer/pet-helpers.mjs");
  for (const type of ["gift_found", "collection_unlocked"]) {
    const text = eventBubbleText(type);
    assert.ok(text && text.length > 0, `Missing bubble copy for ${type}`);
    assert.doesNotMatch(text, /\p{Extended_Pictographic}/u);
  }
});

test("desktop main.js handles v4 SSE event types", () => {
  const mainSrc = fs.readFileSync(path.join(__dirname, "..", "main.js"), "utf8");
  for (const type of [
    '"gift_found"',
    '"collection_unlocked"',
    '"pet_progressed"',
    '"ritual_updated"',
  ]) {
    assert.ok(mainSrc.includes(type), `main.js should handle ${type}`);
  }
});

test("createSseClient parses streamed v4 event blocks (gift_found, pet_progressed, desktop_toggled)", async () => {
  const encoder = new TextEncoder();
  const sseChunks = [
    'data: {"type":"gift_found","nickname":"demo","petId":7,"ts":"2026-12-06T03:00:00Z"}\n\n',
    'data: {"type":"pet_progressed","nickname":"demo","petId":7,"ts":"2026-12-06T03:00:01Z"}\n\n',
    'data: {"type":"desktop_toggled","nickname":"demo","petId":7,"isOnDesktop":true,"ts":"2026-12-06T03:00:02Z"}\n\n',
  ];
  const received = [];
  let client;

  client = createSseClient({
    serverUrl: "http://127.0.0.1:3611",
    nickname: "demo",
    setTimer: (fn) => setTimeout(fn, 1000),
    clearTimer: (id) => clearTimeout(id),
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      body: new ReadableStream({
        start(controller) {
          for (const chunk of sseChunks) {
            controller.enqueue(encoder.encode(chunk));
          }
          controller.close();
        },
      }),
    }),
    onEvent: (evt) => {
      received.push(evt);
      if (received.length === sseChunks.length) {
        client.close();
      }
    },
  });

  client.start();
  await new Promise((r) => setTimeout(r, 30));
  client.close();

  assert.deepEqual(
    received.map((e) => e.type),
    ["gift_found", "pet_progressed", "desktop_toggled"]
  );
  assert.equal(received[2].isOnDesktop, true);
});
