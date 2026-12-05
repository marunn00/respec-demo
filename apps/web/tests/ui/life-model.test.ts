import { describe, expect, it } from "vitest";
import type { PetActivityDto, PetDiaryEntryDto } from "@/lib/contracts";
import {
  activityForEngine,
  activityLine,
  diaryTime,
  latestDiaryLines,
  needBars,
  sortDiary,
  todayRotation,
  todaysDiary,
} from "@/components/home/lifeModel";
import { buildHomeModel, fallbackLifeState } from "@/components/home/homeModel";
import type { PetSummary } from "@/lib/pets";

const NOW = new Date("2026-12-05T05:00:00.000Z"); // 14:00 KST

const act = (over: Partial<PetActivityDto> = {}): PetActivityDto => ({
  kind: "water_plants",
  label: "텃밭에 물 주는 중",
  spot: "garden_bed",
  startedAt: "2026-12-05T04:55:00.000Z",
  endsAt: "2026-12-05T05:05:30.000Z",
  emote: "leaf",
  thought: "잘 자라라",
  withPetId: null,
  source: "agent",
  ...over,
});

const entry = (id: number, at: string, text = `일기 ${id}`): PetDiaryEntryDto => ({ id, at, kind: "garden", text });

describe("activity", () => {
  it("label with time left, rounded up to minutes", () => {
    expect(activityLine(act(), NOW)).toEqual({ label: "텃밭에 물 주는 중", left: "6분 남음" });
  });
  it("last minute and long activities read naturally", () => {
    expect(activityLine(act({ endsAt: "2026-12-05T05:00:40.000Z" }), NOW)?.left).toBe("곧 끝나요");
    expect(activityLine(act({ endsAt: "2026-12-05T06:30:00.000Z" }), NOW)?.left).toBe("1시간 30분 남음");
  });
  it("ended or missing activity shows nothing", () => {
    expect(activityLine(act({ endsAt: "2026-12-05T04:59:00.000Z" }), NOW)).toBeNull();
    expect(activityLine(null, NOW)).toBeNull();
  });
  it("engine input carries kind/spot/emote/thought/withPetId only while live", () => {
    expect(activityForEngine(act({ withPetId: 7 }), NOW)).toEqual({
      kind: "water_plants",
      spot: "garden_bed",
      emote: "leaf",
      thought: "잘 자라라",
      withPetId: 7,
    });
    expect(activityForEngine(act({ endsAt: "2026-12-05T04:00:00.000Z" }), NOW)).toBeNull();
  });
  it("village pets get the activity from their life state (and none on the fallback)", () => {
    const pet = { id: 1, name: "콩이", species: "panda", formStage: 1, category: "meal", mood: "neutral" } as unknown as PetSummary;
    const withAct = buildHomeModel({
      pets: [pet],
      lifeStates: { 1: { ...fallbackLifeState(pet, NOW), activity: act() } },
      threads: [],
      now: NOW,
    });
    expect(withAct.villagePets[0].activity?.spot).toBe("garden_bed");
    expect(buildHomeModel({ pets: [pet], lifeStates: {}, threads: [], now: NOW }).villagePets[0].activity).toBeNull();
  });
});

describe("needs", () => {
  it("four bars in order 배부름·기운·재미·어울림, clamped, low ones soft", () => {
    const bars = needBars({ hunger: 82, energy: 120, fun: 12, social: -5 })!;
    expect(bars.map((b) => b.label)).toEqual(["배부름", "기운", "재미", "어울림"]);
    expect(bars.map((b) => b.value)).toEqual([82, 100, 12, 0]);
    expect(bars.map((b) => b.soft)).toEqual([false, false, true, true]);
    expect(needBars(undefined)).toBeNull();
  });
});

describe("diary", () => {
  const entries = [
    entry(1, "2026-12-05T00:10:00.000Z"),
    entry(2, "2026-12-05T04:40:00.000Z"),
    entry(3, "2026-12-04T13:00:00.000Z"), // yesterday 22:00 KST
    entry(4, "2026-12-05T03:00:00.000Z", "  "),
  ];
  it("newest first, blank lines dropped", () => {
    expect(sortDiary(entries).map((e) => e.id)).toEqual([2, 1, 3]);
  });
  it("today (KST) only for 오늘 ○○의 하루", () => {
    expect(todaysDiary(entries, NOW).map((e) => e.id)).toEqual([2, 1]);
  });
  it("time in KST", () => {
    expect(diaryTime("2026-12-05T04:40:00.000Z")).toBe("오후 1:40");
    expect(diaryTime("2026-12-05T00:10:00.000Z")).toBe("오전 9:10");
  });
  it("latest two lines across pets", () => {
    const out = latestDiaryLines({ 1: [entry(1, "2026-12-05T01:00:00.000Z")], 2: [entry(2, "2026-12-05T03:00:00.000Z"), entry(3, "2026-12-05T02:00:00.000Z")], 3: null });
    expect(out.map((o) => [o.petId, o.entry.id])).toEqual([
      [2, 2],
      [2, 3],
    ]);
  });
});

describe("today card rotation", () => {
  const lines = [{ petId: 2, entry: entry(9, "2026-12-05T04:00:00.000Z", "콩이가 텃밭에 물을 줬어") }];
  it("rotates diary lines only when nothing is urgent", () => {
    expect(todayRotation({ kind: "next", petId: 1, text: "다음 · 15:00" }, lines)).toEqual([
      { kind: "next", petId: 1, text: "다음 · 15:00" },
      { kind: "diary", petId: 2, text: "콩이가 텃밭에 물을 줬어" },
    ]);
    expect(todayRotation({ kind: "unread", petId: 1, text: "x" }, lines)).toHaveLength(1);
    expect(todayRotation({ kind: "install", petId: 1, text: "x" }, lines)).toHaveLength(1);
  });
});
