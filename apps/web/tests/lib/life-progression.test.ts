import { beforeEach, expect, it } from "vitest";
import { prisma, resetDb } from "../helpers/db";
import { runPetDialogue } from "@/lib/llm/agent";
import { runActivityTick } from "@/lib/life/activity/engine";
import { subscribeUserEvents } from "@/lib/events";
const at = (hm: string) => new Date(`2026-12-06T${hm}:00+09:00`);
let seq = 0;
beforeEach(resetDb);
async function pet() { return prisma.pet.create({ data: { user: { create: { nickname: `hook_${++seq}`, birthYear: 2000 } }, name: "별이", category: "saju", track: "life", species: "spirit", genomeJson: "{}" } }); }
it("lights talk and grants chat progression once for an owner message", async () => {
  const p = await pet();
  const events: string[] = [];
  const stop = subscribeUserEvents((await prisma.user.findUniqueOrThrow({ where: { id: p.userId } })).nickname, event => events.push(event.type));
  try {
  await runPetDialogue(p.userId, p.id, "안녕", { llmConfig: { skipLocal: true, skipOllama: true, skipSpark: true } });
  expect(await prisma.pointLog.count({ where: { petId: p.id, source: "chat" } })).toBe(1);
  expect(await prisma.dailyRitualProgress.findFirst({ where: { userId: p.userId } })).toMatchObject({ talkDone: true });
  await runPetDialogue(p.userId, p.id, "또 왔어", { llmConfig: { skipLocal: true, skipOllama: true } });
  expect(events.filter(e => e === "ritual_updated")).toHaveLength(1);
  } finally { stop(); }
});
it("completed outdoor activity creates a gift once alongside its diary", async () => {
  const p = await pet();
  const events: string[] = [];
  const stop = subscribeUserEvents((await prisma.user.findUniqueOrThrow({ where: { id: p.userId } })).nickname, event => events.push(event.type));
  try {
  await prisma.petActivity.create({ data: { petId: p.id, kind: "garden", spot: "garden_bed", startedAt: at("09:00"), endsAt: at("09:05"), needsAt: at("09:00") } });
  await runActivityTick(at("09:06"), { userId: p.userId });
  await runActivityTick(at("09:06"), { userId: p.userId });
  expect(await prisma.petGift.count({ where: { petId: p.id } })).toBe(1);
  expect(await prisma.petDiaryEntry.count({ where: { petId: p.id, kind: "garden" } })).toBe(1);
  expect(events.filter(e => e === "pet_progressed")).toHaveLength(1);
  } finally { stop(); }
});
