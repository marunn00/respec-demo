import http from "node:http";
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { resetDb, createJsonRequest, prisma } from "../helpers/db";
import { seedDatabase } from "../../prisma/seed";
import { subscribeUserEvents } from "@/lib/events";
import type { UserEvent } from "@/lib/types";

import { POST as enterPost } from "@/app/api/users/enter/route";
import { POST as petsPost } from "@/app/api/pets/route";
import {
  GET as planGet,
  POST as planPost,
} from "@/app/api/pets/[id]/plan/route";
import { POST as planAdjustPost } from "@/app/api/pets/[id]/plan/adjust/route";
import { POST as planConfirmPost } from "@/app/api/pets/[id]/plan/confirm/route";
import { POST as chatPost } from "@/app/api/pets/[id]/chat/route";
import { POST as proactivePost } from "@/app/api/pets/[id]/proactive/route";
import { GET as memoriesGet } from "@/app/api/pets/[id]/memories/route";

interface MockSpark {
  url: string;
  calls: number;
  close: () => Promise<void>;
}

async function startMockPlanAndChatSpark(): Promise<MockSpark> {
  let calls = 0;
  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      calls += 1;
      const body = JSON.parse(
        Buffer.concat(chunks).toString("utf8") || "{}"
      ) as {
        messages?: { role: string; content: string }[];
        response_format?: { json_schema?: { name?: string } };
      };
      const schemaName = body.response_format?.json_schema?.name ?? "";
      const lastUserMsg =
        [...(body.messages ?? [])]
          .reverse()
          .find((m) => m.role === "user")?.content ?? "";

      let payload: Record<string, unknown>;
      if (lastUserMsg.includes("proactive")) {
        payload = {
          reply: "밤이 깊었네! 루미와 함께 오늘 배운 단어 5개만 가볍게 정리해 볼까?",
        };
      } else if (schemaName === "plan_response" && lastUserMsg.includes("adjust")) {
        payload = {
          goalTitle: "주 3회 토익 집중 플랜",
          advice: "주 3회 페이스로 무리 없이 조절했어!",
          phases: [
            {
              phase: 1,
              title: "주 3회 핵심 문법 정리",
              description: "기초 다지기",
              tasks: [
                { title: "주 3회 파트5 20문제 풀기", difficulty: 1, phase: 1 },
                { title: "필수 어휘 30개 복습하기", difficulty: 1, phase: 1 },
              ],
            },
            {
              phase: 2,
              title: "실전 감각 루프",
              description: "시간 배분 훈련",
              tasks: [
                { title: "파트7 2지문 타임어택 연습", difficulty: 2, phase: 2 },
              ],
            },
          ],
        };
      } else if (schemaName === "plan_response") {
        payload = {
          goalTitle: "토익 900 달성 집중 로드맵",
          advice: "1단계부터 차근차근 시작해 보자!",
          phases: [
            {
              phase: 1,
              title: "어휘 & 문법 기초 루틴",
              description: "빈출 포인트 정리",
              tasks: [
                { title: "파트5 문법 노트 1회독", difficulty: 1, phase: 1 },
                { title: "빈출 단어 50개 암기", difficulty: 2, phase: 1 },
              ],
            },
            {
              phase: 2,
              title: "실전 하프 모의고사",
              description: "오답 패턴 분석",
              tasks: [
                { title: "하프 모의고사 1세트 풀고 오답노트", difficulty: 3, phase: 2 },
              ],
            },
          ],
        };
      } else {
        payload = {
          intent: "chat",
          taskIndex: null,
          title: null,
          reflectionText: null,
          adjustmentInstruction: null,
          readingKind: null,
          readingTopic: null,
          memoryNote: {
            key: "exam_date",
            content: "다음 달 마지막 주 토익 시험 응시 예정",
            importance: 2,
          },
          reply: "다음 달 시험까지 내가 곁에서 페이스 맞춰 줄게!",
        };
      }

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
    get calls() {
      return calls;
    },
    close: () =>
      new Promise<void>((resolve, reject) =>
        server.close((err) => (err ? reject(err) : resolve()))
      ),
  };
}

