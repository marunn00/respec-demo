import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma, resetDb } from "../helpers/db";
import { setDevClock } from "@/lib/life/clock";
import { computeLevelFromXp } from "@/lib/pets";
import { formatStudyProfile, loadStudyProfile, parseStudyProfile, saveStudyProfile, summarizeStudyProfile, type StudyProfile } from "@/lib/study/profile";
import { completeFocusSession } from "@/lib/study/session";
import { captureText, classifyCapture, getConnectorStatus } from "@/lib/connectors/hub";
import { suggestStartSlots } from "@/lib/deadlines/service";

vi.mock("node:dns/promises", () => ({ lookup: vi.fn(async () => [{ address: "93.184.216.34", family: 4 }]) }));

const kst = (date: string, hhmm: string) => new Date(`${date}T${hhmm}:00+09:00`);
const profile = (over: Partial<StudyProfile> = {}): StudyProfile => ({
  studyType: "steady", preferredSlot: "evening", blockMinutes: 45, examDates: ["2026-12-18"], isVacation: false, ...over,
});

async function setup(nickname = "stu") {
  const u = await prisma.user.create({ data: { nickname, birthYear: 2000 } });
  const pet = await prisma.pet.create({ data: { userId: u.id, track: "goal", category: "study", name: "펫", species: "panda", genomeJson: "{}" } });
  return { u, pet };
}
const mkTask = (petId: number, title = "과제", due = kst("2026-12-10", "23:00")) =>
  prisma.task.create({ data: { petId, title, dueDate: due } });

beforeEach(async () => {
  await resetDb();
  setDevClock(kst("2026-12-08", "08:00"));
});
afterEach(() => {
  setDevClock(null);
  vi.unstubAllGlobals();
});

describe("study profile", () => {
  it("round-trips human-readable Korean text and rejects broken input", () => {
    const text = formatStudyProfile(profile());
    expect(text).toBe("학습성향:꾸준형 | 집중시간:저녁 | 블록:45분 | 시험일:2026-12-18 | 방학:아니오");
    expect(parseStudyProfile(text)).toEqual(profile());
    expect(parseStudyProfile(formatStudyProfile(profile({ examDates: [] })))?.examDates).toEqual([]);
    expect(parseStudyProfile("학습성향:없음 | 집중시간:저녁 | 블록:45분 | 시험일:없음 | 방학:아니오")).toBeNull();
    expect(parseStudyProfile("블록:45분")).toBeNull();
  });

  it("computes exam_crunch within D-7..0, then vacation, else regular", () => {
    const at = kst("2026-12-11", "10:00");
    expect(summarizeStudyProfile(profile(), at)).toEqual({ mode: "exam_crunch", recommendedMinutes: 60 });
    expect(summarizeStudyProfile(profile({ examDates: ["2026-12-18"] }), kst("2026-12-18", "23:00")).mode).toBe("exam_crunch");
    expect(summarizeStudyProfile(profile({ examDates: ["2026-12-18"] }), kst("2026-12-10", "10:00")).mode).toBe("regular");
    expect(summarizeStudyProfile(profile({ examDates: ["2026-12-18"] }), kst("2026-12-19", "10:00")).mode).toBe("regular");
    expect(summarizeStudyProfile(profile({ isVacation: true }), kst("2026-12-01", "10:00"))).toEqual({ mode: "vacation", recommendedMinutes: 45 });
    expect(summarizeStudyProfile(profile({ blockMinutes: 90 }), at).recommendedMinutes).toBe(90);
  });

  it("stores one PetMemory row per pet and rejects invalid profiles", async () => {
    const { pet } = await setup();
    await saveStudyProfile(pet.id, profile());
    await saveStudyProfile(pet.id, profile({ preferredSlot: "night" }));
    expect(await prisma.petMemory.count({ where: { petId: pet.id, key: "study_profile" } })).toBe(1);
    expect((await loadStudyProfile(pet.id))?.preferredSlot).toBe("night");
    await expect(saveStudyProfile(pet.id, { ...profile(), blockMinutes: 30 })).rejects.toMatchObject({ code: "invalid_study_profile" });
  });
});

