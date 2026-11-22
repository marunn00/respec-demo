import { execFile } from "child_process";
import { PET_SYSTEM_PROMPT } from "./pet-prompt";

export const FALLBACK_REPLY = "오늘도 힘내보자! 함께라면 해낼 수 있어 💪";

export interface PetChatResponse {
  reply: string;
  source: "ollama" | "openclaw" | "fallback";
}

export function getTimeoutMs(): number {
  const raw = process.env.PET_TIMEOUT_MS;
  const parsed = parseInt(raw || "", 10);
  if (isNaN(parsed) || parsed <= 0) {
    return 8000;
  }
  return parsed;
}

function splitCsv(str: string): string[] {
  const tokens: string[] = [];
  let current = "";
  let inDouble = false;
  let inSingle = false;

  for (let i = 0; i < str.length; i++) {
    const char = str[i];
    if (char === '"' && !inSingle) {
      inDouble = !inDouble;
    } else if (char === "'" && !inDouble) {
      inSingle = !inSingle;
    } else if (char === "," && !inDouble && !inSingle) {
      tokens.push(cleanToken(current));
      current = "";
      continue;
    } else {
      current += char;
    }
  }
  if (current.length > 0) {
    tokens.push(cleanToken(current));
  }
  return tokens;
}

function cleanToken(token: string): string {
  let t = token.trim();
  if ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'"))) {
    t = t.slice(1, -1);
  }
  return t.trim();
}

export function parseCreateQuestArgs(raw: string): { nickname?: string; title?: string } | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // 1. Named title=... argument
  const titleMatch = trimmed.match(/title\s*=\s*(?:"([^"]+)"|'([^']+)'|([^,)]+))/);
  if (titleMatch) {
    const title = (titleMatch[1] || titleMatch[2] || titleMatch[3] || "").trim();
    if (title) {
      return { title };
    }
  }

  // 2. Positional arguments
  const parts = splitCsv(trimmed);
  if (parts.length >= 2) {
    const title = parts.slice(1).join(",").replace(/^title\s*=\s*/, "").trim();
    if (title) return { nickname: parts[0], title };
  } else if (parts.length === 1) {
    const single = parts[0].replace(/^title\s*=\s*/, "").trim();
    if (single.startsWith("nickname=")) return null;
    if (single) return { title: single };
  }

  return null;
}

function resolveToolReply(
  toolName: string,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  restJson: any,
  candidateReply: string
): string {
  if (restJson?.alreadyCompleted) {
    return "이미 완료한 목표야, 중복 포인트는 안 돼 😅";
  }

  if (!restJson?.ok) {
    if (
      toolName === "complete_quest" &&
      (restJson?.error?.includes("목표") || restJson?.error?.includes("찾을 수 없"))
    ) {
      return "목표가 아직 없어, 먼저 목표를 말해줘 🙂";
    }
    return "잠깐 연결이 안 되네 😢";
  }

  if (candidateReply && candidateReply.trim().length > 0) {
    return candidateReply.trim();
  }

  return toolName === "create_quest"
    ? "목표를 등록했어! 함께 해보자 💪"
    : "목표를 완료했어! 정말 대단해 🎉";
}

async function callOpenClawBackend(
  nickname: string,
  message: string,
  options: { bin: string; timeoutMs: number }
): Promise<PetChatResponse> {
  const cleanNickname = nickname.replace(/[^a-zA-Z0-9\u3131-\u318E\uAC00-\uD7A3_-]/g, "");

  try {
    const stdout = await new Promise<string>((resolve, reject) => {
      execFile(
        options.bin,
        [
          "agent",
          "--agent",
          "respec",
          "--local",
          "--json",
          "--session-id",
          `respec-${cleanNickname}`,
          "--message",
          `[nickname=${nickname}] ${message}`,
        ],
        { timeout: options.timeoutMs, killSignal: "SIGKILL" },
        (error, stdoutOutput) => {
          if (error) {
            return reject(error);
          }
          resolve(stdoutOutput);
        }
      );
    });

    const parsed = JSON.parse(stdout);
    const reply = parsed?.payloads?.[0]?.text;
    if (typeof reply === "string" && reply.trim().length > 0) {
      return { reply: reply.trim(), source: "openclaw" };
    }
    return { reply: FALLBACK_REPLY, source: "fallback" };
  } catch (error) {
    console.warn("OpenClaw call failed:", error);
    return { reply: FALLBACK_REPLY, source: "fallback" };
  }
}

