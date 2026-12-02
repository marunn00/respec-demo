import { describe, expect, it } from "vitest";
import type { DomainEvent } from "@respec/feature-contract";
import {
  allocate,
  solveFreeSlots,
  profileFromAnswers,
  adjustAfterWeek,
  selectMode,
  scaledLoadMin,
  LOAD_MULTIPLIER,
  evaluateReward,
  buildSystemPromptAddons,
  pack,
  seoulDate,
  type SolverInput,
} from "../src/index";

const base: SolverInput = { school: [], academy: [], fixed: [] };

describe("timetableSolver", () => {
  it("subtracts school, academy with travel, and wrap-around sleep", () => {
    const out = solveFreeSlots({
      school: [{ day: 1, startMin: 480, endMin: 900 }],
      academy: [{ day: 1, startMin: 1020, endMin: 1140, travelMin: 20 }],
      fixed: [
        { day: 1, kind: "sleep", startMin: 1380, endMin: 420 },
        { day: 1, kind: "meal", startMin: 1140, endMin: 1200 },
      ],
    });
    expect(out.freeSlots[1]).toEqual([
      { startMin: 0, endMin: 480 },
      { startMin: 900, endMin: 1000 },
      { startMin: 1200, endMin: 1380 },
    ]);
    // sleep wraps into Tuesday morning
    expect(out.freeSlots[2][0]).toEqual({ startMin: 420, endMin: 1440 });
  });

  it("merges overlapping blocks and handles touching edges", () => {
    const out = solveFreeSlots({
      ...base,
      school: [
        { day: 3, startMin: 540, endMin: 700 },
        { day: 3, startMin: 600, endMin: 720 },
        { day: 3, startMin: 720, endMin: 800 },
      ],
      windowStartMin: 540,
      windowEndMin: 900,
    });
    expect(out.freeSlots[3]).toEqual([{ startMin: 800, endMin: 900 }]);
  });

  it("reports exam countdown", () => {
    const out = solveFreeSlots({ ...base, today: "2026-12-01", examDates: ["2026-12-15", "2026-11-30"] });
    expect(out.examCountdown).toEqual([{ date: "2026-12-15", daysLeft: 14 }]);
  });

  it("allocates inside free slots, never double-books, keeps 20% buffer", () => {
    const free = { 1: [{ startMin: 600, endMin: 700 }] };
    const r = allocate(free, [{ subject: "math", blockMin: 40, count: 5, days: [1] }]);
    expect(r.placed).toEqual([
      { subject: "math", day: 1, startMin: 600, endMin: 640 },
      { subject: "math", day: 1, startMin: 640, endMin: 680 },
    ]);
    const used = r.placed.reduce((n, b) => n + b.endMin - b.startMin, 0);
    expect(used).toBeLessThanOrEqual(80);
    expect(r.unplaced).toEqual([{ subject: "math", blockMin: 40, count: 3 }]);
  });

  it("never overlaps across subjects and caps cram at 3 blocks/day", () => {
    const free = { 2: [{ startMin: 0, endMin: 1000 }] };
    const r = allocate(
      free,
      [
        { subject: "a", blockMin: 30, count: 3, days: [2] },
        { subject: "b", blockMin: 30, count: 3, days: [2] },
      ],
      { studyType: "cram" },
    );
    expect(r.placed.length).toBe(3);
    const sorted = [...r.placed].sort((x, y) => x.startMin - y.startMin);
    for (let i = 1; i < sorted.length; i++) expect(sorted[i].startMin).toBeGreaterThanOrEqual(sorted[i - 1].endMin);
    expect(r.unplaced.reduce((n, u) => n + u.count, 0)).toBe(3);
  });

  it("does not place a block longer than any slot", () => {
    const r = allocate({ 0: [{ startMin: 0, endMin: 100 }] }, [{ subject: "x", blockMin: 90, count: 1 }]);
    expect(r.placed).toEqual([]);
  });
});

describe("profiler", () => {
  it("maps answers to a type, ties go to planner", () => {
    expect(profileFromAnswers(["a", "a", "b", "c"])).toBe("cram");
    expect(profileFromAnswers(["c", "c", "c", "a"])).toBe("deep-focus-by-subject");
    expect(profileFromAnswers(["a", "a", "b", "b"])).toBe("planner");
  });

  it("adjusts after a week of logs", () => {
    const late = ["2026-11-24", "2026-11-24", "2026-11-26"].map((date) => ({
      date, completedAtMin: 23 * 60, aborted: false, extensionMin: 0,
    }));
    expect(adjustAfterWeek("planner", late)).toBe("cram");

    const long = Array.from({ length: 4 }, (_, i) => ({
      date: `2026-11-2${i}`, completedAtMin: 1000, aborted: false, extensionMin: 15,
    }));
    expect(adjustAfterWeek("planner", long)).toBe("deep-focus-by-subject");

    const steady = Array.from({ length: 6 }, (_, i) => ({
      date: `2026-11-2${i}`, completedAtMin: 1000, aborted: false, extensionMin: 0,
    }));
    expect(adjustAfterWeek("cram", steady)).toBe("planner");

    const noisy = steady.map((l) => ({ ...l, aborted: true }));
    expect(adjustAfterWeek("cram", noisy)).toBe("cram");
  });
});

