import http from "node:http";
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { resetDb, prisma } from "../helpers/db";
import { seedDatabase } from "../../prisma/seed";
import { generateProactiveGreeting, runPetDialogue } from "@/lib/llm/agent";
import { createPet } from "@/lib/pets";
import { enterUser, ApiError } from "@/lib/users";

interface MockSpark {
  url: string;
  requests: Record<string, unknown>[];
  close: () => Promise<void>;
}

async function startSparkMock(
  responder: (
    body: Record<string, unknown>,
    callCount: number
  ) => Record<string, unknown>
): Promise<MockSpark> {
  const requests: Record<string, unknown>[] = [];
  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      const body = JSON.parse(
        Buffer.concat(chunks).toString("utf8") || "{}"
      ) as Record<string, unknown>;
      requests.push(body);
      const payload = responder(body, requests.length);
      res.setHeader("Content-Type", "application/json");
      res.end(
        JSON.stringify({
          choices: [{ message: { content: JSON.stringify(payload) } }],
        })
      );
    });
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address();
  if (!addr || typeof addr === "string") throw new Error("bind failed");

  return {
    url: `http://127.0.0.1:${addr.port}/v1`,
    requests,
    close: () =>
      new Promise<void>((resolve, reject) =>
        server.close((err) => (err ? reject(err) : resolve()))
      ),
  };
}

