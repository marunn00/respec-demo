import crypto from "crypto";
import fs from "fs";
import path from "path";
export {
  encodeChatPhotoContent,
  extractChatPhotoContent,
} from "./chatPhotoFormat";
import { parseAndValidateProofFile } from "./uploads";

export function getChatUploadsDir(): string {
  const cwd = process.cwd();
  const webRoot = fs.existsSync(path.join(cwd, "apps/web/package.json"))
    ? path.join(cwd, "apps/web")
    : cwd;
  return path.join(webRoot, "public", "uploads", "chat");
}

export async function parseAndStoreChatPhoto(file: File): Promise<{
  imagePath: string;
  buffer: Buffer;
}> {
  const validated = await parseAndValidateProofFile(file);
  const dir = getChatUploadsDir();
  await fs.promises.mkdir(dir, { recursive: true });
  const filename = `${Date.now()}-${crypto.randomUUID()}.${validated.ext}`;
  await fs.promises.writeFile(path.join(dir, filename), validated.buffer);
  return {
    imagePath: `/uploads/chat/${filename}`,
    buffer: validated.buffer,
  };
}

export async function describeChatPhotoWithVision(
  buffer: Buffer,
  category: string
): Promise<string | null> {
  const ollamaUrl = (process.env.OLLAMA_URL ?? "http://localhost:11434").replace(
    /\/+$/,
    ""
  );
  const visionModel = process.env.OLLAMA_VISION_MODEL ?? "gemma4:e4b";
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 18_000);

  const prompt =
    category === "companion"
      ? "이 반려동물(강아지/고양이) 사진에서 보이는 장면(산책, 식사, 놀이, 휴식, 배변 상태 등)을 진단 없이 사실만 1~2문장 한국어로 짧게 설명해 줘."
      : "이 사진에서 보이는 활동이나 공부·시간표·인증 내용을 1~2문장 한국어로 짧게 설명해 줘.";

  try {
    const res = await fetch(`${ollamaUrl}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: visionModel,
        stream: false,
        think: false,
        messages: [
          {
            role: "user",
            content: prompt,
            images: [buffer.toString("base64")],
          },
        ],
        options: { temperature: 0.1 },
      }),
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const payload = (await res.json()) as { message?: { content?: unknown } };
    const text =
      typeof payload.message?.content === "string"
        ? payload.message.content.replace(/\s+/g, " ").trim().slice(0, 220)
        : "";
    return text.length > 0 ? text : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
