import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma, resetDb } from "../helpers/db";
import { buildDeadlineSuggestions } from "@/lib/chat/deadlineSuggestions";
import { buildDialogueSystemPrompt } from "@/lib/llm/agent";
import { POST } from "@/app/api/pets/[id]/chat/photo/route";

const kst = (date: string, hhmm: string) => new Date(`${date}T${hhmm}:00+09:00`);
const AT = kst("2026-12-08", "12:00");
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32)]);

async function setup(category = "goal") {
  const user = await prisma.user.create({ data: { nickname: `ca${Math.random().toString(36).slice(2, 8)}`, birthYear: 2000 } });
  const pet = await prisma.pet.create({ data: { userId: user.id, track: category === "meal" ? "life" : "goal", category, name: "콩이", species: "panda", genomeJson: "{}" } });
  return { user, pet };
}

const labels = (chips: { label: string }[]) => chips.map((c) => c.label);

function photoRequest(petId: number, fields: Record<string, string | File>) {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.append(k, v);
  return POST(new Request("http://x/api", { method: "POST", body: form }), { params: Promise.resolve({ id: String(petId) }) });
}

beforeEach(async () => {
  await resetDb();
  delete process.env.OLLAMA_URL;
});
afterEach(() => vi.restoreAllMocks());

describe("dynamic deadline suggestions", () => {
  it("puts the urgent-deadline chip first", async () => {
    const { user, pet } = await setup();
    await prisma.task.create({ data: { petId: pet.id, title: "과제", dueDate: kst("2026-12-08", "23:00") } });
    const chips = await buildDeadlineSuggestions({ userId: user.id, petId: pet.id, category: "goal", at: AT });
    expect(labels(chips)[0]).toBe("가장 급한 마감 순서 잡자");
    expect(labels(chips)).toContain("빈 시간에 언제 시작할지 추천해 줘");
    expect(chips.length).toBeLessThanOrEqual(4);
  });

  it("suggests scheduling only for open deadlines without startAt", async () => {
    const { user, pet } = await setup();
    await prisma.task.create({ data: { petId: pet.id, title: "과제", dueDate: kst("2026-12-12", "23:00"), startAt: kst("2026-12-10", "10:00") } });
    expect(labels(await buildDeadlineSuggestions({ userId: user.id, petId: pet.id, category: "goal", at: AT }))).not.toContain("빈 시간에 언제 시작할지 추천해 줘");
    await prisma.task.create({ data: { petId: pet.id, title: "발표", dueDate: kst("2026-12-13", "23:00") } });
    const chips = labels(await buildDeadlineSuggestions({ userId: user.id, petId: pet.id, category: "goal", at: AT }));
    expect(chips).toContain("빈 시간에 언제 시작할지 추천해 줘");
    expect(chips).toContain("이번 주 뭐 해야 돼?");
  });

  it("adds keyword follow-ups and falls back to context chips", async () => {
    const { user, pet } = await setup();
    const chips = labels(await buildDeadlineSuggestions({ userId: user.id, petId: pet.id, category: "goal", lastUserMessage: "내일 시험인데 너무 피곤해", at: AT }));
    expect(chips).toContain("시험 공부 계획 짜 줘");
    expect(chips).toContain("10분만 쉬고 다시 시작할까?");
    expect(chips).toContain("할 일 같이 볼까?");
  });

  it("keeps weather and meal chips unless a deadline is urgent", async () => {
    const weather = await setup("weather");
    expect(labels(await buildDeadlineSuggestions({ userId: weather.user.id, petId: weather.pet.id, category: "weather", lastUserMessage: "시험", at: AT }))).toEqual(["내일은?", "뭐 입을까?", "미세먼지는?"]);
    const meal = await setup("meal");
    expect(labels(await buildDeadlineSuggestions({ userId: meal.user.id, petId: meal.pet.id, category: "meal", at: AT }))).toEqual(["오늘 뭐 먹을까?", "오늘 기록 보기"]);
    await prisma.task.create({ data: { petId: weather.pet.id, title: "과제", dueDate: kst("2026-12-08", "20:00") } });
    const urgent = labels(await buildDeadlineSuggestions({ userId: weather.user.id, petId: weather.pet.id, category: "weather", at: AT }));
    expect(urgent[0]).toBe("가장 급한 마감 순서 잡자");
    expect(urgent).toContain("내일은?");
  });
});

describe("study profile in the dialogue prompt", () => {
  const base = {
    pet: { name: "콩이", species: "panda", track: "goal", category: "goal", formStage: 1, archetype: "다정", mood: "good", level: 1, streak: 0 },
    memories: [{ key: "study_profile", content: "중복되면 안 됨" }],
    todoTasks: [{ title: "알고리즘 과제", difficulty: 1, phase: 1, dueDate: kst("2026-12-10", "23:59") }],
    activePlanTitle: null,
    latestReadingSummary: null,
  };

  it("includes the study profile next to KST due dates", () => {
    const profile = "학습성향:아침형 | 집중시간:09:00-11:00 | 블록:50분 | 시험일:12/20 | 방학:12/24~";
    const prompt = buildDialogueSystemPrompt({ ...base, studyProfile: profile });
    expect(prompt).toContain(profile);
    expect(prompt).toContain("마감 12/10(목) 23:59");
    expect(prompt).not.toContain("중복되면 안 됨");
  });

  it("omits the study section without a profile", () => {
    expect(buildDialogueSystemPrompt(base)).not.toContain("공부 리듬");
  });
});

describe("chat photo endpoint", () => {
  it("rejects a non-image file", async () => {
    const { user, pet } = await setup();
    const res = await photoRequest(pet.id, { nickname: user.nickname, file: new File([Buffer.from("not an image")], "a.png", { type: "image/png" }) });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("invalid_image_type");
  });

  it("creates pending drafts from a deadline caption without a vision model", async () => {
    const { user, pet } = await setup();
    const res = await photoRequest(pet.id, { nickname: user.nickname, file: new File([PNG], "a.png", { type: "image/png" }), caption: "알고리즘 과제 12월 20일까지 제출" });
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.visionUsed).toBe(false);
    expect(body.draftsCreated).toBeGreaterThan(0);
    expect(body.reply).toContain("/connect");
    expect(await prisma.ingestionDraft.count({ where: { userId: user.id, status: "pending" } })).toBe(body.draftsCreated);
    expect(Array.isArray(body.suggestions)).toBe(true);
  });

  it("asks for a one-line note when there is no caption or vision", async () => {
    const { user, pet } = await setup();
    const res = await photoRequest(pet.id, { nickname: user.nickname, file: new File([PNG], "a.png", { type: "image/png" }) });
    const body = await res.json();
    expect(body.draftsCreated).toBe(0);
    expect(body.reply).toBe("사진은 잘 받았어! 마감 날짜나 과목 한 줄만 적어 주면 바로 마감 후보로 챙겨 둘게");
    expect(await prisma.ingestionDraft.count()).toBe(0);
  });
});
