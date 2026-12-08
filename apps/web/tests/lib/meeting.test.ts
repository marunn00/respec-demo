import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { prisma, resetDb, createJsonRequest } from "../helpers/db";
import { setDevClock } from "@/lib/life/clock";
import { gridSlots, pickCandidates, pollRange } from "@/lib/meeting/slots";
import { confirmPoll, createPoll, getPollWithCandidates, requireOwnedPoll } from "@/lib/meeting/service";
import { suggestStartSlots } from "@/lib/deadlines/service";
import { buildMailDraft } from "@/lib/deadlines/mail";
import * as meetRoute from "@/app/api/meet/[token]/route";

const kst = (date: string, hhmm: string) => new Date(`${date}T${hhmm}:00+09:00`);
const iso = (date: string, hhmm: string) => kst(date, hhmm).toISOString();

describe("gridSlots / pollRange", () => {
  it("lists 30-min starts of 60-min meetings inside 9–22h for the next 3 days", () => {
    const { rangeStart, rangeEnd } = pollRange(kst("2026-12-08", "20:15"), 3);
    expect(rangeStart.toISOString()).toBe(iso("2026-12-08", "20:30"));
    const slots = gridSlots({ rangeStart, rangeEnd, durationMin: 60 });
    // day 1: 20:30, 21:00 · days 2–3: 09:00..21:00 = 25 each · day 4: 09:00..19:30 = 22 (must end by 20:30)
    expect(slots).toHaveLength(2 + 25 + 25 + 22);
    expect(slots[0].toISOString()).toBe(iso("2026-12-08", "20:30"));
    expect(slots[1].toISOString()).toBe(iso("2026-12-08", "21:00"));
    expect(slots[2].toISOString()).toBe(iso("2026-12-09", "09:00"));
    expect(slots[slots.length - 1].toISOString()).toBe(iso("2026-12-11", "19:30"));
  });
});

describe("pickCandidates", () => {
  const base = Date.parse("2026-12-08T00:00:00.000Z");
  const s = (k: number) => new Date(base + k * 30 * 60_000).toISOString();
  const slots = [1, 2, 3, 4, 5].map(s);
  const set = (...ks: number[]) => new Set(ks.map(s));

  it("puts all-free first, then most-free by earlier start, top 3", () => {
    // A free 1-4, B free 2,3,5, C free 3,4,5 → counts: 1:1, 2:2, 3:3, 4:2, 5:2
    const out = pickCandidates(slots, [
      { name: "A", freeSlots: set(1, 2, 3, 4) },
      { name: "B", freeSlots: set(2, 3, 5) },
      { name: "C", freeSlots: set(3, 4, 5) },
    ]);
    expect(out.map(c => c.start)).toEqual([s(3), s(2), s(4)]);
    expect(out[0]).toMatchObject({ free: ["A", "B", "C"], busy: [] });
    expect(out[1]).toMatchObject({ free: ["A", "B"], busy: ["C"] });
  });

  it("returns most-free slots when nobody is free together and skips slots nobody can attend", () => {
    const out = pickCandidates(slots, [
      { name: "A", freeSlots: set(1, 2) },
      { name: "B", freeSlots: set(2) },
    ]);
    expect(out.map(c => c.start)).toEqual([s(2), s(1)]);
    expect(pickCandidates(slots, [{ name: "A", freeSlots: set() }])).toEqual([]);
    expect(pickCandidates(slots, [])).toEqual([]);
  });
});

