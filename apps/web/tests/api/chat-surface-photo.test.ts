import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { prisma, resetDb, createJsonRequest } from "../helpers/db";
import { POST as recognize } from "@/app/api/pets/[id]/meal/recognize/route";
import { POST as action } from "@/app/api/pets/[id]/chat/action/route";
import * as vision from "@/lib/meal/vision";
import { toDraftItems } from "@/lib/meal/ai";
import { kstInstant, setDevClock } from "@/lib/life/clock";
import fs from "node:fs/promises";
import path from "node:path";
beforeEach(async () => { await resetDb(); setDevClock(kstInstant("2026-12-05", "12:00")); vi.stubEnv("LLM_SKIP_OLLAMA", "1"); });
afterEach(async () => {
  vi.restoreAllMocks(); vi.unstubAllEnvs(); setDevClock(null);
  const rows = await prisma.chatMessage.findMany({ where: { pet: { user: { nickname: "photo_surface" } } }, select: { surfaceJson: true } });
  for (const row of rows) {
    const proof = row.surfaceJson ? JSON.parse(row.surfaceJson).payload?.photoPath : null;
    if (typeof proof === "string" && proof.startsWith("/uploads/proofs/")) await fs.rm(path.join(process.cwd(), "public", proof.slice(1)), { force: true });
  }
});
it("photo recognition persists a minor-safe draft surface and submitting retains the actual photo proof", async () => {
  const user = await prisma.user.create({ data: { nickname: "photo_surface", birthYear: 2010 } });
  const pet = await prisma.pet.create({ data: { userId: user.id, name: "콩이", category: "meal", track: "goal", species: "panda", genomeJson: "{}" } });
  await prisma.mealProfile.create({ data: { petId: pet.id, sex: "F", heightCm: 150, activity: 2, mode: "balance", showKcal: true } });
  vi.spyOn(vision, "recognizeMealPhoto").mockResolvedValue({ slot: "lunch", items: toDraftItems([{ code: "F01", portion: 1, sure: true }]), unmatched: [], source: "template", visionSource: "ollama-vision", visionError: null, latencyMs: 12 });
  const form = new FormData(); form.set("nickname", user.nickname);
  form.set("photo", new File([Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lxoAAAAASUVORK5CYII=", "base64")], "meal.png", { type: "image/png" }));
  const params = { params: Promise.resolve({ id: String(pet.id) }) };
  const response = await recognize(new Request("http://localhost/recognize", { method: "POST", body: form }), params);
  expect(response.status).toBe(200); const draft = await response.json();
  expect(draft.fromPhoto).toBe(true); expect(draft.messageId).toBeTypeOf("number"); expect(JSON.stringify(draft)).not.toMatch(/kcal|칼로리|열량/i);
  const saved = await action(createJsonRequest("http://localhost/action", { nickname: user.nickname, messageId: draft.messageId, surfaceId: draft.surface.surfaceId, action: { name: "submit", context: { formId: "meal_draft" } }, data: { slot: "lunch", portion_0: 1 } }), params);
  expect(saved.status).toBe(200); expect(JSON.stringify(await saved.json())).not.toMatch(/kcal|칼로리|열량/i);
  const log = await prisma.mealLog.findFirstOrThrow({ where: { petId: pet.id } });
  expect(log.mode).toBe("photo"); expect(log.photoPath).toMatch(/^\/uploads\/proofs\//);
});
