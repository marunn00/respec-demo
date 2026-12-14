import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createJsonRequest, prisma, resetDb } from "../helpers/db";
import { POST as enter } from "@/app/api/users/enter/route";
import { POST as adopt } from "@/app/api/pets/route";
import { POST as chat } from "@/app/api/pets/[id]/chat/route";
import { GET, PUT, PATCH } from "@/app/api/pets/[id]/reading/route";
import { POST as record } from "@/app/api/pets/[id]/reading/logs/route";
import { POST as quiz } from "@/app/api/pets/[id]/reading/quiz/route";
import { POST as shelve } from "@/app/api/pets/[id]/reading/shelf/route";
import { GET as diaryImage } from "@/app/api/pets/[id]/reading/photos/[logId]/route";
import { getChatRoomHome } from "@/lib/chat/room-home";
import { kstDateKey, now, shiftKstDate } from "@/lib/life/clock";
import { getWeeklyRecap } from "@/lib/recap";
import { completeTaskWithProof } from "@/lib/tasks";
import { listDeadlines } from "@/lib/deadlines/service";
import * as ai from "@/lib/reading/ai";

const nickname = "reader";
const text = "정원사는 밤마다 떨어진 별을 모아 나무 아래 심었다. 이웃들은 작은 등불을 들고 정원을 찾아왔다.";
const url = "http://localhost/api/pets";
const book = () => ({ title: "별을 모으는 정원", totalPages: 120, targetDate: shiftKstDate(kstDateKey(now()), 5) });
let petId: number;
let userId: number;
const context = () => ({ params: Promise.resolve({ id: String(petId) }) });
const save = (b = book()) => PUT(createJsonRequest(url, { nickname, book: b }, "PUT"), context());
const log = (value: object) => record(createJsonRequest(url, { nickname, log: value }), context());
const manual = (toPage: number) => log({ method: "manual", toPage });
const question = (logId: number, answerIndex: number) => quiz(createJsonRequest(url, { nickname, logId, answerIndex }), context());
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64");
function photo(toPage?: number) {
  const data = new FormData();
  data.set("payload", JSON.stringify({ nickname, log: { method: "photo", toPage } }));
  data.set("photo", new File([png], "page.png", { type: "image/png" }));
  return record(new Request(url, { method: "POST", body: data }), context());
}

beforeEach(async () => {
  vi.stubEnv("LLM_SKIP_OLLAMA", "1");
  vi.stubEnv("LOCAL_LLM_BASE_URL", "");
  await resetDb();
  await enter(createJsonRequest(url, { nickname, birthYear: 2001 }));
  const res = await adopt(createJsonRequest(url, { nickname, name: "책콩", track: "goal", category: "book", species: "rabbit" }));
  expect(res.status).toBe(201);
  petId = (await res.json()).pet.id;
  userId = (await prisma.user.findUniqueOrThrow({ where: { nickname } })).id;
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); });

