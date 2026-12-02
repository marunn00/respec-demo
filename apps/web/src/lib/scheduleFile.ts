import crypto from "crypto";
import fs from "fs";
import path from "path";
import { prisma } from "./db";
import { SCHEDULE_MEMORY_KEYS } from "./pets";
import { detectImageExtension, MAX_PROOF_IMAGE_BYTES } from "./uploads";
import { ApiError } from "./users";

const TEXT_EXTENSIONS = new Set([".txt", ".csv", ".ics", ".md", ".json"]);

const ICS_DAY_MAP: Record<string, string> = {
  SU: "일",
  MO: "월",
  TU: "화",
  WE: "수",
  TH: "목",
  FR: "금",
  SA: "토",
};

export interface ParsedScheduleFile {
  fileName: string;
  filePath: string | null;
  kind: "image" | "text" | "ics";
  extractedText: string;
  ocrStatus: "parsed" | "vision" | "manual";
}

export interface PetScheduleSnapshot {
  timetableSummary: string;
  focusSubjects: string;
  fileName: string | null;
  filePath: string | null;
}

export function getTimetableUploadsDir(): string {
  const cwd = process.cwd();
  const webRoot = fs.existsSync(path.join(cwd, "apps/web/package.json"))
    ? path.join(cwd, "apps/web")
    : cwd;
  return path.join(webRoot, "public", "uploads", "timetables");
}

function formatIcsTime(raw: string): string | null {
  const match = raw.match(/T(\d{2})(\d{2})/);
  if (!match) return null;
  return `${match[1]}:${match[2]}`;
}

export function parseIcsTimetable(raw: string): string {
  const unfolded = raw.replace(/\r?\n[ \t]/g, "");
  const events = unfolded.split("BEGIN:VEVENT").slice(1);
  const lines: string[] = [];

  for (const block of events) {
    const endIdx = block.indexOf("END:VEVENT");
    const body = endIdx >= 0 ? block.slice(0, endIdx) : block;
    const summary = body.match(/^SUMMARY(?:;[^:]*)?:(.+)$/m)?.[1]?.trim();
    const dtStart = body.match(/^DTSTART(?:;[^:]*)?:(.+)$/m)?.[1]?.trim();
    const dtEnd = body.match(/^DTEND(?:;[^:]*)?:(.+)$/m)?.[1]?.trim();
    const rrule = body.match(/^RRULE(?:;[^:]*)?:(.+)$/m)?.[1]?.trim();
    if (!summary || !dtStart) continue;

    const startTime = formatIcsTime(dtStart);
    const endTime = dtEnd ? formatIcsTime(dtEnd) : null;
    const byDayRaw = rrule?.match(/BYDAY=([A-Z,]+)/)?.[1];
    const days = byDayRaw
      ? byDayRaw
          .split(",")
          .map((code) => ICS_DAY_MAP[code] ?? "")
          .join("")
      : "";
    const timePart = startTime
      ? endTime
        ? `${startTime}~${endTime}`
        : startTime
      : "";
    const line = [days, timePart, summary].filter(Boolean).join(" ").trim();
    if (line) lines.push(line);
  }

  return lines.slice(0, 30).join("\n").slice(0, 1500);
}

export function normalizeTextTimetable(raw: string): string {
  return raw
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) =>
      line
        .replace(/\t+/g, " ")
        .replace(/\s*,\s*/g, " ")
        .replace(/\s+/g, " ")
        .trim()
    )
    .filter(Boolean)
    .slice(0, 40)
    .join("\n")
    .slice(0, 1500);
}

