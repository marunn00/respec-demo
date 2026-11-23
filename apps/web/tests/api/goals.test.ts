import { describe, it, expect, beforeEach } from "vitest";
import { resetDb, post, prisma } from "../helpers/db";
import { POST as createGoal } from "@/app/api/goals/route";
import { GET as listGoals } from "@/app/api/goals/route";
import { POST as deleteGoal } from "@/app/api/goals/delete/route";
import { POST as setActiveGoal } from "@/app/api/goals/active/route";
import { GET as getGoal } from "@/app/api/goals/[id]/route";
import { POST as interviewGoal } from "@/app/api/goals/[id]/interview/route";
import { POST as planGoal } from "@/app/api/goals/[id]/plan/route";
import { POST as adjustPlan } from "@/app/api/goals/[id]/plan/adjust/route";
import { POST as confirmGoal } from "@/app/api/goals/[id]/confirm/route";
import { resolveGoalId } from "@/lib/goals";

describe("Goal APIs & Rules", () => {
  beforeEach(async () => {
    await resetDb();
  });

  it("goal_limits: 3rd draft is rejected, deleting draft frees slot, 4th active is rejected", async () => {
    const user = await prisma.user.create({
      data: { nickname: "goal_tester", points: 100, birthYear: 2000 },
    });

    // 1st draft
    const d1 = await post(createGoal, {
      nickname: user.nickname,
      category: "study",
      petSpecies: "cat",
      petName: "냥이",
      title: "코딩 공부",
    });
    expect(d1.status).toBe(200);
    expect(d1.json.ok).toBe(true);

    // 2nd draft
    const d2 = await post(createGoal, {
      nickname: user.nickname,
      category: "diet",
      petSpecies: "dog",
      petName: "댕이",
      title: "다이어트",
    });
    expect(d2.status).toBe(200);
    expect(d2.json.ok).toBe(true);

    // 3rd draft should be rejected (max 2 drafts)
    const d3 = await post(createGoal, {
      nickname: user.nickname,
      category: "cert",
      petSpecies: "owl",
      petName: "올빼미",
      title: "자격증",
    });
    expect(d3.status).toBe(400);
    expect(d3.json.ok).toBe(false);
    expect(d3.json.error).toMatch(/draft/i);

    // Deleting draft 1 frees the slot
    const delRes = await post(deleteGoal, {
      nickname: user.nickname,
      goalId: d1.json.goal.id,
    });
    expect(delRes.status).toBe(200);
    expect(delRes.json.ok).toBe(true);

    // Now 3rd draft can be created
    const d3Retry = await post(createGoal, {
      nickname: user.nickname,
      category: "cert",
      petSpecies: "owl",
      petName: "올빼미",
      title: "자격증",
    });
    expect(d3Retry.status).toBe(200);
    expect(d3Retry.json.ok).toBe(true);

    // Max 3 active goals test
    // Let's create 3 active goals directly in DB
    await prisma.goal.deleteMany({ where: { userId: user.id } });
    await prisma.goal.create({
      data: {
        userId: user.id,
        category: "study",
        petSpecies: "cat",
        petName: "냥1",
        title: "목표1",
        status: "active",
      },
    });
    await prisma.goal.create({
      data: {
        userId: user.id,
        category: "diet",
        petSpecies: "dog",
        petName: "댕1",
        title: "목표2",
        status: "active",
      },
    });
    await prisma.goal.create({
      data: {
        userId: user.id,
        category: "cert",
        petSpecies: "owl",
        petName: "올1",
        title: "목표3",
        status: "active",
      },
    });

    // Create a 4th goal in planning status
    const g4 = await prisma.goal.create({
      data: {
        userId: user.id,
        category: "custom",
        petSpecies: "rabbit",
        petName: "토끼1",
        title: "목표4",
        status: "planning",
        planJson: JSON.stringify({ summary: "plan4", phases: [] }),
      },
    });

    // Attempting to confirm 4th goal -> rejected because user already has 3 active goals
    const confirmRes = await confirmGoal(
      new Request("http://localhost:3000", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nickname: user.nickname }),
      }),
      { params: Promise.resolve({ id: String(g4.id) }) }
    );
    const confirmJson = await confirmRes.json();
    expect(confirmRes.status).toBe(400);
    expect(confirmJson.ok).toBe(false);
    expect(confirmJson.error).toMatch(/active/i);
  });

  it("goal_id_defaults_to_active_goal", async () => {
    const user = await prisma.user.create({
      data: { nickname: "active_tester", birthYear: 2000 },
    });
    const g1 = await prisma.goal.create({
      data: {
        userId: user.id,
        category: "study",
        petSpecies: "cat",
        petName: "냥이",
        title: "공부",
        status: "active",
      },
    });
    await prisma.user.update({
      where: { id: user.id },
      data: { activeGoalId: g1.id },
    });

    const resolved = await resolveGoalId(user.id);
    expect(resolved).toBe(g1.id);

    const explicit = await resolveGoalId(user.id, 99999);
    expect(explicit).toBeNull();
  });

  it("cross_user_access_is_denied", async () => {
    const alice = await prisma.user.create({
      data: { nickname: "alice", birthYear: 2000 },
    });
    await prisma.user.create({
      data: { nickname: "bob", birthYear: 2000 },
    });

    const aliceGoal = await prisma.goal.create({
      data: {
        userId: alice.id,
        category: "study",
        petSpecies: "cat",
        petName: "앨리스냥",
        title: "앨리스의 비밀 공부",
        status: "active",
      },
    });

    // Bob tries to view Alice's goal
    const reqGet = new Request(`http://localhost:3000/api/goals/${aliceGoal.id}?nickname=bob`);
    const resGet = await getGoal(reqGet, {
      params: Promise.resolve({ id: String(aliceGoal.id) }),
    });
    expect(resGet.status).toBe(404);
    const jsonGet = await resGet.json();
    expect(jsonGet.ok).toBe(false);

    // Bob tries to delete Alice's goal
    const resDel = await post(deleteGoal, {
      nickname: "bob",
      goalId: aliceGoal.id,
    });
    expect(resDel.status).toBe(404);
    expect(resDel.json.ok).toBe(false);

    // Alice's goal still exists
    const stillExists = await prisma.goal.findUnique({ where: { id: aliceGoal.id } });
    expect(stillExists).not.toBeNull();

    // Bob tries to set Alice's goal as Bob's active goal
    const resAct = await post(setActiveGoal, {
      nickname: "bob",
      goalId: aliceGoal.id,
    });
    expect(resAct.status).toBe(404);
    expect(resAct.json.ok).toBe(false);
  });

  it("confirm_requires_planning_status", async () => {
    const user = await prisma.user.create({
      data: { nickname: "planner", birthYear: 2000 },
    });
    const goal = await prisma.goal.create({
      data: {
        userId: user.id,
        category: "study",
        petSpecies: "cat",
        petName: "냥",
        title: "미리 확정 시도",
        status: "interview",
      },
    });

    const req = new Request("http://localhost:3000", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nickname: user.nickname }),
    });
    const res = await confirmGoal(req, {
      params: Promise.resolve({ id: String(goal.id) }),
    });
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.ok).toBe(false);
    expect(json.error).toMatch(/planning/i);
  });

  it("confirm_creates_tasks_and_pays_bonus_once", async () => {
    const user = await prisma.user.create({
      data: { nickname: "confirm_user", points: 0, birthYear: 2000 },
    });

    const goal = await prisma.goal.create({
      data: {
        userId: user.id,
        category: "study",
        petSpecies: "cat",
        petName: "열공냥",
        title: "코딩 마스터",
        status: "planning",
        planJson: JSON.stringify({
          summary: "테스트 계획 요약",
          phases: [
            {
              index: 1,
              title: "1단계",
              weeks: 2,
              tasks: [
                { title: "변수 배우기", difficulty: 1 },
                { title: "함수 배우기", difficulty: 2 },
              ],
            },
          ],
        }),
      },
    });

    const makeConfirmReq = () =>
      new Request("http://localhost:3000", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nickname: user.nickname }),
      });

    // 1st confirm
    const res1 = await confirmGoal(makeConfirmReq(), {
      params: Promise.resolve({ id: String(goal.id) }),
    });
    expect(res1.status).toBe(200);
    const json1 = await res1.json();
    expect(json1.ok).toBe(true);
    expect(json1.bonusPaid).toBe(50);

    // User should have 50 points
    const uAfter1 = await prisma.user.findUnique({ where: { id: user.id } });
    expect(uAfter1?.points).toBe(50);

    // Tasks should be created
    const tasks = await prisma.task.findMany({ where: { goalId: goal.id } });
    expect(tasks.length).toBe(4); // 2 tasks scheduled across 2 weeks = 4 tasks

    // Goal status is now active
    const gAfter1 = await prisma.goal.findUnique({ where: { id: goal.id } });
    expect(gAfter1?.status).toBe("active");

    // 2nd confirm should either reject (not planning) or pay 0 bonus points
    const res2 = await confirmGoal(makeConfirmReq(), {
      params: Promise.resolve({ id: String(goal.id) }),
    });
    expect(res2.status).toBeDefined();
    // Even if status check rejects or allows idempotency, user points must remain 50
    const uAfter2 = await prisma.user.findUnique({ where: { id: user.id } });
    expect(uAfter2?.points).toBe(50);

    const bonusLogs = await prisma.pointLog.findMany({
      where: { userId: user.id, reason: { contains: "confirm" } },
    });
    expect(bonusLogs.length).toBe(1);
  });

  it("interview and plan workflow", async () => {
    const user = await prisma.user.create({
      data: { nickname: "flow_user", birthYear: 2000 },
    });

    const d = await post(createGoal, {
      nickname: user.nickname,
      category: "study",
      petSpecies: "cat",
      petName: "냥",
    });
    const goalId = d.json.goal.id;

    // List goals
    const listRes = await listGoals(new Request(`http://localhost:3000/api/goals?nickname=${user.nickname}`));
    expect(listRes.status).toBe(200);
    const listJson = await listRes.json();
    expect(listJson.ok).toBe(true);
    expect(listJson.goals.length).toBe(1);

    // Interview 1
    const reqInt1 = new Request("http://localhost:3000", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nickname: user.nickname, key: "target", answer: "정보처리기사" }),
    });
    const resInt1 = await interviewGoal(reqInt1, {
      params: Promise.resolve({ id: String(goalId) }),
    });
    expect(resInt1.status).toBe(200);
    const jsonInt1 = await resInt1.json();
    expect(jsonInt1.ok).toBe(true);

    // Plan draft creation
    const reqPlan = new Request("http://localhost:3000", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nickname: user.nickname }),
    });
    const resPlan = await planGoal(reqPlan, {
      params: Promise.resolve({ id: String(goalId) }),
    });
    expect(resPlan.status).toBe(200);
    const jsonPlan = await resPlan.json();
    expect(jsonPlan.ok).toBe(true);
    expect(jsonPlan.plan).toBeDefined();

    // Adjust plan
    const reqAdj = new Request("http://localhost:3000", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nickname: user.nickname, instruction: "조금 더 쉽게 해줘" }),
    });
    const resAdj = await adjustPlan(reqAdj, {
      params: Promise.resolve({ id: String(goalId) }),
    });
    expect(resAdj.status).toBe(200);
    const jsonAdj = await resAdj.json();
    expect(jsonAdj.ok).toBe(true);
  }, 30000);

  it("safety check in interview: crisis and eating disorder return safety response and do not save answer", async () => {
    const user = await prisma.user.create({
      data: { nickname: "safety_user", birthYear: 2000 },
    });

    const d = await post(createGoal, {
      nickname: user.nickname,
      category: "study",
      petSpecies: "cat",
      petName: "안전냥",
    });
    const goalId = d.json.goal.id;

    // 1. Crisis text with spaces/punctuation
    const reqCrisis = new Request("http://localhost:3000", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        nickname: user.nickname,
        key: "target",
        answer: "죽 고 싶 어",
      }),
    });
    const resCrisis = await interviewGoal(reqCrisis, {
      params: Promise.resolve({ id: String(goalId) }),
    });
    expect(resCrisis.status).toBe(200);
    const jsonCrisis = await resCrisis.json();
    expect(jsonCrisis.ok).toBe(true);
    expect(jsonCrisis.safety).toBeDefined();
    expect(jsonCrisis.safety.kind).toBe("crisis");
    expect(jsonCrisis.safety.message).toContain("109(자살예방 상담전화)");
    expect(jsonCrisis.safety.message).toContain("1577-0199(정신건강 위기상담전화)");

    // Check DB: interviewJson should NOT contain the answer
    const goalAfterCrisis = await prisma.goal.findUnique({ where: { id: goalId } });
    expect(goalAfterCrisis?.interviewJson).toBeNull();

    // 2. Eating disorder text
    const reqEd = new Request("http://localhost:3000", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        nickname: user.nickname,
        key: "target",
        answer: "다 토해내고 싶어",
      }),
    });
    const resEd = await interviewGoal(reqEd, {
      params: Promise.resolve({ id: String(goalId) }),
    });
    expect(resEd.status).toBe(200);
    const jsonEd = await resEd.json();
    expect(jsonEd.ok).toBe(true);
    expect(jsonEd.safety).toBeDefined();
    expect(jsonEd.safety.kind).toBe("eating_disorder");
    expect(jsonEd.safety.message).toContain("1577-0199");
    expect(jsonEd.safety.message).toContain("1388(만 9~24세, 24시간)");
    expect(jsonEd.safety.message).not.toContain("한국식이장애네트워크");

    // Check DB: interviewJson should STILL be null/empty
    const goalAfterEd = await prisma.goal.findUnique({ where: { id: goalId } });
    expect(goalAfterEd?.interviewJson).toBeNull();
  });

  it("minor diet weight loss request redirects to safe habit template", async () => {
    const currentYear = new Date().getFullYear();
    const minorUser = await prisma.user.create({
      data: {
        nickname: "minor_user",
        birthYear: currentYear - 16, // 16 years old
      },
    });

    const d = await post(createGoal, {
      nickname: minorUser.nickname,
      category: "diet",
      petSpecies: "dog",
      petName: "건강댕",
    });
    const goalId = d.json.goal.id;

    // Save weight loss answer
    await prisma.goal.update({
      where: { id: goalId },
      data: {
        interviewJson: JSON.stringify({
          goal_type: "5kg 감량하고 싶어요",
          target_period: "4주",
        }),
      },
    });

    const reqPlan = new Request("http://localhost:3000", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nickname: minorUser.nickname }),
    });
    const resPlan = await planGoal(reqPlan, {
      params: Promise.resolve({ id: String(goalId) }),
    });
    expect(resPlan.status).toBe(200);
    const jsonPlan = await resPlan.json();
    expect(jsonPlan.ok).toBe(true);
    // Source should be template redirect
    expect(jsonPlan.source).toBe("template");
    // Template summary promotes sustainable habit, not extreme weight loss
    expect(jsonPlan.plan.summary).toContain("지속 가능한 식습관");
  });

  it("confirm generates scheduled tasks with points and dates for first 2 weeks", async () => {
    const user = await prisma.user.create({
      data: { nickname: "schedule_user", birthYear: 1995 },
    });

    const goal = await prisma.goal.create({
      data: {
        userId: user.id,
        category: "study",
        petSpecies: "owl",
        petName: "부엉이",
        title: "스케줄 시험",
        status: "planning",
        planJson: JSON.stringify({
          summary: "스케줄 테스트 플랜",
          phases: [
            {
              index: 1,
              title: "1단계 루틴",
              weeks: 2,
              tasks: [
                { title: "개념 읽기", difficulty: 1, weekday: 1 },
                { title: "문제 풀이", difficulty: 2, weekday: 3 },
                { title: "실전 모의고사", difficulty: 3, weekday: 5 },
              ],
            },
          ],
        }),
      },
    });

    const reqConfirm = new Request("http://localhost:3000", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nickname: user.nickname }),
    });
    const resConfirm = await confirmGoal(reqConfirm, {
      params: Promise.resolve({ id: String(goal.id) }),
    });
    expect(resConfirm.status).toBe(200);
    const jsonConfirm = await resConfirm.json();
    expect(jsonConfirm.ok).toBe(true);

    const tasks = await prisma.task.findMany({
      where: { goalId: goal.id },
      orderBy: { dueDate: "asc" },
    });

    // 3 tasks per week * 2 weeks = 6 tasks
    expect(tasks.length).toBe(6);

    for (const t of tasks) {
      expect(t.goalId).toBe(goal.id);
      expect(t.phase).toBe(1);
      expect(t.status).toBe("todo");
      expect(t.dueDate).toBeInstanceOf(Date);
      if (t.difficulty === 1) expect(t.points).toBe(10);
      else if (t.difficulty === 2) expect(t.points).toBe(20);
      else if (t.difficulty === 3) expect(t.points).toBe(30);
    }
  });

  it("interview answers are saved and retrieved in GET /api/goals/[id] (interviewJson and interview fields)", async () => {
    const user = await prisma.user.create({
      data: { nickname: "interview_save_user", birthYear: 1998 },
    });

    const d = await post(createGoal, {
      nickname: user.nickname,
      category: "diet",
      petSpecies: "cat",
      petName: "냥이",
      title: "식습관 개선",
    });
    const goalId = d.json.goal.id;

    // 1. Submit interview answer
    const reqInterview = new Request("http://localhost:3000", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        nickname: user.nickname,
        key: "motivation",
        answer: "건강한 일상을 되찾고 싶어",
      }),
    });
    const resInterview = await interviewGoal(reqInterview, {
      params: Promise.resolve({ id: String(goalId) }),
    });
    expect(resInterview.status).toBe(200);
    const jsonInterview = await resInterview.json();
    expect(jsonInterview.ok).toBe(true);
    expect(jsonInterview.interview).toBeDefined();
    expect(jsonInterview.interview.motivation).toBe("건강한 일상을 되찾고 싶어");
    expect(jsonInterview.interviewJson).toContain("건강한 일상을 되찾고 싶어");

    // 2. Query GET /api/goals/[id]?nickname=
    const reqGet = new Request(
      `http://localhost:3000/api/goals/${goalId}?nickname=${user.nickname}`
    );
    const resGet = await getGoal(reqGet, {
      params: Promise.resolve({ id: String(goalId) }),
    });
    expect(resGet.status).toBe(200);
    const jsonGet = await resGet.json();
    expect(jsonGet.ok).toBe(true);
    expect(jsonGet.goal).toBeDefined();

    // Check that interviewJson is present in GET response
    expect(jsonGet.goal.interviewJson).toBeDefined();
    expect(jsonGet.goal.interviewJson).toContain("건강한 일상을 되찾고 싶어");

    // Check that parsed interview object is also present in GET response
    expect(jsonGet.goal.interview).toBeDefined();
    expect(jsonGet.goal.interview.motivation).toBe("건강한 일상을 되찾고 싶어");
  });
});