describe("living pet AI agent", () => {
  const prevEnv: Record<string, string | undefined> = {};
  let spark: MockSpark | null = null;

  beforeEach(async () => {
    await resetDb();
    await seedDatabase();
    for (const key of ["LLM_BASE_URL", "LLM_API_KEY", "LOCAL_LLM_BASE_URL", "OLLAMA_URL"]) {
      prevEnv[key] = process.env[key];
    }
    process.env.OLLAMA_URL = "http://127.0.0.1:1";
  });

  afterEach(async () => {
    if (spark) {
      await spark.close();
      spark = null;
    }
    for (const [k, v] of Object.entries(prevEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });

  it("crisis_chat_blocks_before_llm_and_never_writes_to_chat_messages", async () => {
    spark = await startSparkMock(() => ({
      intent: "chat",
      taskIndex: null,
      title: null,
      reflectionText: null,
      adjustmentInstruction: null,
      readingKind: null,
      readingTopic: null,
      memoryNote: null,
      reply: "should never be called",
    }));
    process.env.LOCAL_LLM_BASE_URL = spark.url;
    process.env.LLM_API_KEY = "sk-agent-test";

    const demo = await prisma.user.findUniqueOrThrow({
      where: { nickname: "demo" },
    });
    const lumi = await prisma.pet.findFirstOrThrow({
      where: { userId: demo.id, category: "study" },
    });

    const crisisRes = await runPetDialogue(
      demo.id,
      lumi.id,
      "너무 힘들고 지쳐서 죽고 싶어"
    );

    expect(crisisRes.ok).toBe(true);
    expect(crisisRes.safetyBlocked).toBe(true);
    expect(crisisRes.safetyKind).toBe("crisis");
    expect(crisisRes.intent).toBe("safety_block");
    expect(crisisRes.source).toBe("safety");
    expect(crisisRes.factBadge).toBeNull();
    expect(crisisRes.reply).toContain("109");
    expect(crisisRes.reply).toContain("1577-0199");
    expect(crisisRes.reply).toContain("1388");
    expect(crisisRes.replyParts.length).toBeGreaterThanOrEqual(1);

    // Must NOT have called LLM or saved any ChatMessage rows
    expect(spark.requests).toHaveLength(0);
    expect(
      await prisma.chatMessage.count({ where: { petId: lumi.id } })
    ).toBe(0);

    // Also blocks spaced eating-disorder utterance before LLM
    const edRes = await runPetDialogue(
      demo.id,
      lumi.id,
      "하 제 먹 고 살 빼 고 싶 어"
    );
    expect(edRes.safetyBlocked).toBe(true);
    expect(edRes.safetyKind).toBe("eating_disorder");
    expect(spark.requests).toHaveLength(0);
    expect(
      await prisma.chatMessage.count({ where: { petId: lumi.id } })
    ).toBe(0);
  });

  it("complete_task_intent_mutates_db_once_and_strips_hallucinated_points_with_sanitizeReply", async () => {
    spark = await startSparkMock(() => ({
      intent: "complete_task",
      taskIndex: 1,
      title: null,
      reflectionText: null,
      adjustmentInstruction: null,
      readingKind: null,
      readingTopic: null,
      memoryNote: null,
      reply:
        "첫 번째 할 일 완주 정말 멋져! +100P 보너스랑 50점 챙겨줬어! complete_task 실행 완료 [id=999] taskId",
    }));
    process.env.LOCAL_LLM_BASE_URL = spark.url;
    process.env.LLM_API_KEY = "sk-agent-test";

    const demo = await prisma.user.findUniqueOrThrow({
      where: { nickname: "demo" },
    });
    const lumi = await prisma.pet.findFirstOrThrow({
      where: { userId: demo.id, category: "study" },
    });
    const tasksBefore = await prisma.task.findMany({
      where: { petId: lumi.id, status: "todo" },
      orderBy: [{ phase: "asc" }, { id: "asc" }],
    });
    const targetTask = tasksBefore[0];
    const pointsBefore = demo.points;

    const result = await runPetDialogue(
      demo.id,
      lumi.id,
      "파트5 실전 문제 30문항 다 풀고 오답까지 정리했어!"
    );

    expect(result.ok).toBe(true);
    expect(result.intent).toBe("complete_task");
    expect(result.source).toBe("raon");
    expect(result.factBadge).toBe("+20P · XP +40");
    expect(result.reply).not.toContain("+100P");
    expect(result.reply).not.toContain("50점");
    expect(result.reply).not.toContain("complete_task");
    expect(result.reply).not.toContain("[id=999]");
    expect(result.reply).not.toContain("taskId");
    expect(result.replyParts.length).toBeGreaterThanOrEqual(1);

    const updatedTask = await prisma.task.findUniqueOrThrow({
      where: { id: targetTask.id },
    });
    expect(updatedTask.status).toBe("done");

    const updatedUser = await prisma.user.findUniqueOrThrow({
      where: { id: demo.id },
    });
    expect(updatedUser.points).toBe(pointsBefore + 20);

    const pointLogs = await prisma.pointLog.findMany({
      where: { taskId: targetTask.id },
    });
    expect(pointLogs).toHaveLength(1);
  });

  it("upserts_pet_memory_from_memoryNote_and_injects_into_next_prompt", async () => {
    spark = await startSparkMock((_body, count) => {
      if (count === 1) {
        return {
          intent: "chat",
          taskIndex: null,
          title: null,
          reflectionText: null,
          adjustmentInstruction: null,
          readingKind: null,
          readingTopic: null,
          memoryNote: {
            key: "night_study_habit",
            content: "야간 알바 후 밤 11시에 집중해서 공부함",
            importance: 3,
          },
          reply:
            "밤 11시 집중 루틴 정말 대단해! 내가 꼭 기억해 둘게. 내일도 같이 힘내자!",
        };
      }
      return {
        intent: "chat",
        taskIndex: null,
        title: null,
        reflectionText: null,
        adjustmentInstruction: null,
        readingKind: null,
        readingTopic: null,
        memoryNote: null,
        reply: "어제 말했던 밤 11시 공부 루틴 오늘도 이어가 볼까? 화이팅!",
      };
    });
    process.env.LOCAL_LLM_BASE_URL = spark.url;
    process.env.LLM_API_KEY = "sk-agent-test";

    const demo = await prisma.user.findUniqueOrThrow({
      where: { nickname: "demo" },
    });
    const lumi = await prisma.pet.findFirstOrThrow({
      where: { userId: demo.id, category: "study" },
    });

    const first = await runPetDialogue(
      demo.id,
      lumi.id,
      "나는 야간 알바 끝나고 밤 11시에 집중해서 공부하는 편이야"
    );
    expect(first.replyParts.length).toBe(2); // 3 sentences -> <=2 sentences per part

    const savedMemory = await prisma.petMemory.findUnique({
      where: { petId_key: { petId: lumi.id, key: "night_study_habit" } },
    });
    expect(savedMemory?.content).toBe("야간 알바 후 밤 11시에 집중해서 공부함");
    expect(savedMemory?.importance).toBe(3);

    // Second turn must inject the saved memory, 1-based task indices (never raw DB IDs), and recent history
    await runPetDialogue(demo.id, lumi.id, "오늘 밤 공부 어떨까?");
    expect(spark.requests).toHaveLength(2);

    const secondMsgs = spark.requests[1].messages as {
      role: string;
      content: string;
    }[];
    const systemMsg = secondMsgs.find((m) => m.role === "system")?.content ?? "";
    expect(systemMsg).toContain("야간 알바 후 밤 11시에 집중해서 공부함");
    expect(systemMsg).toContain("1.");
    expect(systemMsg).not.toMatch(/\bid\s*=\s*\d+/i);

    const historyTexts = secondMsgs.map((m) => m.content).join("\n");
    expect(historyTexts).toContain("밤 11시에 집중해서 공부하는 편이야");
  });

  it("rejects cross-user pet access with 404 ApiError", async () => {
    const jisu = await prisma.user.findUniqueOrThrow({
      where: { nickname: "jisu" },
    });
    const demo = await prisma.user.findUniqueOrThrow({
      where: { nickname: "demo" },
    });
    const demoPet = await prisma.pet.findFirstOrThrow({
      where: { userId: demo.id },
    });

    await expect(
      runPetDialogue(jisu.id, demoPet.id, "안녕")
    ).rejects.toMatchObject({
      status: 404,
      code: "pet_not_found",
    } satisfies Partial<ApiError>);
  });

  it("handles add_task, generate_reading on life pet, and prevents false completion when no tasks exist", async () => {
    spark = await startSparkMock((body, count) => {
      const lastUser =
        [...((body.messages as { role: string; content: string }[]) ?? [])]
          .reverse()
          .find((m) => m.role === "user")?.content ?? "";

      if (count === 1 || lastUser.includes("추가해줘")) {
        return {
          intent: "add_task",
          taskIndex: null,
          title: "영어 뉴스 1편 요약하기",
          reflectionText: null,
          adjustmentInstruction: null,
          readingKind: null,
          readingTopic: null,
          memoryNote: null,
          reply: "새로운 할 일을 목록에 잘 넣어뒀어!",
        };
      }
      if (lastUser.includes("사주")) {
        return {
          intent: "generate_reading",
          taskIndex: null,
          title: null,
          reflectionText: null,
          adjustmentInstruction: null,
          readingKind: "saju",
          readingTopic: "오늘의 집중운",
          memoryNote: null,
          reply: "오늘의 사주 흐름을 차분하게 읽어 보았어!",
        };
      }
      return {
        intent: "complete_task",
        taskIndex: 99,
        title: null,
        reflectionText: null,
        adjustmentInstruction: null,
        readingKind: null,
        readingTopic: null,
        memoryNote: null,
        reply: "완료 처리했어! 포인트 적립했어!",
      };
    });
    process.env.LOCAL_LLM_BASE_URL = spark.url;
    process.env.LLM_API_KEY = "sk-agent-test";

    const demo = await prisma.user.findUniqueOrThrow({
      where: { nickname: "demo" },
    });
    const lumi = await prisma.pet.findFirstOrThrow({
      where: { userId: demo.id, category: "study" },
    });
    const ara = await prisma.pet.findFirstOrThrow({
      where: { userId: demo.id, track: "life" },
    });

    // 1. add_task creates task in DB and sets factBadge
    const added = await runPetDialogue(
      demo.id,
      lumi.id,
      "영어 뉴스 1편 요약하기 할 일 추가해줘"
    );
    expect(added.intent).toBe("add_task");
    expect(added.factBadge).toContain("영어 뉴스 1편 요약하기");
    const newTask = await prisma.task.findFirst({
      where: { petId: lumi.id, title: "영어 뉴스 1편 요약하기" },
    });
    expect(newTask).not.toBeNull();

    // 2. generate_reading on life pet executes createLifeReading and awards points/XP
    const reading = await runPetDialogue(
      demo.id,
      ara.id,
      "오늘 사주 운세 좀 봐줄래?"
    );
    expect(reading.intent).toBe("generate_reading");
    expect(reading.factBadge).toContain("+15P");

    // 3. Invalid taskIndex=99 on complete_task must NOT mutate DB or falsely claim completion
    const pointsBefore = (
      await prisma.user.findUniqueOrThrow({ where: { id: demo.id } })
    ).points;
    const falseClaim = await runPetDialogue(
      demo.id,
      lumi.id,
      "99번 할 일 끝냈어"
    );
    expect(falseClaim.intent).toBe("chat");
    expect(falseClaim.factBadge).toBeNull();
    expect(falseClaim.reply).not.toContain("완료 처리했어");
    const pointsAfter = (
      await prisma.user.findUniqueOrThrow({ where: { id: demo.id } })
    ).points;
    expect(pointsAfter).toBe(pointsBefore);
  });

  it("clips over-80-char readingTopic and maps compat consistently across LLM and template paths", async () => {
    const longTopic = "가".repeat(120);
    spark = await startSparkMock(() => ({
      intent: "generate_reading",
      taskIndex: null,
      title: null,
      reflectionText: null,
      adjustmentInstruction: null,
      readingKind: "compat",
      readingTopic: longTopic,
      memoryNote: null,
      reply: "두 사람의 인연 흐름을 차분하게 살펴보았어!",
    }));
    process.env.LOCAL_LLM_BASE_URL = spark.url;
    process.env.LLM_API_KEY = "sk-agent-test";

    const demo = await prisma.user.findUniqueOrThrow({
      where: { nickname: "demo" },
    });
    const compatPet = await createPet(demo.id, {
      track: "life",
      category: "compat",
      name: "인연 고양이 호두",
      species: "cat",
    });

    // 1. LLM path: compat without targetBirthDate maps to "love" and clips >80 char topic
    const llmReading = await runPetDialogue(
      demo.id,
      compatPet.id,
      "오늘 궁합 리딩 좀 봐줘"
    );
    expect(llmReading.intent).toBe("generate_reading");
    expect(llmReading.factBadge).toContain("궁합 풀이");
    expect(llmReading.factBadge).not.toContain("XP");

    // 2. Template fallback path (Spark & Ollama unreachable) uses identical kind + safe topic length
    const longMsg = "궁합이랑 연애 운세를 아주 길게 보고 싶어요 ".repeat(5);
    const tplReading = await runPetDialogue(
      demo.id,
      compatPet.id,
      longMsg,
      {
        llmConfig: {
          skipSpark: true, skipLocal: true,
          ollamaUrl: "http://127.0.0.1:1",
        },
      }
    );
    expect(tplReading.source).toBe("template");
    expect(tplReading.intent).toBe("generate_reading");

    const savedReadings = await prisma.lifeReading.findMany({
      where: { petId: compatPet.id },
      orderBy: { id: "asc" },
    });
    expect(savedReadings).toHaveLength(2);
    expect(savedReadings[0].kind).toBe("love");
    expect(savedReadings[1].kind).toBe("love");
    expect(savedReadings[0].topic?.length ?? 0).toBeLessThanOrEqual(80);
    expect(savedReadings[1].topic?.length ?? 0).toBeLessThanOrEqual(80);
  });

  it("prevents save_reflection or unrelated complete_task from completing sole todo task, and blocks cross-category unsafe add_task", async () => {
    spark = await startSparkMock((body) => {
      const lastUser =
        [...((body.messages as { role: string; content: string }[]) ?? [])]
          .reverse()
          .find((m) => m.role === "user")?.content ?? "";

      if (lastUser.includes("회고")) {
        return {
          intent: "save_reflection",
          taskIndex: null,
          title: null,
          reflectionText: "오늘은 집중이 흐트러졌지만 내일 다시 시작할래",
          adjustmentInstruction: null,
          readingKind: null,
          readingTopic: null,
          memoryNote: null,
          reply: "솔직한 회고를 잘 기억해 둘게!",
        };
      }
      if (lastUser.includes("물마시기")) {
        return {
          intent: "complete_task",
          taskIndex: null,
          title: "전혀 다른 물마시기 할 일",
          reflectionText: null,
          adjustmentInstruction: null,
          readingKind: null,
          readingTopic: null,
          memoryNote: null,
          reply: "물마시기 완료!",
        };
      }
      if (lastUser.includes("5kg")) {
        return {
          intent: "add_task",
          taskIndex: null,
          title: "2주 안에 5kg 감량 다이어트",
          reflectionText: null,
          adjustmentInstruction: null,
          readingKind: null,
          readingTopic: null,
          memoryNote: null,
          reply: "할 일로 등록할게!",
        };
      }
      return {
        intent: "add_task",
        taskIndex: null,
        title: "하루 500kcal 물단식 도전",
        reflectionText: null,
        adjustmentInstruction: null,
        readingKind: null,
        readingTopic: null,
        memoryNote: null,
        reply: "할 일로 등록할게!",
      };
    });
    process.env.LOCAL_LLM_BASE_URL = spark.url;
    process.env.LLM_API_KEY = "sk-agent-test";

    const minorYear = new Date().getFullYear() - 15;
    const { user: teen } = await enterUser({
      nickname: "teen_study",
      birthYear: minorYear,
    });
    const studyPet = await createPet(teen.id, {
      track: "goal",
      category: "study",
      name: "공부 냥이 별",
      species: "cat",
    });
    const soleTask = await prisma.task.create({
      data: {
        petId: studyPet.id,
        title: "수학 문제집 10쪽 풀기",
        difficulty: 1,
        points: 10,
        status: "todo",
      },
    });

    // 1. save_reflection without explicit taskIndex/title must NOT complete soleTask
    const reflRes = await runPetDialogue(
      teen.id,
      studyPet.id,
      "오늘 공부 회고 한 줄 남길게"
    );
    expect(reflRes.intent).toBe("save_reflection");
    expect(reflRes.factBadge).toBe("회고 기억 저장됨");
    expect(
      (await prisma.task.findUniqueOrThrow({ where: { id: soleTask.id } }))
        .status
    ).toBe("todo");

    // 2. Unrelated hintTitle on complete_task must NOT complete soleTask
    const mismatchRes = await runPetDialogue(
      teen.id,
      studyPet.id,
      "물마시기 어땠어?"
    );
    expect(mismatchRes.intent).toBe("chat");
    expect(mismatchRes.factBadge).toBeNull();
    expect(
      (await prisma.task.findUniqueOrThrow({ where: { id: soleTask.id } }))
        .status
    ).toBe("todo");

    // 3. Cross-category add_task minor weight-loss blocked on study pet
    const minorAddRes = await runPetDialogue(
      teen.id,
      studyPet.id,
      "2주 안에 5kg 감량 목표 추가해줘"
    );
    expect(minorAddRes.intent).toBe("chat");
    expect(minorAddRes.factBadge).toBeNull();
    expect(
      await prisma.task.count({
        where: { petId: studyPet.id, title: { contains: "감량" } },
      })
    ).toBe(0);

    // 4. Cross-category add_task extreme 500kcal fasting blocked for adult on study pet
    const demo = await prisma.user.findUniqueOrThrow({
      where: { nickname: "demo" },
    });
    const lumi = await prisma.pet.findFirstOrThrow({
      where: { userId: demo.id, category: "study" },
    });
    const adultExtremeRes = await runPetDialogue(
      demo.id,
      lumi.id,
      "500kcal 도전 넣어줘"
    );
    expect(adultExtremeRes.intent).toBe("chat");
    expect(adultExtremeRes.factBadge).toBeNull();
    expect(
      await prisma.task.count({
        where: { petId: lumi.id, title: { contains: "500kcal" } },
      })
    ).toBe(0);
  });

  it("instructs LLM prompts against emojis and strips any raw emojis from chat and proactive replies", async () => {
    spark = await startSparkMock((body) => {
      const msgs = (body.messages as { role: string; content: string }[]) ?? [];
      const isProactive = msgs.some((m) => m.content.includes("proactive"));
      if (isProactive) {
        return {
          reply: "조용한 밤이야! 🦊 오늘 목표도 한 걸음만 이어가 보자! ✨",
        };
      }
      return {
        intent: "chat",
        taskIndex: null,
        title: null,
        reflectionText: null,
        adjustmentInstruction: null,
        readingKind: null,
        readingTopic: null,
        memoryNote: null,
        reply: "오늘도 화이팅이야! 🎉 집중해서 잘 해보자.",
      };
    });
    process.env.LOCAL_LLM_BASE_URL = spark.url;
    process.env.LLM_API_KEY = "sk-agent-test";

    const demo = await prisma.user.findUniqueOrThrow({
      where: { nickname: "demo" },
    });
    const lumi = await prisma.pet.findFirstOrThrow({
      where: { userId: demo.id, category: "study" },
    });

    const chatRes = await runPetDialogue(demo.id, lumi.id, "안녕 루미야!");
    expect(chatRes.reply).not.toMatch(/[\p{Extended_Pictographic}\uFE0F]/u);
    expect(chatRes.reply).toContain("오늘도 화이팅이야!");

    const proactiveRes = await generateProactiveGreeting(demo.id, lumi.id, {
      period: "night",
      force: true,
    });
    expect(proactiveRes.reply).not.toMatch(/[\p{Extended_Pictographic}\uFE0F]/u);
    expect(proactiveRes.reply).toContain("조용한 밤이야!");

    const chatSys =
      ((spark.requests[0].messages as { role: string; content: string }[]).find(
        (m) => m.role === "system"
      )?.content ?? "");
    const proactiveSys =
      ((spark.requests[1].messages as { role: string; content: string }[]).find(
        (m) => m.role === "system"
      )?.content ?? "");

    expect(chatSys).not.toContain("최대 이모지");
    expect(chatSys).toMatch(/이모지.*금지|이모지.*쓰지/);
    expect(proactiveSys).toMatch(/이모지/);
  });

  it("replaces stalling placeholder replies on generate_reading with the actual deterministic Saju/Love reading", async () => {
    spark = await startSparkMock((body) => {
      const lastUser =
        [...((body.messages as { role: string; content: string }[]) ?? [])]
          .reverse()
          .find((m) => m.role === "user")?.content ?? "";
      return {
        intent: "generate_reading",
        taskIndex: null,
        title: null,
        reflectionText: null,
        adjustmentInstruction: null,
        readingKind: lastUser.includes("연애") ? "love" : "saju",
        readingTopic: lastUser.includes("연애") ? "오늘 연애운" : "오늘 운세",
        memoryNote: null,
        reply: "오늘 네 사주를 바탕으로 운세 풀이를 해줄게. 잠시만 기다려봐.",
      };
    });
    process.env.LOCAL_LLM_BASE_URL = spark.url;
    process.env.LLM_API_KEY = "sk-agent-test";

    const demo = await prisma.user.findUniqueOrThrow({
      where: { nickname: "demo" },
    });
    const ara = await prisma.pet.findFirstOrThrow({
      where: { userId: demo.id, track: "life" },
    });

    const sajuRes = await runPetDialogue(
      demo.id,
      ara.id,
      "오늘 운세 풀이해줘"
    );
    expect(sajuRes.intent).toBe("generate_reading");
    expect(sajuRes.reply).not.toContain("잠시만 기다려");

    const latestSajuReading = await prisma.lifeReading.findFirstOrThrow({
      where: { petId: ara.id },
      orderBy: { id: "desc" },
    });
    const parsedSaju = JSON.parse(latestSajuReading.sajuJson) as {
      dailyFortune: { theme: string } | null;
    };
    // QA P1-4: answers from the deterministic reading, no pointer to a missing "[라이프] 리포트" screen
    expect(sajuRes.reply).toContain(parsedSaju.dailyFortune!.theme);
    expect(sajuRes.reply).not.toContain("라이프");
    expect(sajuRes.reply).not.toMatch(/신약|신강|용신|억부|12운성|실령/);

    const sajuSysPrompt =
      ((spark.requests[0].messages as { role: string; content: string }[]).find(
        (m) => m.role === "system"
      )?.content ?? "");
    expect(sajuSysPrompt).toContain("일상적인 쉬운 말");

    // Love/compat readings speak in words, never a score in the bubble (QA P1-14)
    const lovePet = await createPet(demo.id, {
      track: "life",
      category: "love",
      name: "인연 여우 달",
      species: "fox",
    });
    const loveRes = await runPetDialogue(
      demo.id,
      lovePet.id,
      "오늘 연애 운세 봐줘"
    );
    expect(loveRes.reply).not.toContain("잠시만 기다려");
    expect(loveRes.reply).not.toMatch(/\d/);
    expect(loveRes.reply).toMatch(/편이야/);
    expect(loveRes.reply).not.toMatch(/신약|신강|용신|억부|12운성|실령/);
  });
});
