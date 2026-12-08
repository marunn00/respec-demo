import type { MealTodayDto } from "@/lib/apiClient";
import type { LifeReadingSummary } from "@/lib/life";
import type { SajuV2Payload } from "@/lib/saju/view";

export interface RoomMealContext {
  foods?: string[];
  water?: {
    ml: number;
    goalMl: number;
    cupMl: number;
  } | null;
}

export interface RoomContextBridge {
  setMealContext?: (petIdOrCtx: number | RoomMealContext, maybeCtx?: RoomMealContext) => void;
  setSajuElement?: (petIdOrEl: number | string | null, maybeEl?: string | null) => void;
}

/** Extracts logged food names and today's water gauge for `RoomWorld.setMealContext`. */
export function extractMealRoomContext(today: MealTodayDto): RoomMealContext {
  if (today.needsSetup) {
    return { foods: [], water: null };
  }
  const seen = new Set<string>();
  const foods: string[] = [];
  for (const log of today.logs) {
    for (const item of log.items) {
      const name = item.name.trim();
      if (name && !seen.has(name)) {
        seen.add(name);
        foods.push(name);
      }
    }
  }
  return {
    foods,
    water: {
      ml: today.water.ml,
      goalMl: today.water.goalMl,
      cupMl: today.profile.cupMl,
    },
  };
}

/** Extracts today's dominant 오행 element for `RoomWorld.setSajuElement`. */
export function extractSajuRoomElement(
  view: SajuV2Payload | null,
  readings?: LifeReadingSummary[]
): string | null {
  const fromToday = view?.today?.day?.stemElement;
  if (fromToday) return fromToday;
  const sajuReading = readings?.find((r) => r.kind === "saju");
  return (
    sajuReading?.sajuData.v2?.today?.day?.stemElement ??
    sajuReading?.sajuData.saju?.dominant ??
    null
  );
}
