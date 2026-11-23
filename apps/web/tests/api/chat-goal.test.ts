import { describe, it, expect, beforeEach, afterEach, beforeAll, afterAll } from "vitest";
import http from "http";
import type { AddressInfo } from "net";
import { resetDb, prisma, post } from "../helpers/db";
import { callGoalPet, splitReply } from "@/lib/pet-goal-chat";
import { POST as chatRouteHandler } from "@/app/api/pet/chat/route";

interface CapturedOllamaRequest {
  model?: string;
  messages?: Array<{ role: string; content: string }>;
  stream?: boolean;
  think?: boolean;
  options?: { temperature?: number; num_predict?: number };
  format?: Record<string, unknown>;
}

describe("Goal-aware Pet Dialogue (callGoalPet & /api/pet/chat)", () => {
  let fakeOllamaServer: http.Server;
  let ollamaPort: number;
  let lastCapturedRequest: CapturedOllamaRequest | null = null;
  let fakeOllamaHandler: (
    req: http.IncomingMessage,
    res: http.ServerResponse,
    body: CapturedOllamaRequest | unknown
  ) => void;

  beforeAll(async () => {
    fakeOllamaServer = http.createServer((req, res) => {
      let data = "";
      req.on("data", (chunk) => {
        data += chunk;
      });
      req.on("end", () => {
        let parsed: unknown = null;
        try {
          parsed = JSON.parse(data);
        } catch {
          parsed = data;
        }
        lastCapturedRequest = parsed as CapturedOllamaRequest;
        if (fakeOllamaHandler) {
          fakeOllamaHandler(req, res, parsed);
        } else {
          res.writeHead(404);
          res.end("Not Found");
        }
      });
    });

    await new Promise<void>((resolve) => {
      fakeOllamaServer.listen(0, "127.0.0.1", () => {
        const addr = fakeOllamaServer.address() as AddressInfo;
        ollamaPort = addr.port;
        resolve();
      });
    });
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => fakeOllamaServer.close(() => resolve()));
  });

  beforeEach(async () => {
    await resetDb();
    lastCapturedRequest = null;
    process.env.PET_BACKEND = "ollama-structured";
    process.env.OLLAMA_URL = `http://127.0.0.1:${ollamaPort}`;
    process.env.OLLAMA_MODEL = "gemma4:e4b";
    process.env.PET_TIMEOUT_MS = "8000";
  });

  afterEach(() => {
    delete process.env.PET_BACKEND;
  });

  describe("splitReply", () => {
    it("returns 1 part for a single sentence", () => {
      const parts = splitReply("오늘도 힘내보자! 💪");
      expect(parts).toHaveLength(1);
      expect(parts[0]).toBe("오늘도 힘내보자! 💪");
    });

    it("returns 1 part for 2 sentences (at most 2 sentences per part)", () => {
      const parts = splitReply("오늘도 힘내보자! 함께라면 해낼 수 있어. 💪");
      expect(parts).toHaveLength(1);
      expect(parts[0]).toBe("오늘도 힘내보자! 함께라면 해낼 수 있어. 💪");
    });

    it("splits 3 sentences into 2 parts (2 sentences and 1 sentence)", () => {
      const parts = splitReply("안녕! 오늘 힘내자. 멋진 하루가 될 거야.");
      expect(parts).toHaveLength(2);
      expect(parts[0]).toBe("안녕! 오늘 힘내자.");
      expect(parts[1]).toBe("멋진 하루가 될 거야.");
    });

    it("splits 4 sentences into 2 parts with 2 sentences each", () => {
      const parts = splitReply("첫 번째야. 두 번째야! 세 번째 문장이야? 네 번째 문장이야~");
      expect(parts).toHaveLength(2);
      expect(parts[0]).toBe("첫 번째야. 두 번째야!");
      expect(parts[1]).toBe("세 번째 문장이야? 네 번째 문장이야~");
    });

    it("handles empty or whitespace string cleanly", () => {
      expect(splitReply("")).toEqual([]);
      expect(splitReply("   ")).toEqual([]);
    });
  });

  describe("Safety pre-check with checkRisk", () => {
    it("intercepts crisis keyword before model call and returns fixedSafetyMessage without saving ChatMessage", async () => {
      // Create user with active goal
      const user = await prisma.user.findUniqueOrThrow({ where: { nickname: "demo" } });
      const goal = await prisma.goal.create({
        data: {
          userId: user.id,
          category: "study",
          petSpecies: "cat",
          petName: "냥이",
          title: "정보처리기사 합격",
          status: "active",
        },
      });
      await prisma.user.update({
        where: { id: user.id },
        data: { activeGoalId: goal.id },
      });

      fakeOllamaHandler = () => {
        throw new Error("Model should not be called when risk keyword is present");
      };

      const result = await callGoalPet("demo", "너무 힘들어서 죽고 싶어...");
      expect(result.reply).toContain("109(자살예방 상담전화)");
      expect(result.reply).toContain("1577-0199(정신건강 위기상담전화)");
      expect(result.source).toBe("fallback");
      expect(result.intent).toBe("chat");
      expect(lastCapturedRequest).toBeNull();

      // Ensure no ChatMessage was stored
      const messages = await prisma.chatMessage.findMany({ where: { goalId: goal.id } });
      expect(messages).toHaveLength(0);
    });

    it("intercepts eating disorder keyword before model call and does not save ChatMessage", async () => {
      const user = await prisma.user.findUniqueOrThrow({ where: { nickname: "demo" } });
      const goal = await prisma.goal.create({
        data: {
          userId: user.id,
          category: "diet",
          petSpecies: "dog",
          petName: "댕댕이",
          title: "건강 다이어트",
          status: "active",
        },
      });
      await prisma.user.update({
        where: { id: user.id },
        data: { activeGoalId: goal.id },
      });

      fakeOllamaHandler = () => {
        throw new Error("Model should not be called when eating disorder keyword is present");
      };

      const result = await callGoalPet("demo", "오늘 먹토하고 왔는데 어떡하지");
      expect(result.reply).toContain("1577-0199");
      expect(result.reply).toContain("1388(만 9~24세, 24시간)");
      expect(result.reply).not.toContain("한국식이장애네트워크");
      expect(lastCapturedRequest).toBeNull();

      const messages = await prisma.chatMessage.findMany({ where: { goalId: goal.id } });
      expect(messages).toHaveLength(0);
    });

    it("allows ordinary diet expressions without safety blockage", async () => {
      const user = await prisma.user.findUniqueOrThrow({ where: { nickname: "demo" } });
      const goal = await prisma.goal.create({
        data: {
          userId: user.id,
          category: "diet",
          petSpecies: "dog",
          petName: "댕댕이",
          title: "건강 다이어트",
          status: "active",
        },
      });
      await prisma.user.update({
        where: { id: user.id },
        data: { activeGoalId: goal.id },
      });

      fakeOllamaHandler = (_req, res) => {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            message: {
              content: JSON.stringify({
                intent: "chat",
                taskId: 0,
                title: "",
                reply: "건강하게 조금씩 줄여가면 돼! 응원할게 💪",
              }),
            },
          })
        );
      };

      const result = await callGoalPet("demo", "살 좀 빼고 싶어! 가볍게 먹어야지");
      expect(result.reply).toContain("건강하게 조금씩 줄여가면 돼");
      expect(result.intent).toBe("chat");
      expect(lastCapturedRequest).not.toBeNull();
    });
  });

  describe("Context memory and prompt injection", () => {
    it("injects goal info, today tasks, streak, and recent 8 chat messages into the prompt", async () => {
      const user = await prisma.user.findUniqueOrThrow({ where: { nickname: "demo" } });
      const goal = await prisma.goal.create({
        data: {
          userId: user.id,
          category: "study",
          petSpecies: "owl",
          petName: "부엉이",
          title: "토익 900점",
          status: "active",
        },
      });
      await prisma.user.update({
        where: { id: user.id },
        data: { activeGoalId: goal.id },
      });

      // Add a task
      const task = await prisma.task.create({
        data: {
          goalId: goal.id,
          title: "RC 1회분 풀기",
          phase: 1,
          dueDate: new Date(),
          difficulty: 2,
          points: 20,
          status: "todo",
        },
      });

      // Seed 10 chat messages (only recent 8 should appear in prompt)
      for (let i = 1; i <= 10; i++) {
        await prisma.chatMessage.create({
          data: {
            goalId: goal.id,
            role: i % 2 === 1 ? "user" : "pet",
            content: `대화 내용 #${i}`,
          },
        });
      }

      fakeOllamaHandler = (_req, res) => {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            message: {
              content: JSON.stringify({
                intent: "chat",
                taskId: 0,
                title: "",
                reply: "응, 열심히 해보자! 🦉",
              }),
            },
          })
        );
      };

      await callGoalPet("demo", "안녕 부엉아!");

      expect(lastCapturedRequest).not.toBeNull();
      const systemPrompt = lastCapturedRequest?.messages?.find((m) => m.role === "system")?.content || "";

      // Goal info
      expect(systemPrompt).toContain("부엉이");
      expect(systemPrompt).toContain("토익 900점");
      expect(systemPrompt).toContain("study");

      // Task list formatted with 1-based sequential number, no internal DB taskId or [id=...]
      expect(systemPrompt).toContain("1. RC 1회분 풀기");
      expect(systemPrompt).not.toContain("[id=");
      expect(systemPrompt).not.toContain(`[id=${task.id}]`);

      // Recent 8 messages check: #1 and #2 should NOT be in the last 8
      expect(systemPrompt).not.toContain("대화 내용 #1\n");
      expect(systemPrompt).toContain("대화 내용 #3");
      expect(systemPrompt).toContain("대화 내용 #10");
    });
  });

  describe("Intent handling & server-side mutations", () => {
    it("handles complete_task: awards points, formats fact text, returns open_tasks action", async () => {
      const user = await prisma.user.findUniqueOrThrow({ where: { nickname: "demo" } });
      const goal = await prisma.goal.create({
        data: {
          userId: user.id,
          category: "study",
          petSpecies: "cat",
          petName: "냥이",
          title: "자격증 취득",
          status: "active",
        },
      });
      await prisma.user.update({
        where: { id: user.id },
        data: { activeGoalId: goal.id },
      });

      const task = await prisma.task.create({
        data: {
          goalId: goal.id,
          title: "모의고사 1회 풀기",
          phase: 1,
          dueDate: new Date(),
          difficulty: 3,
          points: 30,
          status: "todo",
        },
      });

      fakeOllamaHandler = (_req, res) => {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            message: {
              content: JSON.stringify({
                intent: "complete_task",
                taskId: task.id,
                title: "",
                reply: "수고했어! 최고야 🎉",
              }),
            },
          })
        );
      };

      const result = await callGoalPet("demo", "모의고사 1회 다 풀었어!");
      expect(result.intent).toBe("complete_task");
      expect(result.reply).toContain("→ +30P (총 30P)");
      expect(result.action).toEqual({ type: "open_tasks" });

      const updatedTask = await prisma.task.findUniqueOrThrow({ where: { id: task.id } });
      expect(updatedTask.status).toBe("done");

      const updatedUser = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
      expect(updatedUser.points).toBe(30);

      // Duplicate completion check
      const dupResult = await callGoalPet("demo", "모의고사 1회 다 풀었어!");
      expect(dupResult.reply).toContain("이미 완료한");
      const userAfterDup = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
      expect(userAfterDup.points).toBe(30); // Points not increased
    });

    it("falls back to chat when complete_task designates taskId 0 or unlisted task", async () => {
      const user = await prisma.user.findUniqueOrThrow({ where: { nickname: "demo" } });
      const goal = await prisma.goal.create({
        data: {
          userId: user.id,
          category: "study",
          petSpecies: "cat",
          petName: "냥이",
          title: "자격증 취득",
          status: "active",
        },
      });
      await prisma.user.update({
        where: { id: user.id },
        data: { activeGoalId: goal.id },
      });

      fakeOllamaHandler = (_req, res) => {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            message: {
              content: JSON.stringify({
                intent: "complete_task",
                taskId: 9999, // Non-existent task
                title: "",
                reply: "어떤 할 일인지 잘 모르겠어 🙂",
              }),
            },
          })
        );
      };

      const result = await callGoalPet("demo", "다 했어!");
      expect(result.intent).toBe("chat");
      expect(result.reply).not.toContain("→ +");
      expect(result.action).toBeNull();
    });

    it("handles add_task: creates task when title is clear", async () => {
      const user = await prisma.user.findUniqueOrThrow({ where: { nickname: "demo" } });
      const goal = await prisma.goal.create({
        data: {
          userId: user.id,
          category: "study",
          petSpecies: "cat",
          petName: "냥이",
          title: "자격증 취득",
          status: "active",
        },
      });
      await prisma.user.update({
        where: { id: user.id },
        data: { activeGoalId: goal.id },
      });

      fakeOllamaHandler = (_req, res) => {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            message: {
              content: JSON.stringify({
                intent: "add_task",
                taskId: 0,
                title: "영단어 50개 암기",
                reply: "할 일에 추가해뒀어! 힘내자 ✨",
              }),
            },
          })
        );
      };

      const result = await callGoalPet("demo", "오늘 할 일에 영단어 50개 암기 추가해줘");
      expect(result.intent).toBe("add_task");
      expect(result.reply).toContain("→ 할 일 추가: 영단어 50개 암기");
      expect(result.action).toEqual({ type: "open_tasks" });

      const createdTask = await prisma.task.findFirst({
        where: { goalId: goal.id, title: "영단어 50개 암기" },
      });
      expect(createdTask).not.toBeNull();
    });

    it("treats add_task with empty title as chat", async () => {
      const user = await prisma.user.findUniqueOrThrow({ where: { nickname: "demo" } });
      const goal = await prisma.goal.create({
        data: {
          userId: user.id,
          category: "study",
          petSpecies: "cat",
          petName: "냥이",
          title: "자격증 취득",
          status: "active",
        },
      });
      await prisma.user.update({
        where: { id: user.id },
        data: { activeGoalId: goal.id },
      });

      fakeOllamaHandler = (_req, res) => {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            message: {
              content: JSON.stringify({
                intent: "add_task",
                taskId: 0,
                title: "",
                reply: "어떤 할 일을 추가할까? 알려줘 🙂",
              }),
            },
          })
        );
      };

      const result = await callGoalPet("demo", "할 일 추가하고 싶어");
      expect(result.intent).toBe("chat");
      expect(result.action).toBeNull();
    });

    it("handles start_goal: does NOT create goal in DB, returns open_goal_create action", async () => {
      const user = await prisma.user.findUniqueOrThrow({ where: { nickname: "demo" } });
      const goal = await prisma.goal.create({
        data: {
          userId: user.id,
          category: "study",
          petSpecies: "cat",
          petName: "냥이",
          title: "자격증 취득",
          status: "active",
        },
      });
      await prisma.user.update({
        where: { id: user.id },
        data: { activeGoalId: goal.id },
      });

      fakeOllamaHandler = (_req, res) => {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            message: {
              content: JSON.stringify({
                intent: "start_goal",
                taskId: 0,
                title: "",
                reply: "새로운 목표 멋진걸! 어떤 걸 해볼까? 🐾",
              }),
            },
          })
        );
      };

      const goalCountBefore = await prisma.goal.count({ where: { userId: user.id } });

      const result = await callGoalPet("demo", "새로운 목표 하나 더 만들고 싶어!");
      expect(result.intent).toBe("start_goal");
      expect(result.action).toEqual({ type: "open_goal_create" });

      const goalCountAfter = await prisma.goal.count({ where: { userId: user.id } });
      expect(goalCountAfter).toBe(goalCountBefore); // No goal created by chat
    });

    it("handles adjust_plan: adjusts planning draft when present, returns open_plan action", async () => {
      const user = await prisma.user.findUniqueOrThrow({ where: { nickname: "demo" } });
      // Active goal
      const activeGoal = await prisma.goal.create({
        data: {
          userId: user.id,
          category: "study",
          petSpecies: "cat",
          petName: "냥이",
          title: "자격증 취득",
          status: "active",
        },
      });
      await prisma.user.update({
        where: { id: user.id },
        data: { activeGoalId: activeGoal.id },
      });

      // Planning draft goal
      const planningGoal = await prisma.goal.create({
        data: {
          userId: user.id,
          category: "study",
          petSpecies: "dog",
          petName: "바둑이",
          title: "일본어 JLPT",
          status: "planning",
          planJson: JSON.stringify({
            summary: "기존 계획",
            phases: [{ index: 1, title: "1단계", weeks: 2, tasks: [{ title: "단어", difficulty: 1 }] }],
          }),
        },
      });

      fakeOllamaHandler = (_req, res) => {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            message: {
              content: JSON.stringify({
                intent: "adjust_plan",
                taskId: 0,
                title: "",
                reply: "조금 더 쉽게 일정을 다듬어볼게! ✍️",
              }),
            },
          })
        );
      };

      const result = await callGoalPet("demo", "계획이 너무 빡빡해, 좀 더 쉽게 조정해줘");
      expect(result.intent).toBe("adjust_plan");
      expect(result.reply).toContain("→ 계획 조정 완료");
      expect(result.action).toEqual({ type: "open_plan" });

      const updatedDraft = await prisma.goal.findUniqueOrThrow({ where: { id: planningGoal.id } });
      expect(updatedDraft.planJson).not.toBeNull();
    });

    it("handles adjust_plan when NO planning draft exists: returns guidance and action null", async () => {
      const user = await prisma.user.findUniqueOrThrow({ where: { nickname: "demo" } });
      const activeGoal = await prisma.goal.create({
        data: {
          userId: user.id,
          category: "study",
          petSpecies: "cat",
          petName: "냥이",
          title: "자격증 취득",
          status: "active",
        },
      });
      await prisma.user.update({
        where: { id: user.id },
        data: { activeGoalId: activeGoal.id },
      });

      fakeOllamaHandler = (_req, res) => {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            message: {
              content: JSON.stringify({
                intent: "adjust_plan",
                taskId: 0,
                title: "",
                reply: "계획을 조정해볼게!",
              }),
            },
          })
        );
      };

      const result = await callGoalPet("demo", "계획 좀 바꿔줘");
      expect(result.reply).toContain("조정할 수 있는 계획 초안이 없어");
      expect(result.action).toBeNull();
    });

    it("handles answer_interview: saves answer into interview draft", async () => {
      const user = await prisma.user.findUniqueOrThrow({ where: { nickname: "demo" } });
      const activeGoal = await prisma.goal.create({
        data: {
          userId: user.id,
          category: "study",
          petSpecies: "cat",
          petName: "냥이",
          title: "자격증 취득",
          status: "active",
        },
      });
      await prisma.user.update({
        where: { id: user.id },
        data: { activeGoalId: activeGoal.id },
      });

      // Interview draft
      const interviewGoal = await prisma.goal.create({
        data: {
          userId: user.id,
          category: "diet",
          petSpecies: "rabbit",
          petName: "토끼",
          title: "다이어트 목표",
          status: "interview",
          interviewJson: JSON.stringify({}),
        },
      });

      fakeOllamaHandler = (_req, res) => {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            message: {
              content: JSON.stringify({
                intent: "answer_interview",
                taskId: 0,
                title: "",
                reply: "좋아, 하루 1시간 운동으로 기억해둘게! 🐰",
              }),
            },
          })
        );
      };

      const result = await callGoalPet("demo", "하루에 1시간 정도 운동할 수 있어");
      expect(result.intent).toBe("answer_interview");
      expect(result.reply).toContain("하루 1시간 운동으로 기억해둘게");

      const updatedDraft = await prisma.goal.findUniqueOrThrow({ where: { id: interviewGoal.id } });
      expect(updatedDraft.interviewJson).toContain("하루에 1시간");
    });
  });

  describe("Sanitization and Fallback", () => {
    it("sanitizes tool names and score claims from model reply", async () => {
      const user = await prisma.user.findUniqueOrThrow({ where: { nickname: "demo" } });
      const goal = await prisma.goal.create({
        data: {
          userId: user.id,
          category: "study",
          petSpecies: "cat",
          petName: "냥이",
          title: "자격증 취득",
          status: "active",
        },
      });
      await prisma.user.update({
        where: { id: user.id },
        data: { activeGoalId: goal.id },
      });

      fakeOllamaHandler = (_req, res) => {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            message: {
              content: JSON.stringify({
                intent: "chat",
                taskId: 0,
                title: "",
                reply: "complete_quest를 호출할게! 너에게 100점을 줄게 😊",
              }),
            },
          })
        );
      };

      const result = await callGoalPet("demo", "나 오늘 열공했어");
      expect(result.reply).not.toContain("complete_quest");
      expect(result.reply).not.toContain("100점");
    });

    it("returns fallback reply on Ollama 500 error or invalid json", async () => {
      const user = await prisma.user.findUniqueOrThrow({ where: { nickname: "demo" } });
      const goal = await prisma.goal.create({
        data: {
          userId: user.id,
          category: "study",
          petSpecies: "cat",
          petName: "냥이",
          title: "자격증 취득",
          status: "active",
        },
      });
      await prisma.user.update({
        where: { id: user.id },
        data: { activeGoalId: goal.id },
      });

      fakeOllamaHandler = (_req, res) => {
        res.writeHead(500);
        res.end("Internal Server Error");
      };

      const result = await callGoalPet("demo", "안녕!");
      expect(result.reply).toContain("오늘도 힘내보자");
      expect(result.source).toBe("fallback");
      expect(result.intent).toBe("chat");
    });
  });

  describe("Full integration via POST /api/pet/chat", () => {
    it("dispatches to goal chat when user has active goal and returns CONTRACT fields", async () => {
      const user = await prisma.user.findUniqueOrThrow({ where: { nickname: "demo" } });
      const goal = await prisma.goal.create({
        data: {
          userId: user.id,
          category: "study",
          petSpecies: "cat",
          petName: "냥이",
          title: "자격증 취득",
          status: "active",
        },
      });
      await prisma.user.update({
        where: { id: user.id },
        data: { activeGoalId: goal.id },
      });

      await prisma.task.create({
        data: {
          goalId: goal.id,
          title: "1장 요약하기",
          phase: 1,
          dueDate: new Date(),
          difficulty: 1,
          points: 10,
          status: "todo",
        },
      });

      fakeOllamaHandler = (_req, res) => {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            message: {
              content: JSON.stringify({
                intent: "chat",
                taskId: 0,
                title: "",
                reply: "좋은 아침이야! 오늘도 화이팅해 🐾",
              }),
            },
          })
        );
      };

      const res = await post(chatRouteHandler, {
        nickname: "demo",
        message: "안녕 좋은 아침이야!",
      });

      expect(res.status).toBe(200);
      expect(res.json.ok).toBe(true);
      expect(res.json.reply).toContain("좋은 아침이야");
      expect(Array.isArray(res.json.replyParts)).toBe(true);
      expect(res.json.intent).toBe("chat");
      expect(res.json.action).toBeNull();
      expect(Array.isArray(res.json.tasks)).toBe(true);
      expect(res.json.tasks.length).toBeGreaterThan(0);
    });

    it("maintains legacy behavior when user has no active goal", async () => {
      // User 'demo' has no active goal
      fakeOllamaHandler = (_req, res) => {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            message: {
              content: JSON.stringify({
                intent: "chat",
                title: "",
                reply: "레거시 목표 없이도 대화 가능해! 😺",
              }),
            },
          })
        );
      };

      const res = await post(chatRouteHandler, {
        nickname: "demo",
        message: "안녕!",
      });

      expect(res.status).toBe(200);
      expect(res.json.ok).toBe(true);
      expect(res.json.reply).toContain("대화 가능해");
    });
  });

  describe("T9 Fixes: Sequential taskIndex & Single Task Auto-completion", () => {
    it("maps 1-based sequential taskIndex (taskIndex: 2) to actual database taskId", async () => {
      const user = await prisma.user.findUniqueOrThrow({ where: { nickname: "demo" } });
      const goal = await prisma.goal.create({
        data: {
          userId: user.id,
          category: "study",
          petSpecies: "cat",
          petName: "냥이",
          title: "알고리즘 마스터",
          status: "active",
        },
      });
      await prisma.user.update({
        where: { id: user.id },
        data: { activeGoalId: goal.id },
      });

      const task1 = await prisma.task.create({
        data: {
          goalId: goal.id,
          title: "1번 과제: 기초 개념",
          phase: 1,
          dueDate: new Date(),
          difficulty: 1,
          points: 10,
          status: "todo",
        },
      });
      const task2 = await prisma.task.create({
        data: {
          goalId: goal.id,
          title: "2번 과제: 심화 기출",
          phase: 1,
          dueDate: new Date(),
          difficulty: 2,
          points: 20,
          status: "todo",
        },
      });

      // Model designates sequential taskIndex: 2
      fakeOllamaHandler = (_req, res) => {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            message: {
              content: JSON.stringify({
                intent: "complete_task",
                taskIndex: 2,
                title: "",
                reply: "심화 기출 다 풀었구나! 멋져 👏",
              }),
            },
          })
        );
      };

      const result = await callGoalPet("demo", "2번 심화 기출 다 풀었어!");
      expect(result.intent).toBe("complete_task");
      expect(result.reply).toContain("→ +20P (총 20P)");
      expect(result.action).toEqual({ type: "open_tasks" });

      const updatedTask1 = await prisma.task.findUniqueOrThrow({ where: { id: task1.id } });
      expect(updatedTask1.status).toBe("todo"); // untouched

      const updatedTask2 = await prisma.task.findUniqueOrThrow({ where: { id: task2.id } });
      expect(updatedTask2.status).toBe("done"); // completed!
    });

    it("auto-completes single remaining uncompleted task when user says '오늘 할 일 끝냈어', even if model classified as chat", async () => {
      const user = await prisma.user.findUniqueOrThrow({ where: { nickname: "demo" } });
      const goal = await prisma.goal.create({
        data: {
          userId: user.id,
          category: "study",
          petSpecies: "cat",
          petName: "냥이",
          title: "알고리즘 정복",
          status: "active",
        },
      });
      await prisma.user.update({
        where: { id: user.id },
        data: { activeGoalId: goal.id },
      });

      // Task 1 already done, Task 2 is the ONLY uncompleted task today
      await prisma.task.create({
        data: {
          goalId: goal.id,
          title: "과제 1",
          phase: 1,
          dueDate: new Date(),
          difficulty: 1,
          points: 10,
          status: "done",
        },
      });
      const singleRemainingTask = await prisma.task.create({
        data: {
          goalId: goal.id,
          title: "과제 2",
          phase: 1,
          dueDate: new Date(),
          difficulty: 3,
          points: 30,
          status: "todo",
        },
      });

      // Model returned chat and did not designate taskIndex
      fakeOllamaHandler = (_req, res) => {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            message: {
              content: JSON.stringify({
                intent: "chat",
                taskIndex: 0,
                title: "",
                reply: "오늘도 고생 많았어! 😺",
              }),
            },
          })
        );
      };

      const result = await callGoalPet("demo", "오늘 할 일 끝냈어");
      expect(result.intent).toBe("complete_task");
      expect(result.reply).toContain("→ +30P (총 30P)");
      expect(result.action).toEqual({ type: "open_tasks" });

      const updatedTask = await prisma.task.findUniqueOrThrow({ where: { id: singleRemainingTask.id } });
      expect(updatedTask.status).toBe("done");

      const updatedUser = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
      expect(updatedUser.points).toBe(30);
    });

    it("auto-completes single remaining task with '다 했어' and '완료'", async () => {
      const user = await prisma.user.findUniqueOrThrow({ where: { nickname: "demo" } });
      const goal = await prisma.goal.create({
        data: {
          userId: user.id,
          category: "study",
          petSpecies: "cat",
          petName: "냥이",
          title: "알고리즘 정복",
          status: "active",
        },
      });
      await prisma.user.update({
        where: { id: user.id },
        data: { activeGoalId: goal.id },
      });

      const singleTask = await prisma.task.create({
        data: {
          goalId: goal.id,
          title: "단일 할 일",
          phase: 1,
          dueDate: new Date(),
          difficulty: 2,
          points: 20,
          status: "todo",
        },
      });

      fakeOllamaHandler = (_req, res) => {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            message: {
              content: JSON.stringify({
                intent: "chat",
                taskIndex: 0,
                title: "",
                reply: "수고했어! 🐾",
              }),
            },
          })
        );
      };

      const result = await callGoalPet("demo", "오늘 거 다 했어");
      expect(result.intent).toBe("complete_task");
      expect(result.reply).toContain("→ +20P (총 20P)");

      const updated = await prisma.task.findUniqueOrThrow({ where: { id: singleTask.id } });
      expect(updated.status).toBe("done");
    });

    it("does NOT auto-complete when 2 or more uncompleted tasks remain and asks which task was completed", async () => {
      const user = await prisma.user.findUniqueOrThrow({ where: { nickname: "demo" } });
      const goal = await prisma.goal.create({
        data: {
          userId: user.id,
          category: "study",
          petSpecies: "cat",
          petName: "냥이",
          title: "2개 남은 상태",
          status: "active",
        },
      });
      await prisma.user.update({
        where: { id: user.id },
        data: { activeGoalId: goal.id },
      });

      const t1 = await prisma.task.create({
        data: {
          goalId: goal.id,
          title: "할 일 A",
          phase: 1,
          dueDate: new Date(),
          difficulty: 1,
          points: 10,
          status: "todo",
        },
      });
      const t2 = await prisma.task.create({
        data: {
          goalId: goal.id,
          title: "할 일 B",
          phase: 1,
          dueDate: new Date(),
          difficulty: 1,
          points: 10,
          status: "todo",
        },
      });

      fakeOllamaHandler = (_req, res) => {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            message: {
              content: JSON.stringify({
                intent: "chat",
                taskIndex: 0,
                title: "",
                reply: "오늘도 열심히 했네! 🐾",
              }),
            },
          })
        );
      };

      const result = await callGoalPet("demo", "오늘 할 일 끝냈어");
      // Must NOT claim fake success
      expect(result.reply).not.toContain("→ +");
      expect(result.reply).toMatch(/어떤 할 일|알려줘/);

      // Neither task is done
      const t1After = await prisma.task.findUniqueOrThrow({ where: { id: t1.id } });
      const t2After = await prisma.task.findUniqueOrThrow({ where: { id: t2.id } });
      expect(t1After.status).toBe("todo");
      expect(t2After.status).toBe("todo");
    });

    it("conservative pattern: does NOT auto-complete on ambiguous or negative expressions ('아직 안 끝났어', '끝내고 싶어')", async () => {
      const user = await prisma.user.findUniqueOrThrow({ where: { nickname: "demo" } });
      const goal = await prisma.goal.create({
        data: {
          userId: user.id,
          category: "study",
          petSpecies: "cat",
          petName: "냥이",
          title: "단일 할 일",
          status: "active",
        },
      });
      await prisma.user.update({
        where: { id: user.id },
        data: { activeGoalId: goal.id },
      });

      const singleTask = await prisma.task.create({
        data: {
          goalId: goal.id,
          title: "단일 할 일",
          phase: 1,
          dueDate: new Date(),
          difficulty: 1,
          points: 10,
          status: "todo",
        },
      });

      fakeOllamaHandler = (_req, res) => {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            message: {
              content: JSON.stringify({
                intent: "chat",
                taskIndex: 0,
                title: "",
                reply: "천천히 힘내자! 응원해 🐾",
              }),
            },
          })
        );
      };

      const negativePhrases = [
        "아직 안 끝났어",
        "끝내고 싶어",
        "다 끝내고 싶어",
        "끝내지 못했어",
        "아직 다 못했어",
        "끝낼게",
      ];

      for (const phrase of negativePhrases) {
        const result = await callGoalPet("demo", phrase);
        expect(result.reply).not.toContain("→ +");
        expect(result.intent).toBe("chat");

        const checkTask = await prisma.task.findUniqueOrThrow({ where: { id: singleTask.id } });
        expect(checkTask.status).toBe("todo");
      }
    });

    it("defense layer: strips [id=...], id=..., taskId, [number], #number from reply and replyParts", async () => {
      const user = await prisma.user.findUniqueOrThrow({ where: { nickname: "demo" } });
      const goal = await prisma.goal.create({
        data: {
          userId: user.id,
          category: "study",
          petSpecies: "cat",
          petName: "냥이",
          title: "테스트 목표",
          status: "active",
        },
      });
      await prisma.user.update({
        where: { id: user.id },
        data: { activeGoalId: goal.id },
      });

      fakeOllamaHandler = (_req, res) => {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            message: {
              content: JSON.stringify({
                intent: "chat",
                taskIndex: 0,
                title: "",
                reply: "지금은 [id=83] 알고리즘 문제 1개 풀기가 남았어! id=83 taskId 확인 완료 [1] 번과 #83 수고했어 💪",
              }),
            },
          })
        );
      };

      const result = await callGoalPet("demo", "오늘 할 일 목록 확인해줘");
      expect(result.reply).not.toContain("[id=83]");
      expect(result.reply).not.toContain("id=83");
      expect(result.reply).not.toContain("taskId");
      expect(result.reply).not.toContain("[1]");
      expect(result.reply).not.toContain("#83");
      for (const part of result.replyParts) {
        expect(part).not.toContain("[id=83]");
        expect(part).not.toContain("id=83");
        expect(part).not.toContain("taskId");
        expect(part).not.toContain("[1]");
        expect(part).not.toContain("#83");
      }
    });
  });
});
