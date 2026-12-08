import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/push/send", () => ({ sendPushToUser: vi.fn(async () => ({ sent: 0, removed: 0 })) }));

import { prisma, resetDb } from "../helpers/db";
import { evaluatePet } from "@/lib/life/engine";
import { now, setDevClock } from "@/lib/life/clock";
import { GUILT_WORDS_RE } from "@/lib/life/rules";
import { buildBrief, setStartAt, snoozeTask } from "@/lib/deadlines/service";

const kst = (date: string, hhmm: string) => new Date(`${date}T${hhmm}:00+09:00`);

async function setup(due = kst("2026-12-10", "23:59")) {
  const user = await prisma.user.create({ data: { nickname: `dl${Math.random().toString(36).slice(2, 8)}`, birthYear: 2000, createdAt: kst("2026-12-06", "00:01") } });
  const pet = await prisma.pet.create({ data: { userId: user.id, track: "goal", category: "goal", name: "콩이", species: "panda", genomeJson: "{}", createdAt: kst("2026-12-06", "00:01") } });
  const contact = await prisma.contact.create({ data: { userId: user.id, name: "김교수", role: "professor" } });
  const task = await prisma.task.create({ data: { petId: pet.id, title: "알고리즘 과제", dueDate: due, contactId: contact.id, createdAt: kst("2026-12-06", "00:05") } });
  return { user, pet, task };
}

/** Jumps the dev clock and runs one agent evaluation; returns the deadline-related message sent, if any. */
async function tickAt(petId: number, date: string, hhmm: string) {
  setDevClock(kst(date, hhmm));
  const before = await prisma.chatMessage.count({ where: { petId, isProactive: true } });
  await evaluatePet(petId, now(), { useLlm: false });
  const msgs = await prisma.chatMessage.findMany({ where: { petId, isProactive: true }, orderBy: { id: "asc" } });
  if (msgs.length === before) return null;
  const msg = msgs[msgs.length - 1];
  const event = await prisma.agentEvent.findFirstOrThrow({ where: { messageId: msg.id } });
  return { intent: msg.agentIntent, content: msg.content, result: event.result };
}

beforeEach(async () => {
  await resetDb();
});
afterEach(() => setDevClock(null));

