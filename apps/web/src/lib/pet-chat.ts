import { execFile } from "child_process";
import { prisma } from "@/lib/db";
import { PET_SYSTEM_PROMPT } from "./pet-prompt";
import { callPetStructured } from "./pet-structured";
import { callGoalPet, GoalPetAction, Intent } from "./pet-goal-chat";

export const FALLBACK_REPLY = "오늘도 힘내보자! 함께라면 해낼 수 있어 💪";

export interface PetChatResponse {
  reply: string;
  source: "ollama" | "openclaw" | "fallback" | "ollama-structured";
  replyParts?: string[];
  intent?: Intent | string;
  action?: GoalPetAction | null;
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

export interface ParsedToolCall {
  tool: "create_quest" | "complete_quest";
  title?: string;
}

function extractJsonObjects(text: string): Record<string, unknown>[] {
  const results: Record<string, unknown>[] = [];
  let depth = 0;
  let start = -1;
  let inString = false;
  let escape = false;

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (escape) {
      escape = false;
      continue;
    }
    if (char === "\\") {
      escape = true;
      continue;
    }
    if (char === '"') {
      inString = !inString;
      continue;
    }
    if (!inString) {
      if (char === "{") {
        if (depth === 0) start = i;
        depth++;
      } else if (char === "}") {
        if (depth > 0) {
          depth--;
          if (depth === 0 && start !== -1) {
            const candidate = text.slice(start, i + 1);
            try {
              const parsed = JSON.parse(candidate);
              if (parsed && typeof parsed === "object") {
                results.push(parsed);
              }
            } catch {
              // Not strict JSON
            }
          }
        }
      }
    }
  }
  return results;
}

export function parseToolText(content: string): ParsedToolCall | null {
  if (!content || typeof content !== "string") return null;

  const normalized = content.replace(/<\|"\|>/g, '"');

  // 1. JSON object parsing
  const jsonMatches = extractJsonObjects(normalized);
  for (const obj of jsonMatches) {
    const name =
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (obj as any)?.name ||
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (obj as any)?.tool ||
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (obj as any)?.function?.name ||
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (obj as any)?.action;
    if (name === "complete_quest" || String(name).endsWith("__complete_quest")) {
      return { tool: "complete_quest" };
    }
    if (name === "create_quest" || String(name).endsWith("__create_quest")) {
      const rawTitle =
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (obj as any)?.parameters?.title ||
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (obj as any)?.arguments?.title ||
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (obj as any)?.params?.title ||
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (obj as any)?.function?.arguments?.title ||
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (obj as any)?.title;
      const title = typeof rawTitle === "string" ? rawTitle.trim() : undefined;
      return { tool: "create_quest", ...(title ? { title } : {}) };
    }
  }

  // 2. Function syntax parsing:
  // e.g. create_quest(...), complete_quest{...}, respec-pet__create_quest:{...}
  const funcRegex =
    /(?:[a-zA-Z0-9_.-]+(?:__|:))?(create_quest|complete_quest)\s*:?\s*(\([^\)]*\)|\{[^\}]*\})/i;
  const match = normalized.match(funcRegex);

  if (match) {
    const toolName = match[1].toLowerCase() as "create_quest" | "complete_quest";
    const wrapper = match[2].trim();
    const rawArgs = wrapper.slice(1, -1).trim();

    if (toolName === "complete_quest") {
      return { tool: "complete_quest" };
    }

    // create_quest: extract title
    const titleMatch = rawArgs.match(
      /title\s*[:=]\s*(?:"([^"]+)"|'([^']+)'|([^,}\)]+))/i
    );
    if (titleMatch) {
      const extracted = (titleMatch[1] || titleMatch[2] || titleMatch[3] || "").trim();
      const clean = cleanToken(extracted);
      if (clean) {
        return { tool: "create_quest", title: clean };
      }
    }

    // Check positional arguments
    const parts = splitCsv(rawArgs);
    if (parts.length >= 2) {
      const title = parts.slice(1).join(",").replace(/^title\s*[:=]\s*/i, "").trim();
      const clean = cleanToken(title);
      if (clean) {
        return { tool: "create_quest", title: clean };
      }
    } else if (parts.length === 1) {
      const single = parts[0].replace(/^title\s*[:=]\s*/i, "").trim();
      if (!single.toLowerCase().startsWith("nickname")) {
        const clean = cleanToken(single);
        if (clean) {
          return { tool: "create_quest", title: clean };
        }
      }
    }

    return { tool: "create_quest" };
  }

  return null;
}