describe("meeting polls", () => {
  beforeEach(async () => {
    await resetDb();
  });
  afterEach(() => setDevClock(null));

  async function world() {
    const a = await prisma.user.create({ data: { nickname: "owner", birthYear: 2000 } });
    const b = await prisma.user.create({ data: { nickname: "mate", birthYear: 2000 } });
    const petA = await prisma.pet.create({ data: { userId: a.id, track: "goal", category: "meal", name: "가", species: "panda", genomeJson: "{}" } });
    const petB = await prisma.pet.create({ data: { userId: b.id, track: "goal", category: "meal", name: "나", species: "panda", genomeJson: "{}" } });
    await prisma.task.create({ data: { petId: petA.id, title: "비밀과제A", dueDate: kst("2026-12-12", "23:00"), startAt: kst("2026-12-08", "10:00") } });
    await prisma.task.create({ data: { petId: petB.id, title: "비밀과제B", dueDate: kst("2026-12-12", "23:00"), startAt: kst("2026-12-08", "09:30") } });
    await prisma.contact.create({ data: { userId: a.id, name: "민준", role: "teammate", linkedUserId: b.id } });
    return { a, b };
  }

  it("computes candidates from startAt blocks and never leaks task titles", async () => {
    const { a } = await world();
    setDevClock(kst("2026-12-08", "09:00"));
    const dto = await createPoll(a, { title: "팀 회의", participants: ["민준", "외부친구"] }, "http://x");
    expect([...dto.responders].sort()).toEqual(["owner", "민준"]);

    const poll = await requireOwnedPoll(a.id, dto.id);
    const res = await getPollWithCandidates(poll, "http://x");
    // owner busy 10:00–11:00, 민준 busy 09:30–10:30 → first slot where both are free is 11:00
    expect(res.candidates.map(c => c.start)).toEqual([iso("2026-12-08", "11:00"), iso("2026-12-08", "11:30"), iso("2026-12-08", "12:00")]);
    expect(res.candidates[0]).toMatchObject({ busy: [] });
    expect(res.candidates[0].free.sort()).toEqual(["owner", "민준"]);

    const post = await meetRoute.POST(createJsonRequest("http://x", { name: "외부친구", freeSlots: [iso("2026-12-08", "13:00")] }), { params: Promise.resolve({ token: dto.token }) });
    expect(post.status).toBe(200);
    const publicBody = await (await meetRoute.GET(new Request("http://x"), { params: Promise.resolve({ token: dto.token }) })).json();
    const after = await getPollWithCandidates(poll, "http://x");

    const everything = JSON.stringify([dto, res, publicBody, after]);
    expect(everything).not.toContain("비밀과제");
    expect(publicBody.responders).toEqual(["외부친구"]);
    expect(publicBody.appUsers).toBe(2);
    expect(JSON.stringify(publicBody)).not.toContain("owner");
    expect(Object.keys(publicBody).filter(k => k !== "ok").sort()).toEqual(["appUsers", "durationMin", "responders", "slots", "status", "title"]);
    // 외부친구 is only free at 13:00, which everyone else can attend → it leads
    expect(after.candidates[0].start).toBe(iso("2026-12-08", "13:00"));
    expect(after.candidates[0].busy).toEqual([]);
  });

  it("rejects a public answer that takes over an app user's name, and an unknown token", async () => {
    const { a } = await world();
    setDevClock(kst("2026-12-08", "09:00"));
    const dto = await createPoll(a, { title: "회의", participants: ["민준"] }, "http://x");
    const taken = await meetRoute.POST(createJsonRequest("http://x", { name: "민준", freeSlots: [] }), { params: Promise.resolve({ token: dto.token }) });
    expect(taken.status).toBe(403);
    const missing = await meetRoute.GET(new Request("http://x"), { params: Promise.resolve({ token: "nope" }) });
    expect(missing.status).toBe(404);
  });

  it("confirms only a grid slot and returns a calendar", async () => {
    const { a } = await world();
    setDevClock(kst("2026-12-08", "09:00"));
    const dto = await createPoll(a, { title: "회의", participants: [] }, "http://x");
    const poll = await requireOwnedPoll(a.id, dto.id);
    await expect(confirmPoll(poll, iso("2026-12-08", "11:10"), "http://x")).rejects.toMatchObject({ code: "invalid_start" });
    const done = await confirmPoll(poll, iso("2026-12-08", "11:00"), "http://x");
    expect(done.poll.status).toBe("confirmed");
    expect(done.ics).toContain("DTSTART:20261208T020000Z");
    expect(done.ics).toContain("SUMMARY:회의");
  });

  it("protects a link responder's answer with the secret issued on first submit", async () => {
    const { a } = await world();
    setDevClock(kst("2026-12-08", "09:00"));
    const dto = await createPoll(a, { title: "회의", participants: [] }, "http://x");
    const call = (body: object) => meetRoute.POST(createJsonRequest("http://x", body), { params: Promise.resolve({ token: dto.token }) });
    const first = await (await call({ name: "손님", freeSlots: [iso("2026-12-08", "13:00")] })).json();
    expect(typeof first.editSecret).toBe("string");
    const noSecret = await call({ name: "손님", freeSlots: [] });
    expect(noSecret.status).toBe(403);
    expect((await noSecret.json()).error).toBe("responder_locked");
    expect((await call({ name: "손님", freeSlots: [], editSecret: "wrong" })).status).toBe(403);
    const edit = await call({ name: "손님", freeSlots: [], editSecret: first.editSecret });
    expect(edit.status).toBe(200);
    expect((await edit.json()).editSecret).toBe(first.editSecret);
    expect((await call({ name: "owner", freeSlots: [] })).status).toBe(403);
  });

  it("caps responders per poll", async () => {
    const { a } = await world();
    setDevClock(kst("2026-12-08", "09:00"));
    const dto = await createPoll(a, { title: "회의", participants: [] }, "http://x");
    const call = (name: string) => meetRoute.POST(createJsonRequest("http://x", { name, freeSlots: [] }), { params: Promise.resolve({ token: dto.token }) });
    for (let i = 0; i < 29; i++) expect((await call(`p${i}`)).status).toBe(200); // owner row + 29 = 30
    const full = await call("one-too-many");
    expect(full.status).toBe(409);
    expect((await full.json()).error).toBe("poll_full");
  });

  it("refuses to confirm past slots, slots nobody can attend, and a second confirm", async () => {
    const { a } = await world();
    setDevClock(kst("2026-12-08", "09:00"));
    const dto = await createPoll(a, { title: "회의", participants: [] }, "http://x");
    const poll = await requireOwnedPoll(a.id, dto.id);
    await expect(confirmPoll(poll, iso("2026-12-08", "09:00"), "http://x")).rejects.toMatchObject({ code: "invalid_start" });
    await expect(confirmPoll(poll, iso("2026-12-08", "10:00"), "http://x")).rejects.toMatchObject({ code: "nobody_free" });
    await confirmPoll(poll, iso("2026-12-08", "11:00"), "http://x");
    await expect(confirmPoll(poll, iso("2026-12-08", "12:00"), "http://x")).rejects.toMatchObject({ code: "already_confirmed" });
    expect((await prisma.meetingPoll.findUniqueOrThrow({ where: { id: dto.id } })).confirmedStart!.toISOString()).toBe(iso("2026-12-08", "11:00"));
  });

  it("suggests three spread free start slots that avoid other busy blocks", async () => {
    const { a } = await world();
    const task = await prisma.task.create({ data: { petId: (await prisma.pet.findFirstOrThrow({ where: { userId: a.id } })).id, title: "새 과제", dueDate: kst("2026-12-12", "23:00") } });
    // window 09:30 day 1 → 3 days ahead; own 10:00 block (비밀과제A) removes the 09:30, 10:00 and 10:30 starts; 71 free starts
    const slots = await suggestStartSlots(a.id, task.id, kst("2026-12-08", "09:00"));
    expect(slots).toEqual([iso("2026-12-08", "11:00"), iso("2026-12-09", "10:00"), iso("2026-12-10", "09:30")]);
  });
});