describe("deadline reminders in the agent loop", () => {
  it("fires D-3, startAt, +30m, D-1 and overdue in order with the right channel", async () => {
    const { user, pet, task } = await setup();
    const seen: Array<{ intent: string | null; content: string; result: string } | null> = [];

    seen.push(await tickAt(pet.id, "2026-12-07", "08:59"));
    seen.push(await tickAt(pet.id, "2026-12-07", "09:00"));
    expect(seen[0]).toBeNull();
    expect(seen[1]).toMatchObject({ intent: "deadline_d3", result: "inbox_only" });
    expect(seen[1]!.content).toContain("알고리즘 과제");
    expect(seen[1]!.content).toContain("김교수");

    await setStartAt(user.id, task.id, kst("2026-12-08", "14:00").toISOString());
    seen.push(await tickAt(pet.id, "2026-12-08", "13:59"));
    seen.push(await tickAt(pet.id, "2026-12-08", "14:00"));
    seen.push(await tickAt(pet.id, "2026-12-08", "14:30"));
    seen.push(await tickAt(pet.id, "2026-12-08", "14:45"));
    expect(seen[2]).toBeNull();
    expect(seen[3]).toMatchObject({ intent: "deadline_start", result: "sent" });
    expect(seen[4]).toMatchObject({ intent: "deadline_start_late", result: "sent" });
    expect(seen[5]).toBeNull();

    seen.push(await tickAt(pet.id, "2026-12-09", "20:00"));
    expect(seen[6]).toMatchObject({ intent: "deadline_eve", result: "sent" });

    seen.push(await tickAt(pet.id, "2026-12-11", "09:00"));
    expect(seen[7]).toMatchObject({ intent: "deadline_overdue", result: "inbox_only" });

    for (const m of seen) if (m) expect(m.content).not.toMatch(GUILT_WORDS_RE);
  });

  it("does not remind once the task is done", async () => {
    const { pet, task } = await setup();
    await prisma.task.update({ where: { id: task.id }, data: { status: "done", completedAt: kst("2026-12-07", "08:00") } });
    expect(await tickAt(pet.id, "2026-12-07", "09:00")).toBeNull();
    expect(await tickAt(pet.id, "2026-12-11", "09:00")).toBeNull();
  });

  it("keeps a startAt reminder in quiet hours in-app only", async () => {
    const { user, pet, task } = await setup();
    await setStartAt(user.id, task.id, kst("2026-12-08", "23:30").toISOString());
    expect(await tickAt(pet.id, "2026-12-08", "23:30")).toMatchObject({ intent: "deadline_start", result: "inbox_only" });
  });

  it("caps one task at 2 reminders per day even after a snooze", async () => {
    const { user, pet, task } = await setup();
    await setStartAt(user.id, task.id, kst("2026-12-08", "14:00").toISOString());
    expect(await tickAt(pet.id, "2026-12-08", "14:00")).toMatchObject({ intent: "deadline_start" });
    expect(await tickAt(pet.id, "2026-12-08", "14:30")).toMatchObject({ intent: "deadline_start_late" });
    const snoozed = await snoozeTask(user.id, task.id, kst("2026-12-08", "14:30"));
    expect(snoozed.task.startAt!.toISOString()).toBe(kst("2026-12-08", "15:00").toISOString());
    expect(snoozed.remainingToday).toBe(1);
    expect(await tickAt(pet.id, "2026-12-08", "15:00")).toBeNull();
    await snoozeTask(user.id, task.id, kst("2026-12-08", "15:00"));
    await expect(snoozeTask(user.id, task.id, kst("2026-12-08", "15:01"))).rejects.toMatchObject({ code: "snooze_limit" });
  });

  it("sends the morning brief once, after quiet hours, only when something is due today or tomorrow", async () => {
    const { pet } = await setup(kst("2026-12-11", "00:30"));
    expect(await tickAt(pet.id, "2026-12-10", "06:00")).toBeNull();
    expect(await tickAt(pet.id, "2026-12-10", "07:00")).toMatchObject({ intent: "deadline_brief", result: "inbox_only" });
    expect(await tickAt(pet.id, "2026-12-10", "07:30")).toBeNull();
  });

  it("fires startAt reminders for tasks due far out or with no due date", async () => {
    const { user, pet, task } = await setup(kst("2026-12-25", "23:59"));
    const noDue = await prisma.task.create({ data: { petId: pet.id, title: "마감 없는 일", createdAt: kst("2026-12-06", "00:05") } });
    await setStartAt(user.id, task.id, kst("2026-12-08", "14:00").toISOString());
    expect(await tickAt(pet.id, "2026-12-08", "14:00")).toMatchObject({ intent: "deadline_start", result: "sent" });
    await setStartAt(user.id, noDue.id, kst("2026-12-09", "10:00").toISOString());
    expect(await tickAt(pet.id, "2026-12-09", "10:00")).toMatchObject({ intent: "deadline_start", result: "sent" });
    expect(await tickAt(pet.id, "2026-12-09", "10:30")).toMatchObject({ intent: "deadline_start_late" });
    const snoozed = await snoozeTask(user.id, noDue.id, kst("2026-12-09", "10:31"));
    expect(snoozed.remainingToday).toBe(1);
  });

  it("says the deadline is today, not tomorrow, when the due date is the current KST day", async () => {
    const { pet } = await setup(kst("2026-12-10", "18:00"));
    const msg = await tickAt(pet.id, "2026-12-10", "10:00");
    expect(msg).toMatchObject({ intent: "deadline_eve" });
    expect(msg!.content).toContain("오늘");
    expect(msg!.content).not.toContain("내일");
  });

  it("builds the brief lines from tasks due today or tomorrow", async () => {
    const { user } = await setup();
    const brief = await buildBrief(user.id, kst("2026-12-09", "08:00"));
    expect(brief.deadlines).toHaveLength(1);
    expect(brief.lines[0]).toContain("내일");
  });
});
