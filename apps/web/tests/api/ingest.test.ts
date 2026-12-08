import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { resetDb, createJsonRequest, prisma } from "../helpers/db";
import { setDevClock } from "@/lib/life/clock";
import { POST as enterPost } from "@/app/api/users/enter/route";
import { POST as petsPost } from "@/app/api/pets/route";
import { GET as contactsGet, POST as contactsPost } from "@/app/api/contacts/route";
import { PATCH as contactPatch, DELETE as contactDelete } from "@/app/api/contacts/[id]/route";
import { POST as feedsPost, GET as feedsGet } from "@/app/api/ingest/feeds/route";
import { POST as feedSyncPost } from "@/app/api/ingest/feeds/[id]/sync/route";
import { POST as icsPost } from "@/app/api/ingest/ics/route";
import { POST as kakaoPost } from "@/app/api/ingest/kakao/route";
import { POST as mailPost } from "@/app/api/ingest/mail/route";
import { GET as draftsGet } from "@/app/api/ingest/drafts/route";
import { POST as acceptPost } from "@/app/api/ingest/drafts/[id]/accept/route";
import { POST as dismissPost } from "@/app/api/ingest/drafts/[id]/dismiss/route";

import { lookup } from "node:dns/promises";

vi.mock("node:dns/promises", () => ({ lookup: vi.fn() }));
const lookupMock = vi.mocked(lookup) as unknown as ReturnType<typeof vi.fn>;
const PUBLIC = [{ address: "93.184.216.34", family: 4 }];

const NICK = "ingester";

