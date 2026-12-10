// Ported from eunji's exercise-pet prototype (branch eunji, docs/prototypes/exercise-pet).
import { describe, expect, it } from "vitest";
import {
  LADDER,
  PLAN_B,
  REWARD,
  START,
  adjustPatch,
  answerPatch,
  canAsk,
  evaluateSuggestion,
  goalText,
  isAskExpired,
  isReturnDay,
  nudgeDue,
  rewardDiff,
  shift,
  streakWeeks,
  toOurProgress,
  weekOf,
  weekStart,
  type DayLike,
  type PlanLike,
} from "@/lib/exercise/rules";

const days = (rows: [string, DayLike["done"], boolean?][]) => new Map(rows.map(([date, done, sick]) => [date, { date, done, sick: !!sick }]));
// 2026-12-14 is a Monday
const MON = "2026-12-14";
const plan = (p: Partial<PlanLike> = {}): PlanLike => ({ level: 3, weekly: 3, basisDate: "2026-11-01", painHold: false, noUpUntil: null, lastAskDate: null, ...p });

describe("exercise rules (prototype table)", () => {
  it("ladder, start answers and goal text", () => {
    expect(LADDER.run).toEqual([1, 1.5, 2, 3, 4, 5]);
    expect(START.none).toEqual({ level: 2, weekly: 2 });
    expect(START.often).toEqual({ level: 4, weekly: 3 });
    expect(goalText("run", "러닝", 2)).toBe("러닝 1.5km");
    expect(goalText("gym", "헬스장", 9)).toBe("헬스장 60분"); // clamped to 6
    expect(PLAN_B).toHaveLength(3);
  });

  it("weeks start on Monday (Seoul dates)", () => {
    expect(weekStart("2026-12-20")).toBe(MON); // Sunday
    expect(weekStart(MON)).toBe(MON);
    expect(shift(MON, -1)).toBe("2026-12-13");
  });

  it("sick → this week's target −1, never below days already done", () => {
    expect(weekOf(days([[MON, null, true]]), MON, 3).target).toBe(2);
    const w = weekOf(days([[MON, "main"], [shift(MON, 1), "main"], [shift(MON, 2), "planB"], [shift(MON, 3), null, true]]), MON, 3);
    expect(w).toMatchObject({ done: 3, sick: 1, light: 1, target: 3 });
  });

  it("streak counts WEEKS and skips weeks whose target dropped to 0", () => {
    const prev = shift(MON, -7);
    const prev2 = shift(MON, -14);
    const prev3 = shift(MON, -21);
    const d = days([
      [prev3, "main"],
      [shift(prev3, 1), "main"],
      [prev2, null, true], // weekly 2 − 2 sick = 0 → skipped, not broken
      [shift(prev2, 1), null, true],
      [prev, "main"],
      [shift(prev, 2), "planB"],
    ]);
    expect(streakWeeks(d, 2, prev3, shift(MON, 2))).toBe(2);
    // this week counts only once filled
    const d2 = new Map(d);
    d2.set(MON, { date: MON, done: "main", sick: false });
    d2.set(shift(MON, 1), { date: shift(MON, 1), done: "main", sick: false });
    expect(streakWeeks(d2, 2, prev3, shift(MON, 2))).toBe(3);
  });

  it("≥7 days off → first day back is a return day (Plan B)", () => {
    expect(isReturnDay("2026-12-01", "2026-12-01", "2026-12-08")).toBe(true);
    expect(isReturnDay("2026-12-02", "2026-12-01", "2026-12-08")).toBe(false);
    expect(isReturnDay(null, "2026-12-10", "2026-12-11")).toBe(false);
  });
});

