import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma, resetDb } from "../helpers/db";
import { setDevClock } from "@/lib/life/clock";
import { parseTimetableIcs, parseTimetableText } from "@/lib/timetable/parse";
import { parseTimetableUpload } from "@/lib/timetable/file";
import { addClassBlock, deleteClassBlock, listClassBlocks, replaceClassBlocks } from "@/lib/timetable/service";
import { createPoll, getPollWithCandidates } from "@/lib/meeting/service";
import { suggestStartSlots } from "@/lib/deadlines/service";
import { buildDialogueSystemPrompt } from "@/lib/llm/agent";

const kst = (date: string, hhmm: string) => new Date(`${date}T${hhmm}:00+09:00`);

describe("parseTimetableText", () => {
  it("parses multi-day lines with ~ and - separators and a location", () => {
    const { blocks, rejected } = parseTimetableText("월 09:00~10:30 자료구조 (공학관 301)\n월수 13:00-14:15 운영체제\n");
    expect(rejected).toEqual([]);
    expect(blocks).toEqual([
      { weekday: 1, startMin: 540, endMin: 630, subject: "자료구조", location: "공학관 301" },
      { weekday: 1, startMin: 780, endMin: 855, subject: "운영체제", location: null },
      { weekday: 3, startMin: 780, endMin: 855, subject: "운영체제", location: null },
    ]);
  });

  it("reads CSV rows", () => {
    expect(parseTimetableText("금,10:00~11:00,알고리즘,정보관 2").blocks).toEqual([
      { weekday: 5, startMin: 600, endMin: 660, subject: "알고리즘", location: "정보관 2" },
    ]);
  });

  it("rejects overnight, reversed, impossible-time and garbage lines", () => {
    const { blocks, rejected } = parseTimetableText("월 22:00~01:00 야간\n화 10:00~09:00 거꾸로\n수 25:00~26:00 이상\n목 09:70~10:00 분오류\n그냥 메모");
    expect(blocks).toEqual([]);
    expect(rejected).toHaveLength(5);
  });
});

describe("parseTimetableIcs", () => {
  const ics = (rrule: string, extra = "") =>
    ["BEGIN:VCALENDAR", "BEGIN:VEVENT", "UID:a", "SUMMARY:자료구조", "LOCATION:공학관 301", "DTSTART;TZID=Asia/Seoul:20261207T090000", "DTEND;TZID=Asia/Seoul:20261207T103000", rrule, extra, "END:VEVENT", "END:VCALENDAR"].filter(Boolean).join("\r\n");

  it("expands weekly BYDAY events into blocks", () => {
    const { blocks } = parseTimetableIcs(ics("RRULE:FREQ=WEEKLY;BYDAY=MO,WE"));
    expect(blocks).toEqual([
      { weekday: 1, startMin: 540, endMin: 630, subject: "자료구조", location: "공학관 301" },
      { weekday: 3, startMin: 540, endMin: 630, subject: "자료구조", location: "공학관 301" },
    ]);
  });

  it("rejects one-off, all-day and overnight events", () => {
    expect(parseTimetableIcs(ics("")).rejected).toEqual(["자료구조"]);
    const overnight = ics("RRULE:FREQ=WEEKLY").replace("T103000", "T103000").replace("20261207T103000", "20261208T013000");
    expect(parseTimetableIcs(overnight)).toMatchObject({ blocks: [], rejected: ["자료구조"] });
    const allDay = "BEGIN:VEVENT\r\nSUMMARY:휴강\r\nDTSTART;VALUE=DATE:20261207\r\nDTEND;VALUE=DATE:20261208\r\nRRULE:FREQ=WEEKLY\r\nEND:VEVENT";
    expect(parseTimetableIcs(allDay).blocks).toEqual([]);
  });
});

describe("parseTimetableUpload images", () => {
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("asks for manual entry when no vision model is configured", async () => {
    vi.stubEnv("OLLAMA_URL", "");
    const r = await parseTimetableUpload(png, "t.png");
    expect(r).toMatchObject({ source: "image", blocks: [], needsManualEntry: true });
  });

  it("parses the vision model's text lines", async () => {
    vi.stubEnv("OLLAMA_URL", "http://vision.local");
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ message: { content: "화 09:00~10:30 선형대수 (본관 1)" } }))));
    const r = await parseTimetableUpload(png, "t.png");
    expect(r.needsManualEntry).toBe(false);
    expect(r.blocks).toEqual([{ weekday: 2, startMin: 540, endMin: 630, subject: "선형대수", location: "본관 1" }]);
  });
});

