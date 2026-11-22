import { describe, it, expect, beforeEach, afterEach, beforeAll, afterAll } from "vitest";
import http from "http";
import type { AddressInfo } from "net";
import path from "path";
import fs from "fs";
import { resetDb, post, prisma } from "../helpers/db";
import { callPet, parseToolText } from "@/lib/pet-chat";
import { PET_SYSTEM_PROMPT } from "@/lib/pet-prompt";
import { POST as chatHandler } from "@/app/api/pet/chat/route";
import { POST as createQuestHandler } from "@/app/api/quests/create/route";
import { POST as completeQuestHandler } from "@/app/api/quests/complete/route";

interface ChatMessage {
  role: string;
  content: string;
  tool_calls?: Array<{
    id?: string;
    function: {
      name: string;
      arguments: unknown;
    };
  }>;
}

describe("Pet Chat Bridge & /api/pet/chat", () => {
  let fakeOllamaServer: http.Server;
  let ollamaPort: number;
  let fakeOllamaHandler: (
    req: http.IncomingMessage,
    res: http.ServerResponse,
    body: { messages?: ChatMessage[] } | unknown
  ) => void;

  let respecServer: http.Server;
  let respecPort: number;

  const fakeOpenclawBin = path.resolve(__dirname, "../fixtures/fake-openclaw.sh");
  const pwnedFile = "/tmp/pwned";
  const fakeOpenclawLog = "/tmp/fake-openclaw-test.log";

  beforeAll(async () => {
    // Start fake Ollama server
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

    // Start respec REST server for /api/quests/*
    respecServer = http.createServer(async (req, res) => {
      let data = "";
      req.on("data", (chunk) => {
        data += chunk;
      });
      req.on("end", async () => {
        const url = `http://${req.headers.host || "127.0.0.1"}${req.url}`;
        const webReq = new Request(url, {
          method: req.method,
          headers: req.headers as Record<string, string>,
          body: req.method !== "GET" && req.method !== "HEAD" ? data : undefined,
        });

        if (req.url === "/api/quests/create") {
          const webRes = await createQuestHandler(webReq);
          res.writeHead(webRes.status, Object.fromEntries(webRes.headers.entries()));
          res.end(await webRes.text());
        } else if (req.url === "/api/quests/complete") {
          const webRes = await completeQuestHandler(webReq);
          res.writeHead(webRes.status, Object.fromEntries(webRes.headers.entries()));
          res.end(await webRes.text());
        } else {
          res.writeHead(404);
          res.end(JSON.stringify({ ok: false, error: "Not Found" }));
        }
      });
    });

    await new Promise<void>((resolve) => {
      respecServer.listen(0, "127.0.0.1", () => {
        const addr = respecServer.address() as AddressInfo;
        respecPort = addr.port;
        resolve();
      });
    });
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => fakeOllamaServer.close(() => resolve()));
    await new Promise<void>((resolve) => respecServer.close(() => resolve()));
  });

  beforeEach(async () => {
    await resetDb();
    process.env.PET_BACKEND = "ollama";
    process.env.OLLAMA_URL = `http://127.0.0.1:${ollamaPort}`;
    process.env.OLLAMA_MODEL = "gemma4:e4b";
    process.env.PET_TIMEOUT_MS = "8000";
    process.env.RESPEC_API_BASE = `http://127.0.0.1:${respecPort}`;
    process.env.OPENCLAW_BIN = fakeOpenclawBin;
    process.env.FAKE_OPENCLAW_LOG = fakeOpenclawLog;

    if (fs.existsSync(pwnedFile)) {
      fs.unlinkSync(pwnedFile);
    }
    if (fs.existsSync(fakeOpenclawLog)) {
      fs.unlinkSync(fakeOpenclawLog);
    }
  });

  afterEach(() => {
    delete process.env.FAKE_OPENCLAW_MODE;
    if (fs.existsSync(pwnedFile)) {
      fs.unlinkSync(pwnedFile);
    }
    if (fs.existsSync(fakeOpenclawLog)) {
      fs.unlinkSync(fakeOpenclawLog);
    }
  });

  describe("Ollama Backend", () => {
    it("ollama_normal_reply_returns_ollama_source", async () => {
      fakeOllamaHandler = (_req, res) => {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            model: "gemma4:e4b",
            message: {
              role: "assistant",
              content: "안녕! 오늘도 열심히 공부해봐 🐾",
            },
            done: true,
          })
        );
      };

      const result = await callPet("demo", "안녕");
      expect(result.source).toBe("ollama");
      expect(result.reply).toBe("안녕! 오늘도 열심히 공부해봐 🐾");
    });

    it("ollama_tool_call_create_quest_creates_db_quest_and_returns_final_reply", async () => {
      let turn = 0;
      fakeOllamaHandler = (_req, res, body) => {
        turn++;
        if (turn === 1) {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify({
              model: "gemma4:e4b",
              message: {
                role: "assistant",
                content: "",
                tool_calls: [
                  {
                    id: "call_123",
                    function: {
                      name: "create_quest",
                      arguments: {
                        nickname: "demo",
                        title: "영어 단어 30개 외우기",
                      },
                    },
                  },
                ],
              },
              done: true,
            })
          );
        } else {
          // Second turn: should have tool message in messages array
          const typedBody = body as { messages?: ChatMessage[] };
          const messages = typedBody.messages || [];
          const toolMsg = messages.find((m) => m.role === "tool");
          expect(toolMsg).toBeDefined();
          const parsedContent = JSON.parse(toolMsg!.content);
          expect(parsedContent.ok).toBe(true);
          expect(parsedContent.quest.title).toBe("영어 단어 30개 외우기");

          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify({
              model: "gemma4:e4b",
              message: {
                role: "assistant",
                content: "멋지다! 30개 다 외우고 알려줘 💪",
              },
              done: true,
            })
          );
        }
      };

      const result = await callPet("demo", "오늘 영어 단어 30개 외울게");
      expect(result.source).toBe("ollama");
      expect(result.reply).toBe("멋지다! 30개 다 외우고 알려줘 💪");

      // Verify DB quest was created via REST
      const quest = await prisma.quest.findFirst({
        where: { title: "영어 단어 30개 외우기" },
      });
      expect(quest).not.toBeNull();
      expect(quest?.isCompleted).toBe(false);
    });

    it("ollama_tool_call_overwrites_nickname_with_requested_nickname", async () => {
      let turn = 0;
      fakeOllamaHandler = (_req, res) => {
        turn++;
        if (turn === 1) {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify({
              model: "gemma4:e4b",
              message: {
                role: "assistant",
                content: "",
                tool_calls: [
                  {
                    id: "call_999",
                    function: {
                      name: "create_quest",
                      arguments: {
                        nickname: "attacker_nickname",
                        title: "수학 문제집 10쪽 풀기",
                      },
                    },
                  },
                ],
              },
              done: true,
            })
          );
        } else {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify({
              model: "gemma4:e4b",
              message: {
                role: "assistant",
                content: "수학 문제집 10쪽 화이팅! ✏️",
              },
              done: true,
            })
          );
        }
      };

      const result = await callPet("demo", "수학 문제집 10쪽 풀래");
      expect(result.source).toBe("ollama");

      // Check DB: quest must belong to "demo", not "attacker_nickname"
      const user = await prisma.user.findUnique({ where: { nickname: "demo" } });
      const quest = await prisma.quest.findFirst({
        where: { title: "수학 문제집 10쪽 풀기" },
      });
      expect(quest?.userId).toBe(user?.id);
    });

    it("ollama_tool_failure_passes_error_message_to_model", async () => {
      let turn = 0;
      fakeOllamaHandler = (_req, res, body) => {
        turn++;
        if (turn === 1) {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify({
              model: "gemma4:e4b",
              message: {
                role: "assistant",
                content: "",
                tool_calls: [
                  {
                    id: "call_err",
                    function: {
                      name: "create_quest",
                      arguments: {
                        nickname: "nonexistent_user",
                        title: "단어 외우기",
                      },
                    },
                  },
                ],
              },
              done: true,
            })
          );
        } else {
          // Model should receive error from tool
          const typedBody = body as { messages?: ChatMessage[] };
          const messages = typedBody.messages || [];
          const toolMsg = messages.find((m) => m.role === "tool");
          expect(toolMsg).toBeDefined();
          const parsedContent = JSON.parse(toolMsg!.content);
          expect(parsedContent.ok).toBe(false);

          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify({
              model: "gemma4:e4b",
              message: {
                role: "assistant",
                content: "사용자를 찾을 수 없어 목표를 등록하지 못했어 😢",
              },
              done: true,
            })
          );
        }
      };

      const result = await callPet("nonexistent_user", "단어 외울게");
      expect(result.source).toBe("ollama");
      expect(result.reply).toBe("사용자를 찾을 수 없어 목표를 등록하지 못했어 😢");
    });

    it("ollama_text_only_tool_call_executes_quest_and_removes_text", async () => {
      fakeOllamaHandler = (_req, res) => {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            model: "gemma4:e4b",
            message: {
              role: "assistant",
              content:
                "respec-pet__create_quest(demo, 수학 문제집 10쪽 풀기) 좋아, 목표를 등록했어! 화이팅 📚",
            },
            done: true,
          })
        );
      };

      const result = await callPet("demo", "수학 10쪽 풀래");
      expect(result.source).toBe("ollama");
      expect(result.reply).not.toContain("respec-pet__create_quest");
      expect(result.reply).not.toContain("create_quest(");
      expect(result.reply).toContain("좋아, 목표를 등록했어! 화이팅 📚");

      // Quest must be in DB
      const quest = await prisma.quest.findFirst({
        where: { title: "수학 문제집 10쪽 풀기" },
      });
      expect(quest).not.toBeNull();
    });

    it("ollama_text_only_complete_quest_executes_and_cleans_reply", async () => {
      const user = await prisma.user.findUnique({ where: { nickname: "demo" } });
      await prisma.quest.create({
        data: {
          userId: user!.id,
          title: "수학 10쪽",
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
              content: "complete_quest(nickname=\"demo\") 수고했어! 목표 완료 축하해 🎉",
            },
            done: true,
          })
        );
      };

      const result = await callPet("demo", "수학 다 풀었어");
      expect(result.source).toBe("ollama");
      expect(result.reply).not.toContain("complete_quest(");
      expect(result.reply).toContain("수고했어! 목표 완료 축하해 🎉");

      const quest = await prisma.quest.findFirst({
        where: { userId: user!.id, title: "수학 10쪽" },
      });
      expect(quest?.isCompleted).toBe(true);
    });

    it("ollama_text_only_complete_quest_without_active_quest_returns_guidance", async () => {
      // User demo has no quest in DB
      fakeOllamaHandler = (_req, res) => {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            model: "gemma4:e4b",
            message: {
              role: "assistant",
              content: "complete_quest(demo) 수고했어! 목표 완료 축하해 🎉",
            },
            done: true,
          })
        );
      };

      const result = await callPet("demo", "수학 다 풀었어");
      expect(result.source).toBe("ollama");
      expect(result.reply).toBe("목표가 아직 없어, 먼저 목표를 말해줘 🙂");
    });

    it("ollama_text_only_create_quest_on_rest_failure_returns_connection_message", async () => {
      // User nonexistent does not exist in DB, so create_quest REST returns 404
      fakeOllamaHandler = (_req, res) => {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            model: "gemma4:e4b",
            message: {
              role: "assistant",
              content: "create_quest(nonexistent, 영어 단어 외우기) 목표 등록 완료! 화이팅 📚",
            },
            done: true,
          })
        );
      };

      const result = await callPet("nonexistent", "영어 단어 외울게");
      expect(result.source).toBe("ollama");
      expect(result.reply).toBe("잠깐 연결이 안 되네 😢");
    });

    it("ollama_text_only_complete_quest_already_completed_returns_already_completed_message", async () => {
      const user = await prisma.user.findUnique({ where: { nickname: "demo" } });
      await prisma.quest.create({
        data: {
          userId: user!.id,
          title: "수학 10쪽",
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
              content: "complete_quest(demo) 목표 완료 완료! 🎉",
            },
            done: true,
          })
        );
      };

      const result = await callPet("demo", "수학 다 풀었어");
      expect(result.source).toBe("ollama");
      expect(result.reply).toBe("이미 완료한 목표야, 중복 포인트는 안 돼 😅");
    });

    it("ollama_native_tool_call_falsely_claiming_success_on_failure_is_replaced", async () => {
      // User demo has no quest, but model hallucinates success on second turn
      let turn = 0;
      fakeOllamaHandler = (_req, res) => {
        turn++;
        if (turn === 1) {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify({
              model: "gemma4:e4b",
              message: {
                role: "assistant",
                content: "",
                tool_calls: [
                  {
                    id: "call_fake_complete",
                    function: {
                      name: "complete_quest",
                      arguments: { nickname: "demo" },
                    },
                  },
                ],
              },
              done: true,
            })
          );
        } else {
          // Model falsely claims success even though tool failed
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify({
              model: "gemma4:e4b",
              message: {
                role: "assistant",
                content: "목표 완료 축하해! 100P 지급 성공 🎉",
              },
              done: true,
            })
          );
        }
      };

      const result = await callPet("demo", "다 했어");
      expect(result.source).toBe("ollama");
      expect(result.reply).toBe("목표가 아직 없어, 먼저 목표를 말해줘 🙂");
    });

    it("ollama_native_tool_call_falsely_claiming_success_on_already_completed_is_replaced", async () => {
      const user = await prisma.user.findUnique({ where: { nickname: "demo" } });
      await prisma.quest.create({
        data: {
          userId: user!.id,
          title: "수학 10쪽",
          isCompleted: true,
        },
      });

      let turn = 0;
      fakeOllamaHandler = (_req, res) => {
        turn++;
        if (turn === 1) {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify({
              model: "gemma4:e4b",
              message: {
                role: "assistant",
                content: "",
                tool_calls: [
                  {
                    id: "call_already_complete",
                    function: {
                      name: "complete_quest",
                      arguments: { nickname: "demo" },
                    },
                  },
                ],
              },
              done: true,
            })
          );
        } else {
          // Model falsely claims success
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify({
              model: "gemma4:e4b",
              message: {
                role: "assistant",
                content: "완료 축하해! 100P 받았어 🎉",
              },
              done: true,
            })
          );
        }
      };

      const result = await callPet("demo", "다 했어");
      expect(result.source).toBe("ollama");
      expect(result.reply).toBe("이미 완료한 목표야, 중복 포인트는 안 돼 😅");
    });

    it("timeout_defaults_to_8000_when_env_is_invalid_or_zero_or_negative", async () => {
      fakeOllamaHandler = (_req, res) => {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            model: "gemma4:e4b",
            message: { role: "assistant", content: "안녕! 화이팅 🐾" },
            done: true,
          })
        );
      };

      for (const invalidTimeout of ["invalid_string", "0", "-100"]) {
        process.env.PET_TIMEOUT_MS = invalidTimeout;
        const result = await callPet("demo", "안녕");
        expect(result.source).toBe("ollama");
        expect(result.reply).toBe("안녕! 화이팅 🐾");
      }
    });

    it("ollama_server_down_falls_back", async () => {
      process.env.OLLAMA_URL = "http://127.0.0.1:1";
      const result = await callPet("demo", "안녕");
      expect(result.source).toBe("fallback");
      expect(typeof result.reply).toBe("string");
    });

    it("ollama_http_500_falls_back", async () => {
      fakeOllamaHandler = (_req, res) => {
        res.writeHead(500);
        res.end("Internal Server Error");
      };
      const result = await callPet("demo", "안녕");
      expect(result.source).toBe("fallback");
    });

    it("ollama_abnormal_json_falls_back", async () => {
      fakeOllamaHandler = (_req, res) => {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end("Not a valid json {");
      };
      const result = await callPet("demo", "안녕");
      expect(result.source).toBe("fallback");
    });

    it("ollama_timeout_falls_back_within_limit", async () => {
      process.env.PET_TIMEOUT_MS = "500";
      fakeOllamaHandler = (_req, res) => {
        setTimeout(() => {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify({
              model: "gemma4:e4b",
              message: { role: "assistant", content: "지연된 답" },
              done: true,
            })
          );
        }, 3000);
      };

      const start = Date.now();
      const result = await callPet("demo", "안녕");
      const elapsed = Date.now() - start;

      expect(result.source).toBe("fallback");
      expect(elapsed).toBeLessThan(1500);
    });

    it("ollama_unparseable_text_tool_call_falls_back", async () => {
      fakeOllamaHandler = (_req, res) => {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            model: "gemma4:e4b",
            message: {
              role: "assistant",
              content: "create_quest()", // missing required title
            },
            done: true,
          })
        );
      };

      const result = await callPet("demo", "목표");
      expect(result.source).toBe("fallback");
    });

    it("ollama_text_tool_call_brace_and_special_token_executes_and_cleans", async () => {
      const user = await prisma.user.findUnique({ where: { nickname: "demo" } });
      await prisma.quest.create({
        data: {
          userId: user!.id,
          title: "수학 10쪽",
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
              content: 'complete_quest{nickname:<|"|>demo<|"|>} 수고했어! 목표 완료 축하해 🎉',
            },
            done: true,
          })
        );
      };

      const result = await callPet("demo", "수학 다 풀었어");
      expect(result.source).toBe("ollama");
      expect(result.reply).not.toContain("complete_quest");
      expect(result.reply).not.toContain("<|");
      expect(result.reply).toContain("수고했어! 목표 완료 축하해 🎉");

      const quest = await prisma.quest.findFirst({
        where: { userId: user!.id, title: "수학 10쪽" },
      });
      expect(quest?.isCompleted).toBe(true);
    });

    it("ollama_text_tool_call_json_format_executes_and_cleans", async () => {
      fakeOllamaHandler = (_req, res) => {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            model: "gemma4:e4b",
            message: {
              role: "assistant",
              content: '{"name":"create_quest","parameters":{"title":"영어 단어 50개"}} 좋아 등록했어!',
            },
            done: true,
          })
        );
      };

      const result = await callPet("demo", "영어 단어 50개 외울래");
      expect(result.source).toBe("ollama");
      expect(result.reply).not.toContain("create_quest");
      expect(result.reply).not.toContain("parameters");
      expect(result.reply).toContain("좋아 등록했어!");

      const quest = await prisma.quest.findFirst({
        where: { title: "영어 단어 50개" },
      });
      expect(quest).not.toBeNull();
    });

    it("ollama_tool_result_distinguishes_reward_and_total_points", async () => {
      const user = await prisma.user.findUnique({ where: { nickname: "demo" } });
      await prisma.quest.create({
        data: {
          userId: user!.id,
          title: "수학 10쪽",
          isCompleted: false,
        },
      });

      let turn = 0;
      fakeOllamaHandler = (_req, res, body) => {
        turn++;
        if (turn === 1) {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify({
              model: "gemma4:e4b",
              message: {
                role: "assistant",
                content: "",
                tool_calls: [
                  {
                    id: "call_comp_1",
                    function: {
                      name: "complete_quest",
                      arguments: { nickname: "demo" },
                    },
                  },
                ],
              },
              done: true,
            })
          );
        } else {
          const typedBody = body as { messages?: ChatMessage[] };
          const messages = typedBody.messages || [];
          const toolMsg = messages.find((m) => m.role === "tool");
          expect(toolMsg).toBeDefined();

          const parsedContent = JSON.parse(toolMsg!.content);
          expect(parsedContent.ok).toBe(true);
          expect(parsedContent.reward).toBe(100);
          expect(parsedContent.total_points).toBe(100);
          expect(parsedContent.summary).toBeDefined();

          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify({
              model: "gemma4:e4b",
              message: {
                role: "assistant",
                content: "100P 획득했어! 멋지다 🎉",
              },
              done: true,
            })
          );
        }
      };

      const result = await callPet("demo", "다 풀었어");
      expect(result.source).toBe("ollama");
      expect(result.reply).toBe("100P 획득했어! 멋지다 🎉");
    });

    it("system_prompt_instructs_reward_and_total_points_distinction", () => {
      expect(PET_SYSTEM_PROMPT).toContain("방금 받은 포인트는 reward, 가진 전체는 total_points");
    });

    it("ollama_native_create_quest_second_turn_500_returns_result_reply", async () => {
      let turn = 0;
      fakeOllamaHandler = (_req, res) => {
        turn++;
        if (turn === 1) {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify({
              model: "gemma4:e4b",
              message: {
                role: "assistant",
                content: "",
                tool_calls: [
                  {
                    id: "call_create_err",
                    function: {
                      name: "create_quest",
                      arguments: { nickname: "demo", title: "한국사 공부" },
                    },
                  },
                ],
              },
              done: true,
            })
          );
        } else {
          res.writeHead(500);
          res.end("Internal Server Error");
        }
      };

      const result = await callPet("demo", "한국사 공부할게");
      expect(result.reply).toBe("목표 등록했어! 💪");
      expect(result.source).toBe("ollama");

      const quest = await prisma.quest.findFirst({
        where: { title: "한국사 공부" },
      });
      expect(quest).not.toBeNull();
    });

    it("ollama_native_complete_quest_second_turn_500_returns_result_reply", async () => {
      const user = await prisma.user.findUnique({ where: { nickname: "demo" } });
      await prisma.quest.create({
        data: {
          userId: user!.id,
          title: "수학 10쪽",
          isCompleted: false,
        },
      });

      let turn = 0;
      fakeOllamaHandler = (_req, res) => {
        turn++;
        if (turn === 1) {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify({
              model: "gemma4:e4b",
              message: {
                role: "assistant",
                content: "",
                tool_calls: [
                  {
                    id: "call_comp_err",
                    function: {
                      name: "complete_quest",
                      arguments: { nickname: "demo" },
                    },
                  },
                ],
              },
              done: true,
            })
          );
        } else {
          res.writeHead(500);
          res.end("Internal Server Error");
        }
      };

      const result = await callPet("demo", "수학 다 풀었어");
      expect(result.reply).toBe("완료했어, +100P 받았어 🎉");
      expect(result.source).toBe("ollama");

      const updatedUser = await prisma.user.findUnique({ where: { id: user!.id } });
      expect(updatedUser?.points).toBe(100);
    });

    it("ollama_native_complete_quest_already_completed_second_turn_500_returns_guidance", async () => {
      const user = await prisma.user.findUnique({ where: { nickname: "demo" } });
      await prisma.quest.create({
        data: {
          userId: user!.id,
          title: "수학 10쪽",
          isCompleted: true,
        },
      });

      let turn = 0;
      fakeOllamaHandler = (_req, res) => {
        turn++;
        if (turn === 1) {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify({
              model: "gemma4:e4b",
              message: {
                role: "assistant",
                content: "",
                tool_calls: [
                  {
                    id: "call_already_err",
                    function: {
                      name: "complete_quest",
                      arguments: { nickname: "demo" },
                    },
                  },
                ],
              },
              done: true,
            })
          );
        } else {
          res.writeHead(500);
          res.end("Internal Server Error");
        }
      };

      const result = await callPet("demo", "다 풀었어");
      expect(result.reply).toBe("이미 완료한 목표야, 중복 포인트는 안 돼 😅");
      expect(result.source).toBe("ollama");
    });

    it("ollama_native_create_quest_second_turn_timeout_returns_result_reply_within_limit", async () => {
      process.env.PET_TIMEOUT_MS = "500";
      let turn = 0;
      fakeOllamaHandler = (_req, res) => {
        turn++;
        if (turn === 1) {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify({
              model: "gemma4:e4b",
              message: {
                role: "assistant",
                content: "",
                tool_calls: [
                  {
                    id: "call_timeout_create",
                    function: {
                      name: "create_quest",
                      arguments: { nickname: "demo", title: "영어 단어 100개" },
                    },
                  },
                ],
              },
              done: true,
            })
          );
        } else {
          setTimeout(() => {
            res.writeHead(200, { "Content-Type": "application/json" });
            res.end(
              JSON.stringify({
                model: "gemma4:e4b",
                message: { role: "assistant", content: "너무 늦게 온 답" },
                done: true,
              })
            );
          }, 3000);
        }
      };

      const start = Date.now();
      const result = await callPet("demo", "영어 단어 100개 외울게");
      const elapsed = Date.now() - start;

      expect(result.reply).toBe("목표 등록했어! 💪");
      expect(result.source).toBe("ollama");
      expect(elapsed).toBeLessThan(1500);

      const quest = await prisma.quest.findFirst({
        where: { title: "영어 단어 100개" },
      });
      expect(quest).not.toBeNull();
    });

    it("ollama_native_complete_quest_second_turn_timeout_returns_result_reply_within_limit", async () => {
      process.env.PET_TIMEOUT_MS = "500";
      const user = await prisma.user.findUnique({ where: { nickname: "demo" } });
      await prisma.quest.create({
        data: {
          userId: user!.id,
          title: "수학 10쪽",
          isCompleted: false,
        },
      });

      let turn = 0;
      fakeOllamaHandler = (_req, res) => {
        turn++;
        if (turn === 1) {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify({
              model: "gemma4:e4b",
              message: {
                role: "assistant",
                content: "",
                tool_calls: [
                  {
                    id: "call_timeout_complete",
                    function: {
                      name: "complete_quest",
                      arguments: { nickname: "demo" },
                    },
                  },
                ],
              },
              done: true,
            })
          );
        } else {
          setTimeout(() => {
            res.writeHead(200, { "Content-Type": "application/json" });
            res.end(
              JSON.stringify({
                model: "gemma4:e4b",
                message: { role: "assistant", content: "너무 늦게 온 답" },
                done: true,
              })
            );
          }, 3000);
        }
      };

      const start = Date.now();
      const result = await callPet("demo", "수학 다 풀었어");
      const elapsed = Date.now() - start;

      expect(result.reply).toBe("완료했어, +100P 받았어 🎉");
      expect(result.source).toBe("ollama");
      expect(elapsed).toBeLessThan(1500);

      const updatedUser = await prisma.user.findUnique({ where: { id: user!.id } });
      expect(updatedUser?.points).toBe(100);
    });
  });

  describe("parseToolText parser unit tests", () => {
    it("parses 1: parenthesis with positional title", () => {
      const res = parseToolText("create_quest(수학 문제집 10쪽 풀기)");
      expect(res).toEqual({ tool: "create_quest", title: "수학 문제집 10쪽 풀기" });
    });

    it("parses 2: parenthesis with title= argument", () => {
      const res = parseToolText('create_quest(title="영어 단어 30개 외우기")');
      expect(res).toEqual({ tool: "create_quest", title: "영어 단어 30개 외우기" });
    });

    it("parses 3: parenthesis with nickname and title", () => {
      const res = parseToolText("create_quest(demo, 한국사 인강 2강)");
      expect(res).toEqual({ tool: "create_quest", title: "한국사 인강 2강" });
    });

    it("parses 4: complete_quest with parenthesis", () => {
      const res1 = parseToolText("complete_quest()");
      expect(res1).toEqual({ tool: "complete_quest" });

      const res2 = parseToolText('complete_quest(nickname="demo")');
      expect(res2).toEqual({ tool: "complete_quest" });
    });

    it("parses 5: curly braces for complete_quest", () => {
      const res = parseToolText("complete_quest{nickname:demo}");
      expect(res).toEqual({ tool: "complete_quest" });
    });

    it("parses 6: curly braces for create_quest", () => {
      const res = parseToolText("create_quest{title: 알고리즘 3문제 풀기}");
      expect(res).toEqual({ tool: "create_quest", title: "알고리즘 3문제 풀기" });
    });

    it("parses 7: colon with curly braces for complete_quest", () => {
      const res = parseToolText('complete_quest:{"nickname":"demo"}');
      expect(res).toEqual({ tool: "complete_quest" });
    });

    it("parses 8: colon with curly braces for create_quest", () => {
      const res = parseToolText('create_quest:{"title":"화학 레포트 작성"}');
      expect(res).toEqual({ tool: "create_quest", title: "화학 레포트 작성" });
    });

    it("parses 9: JSON object with name and parameters for create_quest", () => {
      const res = parseToolText('{"name":"create_quest","parameters":{"title":"물리 숙제"}}');
      expect(res).toEqual({ tool: "create_quest", title: "물리 숙제" });
    });

    it("parses 10: JSON object with name and parameters for complete_quest", () => {
      const res = parseToolText('{"name":"complete_quest","parameters":{}}');
      expect(res).toEqual({ tool: "complete_quest" });
    });

    it("parses 11: model special tokens in curly braces for complete_quest", () => {
      const res = parseToolText('complete_quest{nickname:<|"|>demo<|"|>}');
      expect(res).toEqual({ tool: "complete_quest" });
    });

    it("parses 12: model special tokens in curly braces for create_quest", () => {
      const res = parseToolText('create_quest{title:<|"|>코딩테스트 1문제<|"|>}');
      expect(res).toEqual({ tool: "create_quest", title: "코딩테스트 1문제" });
    });

    it("parses 13: prefix tool name with extra chatter", () => {
      const res = parseToolText('좋아! respec-pet__create_quest(title="책 읽기") 등록할게');
      expect(res).toEqual({ tool: "create_quest", title: "책 읽기" });
    });

    it("parses 14: special token tags wrapping tool call", () => {
      const res = parseToolText('<|tool_call|>create_quest(title="영단어 외우기")<|/tool_call|>');
      expect(res).toEqual({ tool: "create_quest", title: "영단어 외우기" });
    });

    it("parses 15: create_quest missing title returns null or missing title", () => {
      const res = parseToolText("create_quest()");
      expect(res?.title).toBeUndefined();
    });

    it("parses 16: normal text without tool call returns null", () => {
      const res = parseToolText("오늘 날씨 정말 맑고 좋다!");
      expect(res).toBeNull();
    });
  });

  describe("OpenClaw Backend", () => {
    beforeEach(() => {
      process.env.PET_BACKEND = "openclaw";
    });

    it("openclaw_success_returns_openclaw_reply", async () => {
      process.env.FAKE_OPENCLAW_MODE = "success";
      const result = await callPet("demo", "안녕");
      expect(result.source).toBe("openclaw");
      expect(result.reply).toBe("오늘도 열심히 해보자 🐾");
    });

    it("openclaw_nonzero_exit_falls_back", async () => {
      process.env.FAKE_OPENCLAW_MODE = "error";
      const result = await callPet("demo", "안녕");
      expect(result.source).toBe("fallback");
    });

    it("openclaw_garbage_output_falls_back", async () => {
      process.env.FAKE_OPENCLAW_MODE = "garbage";
      const result = await callPet("demo", "안녕");
      expect(result.source).toBe("fallback");
    });

    it("openclaw_missing_binary_falls_back", async () => {
      process.env.OPENCLAW_BIN = "/nonexistent/openclaw_binary";
      const result = await callPet("demo", "안녕");
      expect(result.source).toBe("fallback");
    });

    it("openclaw_timeout_falls_back_within_limit", async () => {
      process.env.PET_TIMEOUT_MS = "500";
      process.env.FAKE_OPENCLAW_MODE = "sleep";

      const start = Date.now();
      const result = await callPet("demo", "안녕");
      const elapsed = Date.now() - start;

      expect(result.source).toBe("fallback");
      expect(elapsed).toBeLessThan(1500);
    });

    it("openclaw_shell_metacharacters_passed_literally_without_execution", async () => {
      process.env.FAKE_OPENCLAW_MODE = "success";
      const dangerousMessage = "; touch /tmp/pwned";

      const result = await callPet("demo", dangerousMessage);
      expect(result.source).toBe("openclaw");

      // File /tmp/pwned must NOT be created
      expect(fs.existsSync(pwnedFile)).toBe(false);

      // Argument log should show literal message
      const logContent = fs.readFileSync(fakeOpenclawLog, "utf-8");
      expect(logContent).toContain(`[nickname=demo] ${dangerousMessage}`);
    });
  });

  describe("POST /api/pet/chat route", () => {
    it("returns_200_and_expected_structure_for_valid_request", async () => {
      fakeOllamaHandler = (_req, res) => {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            model: "gemma4:e4b",
            message: { role: "assistant", content: "응원할게!" },
            done: true,
          })
        );
      };

      const res = await post(chatHandler, { nickname: "demo", message: "안녕" });
      expect(res.status).toBe(200);
      expect(res.json).toMatchObject({
        ok: true,
        reply: "응원할게!",
        points: 0,
        quests: [],
      });
    });

    it("returns_400_when_missing_nickname_or_message", async () => {
      const res1 = await post(chatHandler, { nickname: "demo" });
      expect(res1.status).toBe(400);
      expect(res1.json.ok).toBe(false);

      const res2 = await post(chatHandler, { message: "안녕" });
      expect(res2.status).toBe(400);
      expect(res2.json.ok).toBe(false);
    });

    it("returns_404_when_user_not_found", async () => {
      const res = await post(chatHandler, { nickname: "unknown_user", message: "안녕" });
      expect(res.status).toBe(404);
      expect(res.json.ok).toBe(false);
    });

    it("returns_200_with_fallback_reply_when_backend_fails", async () => {
      process.env.OLLAMA_URL = "http://127.0.0.1:1"; // server down
      const res = await post(chatHandler, { nickname: "demo", message: "안녕" });
      expect(res.status).toBe(200);
      expect(res.json.ok).toBe(true);
      expect(typeof res.json.reply).toBe("string");
      expect(res.json.points).toBe(0);
    });
  });
});