describe("2-week difficulty suggestions ①–④", () => {
  const w1 = shift(MON, -14);
  const w2 = shift(MON, -7);
  it("① any sick day → lower", () => {
    const d = days([[w1, "main"], [shift(w1, 2), null, true], [w2, "main"], [shift(w2, 3), "main"]]);
    expect(evaluateSuggestion(plan(), d, MON)).toEqual({ rule: 1, change: "level-1" });
  });
  it("② both weeks short → lower (weekly when level is already 1)", () => {
    const d = days([[shift(w1, 2), "main"], [shift(w2, 5), "main"]]);
    expect(evaluateSuggestion(plan(), d, MON)).toEqual({ rule: 2, change: "level-1" });
    expect(evaluateSuggestion(plan({ level: 1 }), d, MON)).toEqual({ rule: 2, change: "weekly-1" });
    expect(evaluateSuggestion(plan({ level: 1, weekly: 1 }), days([]), MON)).toBeNull();
  });
  it("③ half or more Plan B → lower", () => {
    const d = days([0, 1, 2].flatMap((n) => [[shift(w1, n), n % 2 === 0 ? "planB" : "main"], [shift(w2, n), n % 2 === 0 ? "planB" : "main"]] as [string, DayLike["done"]][]));
    expect(evaluateSuggestion(plan(), d, MON)).toEqual({ rule: 3, change: "level-1" });
  });
  it("④ both weeks filled with main → harder, unless top level or declined in the last 4 weeks", () => {
    const d = days([0, 1, 2].flatMap((n) => [[shift(w1, n), "main"], [shift(w2, n), "main"]] as [string, DayLike["done"]][]));
    expect(evaluateSuggestion(plan(), d, MON)).toEqual({ rule: 4, change: "level+1" });
    expect(evaluateSuggestion(plan({ level: 6 }), d, MON)).toBeNull();
    const declined = answerPatch(plan(), "level+1", false, MON);
    expect(declined).toEqual({ noUpUntil: shift(MON, 28) });
    // two full weeks again, judged 2 and 4 weeks later
    const fullBefore = (today: string) => days([0, 1, 2].flatMap((n) => [[shift(today, n - 14), "main"], [shift(today, n - 7), "main"]] as [string, DayLike["done"]][]));
    expect(evaluateSuggestion(plan(declined), fullBefore(shift(MON, 14)), shift(MON, 14))).toBeNull();
    expect(evaluateSuggestion(plan(declined), fullBefore(shift(MON, 28)), shift(MON, 28))).toEqual({ rule: 4, change: "level+1" });
  });
  it("only judges weeks after the basis date (return day resets it)", () => {
    const d = days([[shift(w1, 2), "main"]]);
    expect(evaluateSuggestion(plan({ basisDate: w2 }), d, MON)).toBeNull();
  });
  it("asks at most every 2 weeks, never while pain-hold; open asks are ignored after 7 days", () => {
    expect(canAsk(plan({ lastAskDate: shift(MON, -13) }), MON)).toBe(false);
    expect(canAsk(plan({ lastAskDate: shift(MON, -14) }), MON)).toBe(true);
    expect(canAsk(plan({ painHold: true }), MON)).toBe(false);
    expect(isAskExpired(shift(MON, -6), MON)).toBe(false);
    expect(isAskExpired(shift(MON, -7), MON)).toBe(true);
  });
  it("answers and plan adjustments stay within the ladder", () => {
    expect(answerPatch(plan(), "level-1", true, MON)).toEqual({ level: 2 });
    expect(answerPatch(plan(), "weekly-1", true, MON)).toEqual({ weekly: 2 });
    expect(answerPatch(plan(), "level-1", false, MON)).toEqual({});
    expect(adjustPatch(plan({ level: 1 }), "easier")).toBeNull();
    expect(adjustPatch(plan({ level: 6 }), "harder")).toBeNull();
    expect(adjustPatch(plan(), "weekly", 9)).toEqual({ weekly: 7 });
  });
});

describe("rewards and nudges", () => {
  it("main 20XP/10coin, Plan B 10/5, Plan B then main pays only the difference, once per day", () => {
    expect(rewardDiff(null, "main")).toEqual(REWARD.main);
    expect(rewardDiff(null, "planB")).toEqual({ xp: 10, coins: 5 });
    expect(rewardDiff("planB", "main")).toEqual({ xp: 10, coins: 5 });
    expect(rewardDiff("planB", "planB")).toBeNull();
    expect(rewardDiff("main", "main")).toBeNull();
    expect(rewardDiff("main", "planB")).toBeNull();
  });
  it("maps prototype XP (100/level) onto ours (50/level) by halving; coins become points", () => {
    expect(toOurProgress(REWARD.main)).toEqual({ xp: 10, bondXp: 10, points: 10 });
    expect(toOurProgress(REWARD.planB)).toEqual({ xp: 5, bondXp: 5, points: 5 });
  });
  it("evening nudge only after 18:00, week short, not done/sick/pain, gap < 7", () => {
    const base = { hour: 19, todayDone: false, todaySick: false, painHold: false, week: { done: 1, target: 3 }, gapDays: 2 };
    expect(nudgeDue(base)).toBe(true);
    expect(nudgeDue({ ...base, hour: 17 })).toBe(false);
    expect(nudgeDue({ ...base, todayDone: true })).toBe(false);
    expect(nudgeDue({ ...base, todaySick: true })).toBe(false);
    expect(nudgeDue({ ...base, painHold: true })).toBe(false);
    expect(nudgeDue({ ...base, week: { done: 3, target: 3 } })).toBe(false);
    expect(nudgeDue({ ...base, gapDays: 7 })).toBe(false);
  });
});
