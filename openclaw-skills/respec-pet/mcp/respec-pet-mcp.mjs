#!/usr/bin/env node
/**
 * 공부펫(respec-pet) MCP stdio 서버
 *
 * 노출 도구 2개는 tools.json 과 같은 이름/입력 스키마를 쓴다.
 * 대상 API: RESPEC_API_BASE (기본 http://localhost:3000)
 *   POST /api/quests/create   { nickname, title }
 *   POST /api/quests/complete { nickname, questId? }
 *
 * API가 { ok:false, error } 를 돌려주거나 연결/타임아웃이 실패하면
 * 성공으로 감싸지 않고 MCP 도구 오류(isError)로 돌려준다.
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import * as z from "zod/v4";

const API_BASE = (process.env.RESPEC_API_BASE ?? "http://localhost:3000").replace(/\/+$/, "");
const TIMEOUT_MS = 5000;

async function postJson(path, body) {
  let response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (error) {
    const reason =
      error?.name === "TimeoutError" || error?.name === "AbortError"
        ? `${TIMEOUT_MS}ms 타임아웃`
        : error?.cause?.code ?? error?.message ?? String(error);
    throw new Error(`공부펫 API 연결 실패 (${API_BASE}${path}): ${reason}`);
  }

  const text = await response.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error(`공부펫 API 응답이 JSON이 아님 (HTTP ${response.status}): ${text.slice(0, 200)}`);
  }

  if (!response.ok || data?.ok !== true) {
    throw new Error(
      `공부펫 API 오류 (HTTP ${response.status}): ${data?.error ?? "ok:true 가 아닌 응답"}`,
    );
  }

  return data;
}

function textResult(data) {
  return { content: [{ type: "text", text: JSON.stringify(data) }] };
}

const server = new McpServer({ name: "respec-pet", version: "1.0.0" });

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
  async ({ nickname, title }) =>
    textResult(await postJson("/api/quests/create", { nickname, title })),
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
    const body = { nickname };
    if (questId !== undefined) body.questId = questId;
    return textResult(await postJson("/api/quests/complete", body));
  },
);

await server.connect(new StdioServerTransport());
console.error(`respec-pet MCP ready: ${API_BASE}`);
