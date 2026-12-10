/**
 * Study pet (ported from LeesuY008(이수용)'s study-pet MVP) inside our chat and life engine:
 * the 다시 볼 곳 is raised on the first reply of the day, the 선톡 follows 복귀 → 다시 볼 곳,
 * and the 복귀 퀘스트 nudge fires after 2+ idle study days, shame-free, inside 10–21시.
 */
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createJsonRequest, prisma, resetDb } from "../helpers/db";
import { setDevClock } from "@/lib/life/clock";
import { BANNED_PHRASES } from "@/lib/study/rules";
import { generateProactiveGreeting, runPetDialogue } from "@/lib/llm/agent";
import { observe } from "@/lib/life/agent/observe";
import { GUILT_WORDS_RE, ruleTemplateText } from "@/lib/life/rules";
import { POST as enterPost } from "@/app/api/users/enter/route";
import { POST as petsPost } from "@/app/api/pets/route";
import { POST as studySetup } from "@/app/api/pets/[id]/study/route";
import { POST as curriculumPost } from "@/app/api/pets/[id]/study/setup/curriculum/route";

const profile = {
  subject: "일본어", gradeStage: "high", explainLevel: "easy", level: "beginner", purpose: "hobby",
  goals: [{ title: "JLPT 시험 합격", kind: "exam", targetLevel: "N4" }],
  periodDays: 180, dailyMinutes: 20, studyDays: [1, 2, 3, 4, 5],
};
const ctx = (id: number) => ({ params: Promise.resolve({ id: String(id) }) });
const kst = (iso: string) => new Date(`${iso}+09:00`);

async function studyPet(nickname: string) {
  await enterPost(createJsonRequest("http://localhost/api/users/enter", { nickname, birthYear: 2005 }));
  const res = await petsPost(createJsonRequest("http://localhost/api/pets", { nickname, track: "goal", category: "study", name: "여울", species: "fox" }));
  const petId = (await res.json()).pet.id as number;
  const u = `http://localhost/api/pets/${petId}/study`;
  const units = (await (await curriculumPost(createJsonRequest(`${u}/setup/curriculum`, { nickname, profile }), ctx(petId))).json()).units;
  const r = await studySetup(createJsonRequest(u, { nickname, profile, units, idempotencyKey: randomUUID() }), ctx(petId));
  expect(r.status).toBe(200);
  const user = await prisma.user.findUniqueOrThrow({ where: { nickname } });
  return { petId, userId: user.id };
}

describe("study pet in chat and life engine", () => {
  const prevEnv: Record<string, string | undefined> = {};
  beforeEach(async () => {
    await resetDb();
    for (const k of ["LLM_BASE_URL", "LLM_API_KEY", "LOCAL_LLM_BASE_URL", "OLLAMA_URL"]) prevEnv[k] = process.env[k];
    process.env.LLM_API_KEY = "";
    delete process.env.LOCAL_LLM_BASE_URL;
    process.env.OLLAMA_URL = "http://127.0.0.1:1";
  });
  afterEach(() => {
    setDevClock(null);
    for (const [k, v] of Object.entries(prevEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });

  it("first reply of the day raises the pending 다시 볼 곳 once, shame-free", async () => {
    setDevClock(kst("2026-12-11T15:00:00"));
    const { petId, userId } = await studyPet("s1");
    await prisma.studyReviewPoint.create({ data: { petId, concept: "히라가나 탁음", source: "teacher" } });
    const first = await runPetDialogue(userId, petId, "안녕");
    expect(first.reply).toContain("히라가나 탁음");
    expect(BANNED_PHRASES.some((p) => first.reply.includes(p))).toBe(false);
    const second = await runPetDialogue(userId, petId, "고마워");
    expect(second.reply).not.toContain("다시 볼 곳으로 표시해 뒀어");
  });

  it("선톡 raises the 다시 볼 곳, and 복귀 comes first after idle study days", async () => {
    setDevClock(kst("2026-12-11T15:00:00"));
    const { petId, userId } = await studyPet("s2");
    await prisma.studyReviewPoint.create({ data: { petId, concept: "가타카나", source: "teach" } });
    const g1 = await generateProactiveGreeting(userId, petId, { force: true });
    expect(g1.reply).toContain("가타카나");
    await prisma.studyProfile.update({ where: { petId }, data: { createdAt: kst("2026-12-07T09:00:00") } });
    const g2 = await generateProactiveGreeting(userId, petId, { force: true });
    expect(g2.reply).toContain("돌아왔네");
  });

  it("복귀 퀘스트 fires after 2+ idle study days, only between 10 and 21시, without guilt words", async () => {
    setDevClock(kst("2026-12-11T14:00:00"));
    const { petId } = await studyPet("s3");
    await prisma.studyProfile.update({ where: { petId }, data: { createdAt: kst("2026-12-07T09:00:00") } });

    const obs = await observe(petId, kst("2026-12-11T14:00:00"));
    expect(obs?.study?.idleStudyDays).toBeGreaterThanOrEqual(2);
    const trigger = obs!.triggers.find((t) => t.rule === "study_return_quest");
    expect(trigger?.dedupeKey).toBe("study_return_quest:2026-12-11");
    const text = ruleTemplateText(trigger!, obs!);
    expect(text).toContain("복귀 퀘스트");
    expect(GUILT_WORDS_RE.test(text)).toBe(false);
    expect(BANNED_PHRASES.some((p) => text.includes(p))).toBe(false);

    const late = await observe(petId, kst("2026-12-11T22:00:00"));
    expect(late!.triggers.some((t) => t.rule === "study_return_quest")).toBe(false);
  });

  it("no 복귀 퀘스트 right after setup", async () => {
    setDevClock(kst("2026-12-11T14:00:00"));
    const { petId } = await studyPet("s4");
    await prisma.studyProfile.update({ where: { petId }, data: { createdAt: kst("2026-12-10T09:00:00") } });
    const obs = await observe(petId, kst("2026-12-11T14:00:00"));
    expect(obs!.triggers.some((t) => t.rule === "study_return_quest")).toBe(false);
  });
});