async function extractTimetableWithOllamaVision(
  buffer: Buffer
): Promise<string | null> {
  const ollamaUrl = (process.env.OLLAMA_URL ?? "http://localhost:11434").replace(
    /\/+$/,
    ""
  );
  const visionModel = process.env.OLLAMA_VISION_MODEL ?? "gemma4:e4b";
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20_000);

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
            content:
              "이 시간표 이미지에서 요일, 시작~종료 시간, 학교/학원/과목명만 한 줄에 하나씩 한국어로 간결하게 정리해 줘. 예: 월수금 18:00~20:00 수학학원. 다른 설명 없이 목록만 출력해.",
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
        ? normalizeTextTimetable(payload.message.content)
        : "";
    return text.length > 0 ? text : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function parseAndStoreScheduleFile(
  file: File,
  opts?: { skipVision?: boolean }
): Promise<ParsedScheduleFile> {
  if (file.size <= 0) {
    throw new ApiError(400, "empty_upload");
  }
  if (file.size > MAX_PROOF_IMAGE_BYTES) {
    throw new ApiError(400, "file_too_large");
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const safeName = (file.name || "timetable").slice(0, 120);
  const extLower = path.extname(safeName).toLowerCase();
  const imageExt = detectImageExtension(buffer);

  if (imageExt) {
    const dir = getTimetableUploadsDir();
    await fs.promises.mkdir(dir, { recursive: true });
    const storedName = `${Date.now()}-${crypto.randomUUID()}.${imageExt}`;
    await fs.promises.writeFile(path.join(dir, storedName), buffer);
    const filePath = `/uploads/timetables/${storedName}`;
    const visionText = opts?.skipVision
      ? null
      : await extractTimetableWithOllamaVision(buffer);

    return {
      fileName: safeName.includes(".") ? safeName : `${safeName}.${imageExt}`,
      filePath,
      kind: "image",
      extractedText: visionText ?? "",
      ocrStatus: visionText ? "vision" : "manual",
    };
  }

  const isTextMime =
    file.type.startsWith("text/") ||
    file.type === "application/json" ||
    file.type === "text/calendar";
  if (!TEXT_EXTENSIONS.has(extLower) && !isTextMime) {
    throw new ApiError(400, "unsupported_schedule_file");
  }

  const rawText = buffer.toString("utf-8");
  if (extLower === ".ics" || rawText.includes("BEGIN:VEVENT")) {
    const parsed = parseIcsTimetable(rawText);
    return {
      fileName: safeName,
      filePath: null,
      kind: "ics",
      extractedText: parsed || normalizeTextTimetable(rawText),
      ocrStatus: "parsed",
    };
  }

  return {
    fileName: safeName,
    filePath: null,
    kind: "text",
    extractedText: normalizeTextTimetable(rawText),
    ocrStatus: "parsed",
  };
}

export async function getPetScheduleSnapshot(
  userId: number,
  petId: number
): Promise<PetScheduleSnapshot> {
  const pet = await prisma.pet.findFirst({
    where: { id: petId, userId },
    select: { id: true },
  });
  if (!pet) {
    throw new ApiError(404, "pet_not_found");
  }

  const memories = await prisma.petMemory.findMany({
    where: {
      petId,
      key: { in: Object.values(SCHEDULE_MEMORY_KEYS) },
    },
    select: { key: true, content: true },
  });
  const byKey = new Map(memories.map((m) => [m.key, m.content]));

  return {
    timetableSummary: byKey.get(SCHEDULE_MEMORY_KEYS.timetableSummary) ?? "",
    focusSubjects: byKey.get(SCHEDULE_MEMORY_KEYS.focusSubjects) ?? "",
    fileName: byKey.get(SCHEDULE_MEMORY_KEYS.fileName) ?? null,
    filePath: byKey.get(SCHEDULE_MEMORY_KEYS.filePath) ?? null,
  };
}

export async function savePetScheduleSnapshot(
  userId: number,
  petId: number,
  input: {
    timetableSummary?: string;
    focusSubjects?: string;
    fileName?: string | null;
    filePath?: string | null;
  }
): Promise<PetScheduleSnapshot> {
  const pet = await prisma.pet.findFirst({
    where: { id: petId, userId },
    select: { id: true },
  });
  if (!pet) {
    throw new ApiError(404, "pet_not_found");
  }

  const upsertOrClear = async (key: string, value: string | null | undefined, maxLen: number) => {
    if (value === undefined) return;
    const trimmed = value ? value.trim().slice(0, maxLen) : "";
    if (!trimmed) {
      await prisma.petMemory.deleteMany({ where: { petId, key } });
      return;
    }
    await prisma.petMemory.upsert({
      where: { petId_key: { petId, key } },
      create: { petId, key, content: trimmed, importance: 3 },
      update: { content: trimmed, importance: 3 },
    });
  };

  await upsertOrClear(SCHEDULE_MEMORY_KEYS.timetableSummary, input.timetableSummary, 1500);
  await upsertOrClear(SCHEDULE_MEMORY_KEYS.focusSubjects, input.focusSubjects, 80);
  await upsertOrClear(SCHEDULE_MEMORY_KEYS.fileName, input.fileName, 120);
  if (input.filePath === null || input.filePath === "") {
    await prisma.petMemory.deleteMany({
      where: { petId, key: SCHEDULE_MEMORY_KEYS.filePath },
    });
  } else if (input.filePath?.startsWith("/uploads/timetables/")) {
    await upsertOrClear(SCHEDULE_MEMORY_KEYS.filePath, input.filePath, 240);
  }

  return getPetScheduleSnapshot(userId, petId);
}
