import { beforeEach, describe, expect, it } from "vitest";
import { createJsonRequest, prisma, resetDb } from "../helpers/db";
import { foldIcsLine, escapeIcsText } from "@/lib/calendarExport/ics";
import * as feedRoute from "@/app/api/calendar/[token]/route";
import * as exportRoute from "@/app/api/calendar/export/route";

const kst = (date: string, hhmm: string) => new Date(`${date}T${hhmm}:00+09:00`);
const get = (token: string) => feedRoute.GET(new Request(`http://x/api/calendar/${token}.ics`), { params: Promise.resolve({ token: `${token}.ics` }) });
const unfold = (s: string) => s.replace(/\r\n /g, "");

describe("ics text helpers", () => {
  it("escapes backslash, semicolon, comma and newline", () => {
    expect(escapeIcsText("a,b;c\\d\ne")).toBe("a\\,b\\;c\\\\d\\ne");
  });
  it("folds at 75 octets without splitting a multibyte character", () => {
    const line = `SUMMARY:${"가".repeat(60)}`;
    const folded = foldIcsLine(line);
    const parts = folded.split("\r\n");
    expect(parts.length).toBeGreaterThan(1);
    for (const p of parts) expect(new TextEncoder().encode(p).length).toBeLessThanOrEqual(75);
    expect(parts.slice(1).every(p => p.startsWith(" "))).toBe(true);
    expect(folded.replace(/\r\n /g, "")).toBe(line);
  });
});

describe("calendar subscription", () => {
  beforeEach(async () => {
    await resetDb();
  });

  async function user(nickname: string) {
    const u = await prisma.user.create({ data: { nickname, birthYear: 2000 } });
    const pet = await prisma.pet.create({ data: { userId: u.id, track: "goal", category: "meal", name: "펫", species: "panda", genomeJson: "{}" } });
    return { u, pet };
  }
  const post = async (nickname: string) => {
    const res = await exportRoute.POST(createJsonRequest("http://x/api/calendar/export", { nickname }));
    return ((await res.json()) as { url: string }).url;
  };
  const tokenOf = (url: string) => /\/api\/calendar\/(.+)\.ics$/.exec(url)![1];

  it("exports own deadlines, start blocks and confirmed meetings only", async () => {
    const { u, pet } = await user("me");
    const other = await user("other");
    await prisma.task.create({ data: { petId: pet.id, title: "종일, 과제; 제출", dueDate: kst("2026-12-10", "23:59") } });
    const timed = await prisma.task.create({ data: { petId: pet.id, title: "시간 마감", dueDate: kst("2026-12-11", "14:00"), startAt: kst("2026-12-09", "10:00") } });
    await prisma.task.create({ data: { petId: pet.id, title: "끝난 일", status: "done", dueDate: kst("2026-12-12", "14:00") } });
    await prisma.task.create({ data: { petId: other.pet.id, title: "남의 비밀", dueDate: kst("2026-12-10", "12:00") } });
    await prisma.meetingPoll.create({
      data: { userId: u.id, title: "팀 회의", token: "t1", durationMin: 60, rangeStart: kst("2026-12-08", "09:00"), rangeEnd: kst("2026-12-11", "09:00"), dayStartHour: 9, dayEndHour: 22, status: "confirmed", confirmedStart: kst("2026-12-09", "15:00") },
    });
    await prisma.classBlock.create({ data: { userId: u.id, weekday: 1, startMin: 540, endMin: 630, subject: "비밀과목", source: "manual" } });

    const url = await post("me");
    const res = await get(tokenOf(url));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/calendar");
    const raw = await res.text();
    const body = unfold(raw);
    expect(raw.endsWith("\r\n")).toBe(true);
    expect(body).toContain("BEGIN:VCALENDAR");
    expect(body).toContain("SUMMARY:마감: 종일\\, 과제\\; 제출");
    expect(body).toContain("DTSTART;VALUE=DATE:20261210");
    expect(body).toContain("DTEND;VALUE=DATE:20261211");
    expect(body).toContain("SUMMARY:마감: 시간 마감");
    expect(body).toContain(`DTSTART:${kst("2026-12-11", "14:00").toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "")}`);
    expect(body).toContain(`UID:start-${timed.id}@respec`);
    expect(body).toContain("SUMMARY:시작: 시간 마감");
    expect(body).toContain("SUMMARY:회의: 팀 회의");
    expect(body).not.toContain("끝난 일");
    expect(body).not.toContain("남의 비밀");
    expect(body).not.toContain("비밀과목");
    const again = unfold(await (await get(tokenOf(url))).text());
    expect(again).toBe(body);
  });

  it("404s for unknown tokens and rotated-out tokens", async () => {
    await user("me");
    expect((await get("nope")).status).toBe(404);
    const first = await post("me");
    const second = await post("me");
    expect(tokenOf(first)).not.toBe(tokenOf(second));
    expect((await get(tokenOf(first))).status).toBe(404);
    expect((await get(tokenOf(second))).status).toBe(200);
    const status = await exportRoute.GET(new Request("http://x/api/calendar/export?nickname=me"));
    expect(((await status.json()) as { url: string }).url).toBe(second);
  });
});
