import { decodeText } from "../ingest/upload";
import { detectImageExtension } from "../uploads";
import { ApiError } from "../users";
import { parseTimetableIcs, parseTimetableText, type TimetableParse } from "./parse";

export type TimetableSource = "ics" | "text" | "image";
export interface TimetableUploadResult extends TimetableParse {
  source: TimetableSource;
  /** Image could not be read automatically; the user must enter blocks by hand. */
  needsManualEntry: boolean;
}

export const MAX_TIMETABLE_BYTES = 2_000_000;
const VISION_TIMEOUT_MS = 45_000;

const VISION_PROMPT =
  "이 대학 시간표 이미지를 한 줄에 수업 하나씩 정리해 줘. 형식: '월 09:00~10:30 과목명 (강의실)'. 요일은 월화수목금토일 한 글자, 24시간제. 안 보이는 칸은 추측하지 말고 빼. 다른 설명 없이 줄만 출력해.";

/** Vision text extraction; null when no vision model is configured or the call fails. */
export async function extractTimetableTextFromImage(buffer: Uint8Array): Promise<string | null> {
  const url = process.env.OLLAMA_URL;
  if (!url) return null;
  const model = process.env.TIMETABLE_VISION_MODEL ?? process.env.MEAL_VISION_MODEL ?? process.env.OLLAMA_MODEL ?? "gemma4:e4b";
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
        messages: [{ role: "user", content: VISION_PROMPT, images: [Buffer.from(buffer).toString("base64")] }],
        options: { temperature: 0.1 },
      }),
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const payload = (await res.json()) as { message?: { content?: unknown } };
    const content = payload.message?.content;
    return typeof content === "string" && content.trim() ? content : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function parseTimetableUpload(bytes: Uint8Array, fileName: string): Promise<TimetableUploadResult> {
  if (bytes.length === 0) throw new ApiError(400, "empty_upload");
  if (bytes.length > MAX_TIMETABLE_BYTES) throw new ApiError(413, "file_too_large");
  if (detectImageExtension(bytes)) {
    const text = await extractTimetableTextFromImage(bytes);
    const parsed = text ? parseTimetableText(text) : { blocks: [], rejected: [] };
    return { ...parsed, source: "image", needsManualEntry: parsed.blocks.length === 0 };
  }
  const text = decodeText(bytes);
  if (/\.ics$/i.test(fileName) || /BEGIN:VEVENT/i.test(text)) {
    return { ...parseTimetableIcs(text), source: "ics", needsManualEntry: false };
  }
  if (/\.(txt|csv)$/i.test(fileName)) {
    return { ...parseTimetableText(text), source: "text", needsManualEntry: false };
  }
  throw new ApiError(400, "unsupported_timetable_file");
}
