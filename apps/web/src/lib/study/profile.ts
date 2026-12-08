import { prisma } from "../db";
import { kstDateKey, now } from "../life/clock";
import { ApiError } from "../users";

export const STUDY_PROFILE_KEY = "study_profile";
export const MAX_EXAM_DATES = 10;

export const STUDY_TYPES = ["crammer", "steady", "deep_focus"] as const;
export const PREFERRED_SLOTS = ["morning", "afternoon", "evening", "night"] as const;
export const BLOCK_MINUTES = [25, 45, 60, 90] as const;

export type StudyType = (typeof STUDY_TYPES)[number];
export type PreferredSlot = (typeof PREFERRED_SLOTS)[number];
export type StudyMode = "exam_crunch" | "vacation" | "regular";

export interface StudyProfile {
  studyType: StudyType;
  preferredSlot: PreferredSlot;
  blockMinutes: (typeof BLOCK_MINUTES)[number];
  examDates: string[];
  isVacation: boolean;
}

export interface StudyProfileSummary {
  mode: StudyMode;
  recommendedMinutes: number;
}

export const DEFAULT_STUDY_PROFILE: StudyProfile = {
  studyType: "steady",
  preferredSlot: "evening",
  blockMinutes: 45,
  examDates: [],
  isVacation: false,
};

/** KST start-hour windows [from, to) per slot. */
export const SLOT_HOURS: Record<PreferredSlot, [number, number]> = {
  morning: [9, 12],
  afternoon: [12, 17],
  evening: [17, 21],
  night: [19, 23],
};

const TYPE_KO: Record<StudyType, string> = { crammer: "벼락치기형", steady: "꾸준형", deep_focus: "몰입형" };
const SLOT_KO: Record<PreferredSlot, string> = { morning: "오전", afternoon: "오후", evening: "저녁", night: "밤" };
export const STUDY_TYPE_LABELS = TYPE_KO;
export const PREFERRED_SLOT_LABELS = SLOT_KO;

function invert<K extends string>(m: Record<K, string>): Record<string, K> {
  return Object.fromEntries((Object.keys(m) as K[]).map(k => [m[k], k]));
}
const KO_TYPE = invert(TYPE_KO);
const KO_SLOT = invert(SLOT_KO);

function validDate(s: unknown): s is string {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/** Returns a clean profile or null when any field is invalid. */
export function validateStudyProfile(raw: unknown): StudyProfile | null {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  if (!(STUDY_TYPES as readonly unknown[]).includes(o.studyType)) return null;
  if (!(PREFERRED_SLOTS as readonly unknown[]).includes(o.preferredSlot)) return null;
  if (!(BLOCK_MINUTES as readonly unknown[]).includes(o.blockMinutes)) return null;
  if (typeof o.isVacation !== "boolean") return null;
  if (!Array.isArray(o.examDates) || !o.examDates.every(validDate)) return null;
  const examDates = [...new Set(o.examDates as string[])].sort();
  if (examDates.length > MAX_EXAM_DATES) return null;
  return {
    studyType: o.studyType as StudyType,
    preferredSlot: o.preferredSlot as PreferredSlot,
    blockMinutes: o.blockMinutes as StudyProfile["blockMinutes"],
    examDates,
    isVacation: o.isVacation,
  };
}

export function formatStudyProfile(p: StudyProfile): string {
  return [
    `학습성향:${TYPE_KO[p.studyType]}`,
    `집중시간:${SLOT_KO[p.preferredSlot]}`,
    `블록:${p.blockMinutes}분`,
    `시험일:${p.examDates.length ? p.examDates.join(",") : "없음"}`,
    `방학:${p.isVacation ? "예" : "아니오"}`,
  ].join(" | ");
}

export function parseStudyProfile(content: string): StudyProfile | null {
  const fields = new Map<string, string>();
  for (const part of content.split("|")) {
    const i = part.indexOf(":");
    if (i > 0) fields.set(part.slice(0, i).trim(), part.slice(i + 1).trim());
  }
  const exams = fields.get("시험일");
  const vacation = fields.get("방학");
  if (exams === undefined || (vacation !== "예" && vacation !== "아니오")) return null;
  return validateStudyProfile({
    studyType: KO_TYPE[fields.get("학습성향") ?? ""],
    preferredSlot: KO_SLOT[fields.get("집중시간") ?? ""],
    blockMinutes: Number((fields.get("블록") ?? "").replace("분", "")),
    examDates: exams === "없음" || exams === "" ? [] : exams.split(",").map(s => s.trim()),
    isVacation: vacation === "예",
  });
}

function daysBetween(fromKey: string, toKey: string): number {
  return Math.round((Date.parse(`${toKey}T00:00:00Z`) - Date.parse(`${fromKey}T00:00:00Z`)) / 86400_000);
}

export function summarizeStudyProfile(p: StudyProfile, at: Date = now()): StudyProfileSummary {
  const today = kstDateKey(at);
  const crunch = p.examDates.some(d => {
    const n = daysBetween(today, d);
    return n >= 0 && n <= 7;
  });
  const mode: StudyMode = crunch ? "exam_crunch" : p.isVacation ? "vacation" : "regular";
  const recommendedMinutes = mode === "exam_crunch" ? Math.min(90, p.blockMinutes + 15) : p.blockMinutes;
  return { mode, recommendedMinutes };
}

export async function loadStudyProfile(petId: number): Promise<StudyProfile | null> {
  const row = await prisma.petMemory.findFirst({ where: { petId, key: STUDY_PROFILE_KEY }, orderBy: { id: "desc" } });
  return row ? parseStudyProfile(row.content) : null;
}

export async function saveStudyProfile(petId: number, raw: unknown): Promise<StudyProfile> {
  const profile = validateStudyProfile(raw);
  if (!profile) throw new ApiError(400, "invalid_study_profile");
  const content = formatStudyProfile(profile);
  const existing = await prisma.petMemory.findFirst({ where: { petId, key: STUDY_PROFILE_KEY }, orderBy: { id: "desc" } });
  if (existing) await prisma.petMemory.update({ where: { id: existing.id }, data: { content } });
  else await prisma.petMemory.create({ data: { petId, key: STUDY_PROFILE_KEY, content, importance: 2 } });
  return profile;
}
