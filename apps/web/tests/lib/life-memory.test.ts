import { beforeEach, expect, it } from "vitest";
import { prisma, resetDb } from "../helpers/db";
import { observe } from "@/lib/life/agent/observe";
import { checkAction } from "@/lib/life/agent/policy";
import { fallbackAction } from "@/lib/life/rules";
import { evaluatePet } from "@/lib/life/engine";
const at = new Date("2026-12-07T15:00:00+09:00");
let seq = 0;
beforeEach(resetDb);
async function pet() { return prisma.pet.create({ data: { user: { create: { nickname: `memory_${++seq}`, birthYear: 2000 } }, name: "콩이", category: "meal", track: "goal", species: "panda", genomeJson: "{}" } }); }

it("retrieves yesterday's reflection separately from high-importance distractors", async () => {
  const p = await pet();
  await prisma.petMemory.create({ data: { petId: p.id, key: "reflect_2026-12-06_1", content: "사진으로 남기는 게 편해", importance: 1 } });
  await prisma.petMemory.createMany({ data: Array.from({ length: 35 }, (_, i) => ({ petId: p.id, key: `old_${i}`, content: "관련 없는 일", importance: 3 })) });
  expect((await observe(p.id, at))?.reflections).toContain("사진으로 남기는 게 편해");
});
it("supports owner memory correction/deletion and relevant recall", async () => {
  const m = await import("@/lib/life/memory");
  const p = await pet();
  const note = await m.writeMemory(p.userId, p.id, { content: "점심 사진을 선호해", kind: "preference" });
  await m.editMemory(p.userId, p.id, note.id, "저녁 사진을 선호해");
  expect((await m.recallMemories(p.id, "저녁 사진", at))[0].content).toBe("저녁 사진을 선호해");
  await m.deleteMemory(p.userId, p.id, note.id);
  expect(await m.listMemories(p.userId, p.id)).toHaveLength(0);
});
it("honours autonomy, custom quiet hours and muted intents", async () => {
  const prefs = await import("@/lib/life/preferences");
  const p = await pet();
  await prefs.updatePreferences(p.userId, p.id, { autonomyLevel: "quiet", quietStartHour: 14, quietEndHour: 17 });
  let obs = (await observe(p.id, at))!;
  expect(obs.quiet).toBe(true);
  expect(checkAction(fallbackAction(obs)!, obs)).toMatchObject({ ok: false, reason: "autonomy_quiet" });
  await prefs.updatePreferences(p.userId, p.id, { autonomyLevel: "balanced", mutedIntents: [{ intent: "water_nudge", label: "물", until: "2026-12-08T00:00:00Z" }] });
  obs = (await observe(p.id, at))!;
  expect(obs.triggers.some(t => t.rule === "water_nudge")).toBe(false);
});

it("attributes a deterministically extracted owner fact to the owner", async () => {
  const p = await pet();
  await prisma.chatMessage.create({ data: { petId: p.id, role: "user", content: "나 땅콩 알레르기 있어", createdAt: at } });
  await evaluatePet(p.id, at, { useLlm: false });
  const memory = await prisma.petMemory.findUniqueOrThrow({ where: { petId_key: { petId: p.id, key: "food_note" } } });
  expect(await prisma.petMemoryDetail.findUnique({ where: { memoryId: memory.id } })).toMatchObject({ source: "owner", kind: "fact" });
});