describe("Anita909's reading rabbit", () => {
  it("opens a read-only room board, then creates just one internal task and respects the owner's reminder", async () => {
    const home = await getChatRoomHome(userId, petId);
    expect(home.tools[0].action?.context?.sheet).toBe("book");
    expect(await prisma.task.count({ where: { petId } })).toBe(0);
    expect((await save({ ...book(), targetDate: "2099-02-31" })).status).toBe(400);
    const { today } = await (await save()).json();
    expect(today.book.plan).toMatchObject({ fromPage: 1, toPage: 20, points: 15 });
    expect(JSON.stringify(await getChatRoomHome(userId, petId))).toContain("1~20쪽");
    await expect(completeTaskWithProof(userId, today.task.id)).rejects.toMatchObject({ code: "reading_log_required" });
    expect(await listDeadlines(userId, 7)).toHaveLength(0);
    const reminder = { on: false, time: "19:40" };
    const changed = await PATCH(createJsonRequest(url, { nickname, reminder }, "PATCH"), context());
    expect((await changed.json()).today.book).toMatchObject({ reminderOn: false, reminderTime: "19:40" });
    expect(await prisma.task.count({ where: { petId } })).toBe(1);
  });

  it("keeps other people's pets and unrelated roles out of the diary", async () => {
    await enter(createJsonRequest(url, { nickname: "guest", birthYear: 2000 }));
    expect((await GET(new Request(url + "?nickname=guest"), context())).status).toBe(404);
    await prisma.pet.update({ where: { id: petId }, data: { category: "study" } });
    expect((await save()).status).toBe(400);
  });

  it("keeps one bookmark, pays the daily task once, counts pages and shelves a finished book only once", async () => {
    const { today } = await (await save()).json();
    const first = (await (await manual(20)).json()).result;
    expect(first.reward).toMatchObject({ points: 15, bonusApplied: false });
    expect((await manual(20)).status).toBe(400);
    const last = (await (await manual(120)).json()).result;
    expect(last.reward).toBeNull();
    expect(last.finished.bonusPoints).toBe(20);
    expect(last.today.pending[0].id).toBe(today.book.id);
    expect((await getWeeklyRecap(userId)).petSummaries[0].line).toContain("120쪽");
    const put = () => shelve(createJsonRequest(url, { nickname, bookId: today.book.id }), context());
    for (let i = 0; i < 2; i++) expect((await (await put()).json()).today.shelf).toHaveLength(1);
    await save();
    expect((await (await manual(10)).json()).result.reward).toBeNull();
  });

  it("ignores a short summary, saves a real quote and detects repeated text without a model", async () => {
    await save();
    const summary = (toPage: number, summary: string) => log({ method: "summary", toPage, summary, quote: "마음에 심은 별은 낮에도 빛난다." });
    expect((await (await summary(15, "좋았어")).json()).result.verdict).toBe("retry");
    const result = (await (await summary(20, text)).json()).result;
    expect(result.verdict).toBe("unchecked");
    expect(result.reward.points).toBe(15);
    expect(await prisma.petMemory.count({ where: { petId, key: { startsWith: "reading_quote_" } } })).toBe(1);
    expect((await summary(21, text.replaceAll(" ", ""))).status).toBe(409);
  });

  it("answers page and quote questions in chat without inventing progress", async () => {
    await save();
    const ask = async (message: string) => (await (await chat(createJsonRequest(url, { nickname, message }), context())).json()).reply;
    expect(await ask("오늘 몇 쪽 읽을까?")).toContain("20쪽");
    await log({ method: "manual", toPage: 18, quote: "마음에 심은 별은 낮에도 빛난다." });
    expect(await ask("어디까지 읽었어?")).toContain("18쪽");
    expect(await ask("내가 좋아한 문장 기억해?")).toContain("마음에 심은 별");
    expect(await prisma.readingLog.count()).toBe(1);
  });

  it("uses vision page numbers, serves the photo only under its owner, and pays once per quiz", async () => {
    await save();
    vi.spyOn(ai, "readPagePhoto").mockResolvedValue({ page: { isBookPage: true, pageNumber: 22, text }, error: null });
    const result = (await (await photo()).json()).result;
    expect(result.log.toPage).toBe(22);
    expect(result.reward).toMatchObject({ points: 23, bonusApplied: true });
    expect(result.log.quiz).not.toHaveProperty("answerIndex");
    expect((await photo(23)).status).toBe(409);
    const logId = result.log.id;
    const params = Promise.resolve({ id: String(petId), logId: String(logId) });
    const image = await diaryImage(new Request(new URL(result.log.photoPath, url)), { params });
    expect(Buffer.from(await image.arrayBuffer())).toEqual(png);
    await enter(createJsonRequest(url, { nickname: "guest", birthYear: 2000 }));
    expect((await diaryImage(new Request(url + "?nickname=guest"), { params })).status).toBe(404);
    const row = await prisma.readingLog.findUniqueOrThrow({ where: { id: logId } });
    const answer = JSON.parse(row.quizJson!).answerIndex;
    const tries = await Promise.all([question(logId, answer), question(logId, answer)]);
    expect(tries.map(r => r.status).sort()).toEqual([200, 409]);
    expect((await tries.find(r => r.ok)!.json()).answer.bonus).toBe(5);
  });

  it("falls back to typing the final page and a quiz sentence if the image cannot be read", async () => {
    await save();
    expect((await photo()).status).toBe(400);
    expect(await prisma.readingLog.count()).toBe(0);
    const result = (await (await photo(120)).json()).result;
    expect(result.reward).toMatchObject({ points: 15, bonusApplied: false });
    expect(result.today.photos).toHaveLength(1);
    const res = await quiz(createJsonRequest(url, { nickname, logId: result.log.id, text }), context());
    expect((await res.json()).log.quiz.choices).toHaveLength(3);
  });

  it("commits a double tap once and leaves an unrelated task with the same title prefix alone", async () => {
    const free = await prisma.task.create({ data: { petId, title: "독서: 모임 준비" } });
    await save();
    await save();
    const attempts = await Promise.all([manual(20), manual(20)]);
    expect(attempts.filter(r => r.status === 201)).toHaveLength(1);
    expect(await prisma.readingLog.count({ where: { petId } })).toBe(1);
    expect((await prisma.task.findUniqueOrThrow({ where: { id: free.id } })).status).toBe("todo");
  });
});
