import { describe, it, expect, beforeEach, afterEach, beforeAll, afterAll } from "vitest";
import http from "http";
import type { AddressInfo } from "net";
import { resetDb, prisma } from "../helpers/db";
import { callPet } from "@/lib/pet-chat";
import { sanitizeReply } from "@/lib/pet-structured";

interface CapturedOllamaRequest {
  model?: string;
  messages?: Array<{ role: string; content: string }>;
  stream?: boolean;
  think?: boolean;
  options?: { temperature?: number; num_predict?: number };
  format?: Record<string, unknown>;
  tools?: unknown;
}

describe("Pet Chat Structured Backend (Ollama Structured)", () => {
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

  describe("sanitizeReply unit tests", () => {
    it("removes tool names and adjacent call phrases", () => {
      const input = "create_quest를 호출할게! 영어 단어 열심히 외우자 💪";
      const sanitized = sanitizeReply(input);
      expect(sanitized).not.toContain("create_quest");
      expect(sanitized).toBe("영어 단어 열심히 외우자 💪");
    });

    it("removes complete_quest tool name", () => {
      const input = "complete_quest 실행 완료! 정말 수고 많았어 🎉";
      const sanitized = sanitizeReply(input);
      expect(sanitized).not.toContain("complete_quest");
      expect(sanitized).toBe("정말 수고 많았어 🎉");
    });

    it("removes score and point patterns", () => {
      const input1 = "축하해! 100점 획득했어 ✨";
      expect(sanitizeReply(input1)).toBe("축하해! 획득했어 ✨");

      const input2 = "대단해! +100P 받았네 🎉";
      expect(sanitizeReply(input2)).toBe("대단해! 받았네 🎉");

      const input3 = "총 200점 달성 완료! 50P 보상 받아가 🐾";
      expect(sanitizeReply(input3)).toBe("총 달성 완료! 보상 받아가 🐾");
    });

    it("removes internal task ID patterns ([id=...], id=..., taskId, [number], #number)", () => {
      const input1 = "지금은 [id=83] 알고리즘 문제 1개 풀기가 남았어. 파이팅!";
      expect(sanitizeReply(input1)).toBe("지금은 알고리즘 문제 1개 풀기가 남았어. 파이팅!");

      const input2 = "taskId 확인 결과 id=83 과제를 끝냈네! 잘했어 🎉";
      expect(sanitizeReply(input2)).toBe("확인 결과 과제를 끝냈네! 잘했어 🎉");

      const input3 = "오늘 할 일 [1] 및 [2] 완료! #83 번도 수고했어 💪";
      expect(sanitizeReply(input3)).toBe("오늘 할 일 및 완료! 번도 수고했어 💪");

      const input4 = "오늘 할 일 #1 완수! [id=999] id=123 taskId 도 제거";
      expect(sanitizeReply(input4)).toBe("오늘 할 일 완수! 도 제거");
    });

    it("handles empty or whitespace strings safely", () => {
      expect(sanitizeReply("")).toBe("");
      expect(sanitizeReply("   ")).toBe("");
      expect(sanitizeReply(null as unknown as string)).toBe("");
    });
  });

  describe("Ollama Request Payload Verification", () => {
    it("verifies format schema and active goals list are sent in request body", async () => {
      // Create user and an active quest in DB
      await prisma.user.upsert({
        where: { nickname: "demo" },
        create: { nickname: "demo", points: 0 },
        update: {},
      });
      const user = await prisma.user.findUnique({ where: { nickname: "demo" } });
      await prisma.quest.create({
        data: {
          userId: user!.id,
          title: "수학 문제집 10쪽 풀기",
          isCompleted: false,
        },
      });

      fakeOllamaHandler = (_req, res) => {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            model: "gemma4:e4b",
            message: {
              role: "assistant",
              content: JSON.stringify({
                intent: "chat",
                title: "",
                reply: "화이팅이야! 응원할게 🐾",
              }),
            },
            done: true,
          })
        );
      };

      const result = await callPet("demo", "안녕 반가워");
      expect(result.source).toBe("ollama-structured");

      // Verify request structure
      expect(lastCapturedRequest).toBeDefined();
      expect(lastCapturedRequest?.stream).toBe(false);
      expect(lastCapturedRequest?.think).toBe(false);
      expect(lastCapturedRequest?.options?.temperature).toBe(0.2);
      expect(lastCapturedRequest?.options?.num_predict).toBe(200);

      // Verify format schema
      const format = lastCapturedRequest?.format as Record<string, unknown>;
      expect(format).toBeDefined();
      expect(format.type).toBe("object");
      const properties = format.properties as Record<string, unknown>;
      expect(properties.intent).toBeDefined();
      expect(properties.title).toBeDefined();
      expect(properties.reply).toBeDefined();
      expect(format.required).toEqual(["intent", "title", "reply"]);

      // Verify active goals in system prompt
      const systemMessage = lastCapturedRequest?.messages?.find(
        (m) => m.role === "system"
      );
      expect(systemMessage).toBeDefined();
      expect(systemMessage?.content).toContain("수학 문제집 10쪽 풀기");
    });

    it("verifies active goals shows '없음' when user has no active quests", async () => {
      fakeOllamaHandler = (_req, res) => {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            model: "gemma4:e4b",
            message: {
              role: "assistant",
              content: JSON.stringify({
                intent: "chat",
                title: "",
                reply: "안녕! 오늘도 힘내자 🐾",
              }),
            },
            done: true,
          })
        );
      };

      await callPet("demo", "안녕");
      const systemMessage = lastCapturedRequest?.messages?.find(
        (m) => m.role === "system"
      );
      expect(systemMessage?.content).toContain("없음");
    });
  });

  describe("Intent Normal Flows & DB Verification", () => {
    it("create_goal intent registers quest in DB and appends server fact", async () => {
      fakeOllamaHandler = (_req, res) => {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            model: "gemma4:e4b",
            message: {
              role: "assistant",
              content: JSON.stringify({
                intent: "create_goal",
                title: "영어 단어 30개 외우기",
                reply: "좋아! 열심히 해보자 💪",
              }),
            },
            done: true,
          })
        );
      };

      const result = await callPet("demo", "오늘 영어 단어 30개 외울게");
      expect(result.source).toBe("ollama-structured");
      expect(result.reply).toBe("좋아! 열심히 해보자 💪 → 목표 등록: 영어 단어 30개 외우기");

      // Verify DB
      const user = await prisma.user.findUnique({
        where: { nickname: "demo" },
        include: { quests: true },
      });
      expect(user).toBeDefined();
      expect(user!.quests).toHaveLength(1);
      expect(user!.quests[0].title).toBe("영어 단어 30개 외우기");
      expect(user!.quests[0].isCompleted).toBe(false);
    });

    it("complete_goal intent completes quest in DB and appends server reward fact", async () => {
      // Setup user and pending quest
      const user = await prisma.user.upsert({
        where: { nickname: "demo" },
        create: { nickname: "demo", points: 0 },
        update: {},
      });
      await prisma.quest.create({
        data: {
          userId: user.id,
          title: "영어 단어 30개 외우기",
          rewardPoints: 100,
          isCompleted: false,
        },
      });

      fakeOllamaHandler = (_req, res) => {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            model: "gemma4:e4b",
            message: {
              role: "assistant",
              content: JSON.stringify({
                intent: "complete_goal",
                title: "",
                reply: "정말 대단해! 수고했어 🎉",
              }),
            },
            done: true,
          })
        );
      };

      const result = await callPet("demo", "영어 단어 다 외웠어!");
      expect(result.source).toBe("ollama-structured");
      expect(result.reply).toBe("정말 대단해! 수고했어 🎉 → +100P (총 100P)");

      // Verify DB
      const updatedUser = await prisma.user.findUnique({
        where: { nickname: "demo" },
        include: { quests: true },
      });
      expect(updatedUser!.points).toBe(100);
      expect(updatedUser!.quests[0].isCompleted).toBe(true);
    });

    it("chat intent leaves DB unchanged and returns sanitized reply", async () => {
      await prisma.user.upsert({
        where: { nickname: "demo" },
        create: { nickname: "demo", points: 50 },
        update: { points: 50 },
      });

      fakeOllamaHandler = (_req, res) => {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            model: "gemma4:e4b",
            message: {
              role: "assistant",
              content: JSON.stringify({
                intent: "chat",
                title: "",
                reply: "오늘 날씨 정말 좋다! 산책이라도 다녀와 ☀️",
              }),
            },
            done: true,
          })
        );
      };

      const result = await callPet("demo", "오늘 날씨 좋다");
      expect(result.source).toBe("ollama-structured");
      expect(result.reply).toBe("오늘 날씨 정말 좋다! 산책이라도 다녀와 ☀️");

      const checkUser = await prisma.user.findUnique({
        where: { nickname: "demo" },
        include: { quests: true },
      });
      expect(checkUser!.points).toBe(50);
      expect(checkUser!.quests).toHaveLength(0);
    });
  });

  describe("Edge Cases & Exception Handling", () => {
    it("complete_goal with no pending quest replaces reply with friendly notice", async () => {
      // Ensure user has no quests
      await prisma.user.upsert({
        where: { nickname: "demo" },
        create: { nickname: "demo", points: 0 },
        update: {},
      });

      fakeOllamaHandler = (_req, res) => {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            model: "gemma4:e4b",
            message: {
              role: "assistant",
              content: JSON.stringify({
                intent: "complete_goal",
                title: "",
                reply: "다 끝냈구나! 100점 축하해 🎉",
              }),
            },
            done: true,
          })
        );
      };

      const result = await callPet("demo", "다 풀었어!");
      expect(result.source).toBe("ollama-structured");
      expect(result.reply).toBe("목표가 아직 없어, 먼저 목표를 말해줘 🙂");
    });

    it("complete_goal when already completed replaces reply with alreadyCompleted notice", async () => {
      const user = await prisma.user.upsert({
        where: { nickname: "demo" },
        create: { nickname: "demo", points: 100 },
        update: {},
      });
      await prisma.quest.create({
        data: {
          userId: user.id,
          title: "수학 숙제",
          isCompleted: true,
        },
      });

      fakeOllamaHandler = (_req, res) => {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            model: "gemma4:e4b",
            message: {
              role: "assistant",
              content: JSON.stringify({
                intent: "complete_goal",
                title: "",
                reply: "또 완료했네! 100P 추가야 🎉",
              }),
            },
            done: true,
          })
        );
      };

      const result = await callPet("demo", "수학 숙제 다 했어!");
      expect(result.source).toBe("ollama-structured");
      expect(result.reply).toBe("이미 완료한 목표야, 중복 포인트는 안 돼 😅");
    });

    it("sanitizes reply if model leaks tool name or points in create_goal", async () => {
      fakeOllamaHandler = (_req, res) => {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            model: "gemma4:e4b",
            message: {
              role: "assistant",
              content: JSON.stringify({
                intent: "create_goal",
                title: "알고리즘 3문제 풀기",
                reply: "create_quest를 호출할게! 100점 목표로 등록했어 💪",
              }),
            },
            done: true,
          })
        );
      };

      const result = await callPet("demo", "알고리즘 3문제 풀래");
      expect(result.source).toBe("ollama-structured");
      expect(result.reply).not.toContain("create_quest");
      expect(result.reply).not.toContain("100점");
      expect(result.reply).toContain("→ 목표 등록: 알고리즘 3문제 풀기");
    });
  });

  describe("Fallback Cases (HTTP 500, Timeout, Malformed JSON, Empty Reply)", () => {
    it("falls back immediately on HTTP 500 without retrying", async () => {
      let callCount = 0;
      fakeOllamaHandler = (_req, res) => {
        callCount++;
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "Internal Server Error" }));
      };

      const result = await callPet("demo", "안녕");
      expect(callCount).toBe(1);
      expect(result.source).toBe("fallback");
      expect(result.reply).toBe("오늘도 힘내보자! 함께라면 해낼 수 있어 💪");
    });

    it("falls back immediately on timeout within limit", async () => {
      process.env.PET_TIMEOUT_MS = "200";
      fakeOllamaHandler = () => {
        // Do not respond to induce timeout
      };

      const t0 = Date.now();
      const result = await callPet("demo", "안녕");
      const elapsed = Date.now() - t0;

      expect(elapsed).toBeLessThan(1000);
      expect(result.source).toBe("fallback");
      expect(result.reply).toBe("오늘도 힘내보자! 함께라면 해낼 수 있어 💪");
    });

    it("falls back immediately on malformed JSON content", async () => {
      fakeOllamaHandler = (_req, res) => {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            model: "gemma4:e4b",
            message: {
              role: "assistant",
              content: "This is not a JSON object { intent: ...",
            },
            done: true,
          })
        );
      };

      const result = await callPet("demo", "안녕");
      expect(result.source).toBe("fallback");
      expect(result.reply).toBe("오늘도 힘내보자! 함께라면 해낼 수 있어 💪");
    });

    it("falls back immediately on schema mismatch (invalid intent)", async () => {
      fakeOllamaHandler = (_req, res) => {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            model: "gemma4:e4b",
            message: {
              role: "assistant",
              content: JSON.stringify({
                intent: "invalid_intent",
                title: "제목",
                reply: "안녕",
              }),
            },
            done: true,
          })
        );
      };

      const result = await callPet("demo", "안녕");
      expect(result.source).toBe("fallback");
      expect(result.reply).toBe("오늘도 힘내보자! 함께라면 해낼 수 있어 💪");
    });

    it("falls back immediately on empty reply", async () => {
      fakeOllamaHandler = (_req, res) => {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            model: "gemma4:e4b",
            message: {
              role: "assistant",
              content: JSON.stringify({
                intent: "chat",
                title: "",
                reply: "   ",
              }),
            },
            done: true,
          })
        );
      };

      const result = await callPet("demo", "안녕");
      expect(result.source).toBe("fallback");
      expect(result.reply).toBe("오늘도 힘내보자! 함께라면 해낼 수 있어 💪");
    });
  });
});
