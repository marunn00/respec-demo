import { prisma } from "@/lib/db";
import { createQuest, completeQuest } from "@/lib/quests";
import { PET_STRUCTURED_SYSTEM_PROMPT } from "./pet-prompt";

export const FALLBACK_REPLY = "오늘도 힘내보자! 함께라면 해낼 수 있어 💪";

export interface PetStructuredResponse {
  reply: string;
  source: "ollama-structured" | "fallback";
}

export function getTimeoutMs(): number {
  const raw = process.env.PET_TIMEOUT_MS;
  const parsed = parseInt(raw || "", 10);
  if (isNaN(parsed) || parsed <= 0) {
    return 8000;
  }
  return parsed;
}

/**
 * 모델이 점수나 성공 여부, 도구 이름을 말하지 못하게 정제
 */
export function sanitizeReply(reply: string): string {
  if (!reply || typeof reply !== "string") return "";

  let text = reply;

  // 1. 도구 이름 (create_quest, complete_quest) 및 인접한 호출 표현 제거
  text = text.replace(
    /(?:[a-zA-Z0-9_.-]+(?:__|:))?(?:create_quest|complete_quest)(?:\s*\([^)]*\))?(?:\s*(?:을|를)?\s*(?:호출할게|호출해볼게|실행할게|불러올게|실행\s*완료|호출\s*완료|실행|완료)[!.~]?)?/gi,
    ""
  );

  // 2. 점수 및 포인트 패턴 제거 (100점, +100P, 50P, 200점 등)
  text = text.replace(/[+-]?\d+\s*(?:점|[pP]\b)/g, "");

  // 3. 내부 할 일 번호 및 ID 패턴 제거 ([id=...], id=숫자, taskId, [숫자], #숫자)
  text = text.replace(/\[id=[^\]]*\]/gi, "");
  text = text.replace(/\bid\s*=\s*\d+/gi, "");
  text = text.replace(/\btaskId\b/gi, "");
  text = text.replace(/\[\d+\]/g, "");
  text = text.replace(/#\d+\b/g, "");

  // 4. 중복 공백 및 문장부호 앞 공백 정리
  text = text.replace(/\s+/g, " ").replace(/\s+([.,!?~])/g, "$1").trim();

  return text;
}

export async function callPetStructured(
  nickname: string,
  message: string
): Promise<PetStructuredResponse> {
  const timeoutMs = getTimeoutMs();
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  const trimmedNickname = typeof nickname === "string" ? nickname.trim() : "";
  const ollamaUrl = process.env.OLLAMA_URL || "http://localhost:11434";
  const ollamaModel = process.env.OLLAMA_MODEL || "gemma4:e4b";

  let executedFact: string | null = null;

  try {
    // 1. 현재 사용자의 진행 중 목표 목록 조회
    const user = trimmedNickname
      ? await prisma.user.findUnique({
          where: { nickname: trimmedNickname },
          include: {
            quests: {
              where: { isCompleted: false },
              orderBy: { createdAt: "desc" },
            },
          },
        })
      : null;

    const activeQuests = user?.quests || [];
    const activeGoalsText =
      activeQuests.length > 0
        ? activeQuests.map((q) => `- ${q.title}`).join("\n")
        : "없음";

    const systemPrompt = PET_STRUCTURED_SYSTEM_PROMPT.replace(
      "{{ACTIVE_GOALS}}",
      activeGoalsText
    );

    // 2. Ollama 1회 호출 (format JSON 스키마 적용, 도구 미사용)
    const formatSchema = {
      type: "object",
      properties: {
        intent: {
          type: "string",
          enum: ["create_goal", "complete_goal", "chat"],
        },
        title: { type: "string" },
        reply: { type: "string" },
      },
      required: ["intent", "title", "reply"],
    };

    const res = await fetch(`${ollamaUrl}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: ollamaModel,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: `[nickname=${nickname}] ${message}` },
        ],
        stream: false,
        think: false,
        options: {
          temperature: 0.2,
          num_predict: 200,
        },
        format: formatSchema,
      }),
      signal: controller.signal,
    });

    if (!res.ok) {
      return { reply: FALLBACK_REPLY, source: "fallback" };
    }

    const data = await res.json().catch(() => null);
    const assistantContent = data?.message?.content;
    if (typeof assistantContent !== "string" || !assistantContent.trim()) {
      return { reply: FALLBACK_REPLY, source: "fallback" };
    }

    // 3. JSON 스키마 검증
    let parsed: { intent?: unknown; title?: unknown; reply?: unknown };
    try {
      parsed = JSON.parse(assistantContent);
    } catch {
      return { reply: FALLBACK_REPLY, source: "fallback" };
    }

    if (!parsed || typeof parsed !== "object") {
      return { reply: FALLBACK_REPLY, source: "fallback" };
    }

    const { intent, title, reply } = parsed;

    if (
      intent !== "create_goal" &&
      intent !== "complete_goal" &&
      intent !== "chat"
    ) {
      return { reply: FALLBACK_REPLY, source: "fallback" };
    }

    if (
      typeof title !== "string" ||
      typeof reply !== "string" ||
      !reply.trim()
    ) {
      return { reply: FALLBACK_REPLY, source: "fallback" };
    }

    // 4. 의도(intent)에 따른 도구 실행 및 서버 사실 문구 결합
    if (intent === "create_goal") {
      const questTitle = title.trim() || message.trim();
      const questResult = await createQuest(nickname, questTitle);

      if (!questResult.ok) {
        return {
          reply: "잠깐 연결이 안 되네 😢",
          source: "ollama-structured",
        };
      }

      executedFact = `→ 목표 등록: ${questResult.quest.title}`;
      const cleanedReply = sanitizeReply(reply);
      const finalReply = cleanedReply
        ? `${cleanedReply} ${executedFact}`
        : executedFact;

      return { reply: finalReply, source: "ollama-structured" };
    }

    if (intent === "complete_goal") {
      const questResult = await completeQuest(nickname);

      if (questResult.ok && questResult.alreadyCompleted) {
        return {
          reply: "이미 완료한 목표야, 중복 포인트는 안 돼 😅",
          source: "ollama-structured",
        };
      }

      if (!questResult.ok) {
        if (
          questResult.status === 404 ||
          questResult.error?.includes("목표") ||
          questResult.error?.includes("찾을 수 없")
        ) {
          return {
            reply: "목표가 아직 없어, 먼저 목표를 말해줘 🙂",
            source: "ollama-structured",
          };
        }
        return {
          reply: "잠깐 연결이 안 되네 😢",
          source: "ollama-structured",
        };
      }

      executedFact = `→ +${questResult.reward}P (총 ${questResult.points}P)`;
      const cleanedReply = sanitizeReply(reply);
      const finalReply = cleanedReply
        ? `${cleanedReply} ${executedFact}`
        : executedFact;

      return { reply: finalReply, source: "ollama-structured" };
    }

    // intent === "chat"
    const cleanedReply = sanitizeReply(reply);
    if (!cleanedReply) {
      return { reply: FALLBACK_REPLY, source: "fallback" };
    }

    return { reply: cleanedReply, source: "ollama-structured" };
  } catch {
    if (executedFact) {
      return { reply: executedFact, source: "ollama-structured" };
    }
    return { reply: FALLBACK_REPLY, source: "fallback" };
  } finally {
    clearTimeout(timeoutId);
  }
}
