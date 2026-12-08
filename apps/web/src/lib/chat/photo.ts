import { prisma } from "../db";
import { ingestMail } from "../ingest/drafts";
import { splitReplyParts } from "../llm/templates";
import { checkRisk, fixedSafetyMessage } from "../safety";
import { parseAndValidateProofFile } from "../uploads";
import { ApiError } from "../users";
import { persistDialogue } from "./messages";
import { buildDeadlineSuggestions } from "./deadlineSuggestions";

const VISION_TIMEOUT_MS = 18_000;
const VISION_PROMPT =
  "이 사진에 과제 공지, 마감일, 시간표, 공부 인증 글자가 있으면 보이는 글자만 한 줄씩 옮겨 적어 줘. 날짜와 과목은 그대로 두고 추측하지 마. 읽을 글자가 없으면 빈 답만 해.";

export const PHOTO_FALLBACK_REPLY = "사진은 잘 받았어! 마감 날짜나 과목 한 줄만 적어 주면 바로 마감 후보로 챙겨 둘게";

async function readImageText(buffer: Buffer): Promise<string | null> {
  const url = process.env.OLLAMA_URL;
  if (!url) return null;
  const model = process.env.MEAL_VISION_MODEL ?? process.env.OLLAMA_MODEL ?? "gemma4:e4b";
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), VISION_TIMEOUT_MS);
  try {
    const res = await fetch(`${url.replace(/\/+$/, "")}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        stream: false,
        think: false,
        messages: [{ role: "user", content: VISION_PROMPT, images: [buffer.toString("base64")] }],
        options: { temperature: 0.1 },
      }),
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const payload = (await res.json()) as { message?: { content?: unknown } };
    const content = payload.message?.content;
    return typeof content === "string" && content.trim() ? content.trim().slice(0, 2000) : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function handleChatPhoto(input: { userId: number; petId: number; file: File; caption?: string }) {
  const pet = await prisma.pet.findFirst({ where: { id: input.petId, userId: input.userId } });
  if (!pet) throw new ApiError(404, "pet_not_found");
  if (pet.category === "meal") throw new ApiError(400, "use_meal_photo");
  const image = await parseAndValidateProofFile(input.file);
  const caption = (input.caption ?? "").trim().slice(0, 300);

  const risk = checkRisk(caption);
  if (caption && risk.risk) {
    const text = fixedSafetyMessage(risk.kind);
    return { ok: true as const, safetyBlocked: true, reply: text, replyParts: splitReplyParts(text), draftsCreated: 0, visionUsed: false, suggestions: [] };
  }

  const visionText = await readImageText(image.buffer);
  const source = [caption, visionText].filter(Boolean).join("\n");
  const drafts = source ? await ingestMail(input.userId, input.petId, source) : [];
  const reply =
    drafts.length > 0
      ? `사진에서 마감 후보 ${drafts.length}개 챙겨 뒀어! /connect 에서 확인하고 담아 줘`
      : visionText
        ? "사진은 봤는데 마감 날짜는 못 찾았어. 날짜랑 과목 한 줄만 적어 줘"
        : PHOTO_FALLBACK_REPLY;
  const sent = await persistDialogue(input.userId, input.petId, caption || "사진 보냈어", reply, null, null, { intent: "chat_photo" });
  const suggestions = await buildDeadlineSuggestions({ userId: input.userId, petId: input.petId, category: pet.category, lastUserMessage: caption });
  return {
    ok: true as const,
    reply,
    replyParts: splitReplyParts(reply),
    draftsCreated: drafts.length,
    visionUsed: Boolean(visionText),
    ...sent,
    suggestions,
  };
}
