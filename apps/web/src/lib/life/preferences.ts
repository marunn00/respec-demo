import type { PetPreferencesDto } from "../contracts";
import { prisma } from "../db";
import { ApiError } from "../users";
import { requirePet } from "./commitments";
import { now } from "./clock";
import { parseFired } from "./state";

export const DEFAULT_PREFERENCES: PetPreferencesDto = { autonomyLevel: "balanced", quietStartHour: 23, quietEndHour: 7, mutedIntents: [] };
export function quietAt(hour: number, start: number, end: number): boolean {
  if (start === end) return false;
  return start > end ? hour >= start || hour < end : hour >= start && hour < end;
}
export async function readPreferences(petId: number, at: Date = now()): Promise<PetPreferencesDto> {
  const row = await prisma.petAgentPreferences.findUnique({ where: { petId } });
  if (!row) return { ...DEFAULT_PREFERENCES, mutedIntents: [] };
  return { autonomyLevel: row.autonomyLevel as PetPreferencesDto["autonomyLevel"], quietStartHour: row.quietStartHour, quietEndHour: row.quietEndHour,
    mutedIntents: Object.entries(parseFired(row.mutedJson)).filter(([, until]) => Date.parse(until) > at.getTime()).map(([intent, until]) => ({ intent, label: ({ water_nudge: "물 한 잔 이야기", meal_lunch_nudge: "점심 기록", reading_reminder: "독서 알림", exercise_evening_nudge: "저녁 운동 안부", saju_morning_reading: "오늘의 기운", saju_evening_review: "하루 돌아보기", agenda: "함께한 약속", followup: "나중에 안부 묻기", all: "펫 소식 전체" } as Record<string, string>)[intent] ?? "펫 소식", until })) };
}
export async function getPreferences(userId: number, petId: number): Promise<PetPreferencesDto> {
  await requirePet(userId, petId); return readPreferences(petId);
}
export async function updatePreferences(userId: number, petId: number, input: Record<string, unknown>): Promise<PetPreferencesDto> {
  await requirePet(userId, petId);
  const old = await readPreferences(petId);
  const level = input.autonomyLevel ?? old.autonomyLevel;
  if (!["quiet", "balanced", "proactive"].includes(String(level))) throw new ApiError(400, "invalid_autonomy");
  const start = input.quietStartHour ?? old.quietStartHour;
  const end = input.quietEndHour ?? old.quietEndHour;
  if (![start, end].every(h => typeof h === "number" && Number.isInteger(h) && h >= 0 && h <= 23)) throw new ApiError(400, "invalid_quiet_hours");
  const muted = input.mutedIntents ?? old.mutedIntents;
  if (!Array.isArray(muted)) throw new ApiError(400, "invalid_muted_intents");
  const values: Record<string, string> = {};
  for (const item of muted) {
    if (!item || typeof item.intent !== "string" || typeof item.until !== "string" || Number.isNaN(Date.parse(item.until))) throw new ApiError(400, "invalid_muted_intents");
    if (item.intent !== "safety_checkin") values[item.intent] = item.until;
  }
  const data = { userId, autonomyLevel: String(level), quietStartHour: start as number, quietEndHour: end as number, mutedJson: JSON.stringify(values) };
  await prisma.petAgentPreferences.upsert({ where: { petId }, create: { petId, ...data }, update: data });
  return readPreferences(petId);
}
