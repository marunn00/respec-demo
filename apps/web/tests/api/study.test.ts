/**
 * Ported from LeesuY008(이수용)'s study-pet MVP (branch LEESUYONG, study-pet/apps/api/test/api.test.ts),
 * run against our Next routes under app/api/pets/[id]/study/*.
 *
 * Their 4 "보안 경계" cases (token, Origin/Host, GPU switch, no photo route) become our boundary:
 * owner check, study-only, no photo/upload route, and no double reward with marunn00's focus sessions.
 * Their FakeModel becomes a local OpenAI-compatible mock (LOCAL_LLM_BASE_URL), like tests/api/meal.test.ts.
 */
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createJsonRequest, prisma, resetDb } from "../helpers/db";
import { setDevClock } from "@/lib/life/clock";
import { DEFAULT_RULES, BANNED_PHRASES } from "@/lib/study/rules";
import { setStudyRules } from "@/lib/study/service";

import { POST as enterPost } from "@/app/api/users/enter/route";
import { POST as petsPost } from "@/app/api/pets/route";
import { GET as studyGet, POST as studySetup, DELETE as studyDelete } from "@/app/api/pets/[id]/study/route";
import { POST as curriculumPost } from "@/app/api/pets/[id]/study/setup/curriculum/route";
import { POST as tenMinutePost } from "@/app/api/pets/[id]/study/tasks/[taskId]/ten-minute/route";
import { POST as timerStartPost } from "@/app/api/pets/[id]/study/timer/route";
import { POST as timerFinishPost } from "@/app/api/pets/[id]/study/timer/[sessionId]/finish/route";
import { POST as teachPost } from "@/app/api/pets/[id]/study/teach/route";
import { POST as teacherStartPost } from "@/app/api/pets/[id]/study/teacher/[sessionId]/start/route";
import { POST as teacherAnswerPost } from "@/app/api/pets/[id]/study/teacher/[sessionId]/answer/route";
import { POST as evolvePost } from "@/app/api/pets/[id]/evolve/route";
import { POST as focusPost } from "@/app/api/study/session/route";

const ctx = (id: number, extra: Record<string, number> = {}) => ({
  params: Promise.resolve({ id: String(id), ...Object.fromEntries(Object.entries(extra).map(([k, v]) => [k, String(v)])) }) as Promise<{
    id: string;
    sessionId: string;
    taskId: string;
    reviewId: string;
  }>,
});
const U = (petId: number, p = "") => `http://localhost/api/pets/${petId}/study${p}`;

const profile = {
  subject: "일본어",
  gradeStage: "high",
  explainLevel: "easy",
  level: "beginner",
  purpose: "hobby",
  goals: [{ title: "JLPT 시험 합격", kind: "exam", targetLevel: "N4" }],
  periodDays: 180,
  dailyMinutes: 20,
  studyDays: [1, 2, 3, 4, 5],
};

/** OpenAI-compatible local mock: their FakeModel (fixed reply or failure). */
async function startMockModel(reply: () => unknown) {
  const server = http.createServer((req, res) => {
    req.resume();
    req.on("end", () => {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(reply()) } }] }));
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  const port = (server.address() as { port: number }).port;
  return { url: `http://127.0.0.1:${port}/v1`, close: () => new Promise<void>((r) => server.close(() => r())) };
}

async function makeStudyPet(nickname: string, category = "study") {
  await enterPost(createJsonRequest("http://localhost/api/users/enter", { nickname, birthYear: 2005 }));
  const res = await petsPost(createJsonRequest("http://localhost/api/pets", { nickname, track: "goal", category, name: "여울", species: "fox" }));
  expect(res.status).toBe(201);
  return (await res.json()).pet.id as number;
}

async function preview(nickname: string, petId: number) {
  const r = await curriculumPost(createJsonRequest(U(petId, "/setup/curriculum"), { nickname, profile }), ctx(petId));
  expect(r.status).toBe(200);
  return (await r.json()).units as { estMinutes: number }[];
}

async function adopt(nickname: string, petId: number, units?: unknown[]) {
  const res = await studySetup(
    createJsonRequest(U(petId), { nickname, profile, units: units ?? (await preview(nickname, petId)), idempotencyKey: randomUUID() }),
    ctx(petId)
  );
  expect(res.status).toBe(200);
  return (await res.json()).state;
}

async function state(nickname: string, petId: number) {
  return (await (await studyGet(new Request(`${U(petId)}?nickname=${nickname}`), ctx(petId))).json()).state;
}