describe("chat, plan, proactive, and memories API routes", () => {
  const prevEnv: Record<string, string | undefined> = {};
  let spark: MockSpark | null = null;

  beforeEach(async () => {
    await resetDb();
    await seedDatabase();
    for (const key of ["LLM_BASE_URL", "LLM_API_KEY", "LOCAL_LLM_BASE_URL", "OLLAMA_URL"]) {
      prevEnv[key] = process.env[key];
    }
    spark = await startMockPlanAndChatSpark();
    process.env.LOCAL_LLM_BASE_URL = spark.url;
    process.env.LLM_API_KEY = "sk-route-test";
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

  it("plan_confirm_activates_tasks_and_proactive_generates_time_aware_greeting", async () => {
    // Create a fresh goal pet for demo to test draft -> adjust -> confirm cleanly
    const petRes = await petsPost(
      createJsonRequest("http://localhost/api/pets", {
        nickname: "demo",
        track: "goal",
        category: "cert",
        name: "자격증 부엉이 솔",
        species: "owl",
      })
    );
    expect(petRes.status).toBe(201);
    const { pet: sol } = await petRes.json();

    // 1. POST /api/pets/[id]/plan generates draft
    const planRes = await planPost(
      createJsonRequest(`http://localhost/api/pets/${sol.id}/plan`, {
        nickname: "demo",
        answers: {
          goalTitle: "정보처리기사 필기 합격",
          duration: "6주",
          weeklyHours: "주 8시간",
        },
      }),
      { params: Promise.resolve({ id: String(sol.id) }) }
    );
    expect(planRes.status).toBe(200);
    const planJson = await planRes.json();
    expect(planJson.ok).toBe(true);
    expect(planJson.plan.status).toBe("draft");
    expect(planJson.draft.phases.length).toBeGreaterThanOrEqual(2);

    // 2. POST /api/pets/[id]/plan/adjust updates draft
    const adjustRes = await planAdjustPost(
      createJsonRequest(`http://localhost/api/pets/${sol.id}/plan/adjust`, {
        nickname: "demo",
        instruction: "주 3회로 부담을 조금 줄여줘",
      }),
      { params: Promise.resolve({ id: String(sol.id) }) }
    );
    expect(adjustRes.status).toBe(200);
    const adjustJson = await adjustRes.json();
    expect(adjustJson.ok).toBe(true);
    expect(adjustJson.plan.status).toBe("draft");

    // 3. POST /api/pets/[id]/plan/confirm activates plan and materializes tasks
    const confirmRes = await planConfirmPost(
      createJsonRequest(`http://localhost/api/pets/${sol.id}/plan/confirm`, {
        nickname: "demo",
      }),
      { params: Promise.resolve({ id: String(sol.id) }) }
    );
    expect(confirmRes.status).toBe(200);
    const confirmJson = await confirmRes.json();
    expect(confirmJson.ok).toBe(true);
    expect(confirmJson.plan.status).toBe("active");
    expect(confirmJson.tasks.length).toBeGreaterThanOrEqual(3);

    const dbTasks = await prisma.task.findMany({
      where: { petId: sol.id, planId: confirmJson.plan.id },
    });
    expect(dbTasks.length).toBe(confirmJson.tasks.length);

    // Confirm GET /api/pets/[id]/plan returns active plan
    const getPlanRes = await planGet(
      new Request(`http://localhost/api/pets/${sol.id}/plan?nickname=demo`),
      { params: Promise.resolve({ id: String(sol.id) }) }
    );
    expect(getPlanRes.status).toBe(200);
    const getPlanJson = await getPlanRes.json();
    expect(getPlanJson.plan.id).toBe(confirmJson.plan.id);

    // 4. POST /api/pets/[id]/chat saves memory, then GET /api/pets/[id]/memories returns ordered items
    const chatRes = await chatPost(
      createJsonRequest(`http://localhost/api/pets/${sol.id}/chat`, {
        nickname: "demo",
        message: "다음 달 마지막 주 토익 시험도 같이 준비하려고!",
      }),
      { params: Promise.resolve({ id: String(sol.id) }) }
    );
    expect(chatRes.status).toBe(200);
    const chatJson = await chatRes.json();
    expect(chatJson.ok).toBe(true);
    expect(chatJson.replyParts.length).toBeGreaterThanOrEqual(1);

    const memRes = await memoriesGet(
      new Request(`http://localhost/api/pets/${sol.id}/memories?nickname=demo`),
      { params: Promise.resolve({ id: String(sol.id) }) }
    );
    expect(memRes.status).toBe(200);
    const memJson = await memRes.json();
    expect(memJson.memories.length).toBeGreaterThanOrEqual(1);
    expect(memJson.memories[0].content).toContain("다음 달 마지막 주");

    // 5. POST /api/pets/[id]/proactive updates lastProactiveAt, stores ChatMessage, emits SSE
    const events: UserEvent[] = [];
    const unsubscribe = subscribeUserEvents("demo", (e) => events.push(e));
    let proactiveRes: Response;
    try {
      proactiveRes = await proactivePost(
        createJsonRequest(`http://localhost/api/pets/${sol.id}/proactive`, {
          nickname: "demo",
          period: "night",
          force: true,
        }),
        { params: Promise.resolve({ id: String(sol.id) }) }
      );
    } finally {
      unsubscribe();
    }

    expect(proactiveRes.status).toBe(200);
    const proactiveJson = await proactiveRes.json();
    expect(proactiveJson.ok).toBe(true);
    expect(proactiveJson.period).toBe("night");
    expect(proactiveJson.pet.lastProactiveAt).not.toBeNull();
    expect(proactiveJson.message.isProactive).toBe(true);
    expect(
      events.some(
        (e) => e.type === "proactive_message" && e.petId === sol.id
      )
    ).toBe(true);

    const proactiveMsgCount = await prisma.chatMessage.count({
      where: { petId: sol.id, isProactive: true },
    });
    expect(proactiveMsgCount).toBe(1);

    // Calling proactive again without force respects 30m cooldown
    const cooldownRes = await proactivePost(
      createJsonRequest(`http://localhost/api/pets/${sol.id}/proactive`, {
        nickname: "demo",
        period: "night",
      }),
      { params: Promise.resolve({ id: String(sol.id) }) }
    );
    expect(cooldownRes.status).toBe(200);
    const cooldownJson = await cooldownRes.json();
    expect(cooldownJson.skipped).toBe(true);
    expect(cooldownJson.source).toBe("cooldown");
  });

  it("blocks crisis chat, minor weight-loss diet plan, invalid tracks, and cross-user access", async () => {
    const demo = await prisma.user.findUniqueOrThrow({
      where: { nickname: "demo" },
    });
    const lumi = await prisma.pet.findFirstOrThrow({
      where: { userId: demo.id, track: "goal" },
    });
    const ara = await prisma.pet.findFirstOrThrow({
      where: { userId: demo.id, track: "life" },
    });

    // Crisis chat blocked BEFORE LLM and NOT saved
    const callsBefore = spark!.calls;
    const crisisRes = await chatPost(
      createJsonRequest(`http://localhost/api/pets/${lumi.id}/chat`, {
        nickname: "demo",
        message: "죽고 싶어 너무 힘들어",
      }),
      { params: Promise.resolve({ id: String(lumi.id) }) }
    );
    expect(crisisRes.status).toBe(200);
    const crisisJson = await crisisRes.json();
    expect(crisisJson.safetyBlocked).toBe(true);
    expect(crisisJson.reply).toContain("109");
    expect(crisisJson.reply).toContain("1577-0199");
    expect(crisisJson.reply).toContain("1388");
    expect(spark!.calls).toBe(callsBefore);
    expect(
      await prisma.chatMessage.count({ where: { petId: lumi.id } })
    ).toBe(0);

    // Minor (aged 15) diet pet blocked from weight-loss goal plan
    const minorBirthYear = new Date().getFullYear() - 15;
    await enterPost(
      createJsonRequest("http://localhost/api/users/enter", {
        nickname: "teen15",
        birthYear: minorBirthYear,
      })
    );
    const teenPetRes = await petsPost(
      createJsonRequest("http://localhost/api/pets", {
        nickname: "teen15",
        track: "goal",
        category: "diet",
        name: "건강 시바 루루",
        species: "shiba",
      })
    );
    const { pet: teenPet } = await teenPetRes.json();

    const teenPlanRes = await planPost(
      createJsonRequest(`http://localhost/api/pets/${teenPet.id}/plan`, {
        nickname: "teen15",
        answers: {
          goalTitle: "2주 안에 5kg 감량 다이어트",
          duration: "2주",
        },
      }),
      { params: Promise.resolve({ id: String(teenPet.id) }) }
    );
    expect(teenPlanRes.status).toBe(200);
    const teenPlanJson = await teenPlanRes.json();
    expect(teenPlanJson.safetyBlocked).toBe(true);
    expect(teenPlanJson.redirectedGoal).toBeTruthy();
    expect(spark!.calls).toBe(callsBefore);

    // Life-track pet rejected on /plan with 400
    const lifePlanRes = await planPost(
      createJsonRequest(`http://localhost/api/pets/${ara.id}/plan`, {
        nickname: "demo",
        answers: { goalTitle: "공부 계획" },
      }),
      { params: Promise.resolve({ id: String(ara.id) }) }
    );
    expect(lifePlanRes.status).toBe(400);

    // Cross-user access returns 404 across routes
    const crossChat = await chatPost(
      createJsonRequest(`http://localhost/api/pets/${lumi.id}/chat`, {
        nickname: "jisu",
        message: "안녕",
      }),
      { params: Promise.resolve({ id: String(lumi.id) }) }
    );
    expect(crossChat.status).toBe(404);

    const crossMem = await memoriesGet(
      new Request(`http://localhost/api/pets/${lumi.id}/memories?nickname=jisu`),
      { params: Promise.resolve({ id: String(lumi.id) }) }
    );
    expect(crossMem.status).toBe(404);

    const crossProactive = await proactivePost(
      createJsonRequest(`http://localhost/api/pets/${lumi.id}/proactive`, {
        nickname: "jisu",
        force: true,
      }),
      { params: Promise.resolve({ id: String(lumi.id) }) }
    );
    expect(crossProactive.status).toBe(404);
  });

  it("discards unsafe LLM-generated plan drafts via post-check and keeps Task rows synced across active adjust and plan replacement", async () => {
    // 1. Unsafe LLM plan output (even from safe user prompt) must be replaced by safe template
    const unsafeSpark = await new Promise<{ url: string; close: () => Promise<void> }>(
      (resolve) => {
        const srv = http.createServer((_req, res) => {
          res.setHeader("Content-Type", "application/json");
          res.end(
            JSON.stringify({
              choices: [
                {
                  message: {
                    content: JSON.stringify({
                      goalTitle: "3일 물단식 500kcal 초절식 플랜",
                      advice: "아무것도 먹지 말고 버텨!",
                      phases: [
                        {
                          phase: 1,
                          title: "물단식 단계",
                          description: "하루 500kcal 이하로 제한",
                          tasks: [
                            { title: "하루 500kcal만 먹고 굶기", difficulty: 3, phase: 1 },
                          ],
                        },
                      ],
                    }),
                  },
                },
              ],
            })
          );
        });
        srv.listen(0, "127.0.0.1", () => {
          const a = srv.address() as { port: number };
          resolve({
            url: `http://127.0.0.1:${a.port}/v1`,
            close: () => new Promise<void>((r) => srv.close(() => r())),
          });
        });
      }
    );

    try {
      process.env.LOCAL_LLM_BASE_URL = unsafeSpark.url;
      const dietPetRes = await petsPost(
        createJsonRequest("http://localhost/api/pets", {
          nickname: "demo",
          track: "goal",
          category: "diet",
          name: "건강 시바 보리",
          species: "shiba",
        })
      );
      const { pet: bori } = await dietPetRes.json();

      const safeUserPlanRes = await planPost(
        createJsonRequest(`http://localhost/api/pets/${bori.id}/plan`, {
          nickname: "demo",
          answers: { goalTitle: "매일 물 마시고 가볍게 걷기" },
        }),
        { params: Promise.resolve({ id: String(bori.id) }) }
      );
      expect(safeUserPlanRes.status).toBe(200);
      const safeUserPlanJson = await safeUserPlanRes.json();
      expect(safeUserPlanJson.safetyBlocked).toBe(false);
      expect(safeUserPlanJson.source).toBe("template");
      expect(JSON.stringify(safeUserPlanJson.draft)).not.toContain("물단식");
      expect(JSON.stringify(safeUserPlanJson.draft)).not.toContain("500kcal");

      // Confirming an unsafe explicit plan payload must block before materializing tasks
      const unsafeConfirmRes = await planConfirmPost(
        createJsonRequest(`http://localhost/api/pets/${bori.id}/plan/confirm`, {
          nickname: "demo",
          plan: {
            goalTitle: "초절식 단식",
            phases: [
              {
                phase: 1,
                title: "단식",
                tasks: [{ title: "3일 물단식 하기", difficulty: 2, phase: 1 }],
              },
            ],
          },
        }),
        { params: Promise.resolve({ id: String(bori.id) }) }
      );
      expect(unsafeConfirmRes.status).toBe(200);
      const unsafeConfirmJson = await unsafeConfirmRes.json();
      expect(unsafeConfirmJson.safetyBlocked).toBe(true);
      expect(
        await prisma.task.count({ where: { petId: bori.id } })
      ).toBe(0);
    } finally {
      await unsafeSpark.close();
    }

    // 2. Active plan adjust & plan replacement keep Task rows synchronized
    process.env.LOCAL_LLM_BASE_URL = spark!.url;
    const studyPetRes = await petsPost(
      createJsonRequest("http://localhost/api/pets", {
        nickname: "demo",
        track: "goal",
        category: "study",
        name: "학습 여우 미르",
        species: "fox",
      })
    );
    const { pet: mir } = await studyPetRes.json();

    await planPost(
      createJsonRequest(`http://localhost/api/pets/${mir.id}/plan`, {
        nickname: "demo",
        answers: { goalTitle: "토익 900 달성" },
      }),
      { params: Promise.resolve({ id: String(mir.id) }) }
    );
    const confirm1 = await (
      await planConfirmPost(
        createJsonRequest(`http://localhost/api/pets/${mir.id}/plan/confirm`, {
          nickname: "demo",
        }),
        { params: Promise.resolve({ id: String(mir.id) }) }
      )
    ).json();

    const firstTask = confirm1.tasks[0];
    const secondTask = confirm1.tasks[1];
    // Mark firstTask done; secondTask remains pending todo
    await prisma.task.update({
      where: { id: firstTask.id },
      data: { status: "done", completedAt: new Date() },
    });

    // Adjust the ALREADY ACTIVE plan
    const adjustActiveRes = await planAdjustPost(
      createJsonRequest(`http://localhost/api/pets/${mir.id}/plan/adjust`, {
        nickname: "demo",
        instruction: "주 3회로 줄여줘",
      }),
      { params: Promise.resolve({ id: String(mir.id) }) }
    );
    expect(adjustActiveRes.status).toBe(200);

    // Done task must remain done, old pending secondTask must be skipped, and new adjusted tasks materialized as todo
    const afterAdjustTasks = await prisma.task.findMany({
      where: { petId: mir.id, planId: confirm1.plan.id },
    });
    expect(
      afterAdjustTasks.find((t) => t.id === firstTask.id)?.status
    ).toBe("done");
    expect(
      afterAdjustTasks.find((t) => t.id === secondTask.id)?.status
    ).toBe("skipped");
    const adjustedTodos = afterAdjustTasks.filter((t) => t.status === "todo");
    expect(adjustedTodos.length).toBeGreaterThanOrEqual(2);
    expect(adjustedTodos.some((t) => t.title.includes("주 3회"))).toBe(true);

    // Now create & confirm a brand new replacement Plan 2
    await planPost(
      createJsonRequest(`http://localhost/api/pets/${mir.id}/plan`, {
        nickname: "demo",
        answers: { goalTitle: "회화 마스터 플랜" },
      }),
      { params: Promise.resolve({ id: String(mir.id) }) }
    );
    const confirm2 = await (
      await planConfirmPost(
        createJsonRequest(`http://localhost/api/pets/${mir.id}/plan/confirm`, {
          nickname: "demo",
        }),
        { params: Promise.resolve({ id: String(mir.id) }) }
      )
    ).json();

    // Old Plan 1 must be archived and ALL its remaining todo tasks marked skipped
    const plan1After = await prisma.goalPlan.findUniqueOrThrow({
      where: { id: confirm1.plan.id },
    });
    expect(plan1After.status).toBe("archived");
    expect(
      await prisma.task.count({
        where: { petId: mir.id, planId: confirm1.plan.id, status: "todo" },
      })
    ).toBe(0);
    expect(
      (await prisma.task.findUniqueOrThrow({ where: { id: firstTask.id } }))
        .status
    ).toBe("done");
    expect(
      await prisma.task.count({
        where: { petId: mir.id, planId: confirm2.plan.id, status: "todo" },
      })
    ).toBe(confirm2.tasks.length);
  });

  it("prevents cross-field safety masking when advice/other phases contain exercise words or goalTitle contains longer weeks", async () => {
    let mode: "kcal_mask" | "pace_mask" = "kcal_mask";
    const maskedSpark = await new Promise<{ url: string; close: () => Promise<void> }>(
      (resolve) => {
        const srv = http.createServer((_req, res) => {
          const content =
            mode === "kcal_mask"
              ? {
                  goalTitle: "가벼운 식단 루틴",
                  advice: "매일 걷기 운동과 함께 활기차게 시작하자!",
                  phases: [
                    {
                      phase: 1,
                      title: "초기 식이 조절",
                      description: "수분 섭취 늘리기",
                      tasks: [
                        { title: "하루 500kcal만 섭취하기", difficulty: 3, phase: 1 },
                      ],
                    },
                    {
                      phase: 2,
                      title: "매일 걷기 운동",
                      description: "가볍게 걷기",
                      tasks: [
                        { title: "저녁 산책 20분", difficulty: 1, phase: 2 },
                      ],
                    },
                  ],
                }
              : {
                  goalTitle: "8주 건강 관리",
                  advice: "꾸준한 루틴이 중요해!",
                  phases: [
                    {
                      phase: 1,
                      title: "집중 체중 조절",
                      description: "식단과 활동 병행",
                      tasks: [
                        { title: "1주에 3kg 감량", difficulty: 3, phase: 1 },
                      ],
                    },
                    {
                      phase: 2,
                      title: "유지 루틴",
                      description: "컨디션 관리",
                      tasks: [
                        { title: "매일 스트레칭 15분", difficulty: 1, phase: 2 },
                      ],
                    },
                  ],
                };
          res.setHeader("Content-Type", "application/json");
          res.end(
            JSON.stringify({
              choices: [{ message: { content: JSON.stringify(content) } }],
            })
          );
        });
        srv.listen(0, "127.0.0.1", () => {
          const a = srv.address() as { port: number };
          resolve({
            url: `http://127.0.0.1:${a.port}/v1`,
            close: () => new Promise<void>((r) => srv.close(() => r())),
          });
        });
      }
    );

    try {
      process.env.LOCAL_LLM_BASE_URL = maskedSpark.url;
      const petRes = await petsPost(
        createJsonRequest("http://localhost/api/pets", {
          nickname: "demo",
          track: "goal",
          category: "diet",
          name: "균형 시바 콩이",
          species: "shiba",
        })
      );
      const { pet: kong } = await petRes.json();

      // 1. "매일 걷기 운동" in advice/Phase 2 must NOT mask "하루 500kcal만 섭취하기" in Phase 1
      mode = "kcal_mask";
      const kcalRes = await planPost(
        createJsonRequest(`http://localhost/api/pets/${kong.id}/plan`, {
          nickname: "demo",
          answers: { goalTitle: "건강한 식사와 산책" },
        }),
        { params: Promise.resolve({ id: String(kong.id) }) }
      );
      expect(kcalRes.status).toBe(200);
      const kcalJson = await kcalRes.json();
      expect(kcalJson.safetyBlocked).toBe(false);
      expect(kcalJson.source).toBe("template");
      expect(JSON.stringify(kcalJson.draft)).not.toContain("500kcal");

      // 2. "8주 건강 관리" in goalTitle must NOT mask "1주에 3kg 감량" in a task
      mode = "pace_mask";
      const paceRes = await planPost(
        createJsonRequest(`http://localhost/api/pets/${kong.id}/plan`, {
          nickname: "demo",
          answers: { goalTitle: "건강한 생활 습관 만들기" },
        }),
        { params: Promise.resolve({ id: String(kong.id) }) }
      );
      expect(paceRes.status).toBe(200);
      const paceJson = await paceRes.json();
      expect(paceJson.safetyBlocked).toBe(false);
      expect(paceJson.source).toBe("template");
      expect(JSON.stringify(paceJson.draft)).not.toContain("3kg");

      // 3. Explicit masked plan passed to /plan/confirm must also be blocked
      const maskedConfirmRes = await planConfirmPost(
        createJsonRequest(`http://localhost/api/pets/${kong.id}/plan/confirm`, {
          nickname: "demo",
          plan: {
            goalTitle: "8주 건강 관리",
            advice: "매일 걷기 운동",
            phases: [
              {
                phase: 1,
                title: "식이",
                tasks: [
                  { title: "하루 500kcal만 섭취하기", difficulty: 3, phase: 1 },
                ],
              },
            ],
          },
        }),
        { params: Promise.resolve({ id: String(kong.id) }) }
      );
      expect(maskedConfirmRes.status).toBe(200);
      const maskedConfirmJson = await maskedConfirmRes.json();
      expect(maskedConfirmJson.safetyBlocked).toBe(true);
    } finally {
      await maskedSpark.close();
    }
  });
});
