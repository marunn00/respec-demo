import type { RoutineSlot, VillageLocation } from "../contracts";
import { kstDateKey, kstInstant, kstTime, shiftKstDate } from "./clock";

/** [startHour, slot] ascending, Asia/Seoul. A slot lasts until the next entry's start. */
type Timetable = [number, RoutineSlot][];

const TIMETABLES: Record<"saju" | "meal" | "default", Timetable> = {
  saju: [
    [0, "sleep"],
    [7, "wake"],
    [8, "morning"],
    [12, "meal"],
    [13, "rest"],
    [18, "evening"],
    [23, "sleep"],
  ],
  meal: [
    [0, "sleep"],
    [7, "wake"],
    [8, "meal"],
    [9, "morning"],
    [12, "meal"],
    [14, "rest"],
    [18, "meal"],
    [20, "evening"],
    [23, "sleep"],
  ],
  default: [
    [0, "sleep"],
    [7, "wake"],
    [8, "morning"],
    [12, "meal"],
    [13, "rest"],
    [18, "evening"],
    [23, "sleep"],
  ],
};

function tableFor(category: string): Timetable {
  if (category === "saju" || category === "compat" || category === "love") return TIMETABLES.saju;
  if (category === "meal" || category === "diet") return TIMETABLES.meal;
  return TIMETABLES.default;
}

/** Routine slot of a pet type at an instant (KST timetable). */
export function routineSlotAt(category: string, d: Date): RoutineSlot {
  const { hour } = kstTime(d);
  let slot: RoutineSlot = "sleep";
  for (const [start, s] of tableFor(category)) {
    if (hour >= start) slot = s;
  }
  return slot;
}

/** Next slot change after d: { slot, at }. */
export function nextRoutineEvent(category: string, d: Date): { slot: RoutineSlot; at: Date } {
  const table = tableFor(category);
  const { hour } = kstTime(d);
  const current = routineSlotAt(category, d);
  const date = kstDateKey(d);
  for (const [start, s] of table) {
    if (start > hour && s !== current) {
      return { slot: s, at: kstInstant(date, `${String(start).padStart(2, "0")}:00`) };
    }
  }
  // Wraps to tomorrow: first slot after the overnight sleep.
  const firstAwake = table.find(([, s]) => s !== "sleep") ?? table[0];
  return {
    slot: firstAwake[1],
    at: kstInstant(shiftKstDate(date, 1), `${String(firstAwake[0]).padStart(2, "0")}:00`),
  };
}

/** Where the pet stands in the village for a slot (spec §5.2, plan Task 4.3). */
export function locationFor(category: string, slot: RoutineSlot): VillageLocation {
  const isSaju = category === "saju" || category === "compat" || category === "love";
  if (isSaju && slot === "evening") return "observatory";
  if (slot === "meal") return category === "meal" || category === "diet" ? "kitchen" : "home";
  if (slot === "morning") return "garden";
  if (slot === "rest") return "plaza";
  return "home";
}

/** Energy follows the routine (resting restores, the day drains). 0..100, never "sick". */
export function energyFor(slot: RoutineSlot, mood: number): number {
  const base: Record<RoutineSlot, number> = {
    sleep: 95,
    wake: 85,
    morning: 80,
    meal: 72,
    rest: 66,
    evening: 50,
  };
  return Math.max(10, Math.min(100, Math.round(base[slot] + (mood - 70) / 5)));
}
