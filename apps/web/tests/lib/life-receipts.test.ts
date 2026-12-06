import { beforeEach, expect, it, vi } from "vitest";
vi.mock("@/lib/push/send", () => ({ sendPushToUser: vi.fn(async () => ({ sent: 0, removed: 0 })) }));
import { prisma, resetDb } from "../helpers/db";
import { evaluatePet, updateLifeState } from "@/lib/life/engine";
import { observe } from "@/lib/life/agent/observe";
import { act } from "@/lib/life/agent/act";
import { fallbackAction } from "@/lib/life/rules";
import { checkAction } from "@/lib/life/agent/policy";
import { sendPushToUser } from "@/lib/push/send";
import { flushOutbox } from "@/lib/life/outbox";

const at = new Date("2026-12-06T13:40:00+09:00");
let seq = 0;
beforeEach(resetDb);
async function pet() { return prisma.pet.create({ data: { user: { create: { nickname: `receipt_${++seq}`, birthYear: 2000 } }, name: "콩이", category: "meal", track: "goal", species: "panda", genomeJson: "{}" } }); }

it("saves a receipt with the message and contact reservation, then publishes outbox", async () => {
  const p = await pet();
  const decision = await evaluatePet(p.id, at, { useLlm: false });
  const receipt = await prisma.agentEvent.findUnique({ where: { messageId: decision!.messageId! } });
  expect(receipt).toMatchObject({ petId: p.id, result: "sent", source: "rules" });
  expect(JSON.parse(receipt!.evidenceJson)).not.toHaveLength(0);
  expect((await prisma.petLifeState.findUniqueOrThrow({ where: { petId: p.id } })).contactsToday).toBe(1);
  expect(await prisma.agentOutbox.count({ where: { petId: p.id, deliveredAt: null } })).toBe(0);
});

it("concurrent stale observations cannot duplicate a contact", async () => {
  const p = await pet(); await updateLifeState(p.id, at);
  const obs = (await observe(p.id, at))!;
  const v = checkAction(fallbackAction(obs)!, obs); if (!v.ok) throw Error(v.reason);
  await Promise.all([1, 2].map(() => act(obs, v.action, v.trigger, { at, source: "rules", push: true, considered: obs.triggers })));
  expect(await prisma.chatMessage.count({ where: { petId: p.id, isProactive: true } })).toBe(1);
  expect(await prisma.agentEvent.count({ where: { petId: p.id, kind: "decision" } })).toBe(1);
});

it("rolls message and limits back if the transactional outbox write fails", async () => {
  const p = await pet(); await updateLifeState(p.id, at);
  const obs = (await observe(p.id, at))!;
  const v = checkAction(fallbackAction(obs)!, obs); if (!v.ok) throw Error(v.reason);
  await prisma.agentOutbox.create({ data: { userId: p.userId, petId: p.id, key: `decision:${p.id}:${v.trigger!.dedupeKey}:sse`, kind: "sse", payloadJson: "{}" } });
  await expect(act(obs, v.action, v.trigger, { at, source: "rules", push: true, considered: obs.triggers })).rejects.toThrow();
  expect(await prisma.chatMessage.count({ where: { petId: p.id } })).toBe(0);
  expect((await prisma.petLifeState.findUniqueOrThrow({ where: { petId: p.id } })).contactsToday).toBe(0);
  expect(await prisma.agentEvent.count({ where: { petId: p.id } })).toBe(0);
});

it("keeps a transient push failure pending for a later retry", async () => {
  const p = await pet();
  const failed = { sent: 0, removed: 0, failed: 1 };
  vi.mocked(sendPushToUser).mockResolvedValueOnce(failed);
  await prisma.agentOutbox.create({ data: { userId: p.userId, petId: p.id, key: `retry:${p.id}`, kind: "push", payloadJson: JSON.stringify({ title: "콩이", body: "안녕", url: "/inbox", tag: `pet-${p.id}` }) } });
  await flushOutbox(p.id);
  expect(await prisma.agentOutbox.count({ where: { petId: p.id, deliveredAt: null } })).toBe(1);
  await flushOutbox(p.id);
  expect(await prisma.agentOutbox.findUnique({ where: { key: `retry:${p.id}` } })).toMatchObject({ attempts: 2, lastError: null });
});

it("explains a cap-suppressed contact as dropped, not a voluntary wait", async () => {
  const p = await pet();
  await prisma.petLifeState.create({ data: { petId: p.id, contactsDate: "2026-12-06", contactsToday: 4 } });
  await evaluatePet(p.id, at, { useLlm: false });
  expect(await prisma.agentEvent.findFirst({ where: { petId: p.id } })).toMatchObject({ result: "dropped" });
  expect(await prisma.chatMessage.count({ where: { petId: p.id } })).toBe(0);
});
