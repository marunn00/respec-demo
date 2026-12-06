import { beforeEach, expect, it } from "vitest";
import { prisma, resetDb } from "../helpers/db";
import { getLifeStateDto } from "@/lib/life/engine";
import { getActivityView } from "@/lib/life/activity/engine";

const at = (hhmm: string, day = "2026-12-06") => new Date(`${day}T${hhmm}:00+09:00`);
let seq = 0;
beforeEach(resetDb);
async function pet() {
  return prisma.pet.create({ data: { user: { create: { nickname: `v4_${++seq}`, birthYear: 2000 } }, name: "콩이", category: "meal", track: "goal", species: "panda", genomeJson: "{}" } });
}

it("an unexecuted overdue agenda is missed, never done", async () => {
  const p = await pet();
  await prisma.petAgenda.create({ data: { petId: p.id, date: "2026-12-06", itemsJson: JSON.stringify([{ at: "12:00", intent: "점심 돌아보기", why: "같이 남기기", rule: null, done: false }]) } });
  const state = await getLifeStateDto(p.userId, p.id, at("15:00"));
  expect(state.agenda?.[0]).toMatchObject({ status: "missed", done: false });
});

it("exposes activity needs as the single energy value", async () => {
  const p = await pet();
  await prisma.petActivity.create({ data: { petId: p.id, kind: "read", spot: "bench", energy: 17, needsAt: at("12:00"), startedAt: at("12:00"), endsAt: at("12:15") } });
  const state = await getLifeStateDto(p.userId, p.id, at("12:01"));
  expect(state.energy).toBe(state.needs?.energy);
});

it("ends expired activities on a read without showing an ongoing action", async () => {
  const p = await pet();
  await prisma.petActivity.create({ data: { petId: p.id, kind: "read", spot: "bench", startedAt: at("12:00"), endsAt: at("12:10"), needsAt: at("12:00") } });
  expect((await getActivityView(p.id, at("13:00"))).activity).toBeNull();
});
