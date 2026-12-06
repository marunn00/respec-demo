import { beforeEach, expect, it } from "vitest";
import { prisma, resetDb } from "../helpers/db";
import { evaluatePet, getLifeStateDto } from "@/lib/life/engine";

const at = (day: string, hhmm = "12:00") => new Date(`${day}T${hhmm}:00+09:00`);
let seq = 0;
beforeEach(resetDb);
async function pet() {
  return prisma.pet.create({ data: { user: { create: { nickname: `promise_${++seq}`, birthYear: 2000 } }, name: "콩이", category: "meal", track: "goal", species: "panda", genomeJson: "{}" } });
}
it("carries an accepted three-day meal promise and verifies only actual records", async () => {
  const mod = await import("@/lib/life/commitments");
  const p = await pet();
  const c = await mod.extractCommitment(p.userId, p.id, "이번 주 점심 사진을 세 번 남기고 싶어", 101, at("2026-12-06"));
  expect(c).toMatchObject({ status: "proposed", progress: { done: 0, target: 3 } });
  await mod.changeCommitment(p.userId, p.id, c!.id, "accept", at("2026-12-06"));
  for (const day of ["2026-12-06", "2026-12-07", "2026-12-08"]) {
    const before = await mod.refreshCommitments(p.id, at(day, "11:00"));
    expect(before[0].status).not.toBe("succeeded");
    await prisma.mealLog.create({ data: { petId: p.id, date: day, slot: "lunch", mode: "text", createdAt: at(day) } });
    await mod.refreshCommitments(p.id, at(day, "13:00"));
  }
  const rows = await mod.listCommitments(p.userId, p.id, at("2026-12-08", "14:00"));
  expect(rows[0]).toMatchObject({ status: "succeeded", progress: { done: 3, target: 3 } });
  expect(rows[0].evidence).toContain("점심");
});
it("deduplicates extraction and lets the owner snooze or cancel", async () => {
  const mod = await import("@/lib/life/commitments");
  const p = await pet();
  const c = await mod.extractCommitment(p.userId, p.id, "내일 점심 기록할게", 102, at("2026-12-06"));
  expect(c).not.toBeNull();
  expect((await mod.extractCommitment(p.userId, p.id, "내일 점심 기록할게", 102, at("2026-12-06")))?.id).toBe(c!.id);
  const snoozed = await mod.changeCommitment(p.userId, p.id, c!.id, "snooze", at("2026-12-06"));
  expect(snoozed.windowEnd > c!.windowEnd).toBe(true);
  expect((await mod.changeCommitment(p.userId, p.id, c!.id, "cancel", at("2026-12-06"))).status).toBe("cancelled");
});

it.each([
  ["나 땅콩 알레르기 있어", "save_memory"],
  ["오늘 저녁 8시에 발표 연습할 거야", "schedule_followup"],
  ["이번 주에 매일 30분씩 걷기 해볼래", "create_task"],
])("offline extraction handles %s without a model", async (content, tool) => {
  const p = await pet();
  await prisma.chatMessage.create({ data: { petId: p.id, role: "user", content, createdAt: at("2026-12-06", "16:00") } });
  const decision = await evaluatePet(p.id, at("2026-12-06", "16:01"), { useLlm: false });
  expect(decision?.tool).toBe(tool);
  if (tool === "save_memory") expect(await prisma.petMemory.findFirst({ where: { petId: p.id, key: "food_note" } })).toMatchObject({ content });
  if (tool === "schedule_followup") expect(await prisma.petFollowup.count({ where: { petId: p.id, status: "open" } })).toBe(1);
  if (tool === "create_task") expect(await prisma.task.count({ where: { petId: p.id } })).toBe(1);
});

it("derives today's agenda from an accepted commitment", async () => {
  const mod = await import("@/lib/life/commitments");
  const p = await pet();
  const c = await mod.extractCommitment(p.userId, p.id, "내일 점심 기록할게", 103, at("2026-12-06"));
  await mod.changeCommitment(p.userId, p.id, c!.id, "accept", at("2026-12-06"));
  await evaluatePet(p.id, at("2026-12-07", "08:00"), { useLlm: false });
  expect((await getLifeStateDto(p.userId, p.id, at("2026-12-07", "08:00"))).agenda).toEqual(expect.arrayContaining([expect.objectContaining({ commitmentId: c!.id, status: "waiting", done: false })]));
});

it("removes a cancelled commitment from the current agenda", async () => {
  const mod = await import("@/lib/life/commitments");
  const p = await pet();
  const c = await mod.extractCommitment(p.userId, p.id, "내일 점심 기록할게", 104, at("2026-12-06"));
  await mod.changeCommitment(p.userId, p.id, c!.id, "accept", at("2026-12-06"));
  await evaluatePet(p.id, at("2026-12-07", "08:00"), { useLlm: false });
  await mod.changeCommitment(p.userId, p.id, c!.id, "cancel", at("2026-12-07", "08:05"));
  await evaluatePet(p.id, at("2026-12-07", "08:06"), { useLlm: false });
  expect((await getLifeStateDto(p.userId, p.id, at("2026-12-07", "08:06"))).agenda?.some(a => a.commitmentId === c!.id)).toBe(false);
});