describe("modeSwitcher", () => {
  const exams = ["2026-12-15"];
  it("switches to exam-prep exactly at D-14", () => {
    expect(selectMode({ today: "2026-12-01", examDates: exams })).toBe("exam-prep");
    expect(selectMode({ today: "2026-11-30", examDates: exams })).toBe("semester");
    expect(selectMode({ today: "2026-12-15", examDates: exams })).toBe("exam-prep");
    expect(selectMode({ today: "2026-12-16", examDates: exams })).toBe("semester");
  });
  it("covers the other modes and keeps holiday load at 30-50%", () => {
    expect(selectMode({ today: "2026-12-01", isVacation: true })).toBe("vacation");
    expect(selectMode({ today: "2026-12-01", academyMinutesToday: 200 })).toBe("academy-heavy");
    expect(selectMode({ today: "2026-12-01", examDates: exams, isHolidayOrRecovery: true })).toBe("recovery");
    expect(LOAD_MULTIPLIER.recovery).toBeGreaterThanOrEqual(0.3);
    expect(LOAD_MULTIPLIER.recovery).toBeLessThanOrEqual(0.5);
    expect(scaledLoadMin(100, "recovery")).toBe(40);
  });
});

let seq = 0;
function ev(iso: string, payload: Record<string, unknown>, userId = 1): DomainEvent {
  seq += 1;
  return { type: "study.block_completed", userId, at: new Date(iso), payload: { blockId: `b${seq}`, ...payload } };
}

describe("rewardPolicy", () => {
  const t = "2026-12-01T10:00:00+09:00";
  it("ignores sessions under 5 minutes and other events", () => {
    expect(evaluateReward(ev(t, { durationMin: 4 }), [])).toBeNull();
    expect(evaluateReward({ ...ev(t, { durationMin: 30 }), type: "other" }, [])).toBeNull();
  });
  it("progressive curve with start reward at 15 minutes", () => {
    const p = (m: number) => evaluateReward(ev(t, { durationMin: m }), [])!.points;
    expect(p(5)).toBe(5);
    expect(p(14)).toBe(5);
    expect(p(15)).toBe(15);
    expect(p(30)).toBe(23);
    expect(p(60)).toBe(31);
    expect(p(120)).toBe(35);
  });
  it("proof adds 50%", () => {
    expect(evaluateReward(ev(t, { durationMin: 30, proof: true }), [])!.points).toBe(35);
  });
  it("caps 5 blocks per day", () => {
    const hist = Array.from({ length: 5 }, (_, i) => ev(`2026-12-01T0${i + 1}:00:00+09:00`, { durationMin: 20 }));
    expect(evaluateReward(ev(t, { durationMin: 20 }), hist)).toBeNull();
    expect(evaluateReward(ev("2026-12-02T10:00:00+09:00", { durationMin: 20 }), hist)).not.toBeNull();
  });
  it("dedupes the same block", () => {
    const e = ev(t, { durationMin: 20 });
    expect(evaluateReward(e, [e])).toBeNull();
  });
  it("streak multipliers at 3 and 7 cumulative days, never reduced by a missed day", () => {
    const days = (ds: string[]) => ds.map((d) => ev(`${d}T08:00:00+09:00`, { durationMin: 20 }));
    const cur = (d: string) => ev(`${d}T10:00:00+09:00`, { durationMin: 15 });
    expect(evaluateReward(cur("2026-12-01"), [])!.points).toBe(15);
    expect(evaluateReward(cur("2026-12-03"), days(["2026-12-01", "2026-12-02"]))!.points).toBe(18);
    const seven = days(["2026-11-01", "2026-11-02", "2026-11-03", "2026-11-10", "2026-11-11", "2026-11-20"]);
    expect(evaluateReward(cur("2026-12-01"), seven)!.points).toBe(23);
    // long gap after 3 days still keeps 1.2
    const gap = evaluateReward(cur("2026-12-30"), days(["2026-11-01", "2026-11-02"]))!.points;
    expect(gap).toBe(18);
  });
  it("bridge combo +15 once per day", () => {
    const warm = ev("2026-12-01T09:00:00+09:00", { durationMin: 10, warmup: true });
    const fav1 = ev("2026-12-01T10:00:00+09:00", { durationMin: 15, favoriteSubject: true });
    expect(evaluateReward(fav1, [warm])!.points).toBe(15 + 15);
    const fav2 = ev("2026-12-01T11:00:00+09:00", { durationMin: 15, favoriteSubject: true });
    expect(evaluateReward(fav2, [warm, fav1])!.points).toBe(15);
    expect(evaluateReward(fav1, [])!.points).toBe(15);
  });
});

describe("prompts and pack", () => {
  it("states the tutoring rules without claiming rewards", () => {
    const s = buildSystemPromptAddons({ userId: 1, petId: 1, nickname: "Mina", now: new Date() });
    expect(s).toMatch(/hint/i);
    expect(s).toMatch(/explain/i);
    expect(s).toMatch(/2 sentences/);
    expect(s).toMatch(/Never claim that anything was saved/);
  });
  it("exposes the contract", () => {
    expect(pack.id).toBe("domain-study-schedule");
    expect(pack.evaluateReward).toBe(evaluateReward);
    expect(seoulDate(new Date("2026-12-01T16:00:00Z"))).toBe("2026-12-02");
  });
});