describe("mail draft", () => {
  beforeEach(async () => {
    await resetDb();
  });

  it("builds a mailto draft with the address from the contact clues", async () => {
    const user = await prisma.user.create({ data: { nickname: "stu", birthYear: 2000 } });
    const pet = await prisma.pet.create({ data: { userId: user.id, track: "goal", category: "meal", name: "가", species: "panda", genomeJson: "{}" } });
    const task = await prisma.task.create({ data: { petId: pet.id, title: "중간 과제", dueDate: kst("2026-12-10", "23:59") } });
    const c = await prisma.contact.create({ data: { userId: user.id, name: "김", role: "professor", cluesJson: JSON.stringify(["알고리즘", "prof.kim@univ.ac.kr"]) } });
    const draft = await buildMailDraft(user.id, "stu", c.id, { taskId: task.id, purpose: "extension" });
    expect(draft.mailto.startsWith("mailto:prof.kim@univ.ac.kr?subject=")).toBe(true);
    expect(draft.subject).toContain("중간 과제");
    expect(draft.body).toContain("김 교수님께");
    expect(draft.body).toContain("12월 10일 23:59");
    const evil = await prisma.contact.create({ data: { userId: user.id, name: "박", role: "ta", cluesJson: JSON.stringify(["x@y.kr?bcc=evil@z.com&subject=hi"]) } });
    const safe = await buildMailDraft(user.id, "stu", evil.id, { purpose: "question" });
    expect(safe.mailto.startsWith("mailto:x@y.kr?subject=")).toBe(true);
    expect(safe.mailto.split("?")).toHaveLength(2);
    expect(safe.mailto).not.toContain("bcc=");
    await expect(buildMailDraft(user.id, "stu", c.id, { purpose: "nonsense" })).rejects.toMatchObject({ code: "invalid_purpose" });
  });
});
