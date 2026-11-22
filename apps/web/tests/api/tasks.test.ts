import { describe, it, expect, beforeEach } from "vitest";
import { resetDb, post, prisma } from "../helpers/db";
import { POST as completeTask } from "@/app/api/tasks/complete/route";
import { POST as addTask } from "@/app/api/tasks/add/route";
import { POST as updateTask } from "@/app/api/tasks/update/route";
import { GET as getTasks } from "@/app/api/tasks/route";

describe("Task APIs & Completion Idempotency", () => {
  beforeEach(async () => {
    await resetDb();
  });

  it("task_complete_pays_once_and_logs: second completion returns alreadyCompleted:true, one PointLog row", async () => {
    const user = await prisma.user.create({
      data: { nickname: "worker1", points: 0, birthYear: 2000 },
    });
    const goal = await prisma.goal.create({
      data: {
        userId: user.id,
        category: "study",
        petSpecies: "cat",
        petName: "냥",
        title: "공부",
        status: "active",
      },
    });
    const task = await prisma.task.create({
      data: {
        goalId: goal.id,
        title: "알고리즘 문제 풀기",
        difficulty: 2,
        points: 20,
        status: "todo",
        phase: 1,
        dueDate: new Date(),
      },
    });

    // 1st completion
    const res1 = await post(completeTask, {
      nickname: user.nickname,
      taskId: task.id,
    });
    expect(res1.status).toBe(200);
    expect(res1.json.ok).toBe(true);
    expect(res1.json.reward).toBe(20);
    expect(res1.json.points).toBe(20);
    expect(res1.json.alreadyCompleted).toBe(false);

    // Verify PointLog
    const logsAfter1 = await prisma.pointLog.findMany({
      where: { userId: user.id, taskId: task.id },
    });
    expect(logsAfter1.length).toBe(1);
    expect(logsAfter1[0].delta).toBe(20);

    // 2nd completion
    const res2 = await post(completeTask, {
      nickname: user.nickname,
      taskId: task.id,
    });
    expect(res2.status).toBe(200);
    expect(res2.json.ok).toBe(true);
    expect(res2.json.reward).toBe(0);
    expect(res2.json.points).toBe(20);
    expect(res2.json.alreadyCompleted).toBe(true);

    // Verify PointLog still has only 1 row
    const logsAfter2 = await prisma.pointLog.findMany({
      where: { userId: user.id, taskId: task.id },
    });
    expect(logsAfter2.length).toBe(1);

    const userFinal = await prisma.user.findUnique({ where: { id: user.id } });
    expect(userFinal?.points).toBe(20);
  });

  it("concurrent_task_complete_pays_once using Promise.all", async () => {
    const user = await prisma.user.create({
      data: { nickname: "concurrent_worker", points: 0, birthYear: 2000 },
    });
    const goal = await prisma.goal.create({
      data: {
        userId: user.id,
        category: "study",
        petSpecies: "cat",
        petName: "냥",
        title: "공부",
        status: "active",
      },
    });
    const task = await prisma.task.create({
      data: {
        goalId: goal.id,
        title: "동시 완료 테스트",
        difficulty: 3,
        points: 30,
        status: "todo",
        phase: 1,
        dueDate: new Date(),
      },
    });

    // Run 5 simultaneous completion calls
    const results = await Promise.all([
      post(completeTask, { nickname: user.nickname, taskId: task.id }),
      post(completeTask, { nickname: user.nickname, taskId: task.id }),
      post(completeTask, { nickname: user.nickname, taskId: task.id }),
      post(completeTask, { nickname: user.nickname, taskId: task.id }),
      post(completeTask, { nickname: user.nickname, taskId: task.id }),
    ]);

    // All should return ok: true (some with alreadyCompleted: true)
    for (const r of results) {
      expect(r.status).toBe(200);
      expect(r.json.ok).toBe(true);
    }

    // Exactly one call should have alreadyCompleted: false
    const firstCompletions = results.filter((r) => r.json.alreadyCompleted === false);
    expect(firstCompletions.length).toBe(1);

    // PointLog must have only 1 row
    const logs = await prisma.pointLog.findMany({
      where: { userId: user.id, taskId: task.id },
    });
    expect(logs.length).toBe(1);
    expect(logs[0].delta).toBe(30);

    // User points must be exactly 30
    const userFinal = await prisma.user.findUnique({ where: { id: user.id } });
    expect(userFinal?.points).toBe(30);
  });

  it("cross_user_access_is_denied: another nickname taskId returns 404 and changes nothing", async () => {
    const alice = await prisma.user.create({
      data: { nickname: "alice_task", points: 0, birthYear: 2000 },
    });
    const bob = await prisma.user.create({
      data: { nickname: "bob_task", points: 50, birthYear: 2000 },
    });

    const aliceGoal = await prisma.goal.create({
      data: {
        userId: alice.id,
        category: "study",
        petSpecies: "cat",
        petName: "앨리스냥",
        title: "앨리스 공부",
        status: "active",
      },
    });

    const aliceTask = await prisma.task.create({
      data: {
        goalId: aliceGoal.id,
        title: "앨리스의 비밀 할일",
        difficulty: 1,
        points: 10,
        status: "todo",
        phase: 1,
        dueDate: new Date(),
      },
    });

    // Bob tries to complete Alice's task
    const resComp = await post(completeTask, {
      nickname: "bob_task",
      taskId: aliceTask.id,
    });
    expect(resComp.status).toBe(404);
    expect(resComp.json.ok).toBe(false);

    // Bob tries to update Alice's task
    const resUpd = await post(updateTask, {
      nickname: "bob_task",
      taskId: aliceTask.id,
      title: "밥이 가로챈 할일",
    });
    expect(resUpd.status).toBe(404);
    expect(resUpd.json.ok).toBe(false);

    // Alice's task is still unchanged
    const taskCheck = await prisma.task.findUnique({ where: { id: aliceTask.id } });
    expect(taskCheck?.status).toBe("todo");
    expect(taskCheck?.title).toBe("앨리스의 비밀 할일");

    // Bob's points didn't change
    const bobCheck = await prisma.user.findUnique({ where: { id: bob.id } });
    expect(bobCheck?.points).toBe(50);
  });

  it("tasks_add_and_update and GET /api/tasks summary", async () => {
    const user = await prisma.user.create({
      data: { nickname: "task_crud_user", birthYear: 2000 },
    });
    const goal = await prisma.goal.create({
      data: {
        userId: user.id,
        category: "study",
        petSpecies: "cat",
        petName: "냥",
        title: "목표",
        status: "active",
      },
    });
    await prisma.user.update({
      where: { id: user.id },
      data: { activeGoalId: goal.id },
    });

    // Add task
    const addRes = await post(addTask, {
      nickname: user.nickname,
      title: "새로운 할 일",
      difficulty: 2,
    });
    expect(addRes.status).toBe(200);
    expect(addRes.json.ok).toBe(true);
    expect(addRes.json.task.points).toBe(20);
    const taskId = addRes.json.task.id;

    // Update task
    const updateRes = await post(updateTask, {
      nickname: user.nickname,
      taskId,
      difficulty: 3,
      status: "done",
    });
    expect(updateRes.status).toBe(200);
    expect(updateRes.json.ok).toBe(true);
    expect(updateRes.json.task.points).toBe(30);
    expect(updateRes.json.task.status).toBe("done");

    // List tasks
    const req = new Request(`http://localhost:3000/api/tasks?nickname=${user.nickname}`);
    const listRes = await getTasks(req);
    expect(listRes.status).toBe(200);
    const listJson = await listRes.json();
    expect(listJson.ok).toBe(true);
    expect(listJson.tasks.length).toBe(1);
    expect(listJson.summary.done).toBe(1);
    expect(listJson.summary.total).toBe(1);
  });
});
