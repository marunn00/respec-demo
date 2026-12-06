import { randomUUID } from "node:crypto";
import { prisma } from "../../db";
import { ApiError } from "../../users";
import { computeDailyFortune, computeFourPillars } from "../../saju";
import { ELEMENT_ACTION_TIPS } from "../../sajuMeta";
import { ageFromBirthYear, isMealMinor } from "../../meal/targets";
import { guessSlot } from "../../meal/service";
import type { MealDraft } from "../../meal/ai";
import type { ChatCard } from "../../life/sajuVoice";
import { sajuAnswer } from "../../life/sajuVoice";
import { kstDateKey, now, shiftKstDate } from "../../life/clock";
import { cellOf, readCachedWeather } from "../../weather/service";
import type { WeatherFacts } from "../../weather/petCopy";
import type { CommitmentDto } from "../../contracts";
import { commitmentSurface, contextSuggestions, makeSurface, mealDraftSurface, mealEntrySurface, sajuSurface, weatherSurface } from ".";
import type { StoredSurface } from "./store";
import { airSurface, futureWeatherSurface } from "./room";

export async function weatherFactsFor(user: { locationLat: number; locationLon: number; locationName: string; outingTime: string | null }): Promise<WeatherFacts | null> {
  const cache = await readCachedWeather(cellOf(user.locationLat, user.locationLon));
  return cache ? { locationName: user.locationName, outingTime: user.outingTime, bundle: cache.bundle, stale: cache.stale } : null;
}

export function sajuForUser(user: { birthDate: string | null; birthYear: number; birthHour: number | null; birthMinute: number | null; birthCalendar: string; birthIsLeapMonth: boolean }, offset: number, at: Date) {
  const saju = computeFourPillars(user.birthDate ?? `${user.birthYear}-01-01`, user.birthHour, { birthMinute: user.birthMinute, calendarType: user.birthCalendar === "lunar" ? "lunar" : "solar", isLeapMonth: user.birthIsLeapMonth });
  const fortune = computeDailyFortune(saju, shiftKstDate(kstDateKey(at), offset));
  return { saju, fortune };
}

export async function buildReplySurface(userId: number, petId: number, input: { question?: string; intent: string; card?: ChatCard | null; draft?: MealDraft | null; commitment?: CommitmentDto | null; at?: Date; offset?: number }): Promise<StoredSurface> {
  const at = input.at ?? now();
  const pet = await prisma.pet.findFirst({ where: { id: petId, userId }, include: { user: true, mealProfile: true } });
  if (!pet) throw new ApiError(404, "pet_not_found");
  const id = randomUUID();
  const suggestions = contextSuggestions(pet.category, input.intent, petId);
  if (input.commitment) return { surface: commitmentSurface(id, input.commitment), suggestions, payload: { kind: "commitment", id: input.commitment.id } };
  if (input.draft) return { surface: mealDraftSurface(id, input.draft, { minor: isMealMinor(ageFromBirthYear(pet.user.birthYear, at)), showKcal: pet.mealProfile?.showKcal ?? false, petId, defaultSlot: guessSlot(at) }), suggestions, payload: { kind: "meal_draft", draft: input.draft } };
  if (["saju", "compat", "love"].includes(pet.category) && (input.intent === "generate_reading" || input.card?.kind === "saju" || input.offset !== undefined)) {
    const offset = input.offset ?? (/모레/.test(input.question ?? "") ? 2 : /내일|낼/.test(input.question ?? "") ? 1 : 0);
    const { saju, fortune } = sajuForUser(pet.user, offset, at);
    return { surface: sajuSurface({ id, fortune, focus: ELEMENT_ACTION_TIPS[saju.yongshin].split(",")[0].trim(), caution: sajuAnswer(saju, fortune, "조심", at).split(/(?<=[.!?])\s+/)[0], offset, mode: /조심|주의/.test(input.question ?? "") ? "caution" : "today" }), suggestions };
  }
  if (pet.category === "weather" && (input.intent === "weather_answer" || input.card?.kind === "weather")) {
    const facts = await weatherFactsFor(pet.user);
    if (/내일|주말/.test(input.question ?? "")) return { surface: futureWeatherSurface(id, facts, at, /주말/.test(input.question ?? "")), suggestions };
    if (/미세먼지|먼지|공기/.test(input.question ?? "")) return { surface: airSurface(id, facts), suggestions };
    if (facts) return { surface: weatherSurface(id, facts, at), suggestions };
  }
  if (input.card?.kind === "meal_saved") {
    const card = input.card;
    return { surface: makeSurface(id, "meal", [
      { id: "title", type: "Text", style: "title", text: "식사 기록했어요" },
      ...card.items.map((i, n) => ({ id: `food_${n}`, type: "Stat" as const, label: i.name, value: `${i.portion}인분` })),
      ...(!isMealMinor(ageFromBirthYear(pet.user.birthYear, at)) && card.kcal !== undefined ? [{ id: "energy", type: "Stat" as const, label: "열량", value: `${card.kcal} kcal` }] : []),
      { id: "water", type: "Button", label: "+1잔", action: { name: "log_water" } },
    ]), suggestions };
  }
  if (pet.category === "meal" && ["meal_setup", "meal_entry"].includes(input.intent)) return { surface: mealEntrySurface(id, petId), suggestions };
  return { surface: { version: "a2ui-lite/1", surfaceId: id, root: "context", components: [{ id: "context", type: "Column", children: [] }], resolved: null }, suggestions };
}
