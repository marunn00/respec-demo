import fs from "fs";
import path from "path";
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { resetDb, createJsonRequest, prisma } from "../helpers/db";

import { POST as enterPost } from "@/app/api/users/enter/route";
import { POST as petsPost } from "@/app/api/pets/route";
import { POST as petTasksPost } from "@/app/api/pets/[id]/tasks/route";
import { PATCH as taskPatch, DELETE as taskDelete } from "@/app/api/tasks/[id]/route";
import { POST as taskCompletePost } from "@/app/api/tasks/[id]/complete/route";

const VALID_PNG_BYTES = Uint8Array.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
]);

describe("tasks and optional proof bonus API", () => {
  const createdUploadPaths: string[] = [];

  beforeEach(async () => {
    await resetDb();
  });

  afterEach(async () => {
    for (const rel of createdUploadPaths.splice(0)) {
      const fullPath = path.join(process.cwd(), "public", rel.replace(/^\/+/, ""));
      await fs.promises.rm(fullPath, { force: true }).catch(() => {});
    }
  });

  async function setupUserAndPet(nickname = "demoUser") {
    await enterPost(
      createJsonRequest("http://localhost/api/users/enter", {
        nickname,
        birthYear: 1998,
      })
    );
    const petRes = await petsPost(
      createJsonRequest("http://localhost/api/pets", {
        nickname,
        track: "goal",
        category: "study",
        name: "루미",
        species: "fox",
      })
    );
    const { pet } = await petRes.json();
    return pet;
  }

  async function createTaskForPet(nickname: string, petId: number, difficulty = 1) {
    const res = await petTasksPost(
      createJsonRequest(`http://localhost/api/pets/${petId}/tasks`, {
        nickname,
        title: `테스트 태스크 d=${difficulty}`,
        difficulty,
      }),
      { params: Promise.resolve({ id: String(petId) }) }
    );
    expect(res.status).toBe(201);
    const { task } = await res.json();
    return task;
  }

  it("complete_task_grants_base_points_and_xp_once", async () => {
    const pet = await setupUserAndPet("runner");
    const task = await createTaskForPet("runner", pet.id, 1);

    const firstRes = await taskCompletePost(
      createJsonRequest(`http://localhost/api/tasks/${task.id}/complete`, {
        nickname: "runner",
      }),
      { params: Promise.resolve({ id: String(task.id) }) }
    );
    expect(firstRes.status).toBe(200);
    const first = await firstRes.json();
    expect(first.ok).toBe(true);
    expect(first.alreadyCompleted).toBe(false);
    expect(first.bonusApplied).toBe(false);
    expect(first.rewardPoints).toBe(10);
    expect(first.rewardXp).toBe(25);
    expect(first.points).toBe(10);
    expect(first.xp).toBe(25);
    expect(first.streak).toBe(1);

    const secondRes = await taskCompletePost(
      createJsonRequest(`http://localhost/api/tasks/${task.id}/complete`, {
        nickname: "runner",
      }),
      { params: Promise.resolve({ id: String(task.id) }) }
    );
    expect(secondRes.status).toBe(200);
    const second = await secondRes.json();
    expect(second.ok).toBe(true);
    expect(second.alreadyCompleted).toBe(true);
    expect(second.rewardPoints).toBe(0);
    expect(second.rewardXp).toBe(0);
    expect(second.points).toBe(10);
    expect(second.xp).toBe(25);

    const logs = await prisma.pointLog.findMany({ where: { taskId: task.id } });
    expect(logs).toHaveLength(1);
  });

  it("concurrent_complete_pays_once", async () => {
    const pet = await setupUserAndPet("concurrent");
    const task = await createTaskForPet("concurrent", pet.id, 2);

    const responses = await Promise.all(
      Array.from({ length: 5 }, () =>
        taskCompletePost(
          createJsonRequest(`http://localhost/api/tasks/${task.id}/complete`, {
            nickname: "concurrent",
          }),
          { params: Promise.resolve({ id: String(task.id) }) }
        )
      )
    );

    const payloads = await Promise.all(
      responses.map(async (r) => {
        expect(r.status).toBe(200);
        return r.json();
      })
    );

    const freshCompletions = payloads.filter((p) => p.alreadyCompleted === false);
    const duplicateCompletions = payloads.filter((p) => p.alreadyCompleted === true);
    expect(freshCompletions).toHaveLength(1);
    expect(duplicateCompletions).toHaveLength(4);

    const logs = await prisma.pointLog.findMany({ where: { taskId: task.id } });
    expect(logs).toHaveLength(1);
    expect(logs[0].delta).toBe(20);

    const user = await prisma.user.findUnique({ where: { nickname: "concurrent" } });
    const updatedPet = await prisma.pet.findUnique({ where: { id: pet.id } });
    expect(user?.points).toBe(20);
    expect(updatedPet?.xp).toBe(40);
  });

  it("optional_reflection_or_photo_grants_50_percent_bonus", async () => {
    const pet = await setupUserAndPet("proofer");
    const tReflection = await createTaskForPet("proofer", pet.id, 2);
    const tPhoto = await createTaskForPet("proofer", pet.id, 2);

    // 1) Text reflection bonus: difficulty 2 = base 20P / 40XP -> 30P / 60XP
    const refRes = await taskCompletePost(
      createJsonRequest(`http://localhost/api/tasks/${tReflection.id}/complete`, {
        nickname: "proofer",
        reflectionText: "오늘 핵심 어휘 40개 모두 암기 완료!",
      }),
      { params: Promise.resolve({ id: String(tReflection.id) }) }
    );
    expect(refRes.status).toBe(200);
    const refData = await refRes.json();
    expect(refData.bonusApplied).toBe(true);
    expect(refData.rewardPoints).toBe(30);
    expect(refData.rewardXp).toBe(60);
    expect(refData.points).toBe(30);
    expect(refData.xp).toBe(60);
    expect(refData.pet.level).toBe(2); // Math.floor(60 / 50) + 1 = 2

    // 2) Valid PNG multipart upload bonus: +30P / +60XP -> total 60P / 120XP (Lv.3)
    const form = new FormData();
    form.set("nickname", "proofer");
    form.set(
      "proofImage",
      new File([VALID_PNG_BYTES], "proof.png", { type: "image/png" })
    );

    const photoRes = await taskCompletePost(
      new Request(`http://localhost/api/tasks/${tPhoto.id}/complete`, {
        method: "POST",
        body: form,
      }),
      { params: Promise.resolve({ id: String(tPhoto.id) }) }
    );
    expect(photoRes.status).toBe(200);
    const photoData = await photoRes.json();
    expect(photoData.bonusApplied).toBe(true);
    expect(photoData.rewardPoints).toBe(30);
    expect(photoData.rewardXp).toBe(60);
    expect(photoData.points).toBe(60);
    expect(photoData.xp).toBe(120);
    expect(photoData.pet.level).toBe(3);

    const savedTask = await prisma.task.findUnique({ where: { id: tPhoto.id } });
    expect(savedTask?.proofImagePath).toMatch(/^\/uploads\/proofs\/.+\.png$/);
    if (savedTask?.proofImagePath) {
      createdUploadPaths.push(savedTask.proofImagePath);
    }
  });

  it("rejects_invalid_or_oversized_upload", async () => {
    const pet = await setupUserAndPet("badfile");
    const task = await createTaskForPet("badfile", pet.id, 1);

    // 1) Invalid magic bytes (.exe MZ header)
    const exeForm = new FormData();
    exeForm.set("nickname", "badfile");
    exeForm.set(
      "proofImage",
      new File([new Uint8Array([0x4d, 0x5a, 0x90, 0x00])], "evil.exe", {
        type: "application/octet-stream",
      })
    );
    const exeRes = await taskCompletePost(
      new Request(`http://localhost/api/tasks/${task.id}/complete`, {
        method: "POST",
        body: exeForm,
      }),
      { params: Promise.resolve({ id: String(task.id) }) }
    );
    expect(exeRes.status).toBe(400);
    const exeData = await exeRes.json();
    expect(exeData.ok).toBe(false);

    // 2) Oversized (> 5MB)
    const bigBuf = new Uint8Array(5 * 1024 * 1024 + 1);
    bigBuf.set(VALID_PNG_BYTES, 0);
    const bigForm = new FormData();
    bigForm.set("nickname", "badfile");
    bigForm.set(
      "proofImage",
      new File([bigBuf], "huge.png", { type: "image/png" })
    );
    const bigRes = await taskCompletePost(
      new Request(`http://localhost/api/tasks/${task.id}/complete`, {
        method: "POST",
        body: bigForm,
      }),
      { params: Promise.resolve({ id: String(task.id) }) }
    );
    expect(bigRes.status).toBe(400);
    const bigData = await bigRes.json();
    expect(bigData.ok).toBe(false);

    const untouched = await prisma.task.findUnique({ where: { id: task.id } });
    expect(untouched?.status).toBe("todo");
  });

  it("cross_user_task_complete_returns_404", async () => {
    const ownerPet = await setupUserAndPet("owner");
    const task = await createTaskForPet("owner", ownerPet.id, 1);

    await enterPost(
      createJsonRequest("http://localhost/api/users/enter", {
        nickname: "intruder",
        birthYear: 1995,
      })
    );

    const completeRes = await taskCompletePost(
      createJsonRequest(`http://localhost/api/tasks/${task.id}/complete`, {
        nickname: "intruder",
      }),
      { params: Promise.resolve({ id: String(task.id) }) }
    );
    expect(completeRes.status).toBe(404);

    const patchRes = await taskPatch(
      createJsonRequest(
        `http://localhost/api/tasks/${task.id}`,
        { nickname: "intruder", title: "변조" },
        "PATCH"
      ),
      { params: Promise.resolve({ id: String(task.id) }) }
    );
    expect(patchRes.status).toBe(404);

    const delRes = await taskDelete(
      new Request(`http://localhost/api/tasks/${task.id}?nickname=intruder`, {
        method: "DELETE",
      }),
      { params: Promise.resolve({ id: String(task.id) }) }
    );
    expect(delRes.status).toBe(404);
  });

  it("rejects PATCH status=done and rejects status/difficulty edits on completed tasks", async () => {
    const pet = await setupUserAndPet("patchguard");
    const task = await createTaskForPet("patchguard", pet.id, 1);

    // 1) Cannot bypass /complete by patching status="done"
    const patchDoneRes = await taskPatch(
      createJsonRequest(
        `http://localhost/api/tasks/${task.id}`,
        { nickname: "patchguard", status: "done" },
        "PATCH"
      ),
      { params: Promise.resolve({ id: String(task.id) }) }
    );
    expect(patchDoneRes.status).toBe(400);

    // Allowed: todo <-> skipped and title/difficulty edits on non-done task
    const skipRes = await taskPatch(
      createJsonRequest(
        `http://localhost/api/tasks/${task.id}`,
        { nickname: "patchguard", status: "skipped", difficulty: 2 },
        "PATCH"
      ),
      { params: Promise.resolve({ id: String(task.id) }) }
    );
    expect(skipRes.status).toBe(200);
    const skipped = await skipRes.json();
    expect(skipped.task.status).toBe("skipped");
    expect(skipped.task.difficulty).toBe(2);
    expect(skipped.task.points).toBe(20);

    const todoRes = await taskPatch(
      createJsonRequest(
        `http://localhost/api/tasks/${task.id}`,
        { nickname: "patchguard", status: "todo" },
        "PATCH"
      ),
      { params: Promise.resolve({ id: String(task.id) }) }
    );
    expect(todoRes.status).toBe(200);

    // Complete task legitimately via /complete
    const completeRes = await taskCompletePost(
      createJsonRequest(`http://localhost/api/tasks/${task.id}/complete`, {
        nickname: "patchguard",
      }),
      { params: Promise.resolve({ id: String(task.id) }) }
    );
    expect(completeRes.status).toBe(200);

    // 2) Cannot mutate status or difficulty after completion
    const revertStatusRes = await taskPatch(
      createJsonRequest(
        `http://localhost/api/tasks/${task.id}`,
        { nickname: "patchguard", status: "todo" },
        "PATCH"
      ),
      { params: Promise.resolve({ id: String(task.id) }) }
    );
    expect([400, 409]).toContain(revertStatusRes.status);

    const mutateDifficultyRes = await taskPatch(
      createJsonRequest(
        `http://localhost/api/tasks/${task.id}`,
        { nickname: "patchguard", difficulty: 3 },
        "PATCH"
      ),
      { params: Promise.resolve({ id: String(task.id) }) }
    );
    expect([400, 409]).toContain(mutateDifficultyRes.status);
  });

  it("increments streak only on consecutive days, resets after >=2 day gap, and backs seeded demo streak", async () => {
    // 1. Consecutive day: prior done task yesterday -> streak 4 -> 5
    const consecutivePet = await setupUserAndPet("consec_user");
    await prisma.pet.update({
      where: { id: consecutivePet.id },
      data: { streak: 4 },
    });
    const now = new Date();
    const yesterday = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() - 1,
      18,
      0,
      0
    );
    await prisma.task.create({
      data: {
        petId: consecutivePet.id,
        title: "어제 완료한 일",
        difficulty: 1,
        points: 10,
        status: "done",
        completedAt: yesterday,
      },
    });
    const todayTask = await createTaskForPet("consec_user", consecutivePet.id, 1);
    const consecRes = await taskCompletePost(
      createJsonRequest(`http://localhost/api/tasks/${todayTask.id}/complete`, {
        nickname: "consec_user",
      }),
      { params: Promise.resolve({ id: String(todayTask.id) }) }
    );
    expect(consecRes.status).toBe(200);
    const consecJson = await consecRes.json();
    expect(consecJson.streak).toBe(5);

    // 2. Non-consecutive >=2-day gap: latest prior done task 2 days ago -> streak resets to 1
    const gapPet = await setupUserAndPet("gap_user");
    await prisma.pet.update({
      where: { id: gapPet.id },
      data: { streak: 4 },
    });
    const twoDaysAgo = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() - 2,
      23,
      30,
      0
    );
    await prisma.task.create({
      data: {
        petId: gapPet.id,
        title: "이틀 전 완료한 일",
        difficulty: 1,
        points: 10,
        status: "done",
        completedAt: twoDaysAgo,
      },
    });
    const gapTask = await createTaskForPet("gap_user", gapPet.id, 1);
    const gapRes = await taskCompletePost(
      createJsonRequest(`http://localhost/api/tasks/${gapTask.id}/complete`, {
        nickname: "gap_user",
      }),
      { params: Promise.resolve({ id: String(gapTask.id) }) }
    );
    expect(gapRes.status).toBe(200);
    const gapJson = await gapRes.json();
    expect(gapJson.streak).toBe(1);

    // 3. Seeded demo baseline: lumi keeps todo=3, xp=195, streak=4 -> 1st completion yields streak=5
    await resetDb();
    const { seedDatabase } = await import("../../prisma/seed");
    await seedDatabase();
    const demo = await prisma.user.findUniqueOrThrow({ where: { nickname: "demo" } });
    const lumi = await prisma.pet.findFirstOrThrow({
      where: { userId: demo.id, category: "study" },
    });
    const lumiTodos = await prisma.task.findMany({
      where: { petId: lumi.id, status: "todo" },
      orderBy: { id: "asc" },
    });
    expect(lumiTodos).toHaveLength(3);
    expect(lumi.xp).toBe(195);
    expect(lumi.streak).toBe(4);

    const lumiCompleteRes = await taskCompletePost(
      createJsonRequest(`http://localhost/api/tasks/${lumiTodos[0].id}/complete`, {
        nickname: "demo",
      }),
      { params: Promise.resolve({ id: String(lumiTodos[0].id) }) }
    );
    expect(lumiCompleteRes.status).toBe(200);
    const lumiCompleteJson = await lumiCompleteRes.json();
    expect(lumiCompleteJson.streak).toBe(5);
  });
});