async function timerDone(nickname: string, petId: number, taskId: number) {
  const start = await (await timerStartPost(createJsonRequest(U(petId, "/timer"), { nickname, taskId, minutes: 20 }), ctx(petId))).json();
  await prisma.studyTimerSession.update({ where: { id: start.sessionId }, data: { startedAt: new Date(Date.now() - 21 * 60000) } });
  return (
    await timerFinishPost(
      createJsonRequest(U(petId, `/timer/${start.sessionId}/finish`), { nickname, awaySegments: [], idempotencyKey: randomUUID() }),
      ctx(petId, { sessionId: start.sessionId })
    )
  ).json();
}

async function teach(nickname: string, petId: number, taskId: number, text: string, key = randomUUID()) {
  return (await teachPost(createJsonRequest(U(petId, "/teach"), { nickname, taskId, text, idempotencyKey: key }), ctx(petId))).json();
}

/** Their `clock.offsetDays`: moves the server clock by whole days (KST noon keeps the date stable). */
function offsetDays(n: number) {
  const base = new Date();
  setDevClock(new Date(base.getTime() + n * 86400000));
}

const prevEnv: Record<string, string | undefined> = {};

describe("study pet API (ported from 이수용's api.test.ts)", () => {
  beforeEach(async () => {
    await resetDb();
    for (const k of ["LLM_BASE_URL", "LLM_API_KEY", "LOCAL_LLM_BASE_URL", "OLLAMA_URL"]) prevEnv[k] = process.env[k];
    // 기본: 로컬 모델 없음 → 템플릿(규칙) 폴백
    process.env.LLM_API_KEY = "";
    delete process.env.LOCAL_LLM_BASE_URL;
    process.env.OLLAMA_URL = "http://127.0.0.1:1";
  });
  afterEach(() => {
    setDevClock(null);
    setStudyRules(null);
    for (const [k, v] of Object.entries(prevEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });

  describe("경계", () => {
    it("다른 사람의 펫은 열 수 없다", async () => {
      const petId = await makeStudyPet("owner");
      await enterPost(createJsonRequest("http://localhost/api/users/enter", { nickname: "other", birthYear: 2005 }));
      const r = await studyGet(new Request(`${U(petId)}?nickname=other`), ctx(petId));
      expect(r.status).toBe(404);
    });
    it("공부 펫이 아니면 거절", async () => {
      const petId = await makeStudyPet("mealer", "meal");
      const r = await studyGet(new Request(`${U(petId)}?nickname=mealer`), ctx(petId));
      expect((await r.json()).error).toBe("not_study_pet");
    });
    it("사진 업로드 경로가 없다", () => {
      const root = path.resolve(__dirname, "../../src/app/api/pets/[id]/study");
      const walk = (d: string): string[] => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? [e.name, ...walk(path.join(d, e.name))] : []));
      expect(walk(root).join(" ")).not.toMatch(/photo|upload|image/);
    });
    it("공부 펫 타이머로 센 시간은 집중 보상으로 다시 받지 않는다", async () => {
      const petId = await makeStudyPet("focus");
      const s = await adopt("focus", petId);
      await timerDone("focus", petId, s.today.id);
      const task = await prisma.task.create({ data: { petId, title: "과제", difficulty: 1, phase: 1, status: "todo" } });
      const r = await focusPost(createJsonRequest("http://localhost/api/study/session", { nickname: "focus", taskId: task.id, durationMin: 25 }));
      expect(r.status).toBe(409);
      expect((await r.json()).error).toBe("focus_covered_by_study_timer");
    });
  });

  describe("펫 만들기", () => {
    it("모델 없이 템플릿으로 커리큘럼을 만들고 공부 펫을 시작한다", async () => {
      const petId = await makeStudyPet("a");
      const s = await adopt("a", petId);
      expect(s.pet.name).toBe("여울");
      expect(s.pet.stage).toBe(1);
      expect(s.pet.stageName).toBe("일용");
      expect(s.units.length).toBeGreaterThan(3);
      expect(s.today.mode).toBe("normal");
    });
    it("같은 시작 요청을 두 번 보내도 프로필은 하나", async () => {
      const petId = await makeStudyPet("b");
      const units = await preview("b", petId);
      const key = randomUUID();
      const body = { nickname: "b", profile, units, idempotencyKey: key };
      await studySetup(createJsonRequest(U(petId), body), ctx(petId));
      const r2 = await (await studySetup(createJsonRequest(U(petId), body), ctx(petId))).json();
      expect(r2.duplicate).toBe(true);
      expect(await prisma.studyProfile.count()).toBe(1);
    });
    it("단원을 다 빼면 시작할 수 없다", async () => {
      const petId = await makeStudyPet("c");
      const units = (await preview("c", petId)).map((u) => ({ ...u, skipped: true }));
      const r = await studySetup(createJsonRequest(U(petId), { nickname: "c", profile, units, idempotencyKey: randomUUID() }), ctx(petId));
      expect((await r.json()).error).toBe("study_no_units");
    });
    it("이름·외형을 바꿔도 원장은 그대로", async () => {
      const petId = await makeStudyPet("d");
      const s = await adopt("d", petId);
      await teach("d", petId, s.today.id, "가타카나가 아니라 히라가나 あ를 배웠어");
      const before = (await state("d", petId)).stats;
      await prisma.pet.update({ where: { id: petId }, data: { name: "새이름", species: "cat" } });
      const after = await state("d", petId);
      expect(after.pet.name).toBe("새이름");
      expect(after.stats).toEqual(before);
    });
  });

  describe("공부 인정과 원장", () => {
    let petId: number;
    let s: { today: { id: number; concept: string } };
    beforeEach(async () => {
      petId = await makeStudyPet("e");
      s = await adopt("e", petId);
    });

    it("타이머만으로는 보상이 없다", async () => {
      const r = await timerDone("e", petId, s.today.id);
      expect(r.valid).toBe(true);
      expect(r.evaluation.recognized).toBe(false);
      expect(r.evaluation.need).toBe("content");
      expect((await state("e", petId)).stats.returns).toBe(0);
    });

    it("시간 + 가르치기로 인정되고, 중복 요청은 한 번만 기록", async () => {
      await timerDone("e", petId, s.today.id);
      const key = randomUUID();
      const a = await teach("e", petId, s.today.id, `오늘은 ${s.today.concept}을 외웠어`, key);
      expect(a.verdict).toBe("recognized");
      expect(a.evaluation.recognized).toBe(true);
      const b = await teach("e", petId, s.today.id, `오늘은 ${s.today.concept}을 외웠어`, key);
      expect(b.duplicate).toBe(true);
      await teach("e", petId, s.today.id, `또 ${s.today.concept} 이야기`);
      const st = await state("e", petId);
      expect(st.stats.returns).toBe(1);
      expect(st.stats.points).toBe(1);
      expect(await prisma.studyRewardEvent.count()).toBe(2);
      // our wallet is paid once per ledger event, never twice
      const logs = await prisma.pointLog.findMany({ where: { petId, source: "study" } });
      expect(logs.map((l) => l.idempotencyKey).sort()).toEqual([
        `study:${petId}:daily:${st.date}:${s.today.id}`,
        `study:${petId}:return:${st.date}`,
      ]);
    });

    it("범위 밖 설명은 한 번 더 → 다음에, 깎이지 않는다", async () => {
      const a = await teach("e", petId, s.today.id, "오늘 점심 맛있었다");
      expect(a.verdict).toBe("retry");
      const b = await teach("e", petId, s.today.id, "날씨가 좋았다");
      expect(b.verdict).toBe("later");
      for (const p of BANNED_PHRASES) expect(b.reply).not.toContain(p);
      expect((await state("e", petId)).stats).toMatchObject({ returns: 0, points: 0 });
    });

    it("LLM이 보상 필드를 끼워 넣어도 거부하고 템플릿으로 내려간다", async () => {
      const model = await startMockModel(() => ({ related: "yes", mistakenConcepts: [], reply: "좋아", emotion: "happy", xp: 9999, grantReward: true }));
      process.env.LOCAL_LLM_BASE_URL = model.url;
      try {
        const r = await teach("e", petId, s.today.id, "아무 말 대잔치");
        expect(r.source).toBe("template");
        expect(r.verdict).toBe("retry");
      } finally {
        await model.close();
      }
    });

    it("LLM 판정: 관련은 있지만 틀린 개념은 인정 + 다시 볼 곳", async () => {
      const model = await startMockModel(() => ({ related: "yes", mistakenConcepts: ["탁음"], reply: "오, 그렇구나!", emotion: "happy" }));
      await timerDone("e", petId, s.today.id);
      process.env.LOCAL_LLM_BASE_URL = model.url;
      try {
        const r = await teach("e", petId, s.today.id, "탁음은 점이 세 개야");
        expect(r.source).toBe("raon");
        expect(r.verdict).toBe("recognized");
      } finally {
        await model.close();
      }
      const st = await state("e", petId);
      expect(st.reviews[0].concept).toBe("탁음");
      expect(st.greeting).toBe("오늘 것 다 했어! 내일 또 보자.");
    });

    it("10분 모드는 내용 증거만으로 인정", async () => {
      await tenMinutePost(createJsonRequest(U(petId, `/tasks/${s.today.id}/ten-minute`), { nickname: "e" }), ctx(petId, { taskId: s.today.id }));
      const r = await teach("e", petId, s.today.id, `${s.today.concept} 하나 다시 봤어`);
      expect(r.evaluation.recognized).toBe(true);
    });
  });

  describe("복귀와 성장", () => {
    it("2일 넘게 쉬고 와도 기록은 그대로, 분량은 절반", async () => {
      const petId = await makeStudyPet("f");
      const s = await adopt("f", petId);
      await timerDone("f", petId, s.today.id);
      await teach("f", petId, s.today.id, `${s.today.concept} 공부`);
      offsetDays(4);
      const st = await state("f", petId);
      expect(st.today.mode).toBe("return");
      expect(st.today.minutes).toBe(10);
      expect(st.stats.returns).toBe(1);
      expect(st.greeting).toContain("돌아왔네");
    });

    it("마일스톤을 마치면 미니 선생님 모드가 열리고, 템플릿 판정은 확인 필요", async () => {
      const petId = await makeStudyPet("g");
      const units = (await preview("g", petId)).map((u) => ({ ...u, estMinutes: 20 })); // 단원당 1회
      let s = await adopt("g", petId, units);
      for (let d = 0; d < 3; d++) {
        offsetDays(d);
        s = await state("g", petId);
        await timerDone("g", petId, s.today.id);
        await teach("g", petId, s.today.id, `${s.today.concept} 정리`);
      }
      const st = await state("g", petId);
      expect(st.stats.milestonesDone).toBe(1);
      expect(st.stats.points).toBe(23);
      expect(st.teacher.status).toBe("pending");
      const q = await (await teacherStartPost(createJsonRequest(U(petId, `/teacher/${st.teacher.id}/start`), { nickname: "g" }), ctx(petId, { sessionId: st.teacher.id }))).json();
      expect(q.question).toMatch(/선생님/);
      const a = await (
        await teacherAnswerPost(createJsonRequest(U(petId, `/teacher/${st.teacher.id}/answer`), { nickname: "g", text: "이건 이렇게 쓰는 거야" }), ctx(petId, { sessionId: st.teacher.id }))
      ).json();
      expect(a.verdict).toBe("unsure");
    });

    it("진화 조건은 설정값으로 조정 가능 · 연속 기록 진화는 공부 펫에 쓰지 않는다", async () => {
      setStudyRules({ ...DEFAULT_RULES, stage2: { returns: 1, milestones: 0, points: 1 } });
      const petId = await makeStudyPet("h");
      const s = await adopt("h", petId);
      // Once the study plan exists, streak/level evolution no longer applies (goal-track study pets
      // without a plan keep it).
      await prisma.pet.update({ where: { id: petId }, data: { streak: 30, xp: 1000, level: 20 } });
      const ev = await evolvePost(createJsonRequest(`http://localhost/api/pets/${petId}/evolve`, { nickname: "h" }), ctx(petId));
      expect(ev.status).toBe(400);
      await timerDone("h", petId, s.today.id);
      await teach("h", petId, s.today.id, `${s.today.concept} 정리`);
      const st = await state("h", petId);
      expect(st.pet.stage).toBe(2);
      expect(st.pet.stageName).toBe("이룡");
      expect(st.pet.stageUp).toBe(true);
      expect((await prisma.pet.findUniqueOrThrow({ where: { id: petId } })).formStage).toBe(2);
    });
  });

  describe("데이터 삭제", () => {
    it("확인 없이는 지우지 않는다", async () => {
      const petId = await makeStudyPet("i");
      await adopt("i", petId);
      expect((await studyDelete(createJsonRequest(U(petId), { nickname: "i" }, "DELETE"), ctx(petId))).status).toBe(400);
      expect((await studyDelete(createJsonRequest(U(petId), { nickname: "i", confirmed: true }, "DELETE"), ctx(petId))).status).toBe(200);
      expect((await state("i", petId)).needsSetup).toBe(true);
    });
  });
});
