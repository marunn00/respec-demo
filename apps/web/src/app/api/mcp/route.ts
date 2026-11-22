import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import * as z from "zod";
import { createQuest, completeQuest } from "@/lib/quests";

function createMcpServer(): McpServer {
  const server = new McpServer({
    name: "respec-pet",
    version: "1.0.0",
  });

  server.registerTool(
    "create_quest",
    {
      title: "공부 목표 등록",
      description: "새 공부 목표를 등록한다. 사용자가 새로운 목표를 말할 때만 호출한다.",
      inputSchema: z
        .object({
          nickname: z.string().min(1).describe("사용자 닉네임"),
          title: z.string().min(1).describe('등록할 공부 목표 한 줄. 예: "영어 단어 30개 외우기"'),
        })
        .strict(),
    },
    async ({ nickname, title }) => {
      const result = await createQuest(nickname, title);
      if (!result.ok) {
        return {
          isError: true,
          content: [{ type: "text", text: result.error }],
        };
      }
      return {
        content: [{ type: "text", text: JSON.stringify(result) }],
      };
    }
  );

  server.registerTool(
    "complete_quest",
    {
      title: "공부 목표 완료",
      description:
        "진행 중인 목표를 완료 처리하고 포인트를 지급한다. 사용자가 목표를 끝냈다고 말할 때만 호출한다.",
      inputSchema: z
        .object({
          nickname: z.string().min(1).describe("사용자 닉네임"),
          questId: z
            .number()
            .int()
            .optional()
            .describe("완료할 목표 id. 생략하면 가장 최근 미완료 목표를 완료 처리한다."),
        })
        .strict(),
    },
    async ({ nickname, questId }) => {
      const result = await completeQuest(nickname, questId);
      if (!result.ok) {
        return {
          isError: true,
          content: [{ type: "text", text: result.error }],
        };
      }
      return {
        content: [{ type: "text", text: JSON.stringify(result) }],
      };
    }
  );

  return server;
}

export async function POST(request: Request): Promise<Response> {
  try {
    const server = createMcpServer();
    const transport = new WebStandardStreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    await server.connect(transport);

    // Normalize Accept header to allow standard JSON POST clients and curl
    const headers = new Headers(request.headers);
    const accept = headers.get("accept");
    if (!accept?.includes("application/json") || !accept.includes("text/event-stream")) {
      headers.set("accept", "application/json, text/event-stream");
    }

    const cleanReq = new Request(request.url, {
      method: request.method,
      headers,
      body: request.body,
      // @ts-expect-error duplex is required in Node for Request with stream body
      duplex: "half",
    });
    return await transport.handleRequest(cleanReq);
  } catch (error) {
    console.error("Error in /api/mcp POST handler:", error);
    return new Response(
      JSON.stringify({
        jsonrpc: "2.0",
        error: {
          code: -32603,
          message: "Internal server error",
        },
        id: null,
      }),
      {
        status: 500,
        headers: { "Content-Type": "application/json" },
      }
    );
  }
}

function methodNotAllowed(): Response {
  return new Response(
    JSON.stringify({
      jsonrpc: "2.0",
      error: {
        code: -32000,
        message: "Method not allowed.",
      },
      id: null,
    }),
    {
      status: 405,
      headers: { "Content-Type": "application/json" },
    }
  );
}

export async function GET(request: Request): Promise<Response> {
  void request;
  return methodNotAllowed();
}

export async function PUT(request: Request): Promise<Response> {
  void request;
  return methodNotAllowed();
}

export async function DELETE(request: Request): Promise<Response> {
  void request;
  return methodNotAllowed();
}

export async function PATCH(request: Request): Promise<Response> {
  void request;
  return methodNotAllowed();
}