describe("suggestStartSlots with a study profile", () => {
  it("prefers the saved time slot and falls back to the default behavior without a profile", async () => {
    const { u, pet } = await setup();
    const task = await mkTask(pet.id);
    const plain = await suggestStartSlots(u.id, task.id);
    expect(plain[0]).toBe(kst("2026-12-08", "09:00").toISOString());

    await saveStudyProfile(pet.id, profile({ preferredSlot: "evening", examDates: [] }));
    const evening = await suggestStartSlots(u.id, task.id);
    expect(evening.length).toBeGreaterThan(0);
    expect(evening[0]).toBe(kst("2026-12-08", "17:00").toISOString());
    for (const s of evening) {
      const h = Number(new Date(new Date(s).getTime() + 9 * 3600_000).toISOString().slice(11, 13));
      expect(h >= 17 && h < 21).toBe(true);
    }
  });

  it("skips busy preferred slots and uses the recommended block length", async () => {
    const { u, pet } = await setup();
    const task = await mkTask(pet.id);
    await saveStudyProfile(pet.id, profile({ preferredSlot: "morning", blockMinutes: 90, examDates: [] }));
    await prisma.classBlock.create({ data: { userId: u.id, weekday: 2, startMin: 9 * 60, endMin: 10 * 60, subject: "수업", source: "manual" } });
    const slots = await suggestStartSlots(u.id, task.id);
    expect(slots[0]).toBe(kst("2026-12-08", "10:00").toISOString());
    for (const s of slots) {
      const start = new Date(s).getTime();
      expect(start + 90 * 60_000 <= kst("2026-12-08", "09:00").getTime() || start >= kst("2026-12-08", "10:00").getTime()).toBe(true);
    }
  });
});

describe("focus session rewards", () => {
  it("rewards points, XP and level with a warmup bonus on the first of the day", async () => {
    const { u, pet } = await setup();
    const task = await mkTask(pet.id);
    const at = kst("2026-12-08", "10:00");
    const r = await completeFocusSession(u.id, { taskId: task.id, durationMin: 45 }, at);
    expect(r).toMatchObject({ points: 14, xp: 20, warmup: true, seq: 1, remainingToday: 3 });
    const after = await prisma.pet.findUniqueOrThrow({ where: { id: pet.id } });
    expect(after.xp).toBe(20);
    expect(after.level).toBe(computeLevelFromXp(20));
    expect((await prisma.user.findUniqueOrThrow({ where: { id: u.id } })).points).toBe(14);
    const log = await prisma.pointLog.findFirstOrThrow({ where: { userId: u.id } });
    expect(log.reason).toBe(`focus_session:${task.id}:2026-12-08:1`);

    const second = await completeFocusSession(u.id, { taskId: (await mkTask(pet.id, "b")).id, durationMin: 45 }, at);
    expect(second).toMatchObject({ points: 9, xp: 15, warmup: false, seq: 2 });
  });

  it("dedupes the same task within 10 minutes and caps four per day", async () => {
    const { u, pet } = await setup();
    const task = await mkTask(pet.id);
    const at = kst("2026-12-08", "10:00");
    await completeFocusSession(u.id, { taskId: task.id, durationMin: 30 }, at);
    await expect(completeFocusSession(u.id, { taskId: task.id, durationMin: 30 }, new Date(at.getTime() + 9 * 60_000))).rejects.toMatchObject({ code: "focus_duplicate" });
    await completeFocusSession(u.id, { taskId: task.id, durationMin: 30 }, new Date(at.getTime() + 11 * 60_000));
    for (const t of ["c", "d"]) await completeFocusSession(u.id, { taskId: (await mkTask(pet.id, t)).id, durationMin: 30 }, at);
    await expect(completeFocusSession(u.id, { taskId: (await mkTask(pet.id, "e")).id, durationMin: 30 }, at)).rejects.toMatchObject({ code: "focus_daily_cap" });
    await completeFocusSession(u.id, { taskId: task.id, durationMin: 30 }, kst("2026-12-09", "10:00"));
    expect(await prisma.pointLog.count({ where: { userId: u.id } })).toBe(5);
  });

  it("rejects out-of-range durations and other users' tasks", async () => {
    const { u, pet } = await setup();
    const other = await setup("other");
    const task = await mkTask(pet.id);
    await expect(completeFocusSession(u.id, { taskId: task.id, durationMin: 14 }, kst("2026-12-08", "10:00"))).rejects.toMatchObject({ code: "invalid_duration" });
    await expect(completeFocusSession(u.id, { taskId: task.id, durationMin: 181 }, kst("2026-12-08", "10:00"))).rejects.toMatchObject({ code: "invalid_duration" });
    await expect(completeFocusSession(other.u.id, { taskId: task.id, durationMin: 30 }, kst("2026-12-08", "10:00"))).rejects.toMatchObject({ code: "task_not_found" });
  });
});

