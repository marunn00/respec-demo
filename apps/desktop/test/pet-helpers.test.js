const test = require("node:test");
const assert = require("node:assert/strict");

test("filterPendingTasks shows only status === 'todo' tasks (hiding 'done' and 'skipped')", async () => {
  const { filterPendingTasks } = await import("../renderer/pet-helpers.mjs");

  const tasks = [
    { id: 1, title: "완료됨", status: "done" },
    { id: 2, title: "건너뜀", status: "skipped" },
    { id: 3, title: "할 일 1", status: "todo" },
    { id: 4, title: "할 일 2", status: "todo" },
    { id: 5, title: "할 일 3", status: "todo" },
    { id: 6, title: "할 일 4", status: "todo" },
  ];

  const pending = filterPendingTasks(tasks);
  assert.deepEqual(
    pending.map((t) => t.id),
    [3, 4, 5]
  );
});

test("extractProactiveMessage reads payload.content before payload.reply or fallback", async () => {
  const { extractProactiveMessage } = await import("../renderer/pet-helpers.mjs");

  assert.equal(
    extractProactiveMessage({
      type: "proactive_message",
      event: {
        type: "proactive_message",
        payload: {
          content: "좋은 아침이야! 오늘 목표 시작해볼까?",
          replyParts: ["좋은 아침이야!"],
        },
      },
    }),
    "좋은 아침이야! 오늘 목표 시작해볼까?"
  );

  assert.equal(
    extractProactiveMessage({
      type: "proactive_message",
      event: { payload: { reply: "레거시 응답" } },
    }),
    "레거시 응답"
  );

  assert.equal(
    extractProactiveMessage({ type: "proactive_message", event: { payload: {} } }),
    "잠깐 들렀어! 오늘 목표 진행은 어때?"
  );
});

test("bubble controller state prevents transient toast from closing a manually opened chat bubble", async () => {
  const { createBubbleController } = await import("../renderer/pet-helpers.mjs");

  const ctrl = createBubbleController();
  ctrl.openManual();
  assert.equal(ctrl.getState().open, true);
  assert.equal(ctrl.getState().manualOpen, true);

  // Incoming SSE proactive toast while user has bubble open manually
  const toastRes = ctrl.openTransientToast();
  assert.equal(toastRes.shouldScheduleTimer, false);
  assert.equal(ctrl.getState().manualOpen, true);

  // Expiring toast timer must NOT close manual bubble
  const expireRes = ctrl.expireTransientToast();
  assert.equal(expireRes.closed, false);
  assert.equal(ctrl.getState().open, true);

  // Closing manual bubble turns open=false
  ctrl.close();
  assert.equal(ctrl.getState().open, false);

  // Opening transient toast when closed schedules timer and closes on expire
  const toastRes2 = ctrl.openTransientToast();
  assert.equal(toastRes2.shouldScheduleTimer, true);
  assert.equal(ctrl.getState().isTransientToast, true);
  const expireRes2 = ctrl.expireTransientToast();
  assert.equal(expireRes2.closed, true);
  assert.equal(ctrl.getState().open, false);

  // Focusing input promotes transient toast to manual so expire won't close it
  ctrl.openTransientToast();
  ctrl.setInputFocused(true);
  assert.equal(ctrl.getState().manualOpen, true);
  assert.equal(ctrl.expireTransientToast().closed, false);
});

test("createBubbleController.close clears inputFocused so subsequent transient toasts auto-dismiss", async () => {
  const { createBubbleController } = await import("../renderer/pet-helpers.mjs");

  const ctrl = createBubbleController();
  ctrl.openManual();
  ctrl.setInputFocused(true);
  ctrl.close();

  assert.equal(ctrl.getState().inputFocused, false);
  assert.equal(ctrl.getState().open, false);

  const toast = ctrl.openTransientToast();
  assert.equal(toast.shouldAutoDismiss, true);
  assert.equal(toast.notifyTalking, false);
  assert.equal(toast.manualOpen, false);
  assert.equal(ctrl.expireTransientToast().closed, true);
});

test("shouldResetBubbleOnDataUpdate detects pet reset, pet switch, and nickname switch", async () => {
  const { shouldResetBubbleOnDataUpdate } = await import("../renderer/pet-helpers.mjs");

  assert.equal(
    shouldResetBubbleOnDataUpdate(1, "hero", { pet: null, tasks: [], nickname: "hero" }),
    true
  );
  assert.equal(
    shouldResetBubbleOnDataUpdate(1, "hero", { pet: { id: 2 }, tasks: [], nickname: "hero" }),
    true
  );
  assert.equal(
    shouldResetBubbleOnDataUpdate(1, "hero", { pet: { id: 1 }, tasks: [], nickname: "other" }),
    true
  );
  assert.equal(
    shouldResetBubbleOnDataUpdate(1, "hero", { pet: { id: 1 }, tasks: [], nickname: "hero" }),
    false
  );
  assert.equal(
    shouldResetBubbleOnDataUpdate(null, "", { pet: { id: 1 }, tasks: [], nickname: "hero" }),
    false
  );
});