describe("class blocks in the database", () => {
  beforeEach(async () => {
    await resetDb();
  });
  afterEach(() => setDevClock(null));

  async function user(nickname: string) {
    const u = await prisma.user.create({ data: { nickname, birthYear: 2000 } });
    const pet = await prisma.pet.create({ data: { userId: u.id, track: "goal", category: "meal", name: "펫", species: "panda", genomeJson: "{}" } });
    return { u, pet };
  }

  it("replaces blocks, rejects bad input, and creates professor contacts once per subject", async () => {
    const { u } = await user("stu");
    await prisma.contact.create({ data: { userId: u.id, name: "김교수", role: "professor", cluesJson: JSON.stringify(["운영체제"]) } });
    const blocks = [
      { weekday: 1, startMin: 540, endMin: 630, subject: "자료구조", location: "공학관 301" },
      { weekday: 3, startMin: 540, endMin: 630, subject: "자료구조" },
      { weekday: 2, startMin: 780, endMin: 855, subject: "운영체제" },
    ];
    await replaceClassBlocks(u.id, blocks, "text");
    await replaceClassBlocks(u.id, blocks, "text");
    expect(await listClassBlocks(u.id)).toHaveLength(3);
    const contacts = await prisma.contact.findMany({ where: { userId: u.id } });
    expect(contacts).toHaveLength(2);
    const created = contacts.find(c => c.name !== "김교수")!;
    expect(created.role).toBe("professor");
    expect(JSON.parse(created.cluesJson)).toEqual(["자료구조"]);

    await expect(replaceClassBlocks(u.id, [{ weekday: 1, startMin: 600, endMin: 500, subject: "x" }], "text")).rejects.toMatchObject({ code: "invalid_class_block" });
    expect(await listClassBlocks(u.id)).toHaveLength(3);

    const added = await addClassBlock(u.id, { weekday: 4, startMin: 600, endMin: 660, subject: "영어" });
    await deleteClassBlock(u.id, added.id);
    await expect(deleteClassBlock(u.id, added.id)).rejects.toMatchObject({ code: "class_block_not_found" });
  });

  it("blocks meeting candidates during class and never leaks the subject", async () => {
    setDevClock(kst("2026-12-08", "08:00")); // Tuesday
    const { u } = await user("owner");
    await addClassBlock(u.id, { weekday: 2, startMin: 9 * 60, endMin: 12 * 60, subject: "비밀과목" });
    const poll = await createPoll(u, { title: "회의", participants: [] }, "http://x");
    const { candidates } = await getPollWithCandidates((await prisma.meetingPoll.findUniqueOrThrow({ where: { id: poll.id } })), "http://x");
    expect(candidates[0].start).toBe(kst("2026-12-08", "12:00").toISOString());
    expect(JSON.stringify(candidates)).not.toContain("비밀과목");
  });

  it("keeps start-slot suggestions out of class time", async () => {
    setDevClock(kst("2026-12-08", "08:00"));
    const { u, pet } = await user("stu2");
    await addClassBlock(u.id, { weekday: 2, startMin: 9 * 60, endMin: 12 * 60, subject: "수업" });
    const task = await prisma.task.create({ data: { petId: pet.id, title: "과제", dueDate: kst("2026-12-10", "23:00") } });
    const slots = await suggestStartSlots(u.id, task.id);
    expect(slots.length).toBeGreaterThan(0);
    for (const s of slots) {
      const start = new Date(s).getTime();
      const classStart = kst("2026-12-08", "09:00").getTime();
      const classEnd = kst("2026-12-08", "12:00").getTime();
      expect(start + 3600_000 <= classStart || start >= classEnd).toBe(true);
    }
    expect(slots[0]).toBe(kst("2026-12-08", "12:00").toISOString());
  });
});

describe("chat context due dates", () => {
  it("shows each task's due date in KST", () => {
    const prompt = buildDialogueSystemPrompt({
      pet: { name: "펫", species: "panda", track: "goal", category: "meal", formStage: 1, archetype: "a", mood: "ok", level: 1, streak: 0 },
      memories: [],
      todoTasks: [
        { title: "리포트", difficulty: 2, phase: 1, dueDate: new Date("2026-12-10T14:59:00.000Z") },
        { title: "정리", difficulty: 1, phase: 1, dueDate: null },
      ],
      activePlanTitle: null,
      latestReadingSummary: null,
    });
    expect(prompt).toContain("리포트 (마감 12/10(목) 23:59)");
    expect(prompt).toContain("정리\n");
  });
});