describe("smart capture", () => {
  it("classifies feed URLs, timetable lines and everything else", () => {
    expect(classifyCapture("webcal://lms.example.com/feeds/user_1")).toBe("feed_url");
    expect(classifyCapture(" https://lms.example.com/feeds/calendars/user_1.ics?x=1 ")).toBe("feed_url");
    expect(classifyCapture("https://example.com/page")).toBe("deadline_text");
    expect(classifyCapture("월 09:00~10:30 자료구조 (공학관 301)")).toBe("timetable");
    expect(classifyCapture("금요일 오후 5시까지 보고서를 제출해 주세요.")).toBe("deadline_text");
  });

  it("auto-connects a feed URL, returns timetable blocks unsaved, and drafts deadline text", async () => {
    const { u, pet } = await setup();
    vi.stubGlobal("fetch", vi.fn(async () => new Response("BEGIN:VCALENDAR\r\nEND:VCALENDAR", { status: 200 })));
    const feed = await captureText(u.id, "stu", pet.id, "webcal://example.com/cal.ics");
    expect(feed.kind).toBe("feed_url");
    expect(await prisma.calendarFeed.findMany({ where: { userId: u.id } })).toMatchObject([{ url: "https://example.com/cal.ics" }]);

    const tt = await captureText(u.id, "stu", pet.id, "월 09:00~10:30 자료구조 (공학관 301)");
    expect(tt).toMatchObject({ kind: "timetable", blocks: [{ weekday: 1, startMin: 540, endMin: 630, subject: "자료구조", location: "공학관 301" }] });
    expect(await prisma.classBlock.count({ where: { userId: u.id } })).toBe(0);

    const mail = await captureText(u.id, "stu", pet.id, "안녕하세요.\n금요일 오후 5시까지 실습 보고서를 제출해 주세요.");
    expect(mail.kind).toBe("deadline_text");
    expect(mail.kind === "deadline_text" && mail.drafts).toHaveLength(1);
    expect(await prisma.ingestionDraft.count({ where: { userId: u.id } })).toBe(1);
  });
});

describe("connector status", () => {
  it("summarizes live data and probes local tools only on localhost", async () => {
    const { u, pet } = await setup();
    await prisma.calendarFeed.create({ data: { userId: u.id, petId: pet.id, url: "https://e.com/a.ics", lastSyncAt: kst("2026-12-07", "09:00") } });
    await prisma.calendarExport.create({ data: { userId: u.id, token: "t" } });
    await prisma.classBlock.createMany({ data: [
      { userId: u.id, weekday: 1, startMin: 540, endMin: 600, subject: "A", source: "text" },
      { userId: u.id, weekday: 3, startMin: 540, endMin: 600, subject: "A", source: "text" },
    ] });
    const fetchImpl = vi.fn(async (url: string) => ({ ok: url.includes("5600") }));

    const local = await getConnectorStatus(u.id, { host: "localhost", fetchImpl });
    expect(local).toMatchObject({
      runtimeMode: "local",
      lms: { feedCount: 1, lastSyncAt: kst("2026-12-07", "09:00").toISOString() },
      calendar: { active: true },
      timetable: { blockCount: 2, subjectCount: 1 },
      weather: { locationSet: true },
      local: { activityWatch: true, anki: false },
    });
    expect(fetchImpl.mock.calls.map(c => c[0]).sort()).toEqual(["http://127.0.0.1:5600/api/0/info", "http://127.0.0.1:8765"]);

    fetchImpl.mockClear();
    const cloud = await getConnectorStatus(u.id, { host: "app.example.com", fetchImpl });
    expect(cloud).toMatchObject({ runtimeMode: "cloud", local: { activityWatch: null, anki: null } });
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
