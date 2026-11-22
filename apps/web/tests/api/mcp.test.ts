import { describe, it, expect, beforeEach } from "vitest";
import { resetDb, post, prisma } from "../helpers/db";
import { POST, GET } from "@/app/api/mcp/route";

describe("/api/mcp endpoint", () => {
  beforeEach(async () => {
    await resetDb();
  });

  it("handles initialize request", async () => {
    const res = await post(POST, {
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: {
        protocolVersion: "2024-11-05",
        capabilities: {},
        clientInfo: { name: "test-client", version: "1.0.0" },
      },
    });

    expect(res.status).toBe(200);
    expect(res.json).toMatchObject({
      jsonrpc: "2.0",
      id: 1,
      result: {
        serverInfo: {
          name: "respec-pet",
        },
      },
    });
  });

  it("lists two tools with matching schemas", async () => {
    const res = await post(POST, {
      jsonrpc: "2.0",
      id: 2,
      method: "tools/list",
      params: {},
    });

    expect(res.status).toBe(200);
    expect(res.json.result).toBeDefined();
    const tools = res.json.result.tools;
    expect(tools).toHaveLength(2);

    const createQuestTool = tools.find((t: { name: string }) => t.name === "create_quest");
    const completeQuestTool = tools.find((t: { name: string }) => t.name === "complete_quest");

    expect(createQuestTool).toBeDefined();
    expect(createQuestTool.inputSchema.properties.nickname).toBeDefined();
    expect(createQuestTool.inputSchema.properties.title).toBeDefined();
    expect(createQuestTool.inputSchema.required).toContain("nickname");
    expect(createQuestTool.inputSchema.required).toContain("title");

    expect(completeQuestTool).toBeDefined();
    expect(completeQuestTool.inputSchema.properties.nickname).toBeDefined();
    expect(completeQuestTool.inputSchema.properties.questId).toBeDefined();
    expect(completeQuestTool.inputSchema.required).toContain("nickname");
    expect(completeQuestTool.inputSchema.required).not.toContain("questId");
  });

  it("creates a quest via tools/call create_quest", async () => {
    const res = await post(POST, {
      jsonrpc: "2.0",
      id: 3,
      method: "tools/call",
      params: {
        name: "create_quest",
        arguments: {
          nickname: "demo",
          title: "영어 단어 30개 외우기",
        },
      },
    });

    expect(res.status).toBe(200);
    expect(res.json.result).toBeDefined();
    expect(res.json.result.isError).toBeFalsy();

    const textContent = res.json.result.content[0].text;
    const parsed = JSON.parse(textContent);
    expect(parsed.ok).toBe(true);
    expect(parsed.quest.title).toBe("영어 단어 30개 외우기");

    const user = await prisma.user.findUnique({ where: { nickname: "demo" } });
    const questInDb = await prisma.quest.findFirst({
      where: { userId: user!.id, title: "영어 단어 30개 외우기" },
    });
    expect(questInDb).not.toBeNull();
    expect(questInDb!.isCompleted).toBe(false);
  });

  it("completes quest and rewards +100 points, repeats with alreadyCompleted", async () => {
    // First create a quest
    await post(POST, {
      jsonrpc: "2.0",
      id: 4,
      method: "tools/call",
      params: {
        name: "create_quest",
        arguments: {
          nickname: "demo",
          title: "수학 문제 10개 풀기",
        },
      },
    });

    // Call complete_quest
    const res1 = await post(POST, {
      jsonrpc: "2.0",
      id: 5,
      method: "tools/call",
      params: {
        name: "complete_quest",
        arguments: {
          nickname: "demo",
        },
      },
    });

    expect(res1.status).toBe(200);
    expect(res1.json.result.isError).toBeFalsy();
    const data1 = JSON.parse(res1.json.result.content[0].text);
    expect(data1).toMatchObject({
      ok: true,
      alreadyCompleted: false,
      reward: 100,
      points: 100,
    });

    const userAfterFirst = await prisma.user.findUnique({ where: { nickname: "demo" } });
    expect(userAfterFirst!.points).toBe(100);

    // Call complete_quest again (duplicate completion)
    const res2 = await post(POST, {
      jsonrpc: "2.0",
      id: 6,
      method: "tools/call",
      params: {
        name: "complete_quest",
        arguments: {
          nickname: "demo",
        },
      },
    });

    expect(res2.status).toBe(200);
    expect(res2.json.result.isError).toBeFalsy();
    const data2 = JSON.parse(res2.json.result.content[0].text);
    expect(data2).toMatchObject({
      ok: true,
      alreadyCompleted: true,
      reward: 0,
      points: 100,
    });
  });

  it("returns isError for non-existent nickname on create_quest", async () => {
    const res = await post(POST, {
      jsonrpc: "2.0",
      id: 7,
      method: "tools/call",
      params: {
        name: "create_quest",
        arguments: {
          nickname: "ghost_user",
          title: "공부하기",
        },
      },
    });

    expect(res.status).toBe(200);
    expect(res.json.result.isError).toBe(true);
    expect(res.json.result.content[0].text).toContain("사용자");
  });

  it("returns isError for empty title on create_quest", async () => {
    const res = await post(POST, {
      jsonrpc: "2.0",
      id: 8,
      method: "tools/call",
      params: {
        name: "create_quest",
        arguments: {
          nickname: "demo",
          title: "",
        },
      },
    });

    expect(res.status).toBe(200);
    expect(res.json.result.isError).toBe(true);
  });

  it("returns isError for non-existent nickname on complete_quest", async () => {
    const res = await post(POST, {
      jsonrpc: "2.0",
      id: 9,
      method: "tools/call",
      params: {
        name: "complete_quest",
        arguments: {
          nickname: "ghost_user",
        },
      },
    });

    expect(res.status).toBe(200);
    expect(res.json.result.isError).toBe(true);
    expect(res.json.result.content[0].text).toContain("사용자");
  });

  it("returns isError or JSON-RPC error for unknown tool", async () => {
    const res = await post(POST, {
      jsonrpc: "2.0",
      id: 10,
      method: "tools/call",
      params: {
        name: "unknown_tool",
        arguments: {},
      },
    });

    expect(res.status).toBe(200);
    const hasToolError = res.json.result?.isError === true;
    const hasRpcError = res.json.error !== undefined;
    expect(hasToolError || hasRpcError).toBe(true);
  });

  it("returns JSON-RPC error response for GET request", async () => {
    const req = new Request("http://localhost:3000/api/mcp", {
      method: "GET",
    });
    const res = await GET(req);

    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(res.status).toBeLessThan(500);

    const json = await res.json();
    expect(json.jsonrpc).toBe("2.0");
    expect(json.error).toBeDefined();
    expect(json.error.message).toBeDefined();
  });
});