async function callOllamaBackend(
  nickname: string,
  message: string,
  options: {
    ollamaUrl: string;
    ollamaModel: string;
    timeoutMs: number;
    respecApiBase: string;
  }
): Promise<PetChatResponse> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), options.timeoutMs);

  try {
    const userContent = `[nickname=${nickname}] ${message}`;
    const initialMessages: Array<{
      role: string;
      content?: string;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      tool_calls?: any[];
      tool_call_id?: string;
    }> = [
      { role: "system", content: PET_SYSTEM_PROMPT },
      { role: "user", content: userContent },
    ];

    const res1 = await fetch(`${options.ollamaUrl}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: options.ollamaModel,
        messages: initialMessages,
        stream: false,
        think: false,
        options: {
          temperature: 0.3,
          num_predict: 200,
        },
        tools: [
          {
            type: "function",
            function: {
              name: "create_quest",
              description: "사용자의 새로운 목표/퀘스트를 등록합니다.",
              parameters: {
                type: "object",
                properties: {
                  nickname: { type: "string", description: "사용자 닉네임" },
                  title: { type: "string", description: "목표 제목" },
                },
                required: ["nickname", "title"],
              },
            },
          },
          {
            type: "function",
            function: {
              name: "complete_quest",
              description: "사용자의 목표/퀘스트를 완료 처리합니다.",
              parameters: {
                type: "object",
                properties: {
                  nickname: { type: "string", description: "사용자 닉네임" },
                },
                required: ["nickname"],
              },
            },
          },
        ],
      }),
      signal: controller.signal,
    });

    if (!res1.ok) {
      return { reply: FALLBACK_REPLY, source: "fallback" };
    }

    const data1 = await res1.json();
    const assistantMessage = data1?.message;
    if (!assistantMessage) {
      return { reply: FALLBACK_REPLY, source: "fallback" };
    }

    // 1. Native tool_calls branch
    if (Array.isArray(assistantMessage.tool_calls) && assistantMessage.tool_calls.length > 0) {
      const toolCall = assistantMessage.tool_calls[0];
      const fnName = toolCall?.function?.name;

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      let args: any = {};
      if (typeof toolCall?.function?.arguments === "string") {
        try {
          args = JSON.parse(toolCall.function.arguments);
        } catch {
          args = {};
        }
      } else if (toolCall?.function?.arguments && typeof toolCall.function.arguments === "object") {
        args = toolCall.function.arguments;
      }

      // Always overwrite nickname with the requested nickname
      const targetNickname = nickname;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      let restJson: any = { ok: false, error: "알 수 없는 도구입니다" };

      if (fnName === "create_quest") {
        const title = String(args?.title || "").trim();
        const restRes = await fetch(`${options.respecApiBase}/api/quests/create`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ nickname: targetNickname, title }),
          signal: controller.signal,
        });
        restJson = await restRes.json().catch(() => ({ ok: false, error: "응답 파싱 실패" }));
      } else if (fnName === "complete_quest") {
        const restRes = await fetch(`${options.respecApiBase}/api/quests/complete`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ nickname: targetNickname }),
          signal: controller.signal,
        });
        restJson = await restRes.json().catch(() => ({ ok: false, error: "응답 파싱 실패" }));
      }

      const secondMessages = [
        ...initialMessages,
        assistantMessage,
        {
          role: "tool",
          content: JSON.stringify(restJson),
          ...(toolCall.id ? { tool_call_id: toolCall.id } : {}),
        },
      ];

      const res2 = await fetch(`${options.ollamaUrl}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: options.ollamaModel,
          messages: secondMessages,
          stream: false,
          think: false,
          options: {
            temperature: 0.3,
            num_predict: 200,
          },
        }),
        signal: controller.signal,
      });

      if (!res2.ok) {
        return { reply: FALLBACK_REPLY, source: "fallback" };
      }

      const data2 = await res2.json();
      let finalReply = data2?.message?.content;
      if (typeof finalReply === "string" && finalReply.trim().length > 0) {
        finalReply = finalReply.trim();

        // Check if model falsely claimed success when tool failed or was already completed
        if (restJson?.alreadyCompleted) {
          if (!finalReply.includes("이미 완료") && !finalReply.includes("중복")) {
            finalReply = "이미 완료한 목표야, 중복 포인트는 안 돼 😅";
          }
        } else if (!restJson?.ok) {
          const claimsSuccess =
            /완료|축하|성공|지급|받았|해냈|등록했|100P/i.test(finalReply) &&
            !/못했|실패|안 되|없어|사과/i.test(finalReply);
          if (claimsSuccess) {
            if (
              fnName === "complete_quest" &&
              (restJson?.error?.includes("목표") || restJson?.error?.includes("찾을 수 없"))
            ) {
              finalReply = "목표가 아직 없어, 먼저 목표를 말해줘 🙂";
            } else {
              finalReply = "잠깐 연결이 안 되네 😢";
            }
          }
        }

        return { reply: finalReply, source: "ollama" };
      }
      return { reply: FALLBACK_REPLY, source: "fallback" };
    }

    // 2. Text response: check for text-printed tool calls
    const content = assistantMessage.content || "";
    const textToolMatch = content.match(
      /(?:[a-zA-Z0-9_-]+__)?(create_quest|complete_quest)\s*\(([^)]*)\)/
    );

    if (textToolMatch) {
      const toolName = textToolMatch[1];
      const rawArgs = textToolMatch[2];
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      let restJson: any = { ok: false, error: "파싱 실패" };

      if (toolName === "create_quest") {
        const parsed = parseCreateQuestArgs(rawArgs);
        if (!parsed || !parsed.title) {
          return { reply: FALLBACK_REPLY, source: "fallback" };
        }

        const restRes = await fetch(`${options.respecApiBase}/api/quests/create`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ nickname, title: parsed.title }),
          signal: controller.signal,
        });
        restJson = await restRes.json().catch(() => ({ ok: false, error: "응답 파싱 실패" }));
      } else if (toolName === "complete_quest") {
        const restRes = await fetch(`${options.respecApiBase}/api/quests/complete`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ nickname }),
          signal: controller.signal,
        });
        restJson = await restRes.json().catch(() => ({ ok: false, error: "응답 파싱 실패" }));
      }

      let cleanedReply = content.replace(textToolMatch[0], "").trim();
      cleanedReply = cleanedReply.replace(/\s{2,}/g, " ").trim();

      const finalReply = resolveToolReply(toolName, restJson, cleanedReply);

      return { reply: finalReply, source: "ollama" };
    }

    // 3. Normal text reply
    if (typeof content === "string" && content.trim().length > 0) {
      return { reply: content.trim(), source: "ollama" };
    }

    return { reply: FALLBACK_REPLY, source: "fallback" };
  } catch (error) {
    console.warn("Ollama call failed:", error);
    return { reply: FALLBACK_REPLY, source: "fallback" };
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * 데스크톱 펫 채팅 호출
 * 환경변수 PET_BACKEND("ollama" | "openclaw")에 따라 분기
 * 어떤 오류든 던지지 않고 source: "fallback" 과 고정 응원 문구를 반환
 */
export async function callPet(nickname: string, message: string): Promise<PetChatResponse> {
  const backend = process.env.PET_BACKEND || "ollama";
  const timeoutMs = getTimeoutMs();

  if (backend === "openclaw") {
    const bin = process.env.OPENCLAW_BIN || "openclaw";
    return callOpenClawBackend(nickname, message, { bin, timeoutMs });
  }

  const ollamaUrl = process.env.OLLAMA_URL || "http://localhost:11434";
  const ollamaModel = process.env.OLLAMA_MODEL || "gemma4:e4b";
  const respecApiBase = process.env.RESPEC_API_BASE || "http://localhost:3000";

  return callOllamaBackend(nickname, message, {
    ollamaUrl,
    ollamaModel,
    timeoutMs,
    respecApiBase,
  });
}