export function stripToolText(content: string): string {
  let text = content.replace(/<\|"\|>/g, '"');

  // 1. Strip tool call blocks wrapped in tags like <|tool_call|>...<|/tool_call|>
  text = text.replace(/<\|tool_call\|>[\s\S]*?<\|\/tool_call\|>/gi, "");
  text = text.replace(/<tool_call>[\s\S]*?<\/tool_call>/gi, "");
  text = text.replace(/<\/?(?:tool_call|function_call)>/gi, "");

  // 2. Strip JSON objects matching create_quest or complete_quest
  let depth = 0;
  let start = -1;
  let inString = false;
  let escape = false;
  const jsonRanges: Array<[number, number]> = [];

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (escape) {
      escape = false;
      continue;
    }
    if (char === "\\") {
      escape = true;
      continue;
    }
    if (char === '"') {
      inString = !inString;
      continue;
    }
    if (!inString) {
      if (char === "{") {
        if (depth === 0) start = i;
        depth++;
      } else if (char === "}") {
        if (depth > 0) {
          depth--;
          if (depth === 0 && start !== -1) {
            const candidate = text.slice(start, i + 1);
            if (candidate.includes("create_quest") || candidate.includes("complete_quest")) {
              jsonRanges.push([start, i + 1]);
            }
          }
        }
      }
    }
  }

  for (let k = jsonRanges.length - 1; k >= 0; k--) {
    const [s, e] = jsonRanges[k];
    text = text.slice(0, s) + " " + text.slice(e);
  }

  // 3. Strip function call syntax:
  text = text.replace(
    /(?:[a-zA-Z0-9_.-]+(?:__|:))?(create_quest|complete_quest)\s*:?\s*(?:\([^\)]*\)|\{[^\}]*\})/gi,
    ""
  );

  // 4. Strip any dangling special tokens like <|...|>
  text = text.replace(/<\|.*?\|>/g, "");

  return text.replace(/\s{2,}/g, " ").trim();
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

      let toolResultForModel: Record<string, unknown> = restJson;
      if (fnName === "complete_quest") {
        if (restJson.alreadyCompleted) {
          toolResultForModel = {
            ok: true,
            alreadyCompleted: true,
            reward: 0,
            total_points: restJson.points,
            summary: `이미 완료한 목표야. 방금 받은 포인트(reward)는 0, 가진 전체 포인트(total_points)는 ${restJson.points}점이야.`,
          };
        } else if (restJson.ok) {
          toolResultForModel = {
            ok: true,
            reward: restJson.reward,
            total_points: restJson.points,
            summary: `목표 완료 성공! 방금 받은 포인트(reward)는 ${restJson.reward}점, 가진 전체 포인트(total_points)는 ${restJson.points}점이야.`,
          };
        }
      } else if (fnName === "create_quest") {
        if (restJson.ok) {
          toolResultForModel = {
            ...restJson,
            summary: `새로운 목표 '${restJson.quest?.title}' 등록 완료!`,
          };
        }
      }

      const secondMessages = [
        ...initialMessages,
        assistantMessage,
        {
          role: "tool",
          content: JSON.stringify(toolResultForModel),
          ...(toolCall.id ? { tool_call_id: toolCall.id } : {}),
        },
      ];

      let finalReply: string | null = null;
      try {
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

        if (res2.ok) {
          const data2 = await res2.json();
          if (
            typeof data2?.message?.content === "string" &&
            data2.message.content.trim().length > 0
          ) {
            finalReply = data2.message.content.trim();
          }
        }
      } catch {
        // Second call failed, timed out, or aborted
      }

      if (!finalReply) {
        if (restJson?.alreadyCompleted) {
          return { reply: "이미 완료한 목표야, 중복 포인트는 안 돼 😅", source: "ollama" };
        }
        if (restJson?.ok) {
          const recoveryReply =
            fnName === "create_quest"
              ? "목표 등록했어! 💪"
              : "완료했어, +100P 받았어 🎉";
          return { reply: recoveryReply, source: "ollama" };
        }
        return { reply: FALLBACK_REPLY, source: "fallback" };
      }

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

    // 2. Text response: check for text-printed tool calls
    const content = assistantMessage.content || "";
    const parsedTool = parseToolText(content);

    if (parsedTool) {
      const toolName = parsedTool.tool;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      let restJson: any = { ok: false, error: "파싱 실패" };

      if (toolName === "create_quest") {
        if (!parsedTool.title) {
          return { reply: FALLBACK_REPLY, source: "fallback" };
        }

        const restRes = await fetch(`${options.respecApiBase}/api/quests/create`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ nickname, title: parsedTool.title }),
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

      const cleanedReply = stripToolText(content);
      const finalReply = resolveToolReply(toolName, restJson, cleanedReply);

      return { reply: finalReply, source: "ollama" };
    }

    if (/(?:create_quest|complete_quest)\s*[\(\{]/i.test(content)) {
      return { reply: FALLBACK_REPLY, source: "fallback" };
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
 * 환경변수 PET_BACKEND("ollama-structured" | "ollama" | "openclaw")에 따라 분기
 * 활성 목표가 있는 경우 goal-aware 대화로 디스패치
 * 어떤 오류든 던지지 않고 source: "fallback" 과 고정 응원 문구를 반환
 */
export async function callPet(
  nickname: string,
  message: string,
  goalId?: number
): Promise<PetChatResponse> {
  const backend = process.env.PET_BACKEND || "ollama-structured";
  const timeoutMs = getTimeoutMs();

  const trimmedNickname = typeof nickname === "string" ? nickname.trim() : "";

  // 활성 목표가 있는 경우 goal-aware 대화로 디스패치
  if (trimmedNickname) {
    const user = await prisma.user.findUnique({
      where: { nickname: trimmedNickname },
      select: {
        id: true,
        activeGoalId: true,
        goals: {
          orderBy: { createdAt: "desc" },
          take: 1,
          select: { id: true },
        },
      },
    });
    const effectiveGoalId = goalId ?? user?.activeGoalId ?? user?.goals[0]?.id ?? undefined;
    if (effectiveGoalId && user) {
      const goal = await prisma.goal.findFirst({
        where: { id: effectiveGoalId, userId: user.id },
      });
      if (goal) {
        return callGoalPet(nickname, message, effectiveGoalId);
      }
    }
  }

  if (backend === "ollama-structured") {
    return callPetStructured(nickname, message);
  }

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
