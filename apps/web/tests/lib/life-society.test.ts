import { beforeEach, expect, it } from "vitest";
import { prisma, resetDb } from "../helpers/db";
import { coordinateSociety, settleSociety, socialActivityFields } from "@/lib/life/society";
import { getActivityView, runActivityTick, listDiary } from "@/lib/life/activity/engine";
import { runLifeTick } from "@/lib/life/engine";
import { kstInstant } from "@/lib/life/clock";
const at = (hm: string, day = "2026-12-09") => kstInstant(day, hm);
let seq = 0;
beforeEach(resetDb);
async function setup() {
  const a = await prisma.pet.create({ data: { user: { create: { nickname: `society_${++seq}`, birthYear: 2000 } }, name: "콩이", category: "meal", track: "goal", species: "panda", genomeJson: "{}" } });
  const b = await prisma.pet.create({ data: { userId: a.userId, name: "별이", category: "saju", track: "life", species: "spirit", genomeJson: "{}" } });
  const promise = await prisma.petCommitment.create({ data: { petId: a.id, userId: a.userId, title: "점심 기록", kind: "meal", slot: "lunch", status: "waiting", acceptedAt: at("09:00"), windowStart: at("09:00"), windowEnd: at("21:00", "2026-12-11"), nextCheckAt: at("12:00"), sourceKey: `test:${a.id}`, target: 3 } });
  const peers = [a, b].map(p => ({ id: p.id, userId: p.userId, name: p.name, available: true, energy: 80 }));
  return { a, b, promise, peers };
}

it("persists invite/accept and paired roles, without advancing the owner's commitment", async () => {
  const { a, b, promise, peers } = await setup();
  const plans = await coordinateSociety(peers, at("12:00"));
  expect(plans).toHaveLength(1);
  const plan = plans[0];
  expect(plan).toMatchObject({ requesterId: a.id, helperId: b.id, commitmentId: promise.id, kind: "visit_friend" });
  const first = await socialActivityFields(a.id, b.id, at("12:00"));
  const second = await socialActivityFields(b.id, a.id, at("12:00"));
  expect(first).toMatchObject({ sharedPlanId: plan.id, role: "requester" });
  expect(second).toMatchObject({ sharedPlanId: plan.id, role: "helper" });
  for (const fields of [first, second]) { expect(fields.dialogueLine!.length).toBeLessThanOrEqual(20); expect(fields.dialogueLine).not.toMatch(/[\p{Extended_Pictographic}]|요[.!]?$/u); }
  expect(await prisma.agentEvent.count({ where: { commitmentId: promise.id, kind: "society" } })).toBe(2);
  expect((await prisma.petCommitment.findUniqueOrThrow({ where: { id: promise.id } })).progress).toBe(0);
});

it("declines when a friend is busy, never crosses owners, and retries the next day", async () => {
  const { a, b, promise, peers } = await setup();
  const busy = peers.map(p => ({ ...p, available: p.id !== b.id }));
  expect(await coordinateSociety(busy, at("12:00"))).toHaveLength(0);
  expect(await coordinateSociety(peers, at("12:01"))).toHaveLength(0);
  expect(await prisma.agentEvent.count({ where: { commitmentId: promise.id, intent: "decline" } })).toBe(1);
  expect(await coordinateSociety(peers.map(p => p.id === b.id ? { ...p, userId: a.userId + 1 } : p), at("12:00", "2026-12-10"))).toHaveLength(0);
  expect(await coordinateSociety(peers, at("12:00", "2026-12-10"))).toHaveLength(1);
});

it("activity completion proves a favour; thanks requires a real record and replays only once", async () => {
  const { a, b, promise, peers } = await setup();
  const [plan] = await coordinateSociety(peers, at("12:00"));
  await settleSociety(a.userId, at("12:06"));
  expect(await prisma.agentEvent.count({ where: { commitmentId: promise.id, intent: "favour_done" } })).toBe(0);
  for (const p of [a, b]) await prisma.petDiaryEntry.create({ data: { petId: p.id, kind: plan.kind, at: plan.startedAt, text: "함께 준비했어" } });
  await settleSociety(a.userId, at("12:06"));
  expect(await prisma.agentEvent.count({ where: { commitmentId: promise.id, intent: "favour_done" } })).toBe(1);
  expect(await prisma.agentEvent.count({ where: { commitmentId: promise.id, intent: "thanks" } })).toBe(0);
  await prisma.mealLog.create({ data: { petId: a.id, date: "2026-12-09", slot: "lunch", createdAt: at("12:08") } });
  await settleSociety(a.userId, at("12:09"));
  await settleSociety(a.userId, at("12:09"));
  expect(await prisma.agentEvent.count({ where: { commitmentId: promise.id, intent: "thanks" } })).toBe(1);
  expect((await listDiary(b.id)).some(d => d.text.includes("콩이") && d.kind === "user_event")).toBe(true);
});

it("the real ticker schedules the pair and exposes dialogue in the live DTO", async () => {
  const { a, b } = await setup();
  await runActivityTick(at("12:00"), { userId: a.userId });
  const first = (await getActivityView(a.id, at("12:01"))).activity!;
  const second = (await getActivityView(b.id, at("12:01"))).activity!;
  expect(first.withPetId).toBe(b.id);
  expect(first.sharedPlanId).toBe(second.sharedPlanId);
  expect(first.dialogueLine).toBeTruthy();
  await runActivityTick(at("12:06"), { userId: a.userId });
  expect((await listDiary(a.id)).some(d => d.text.includes("별이"))).toBe(true);
  expect(await prisma.agentEvent.count({ where: { petId: b.id, intent: "favour_done" } })).toBe(1);
  await prisma.mealLog.create({ data: { petId: a.id, date: "2026-12-09", slot: "lunch", createdAt: at("12:08") } });
  await runActivityTick(at("12:09"), { userId: a.userId });
  // Let the non-interruptible meal activity finish before the thank-you scene.
  await runActivityTick(at("12:30"), { userId: a.userId });
  const thanks = (await getActivityView(a.id, at("12:31"))).activity!;
  expect(thanks.kind).toBe("chat_friend");
  expect(thanks.dialogueLine).toContain("고마워");
});

it("never invents a favour after interruption or cancellation", async () => {
  const { a, promise, peers } = await setup();
  await coordinateSociety(peers, at("12:00"));
  await settleSociety(a.userId, at("13:00"));
  expect(await prisma.agentEvent.count({ where: { commitmentId: promise.id, intent: "favour_done" } })).toBe(0);
  expect(await prisma.agentEvent.count({ where: { commitmentId: promise.id, intent: "cancel" } })).toBe(1);
  expect((await prisma.petCommitment.findUniqueOrThrow({ where: { id: promise.id } })).progress).toBe(0);
});

it("a reminder's next-check throttle does not suppress a friend's real preparation", async () => {
  const { a, promise } = await setup();
  await prisma.petCommitment.update({ where: { id: promise.id }, data: { nextCheckAt: at("13:30", "2026-12-10") } });
  await runLifeTick(at("12:00"), { userId: a.userId, useLlm: false });
  expect((await getActivityView(a.id, at("12:01"))).activity?.sharedPlanId).toBeTruthy();
});