function ics(due: string, uid = "hw1@lms") {
  return [
    "BEGIN:VCALENDAR",
    "BEGIN:VEVENT",
    `UID:${uid}`,
    "SUMMARY:[자료구조] 과제 1",
    `DTSTART:${due}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
}

function upload(url: string, petId: number, content: string): Request {
  const form = new FormData();
  form.set("nickname", NICK);
  form.set("petId", String(petId));
  form.set("file", new File([content], "x.txt"));
  return new Request(url, { method: "POST", body: form });
}

const idCtx = (id: number) => ({ params: Promise.resolve({ id: String(id) }) });

describe("section A ingestion API", () => {
  let petId = 0;

  beforeEach(async () => {
    await resetDb();
    setDevClock(new Date("2026-09-01T19:12:00+09:00"));
    lookupMock.mockReset();
    lookupMock.mockResolvedValue(PUBLIC);
    await enterPost(createJsonRequest("http://localhost/api/users/enter", { nickname: NICK, birthYear: 1998 }));
    const res = await petsPost(
      createJsonRequest("http://localhost/api/pets", { nickname: NICK, track: "goal", category: "study", name: "루미", species: "fox" })
    );
    petId = (await res.json()).pet.id;
  });

  afterEach(() => {
    setDevClock(null);
    vi.unstubAllGlobals();
  });

  it("contacts CRUD", async () => {
    const created = await contactsPost(createJsonRequest("http://l/api/contacts", { nickname: NICK, name: "김교수", role: "professor", clues: ["자료구조"] }));
    expect(created.status).toBe(201);
    const { contact } = await created.json();
    const patched = await contactPatch(createJsonRequest("http://l/x", { nickname: NICK, role: "ta" }, "PATCH"), idCtx(contact.id));
    expect((await patched.json()).contact).toMatchObject({ role: "ta", clues: ["자료구조"] });
    const bad = await contactsPost(createJsonRequest("http://l/api/contacts", { nickname: NICK, name: "x", role: "boss" }));
    expect(bad.status).toBe(400);
    const list = await contactsGet(new Request(`http://l/api/contacts?nickname=${NICK}`));
    expect((await list.json()).contacts).toHaveLength(1);
    const del = await contactDelete(createJsonRequest("http://l/x", { nickname: NICK }, "DELETE"), idCtx(contact.id));
    expect((await del.json()).ok).toBe(true);
    expect(await prisma.contact.count()).toBe(0);
  });

  it("ics upload creates a task tagged with a course professor, dedupes by UID and reports a moved date", async () => {
    const first = await (await icsPost(upload("http://l/api/ingest/ics", petId, ics("20260910T050000Z")))).json();
    expect(first.sync).toMatchObject({ created: 1, updated: 0, unchanged: 0, contactsCreated: 1 });

    const again = await (await icsPost(upload("http://l/api/ingest/ics", petId, ics("20260910T050000Z")))).json();
    expect(again.sync).toMatchObject({ created: 0, unchanged: 1, contactsCreated: 0 });
    expect(await prisma.task.count()).toBe(1);

    const moved = await (await icsPost(upload("http://l/api/ingest/ics", petId, ics("20260912T050000Z")))).json();
    expect(moved.sync.updated).toBe(1);
    expect(moved.sync.changes).toMatchObject([{ kind: "moved", dueAt: "2026-09-12T05:00:00.000Z" }]);

    const task = await prisma.task.findFirstOrThrow();
    expect(task.dueDate?.toISOString()).toBe("2026-09-12T05:00:00.000Z");
    expect(task.sourceKey).toBe(`ics:${(await prisma.user.findFirstOrThrow()).id}:hw1@lms`);
    const contact = await prisma.contact.findFirstOrThrow();
    expect(contact).toMatchObject({ name: "자료구조", role: "professor" });
    expect(task.contactId).toBe(contact.id);
    const notice = await prisma.chatMessage.findFirstOrThrow({ where: { petId, isProactive: true } });
    expect(notice.content).toContain("바뀌었어요");
  });

  it("feed subscribe syncs once and can be re-synced", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(ics("20260910T050000Z"), { status: 200 })));
    const res = await feedsPost(createJsonRequest("http://l/api/ingest/feeds", { nickname: NICK, petId, url: "webcal://example.com/cal.ics", label: "LMS" }));
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.sync.created).toBe(1);
    expect(body.feed.url).toBe("https://example.com/cal.ics");
    expect(body.feed.lastSyncAt).not.toBeNull();
    const resync = await (await feedSyncPost(createJsonRequest("http://l/x", { nickname: NICK }), idCtx(body.feed.id))).json();
    expect(resync.sync.unchanged).toBe(1);
    const list = await (await feedsGet(new Request(`http://l/api/ingest/feeds?nickname=${NICK}`))).json();
    expect(list.feeds).toHaveLength(1);
  });

  async function subscribe(url: string) {
    const res = await feedsPost(createJsonRequest("http://l/api/ingest/feeds", { nickname: NICK, petId, url }));
    return { res, body: await res.json() };
  }

  it("never fetches a literal private address or a host that resolves to one", async () => {
    const fetchMock = vi.fn(async () => new Response(ics("20260910T050000Z")));
    vi.stubGlobal("fetch", fetchMock);
    const literal = await subscribe("http://127.0.0.1:8080/x.ics");
    expect(literal.body.feed.lastError).toBe("feed_blocked");
    lookupMock.mockResolvedValue([...PUBLIC, { address: "::ffff:10.0.0.5", family: 6 }]);
    const rebinding = await subscribe("https://evil.example.com/x.ics");
    expect(rebinding.body.feed.lastError).toBe("feed_blocked");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("re-validates every redirect hop, caps hops and hides upstream detail", async () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 302, headers: { location: "http://169.254.169.254/latest" } }));
    vi.stubGlobal("fetch", fetchMock);
    const blocked = await subscribe("https://example.com/a.ics");
    expect(blocked.res.status).toBe(201);
    expect(blocked.body.feed.lastError).toBe("feed_blocked");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]).toMatchObject([expect.any(String), { redirect: "manual" }]);

    let n = 0;
    const loop = vi.fn(async () => new Response(null, { status: 301, headers: { location: `https://example.com/${++n}.ics` } }));
    vi.stubGlobal("fetch", loop);
    const looped = await subscribe("https://example.com/b.ics");
    expect(looped.body.feed.lastError).toBe("feed_unavailable");
    expect(loop).toHaveBeenCalledTimes(4);

    vi.stubGlobal("fetch", vi.fn(async () => new Response("nope", { status: 500 })));
    const sync = await feedSyncPost(createJsonRequest("http://l/x", { nickname: NICK }), idCtx(blocked.body.feed.id));
    expect(sync.status).toBe(502);
    expect(await sync.json()).toEqual({ ok: false, error: "feed_sync_failed" });
  });

  it("stops reading a feed body once it passes the byte cap", async () => {
    const chunk = new Uint8Array(500_000).fill(65);
    let sent = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        sent++;
        controller.enqueue(chunk);
        if (sent > 20) controller.close();
      },
    });
    vi.stubGlobal("fetch", vi.fn(async () => new Response(stream)));
    const { body } = await subscribe("https://example.com/big.ics");
    expect(body.feed.lastError).toBe("feed_too_large");
    expect(sent).toBeLessThan(10);

    vi.stubGlobal("fetch", vi.fn(async () => new Response("x", { headers: { "content-length": "9999999" } })));
    const declared = await subscribe("https://example.com/big2.ics");
    expect(declared.body.feed.lastError).toBe("feed_too_large");
  });

  it("recurring instances sync separately and an unchanged re-sync reports no moves", async () => {
    const cal = [
      "BEGIN:VCALENDAR",
      "BEGIN:VEVENT", "UID:rec@lms", "SUMMARY:[자료구조] 퀴즈", "DTSTART:20260910T050000Z", "END:VEVENT",
      "BEGIN:VEVENT", "UID:rec@lms", "RECURRENCE-ID:20260917T050000Z", "SUMMARY:[자료구조] 퀴즈", "DTSTART:20260918T050000Z", "END:VEVENT",
      "END:VCALENDAR",
    ].join("\r\n");
    const first = await (await icsPost(upload("http://l/api/ingest/ics", petId, cal))).json();
    expect(first.sync.created).toBe(2);
    const second = await (await icsPost(upload("http://l/api/ingest/ics", petId, cal))).json();
    expect(second.sync).toMatchObject({ created: 0, updated: 0, unchanged: 2, changes: [] });
    expect(await prisma.chatMessage.count({ where: { isProactive: true } })).toBe(0);
  });

  it("decodes an EUC-KR kakao export and keeps an undated '다음 주까지' draft; past dues make none", async () => {
    const eucKr = Uint8Array.from([
      ...new TextEncoder().encode("2026. 9. 1. "),
      0xbf, 0xc0, 0xc8, 0xc4, // 오후
      ...new TextEncoder().encode(" 7:12, "),
      0xb1, 0xe8, 0xb1, 0xb3, 0xbc, 0xf6, // 김교수
      ...new TextEncoder().encode(" : "),
      0xb4, 0xd9, 0xc0, 0xbd, // 다음
      ...new TextEncoder().encode(" "),
      0xc1, 0xd6, // 주
      0xb1, 0xee, 0xc1, 0xf6, // 까지
    ]);
    const form = new FormData();
    form.set("nickname", NICK);
    form.set("petId", String(petId));
    form.set("file", new File([eucKr], "kakao.txt"));
    const { drafts } = await (await kakaoPost(new Request("http://l/api/ingest/kakao", { method: "POST", body: form }))).json();
    expect(drafts).toHaveLength(1);
    expect(drafts[0]).toMatchObject({ contactName: "김교수", dueAt: null });

    const past = await (await kakaoPost(upload("http://l/api/ingest/kakao", petId, "2026. 8. 1. 오후 7:12, 김교수 : 8월 5일까지 제출"))).json();
    expect(past.drafts).toHaveLength(0);
  });

  it("kakao upload makes pending drafts; accept creates a tagged task, dismiss closes one", async () => {
    const text = [
      "2026. 9. 1. 오후 7:12, 김교수 : 내일까지 보고서를 제출하세요.",
      "2026. 9. 1. 오후 7:13, 조교 : 다음 주 화요일까지 퀴즈 신청하세요",
    ].join("\n");
    const { drafts } = await (await kakaoPost(upload("http://l/api/ingest/kakao", petId, text))).json();
    expect(drafts).toHaveLength(2);
    expect(drafts[0]).toMatchObject({ source: "kakao", contactName: "김교수", status: "pending", dueAt: "2026-09-02T14:59:00.000Z" });

    const again = await (await kakaoPost(upload("http://l/api/ingest/kakao", petId, text))).json();
    expect(again.drafts.map((d: { id: number }) => d.id)).toEqual(drafts.map((d: { id: number }) => d.id));

    const accepted = await (await acceptPost(createJsonRequest("http://l/x", { nickname: NICK }), idCtx(drafts[0].id))).json();
    expect(accepted.draft.status).toBe("accepted");
    expect(accepted.task.dueDate).toBe("2026-09-02T14:59:00.000Z");
    const task = await prisma.task.findUniqueOrThrow({ where: { id: accepted.task.id } });
    const person = await prisma.contact.findUniqueOrThrow({ where: { id: task.contactId! } });
    expect(person.name).toBe("김교수");

    const twice = await acceptPost(createJsonRequest("http://l/x", { nickname: NICK }), idCtx(drafts[0].id));
    expect(twice.status).toBe(409);

    const dismissed = await (await dismissPost(createJsonRequest("http://l/x", { nickname: NICK }), idCtx(drafts[1].id))).json();
    expect(dismissed.draft.status).toBe("dismissed");
    const pending = await (await draftsGet(new Request(`http://l/api/ingest/drafts?nickname=${NICK}&status=pending`))).json();
    expect(pending.drafts).toHaveLength(0);
    expect(await prisma.task.count()).toBe(1);
  });

  it("two users importing the same .ics and kakao file each get their own tasks and drafts, deduped per user", async () => {
    await enterPost(createJsonRequest("http://localhost/api/users/enter", { nickname: "mate", birthYear: 1999 }));
    const mateRes = await petsPost(
      createJsonRequest("http://localhost/api/pets", { nickname: "mate", track: "goal", category: "study", name: "별", species: "fox" })
    );
    const matePet = (await mateRes.json()).pet.id;
    const asMate = (url: string, content: string) => {
      const form = new FormData();
      form.set("nickname", "mate");
      form.set("petId", String(matePet));
      form.set("file", new File([content], "x.txt"));
      return new Request(url, { method: "POST", body: form });
    };
    const cal = ics("20260910T050000Z");
    const chat = "2026. 9. 1. 오후 7:12, 김교수 : 내일까지 보고서를 제출하세요.";

    const a = await (await icsPost(upload("http://l/api/ingest/ics", petId, cal))).json();
    const b = await (await icsPost(asMate("http://l/api/ingest/ics", cal))).json();
    expect(a.sync.created).toBe(1);
    expect(b.sync.created).toBe(1);
    const aDrafts = (await (await kakaoPost(upload("http://l/api/ingest/kakao", petId, chat))).json()).drafts;
    const bDrafts = (await (await kakaoPost(asMate("http://l/api/ingest/kakao", chat))).json()).drafts;
    expect(aDrafts).toHaveLength(1);
    expect(bDrafts).toHaveLength(1);
    expect(bDrafts[0].id).not.toBe(aDrafts[0].id);

    const a2 = await (await icsPost(upload("http://l/api/ingest/ics", petId, cal))).json();
    const b2 = await (await icsPost(asMate("http://l/api/ingest/ics", cal))).json();
    expect([a2.sync.unchanged, b2.sync.unchanged]).toEqual([1, 1]);
    const bAgain = (await (await kakaoPost(asMate("http://l/api/ingest/kakao", chat))).json()).drafts;
    expect(bAgain.map((d: { id: number }) => d.id)).toEqual([bDrafts[0].id]);
    expect(await prisma.task.count()).toBe(2);
    expect(await prisma.ingestionDraft.count()).toBe(2);
  });

  it("mail paste yields a draft with the sender as contact", async () => {
    const res = await mailPost(
      createJsonRequest("http://l/api/ingest/mail", { nickname: NICK, petId, from: "박조교 <ta@u.ac.kr>", text: "안녕하세요.\n금요일 오후 5시까지 실습 보고서를 제출해 주세요." })
    );
    const { drafts } = await res.json();
    expect(drafts).toHaveLength(1);
    expect(drafts[0]).toMatchObject({ source: "mail", contactName: "박조교", dueAt: "2026-09-04T08:00:00.000Z" });
  });
});
