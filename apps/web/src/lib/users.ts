import { NextResponse } from "next/server";
import { prisma } from "./db";
import { kstDateKey, kstInstant, now as clockNow, shiftKstDate } from "./life/clock";
import { listUserPets, type PetSummary } from "./pets";
import { computeFourPillars } from "./saju";
import type { CalendarType } from "./sajuMeta";

export class ApiError extends Error {
  status: number;
  code: string;
  details?: Record<string, unknown>;

  constructor(
    status: number,
    code: string,
    details?: Record<string, unknown>
  ) {
    super(code);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function jsonOk<T extends object>(
  data: T,
  status = 200
): NextResponse {
  return NextResponse.json({ ok: true, ...data }, { status });
}

export function jsonError(
  status: number,
  error: string,
  details?: Record<string, unknown>
): NextResponse {
  return NextResponse.json(
    { ok: false, error, ...(details ?? {}) },
    { status }
  );
}

export function handleRouteError(err: unknown): NextResponse {
  if (err instanceof ApiError) {
    return jsonError(err.status, err.code, err.details);
  }
  console.error("[API error]", err);
  return jsonError(500, "internal_error");
}

export function parsePositiveInt(
  raw: string,
  errorCode = "invalid_id"
): number {
  if (!/^\d+$/.test(raw)) {
    throw new ApiError(400, errorCode);
  }
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new ApiError(400, errorCode);
  }
  return value;
}

export async function readJsonBody(
  request: Request
): Promise<Record<string, unknown>> {
  let parsed: unknown;
  try {
    parsed = await request.json();
  } catch {
    throw new ApiError(400, "invalid_json");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new ApiError(400, "invalid_json");
  }
  return parsed as Record<string, unknown>;
}

export function normalizeNickname(raw: unknown): string {
  if (typeof raw !== "string") {
    throw new ApiError(400, "invalid_nickname");
  }
  const trimmed = raw.trim();
  if (trimmed.length < 1 || trimmed.length > 20) {
    throw new ApiError(400, "invalid_nickname");
  }
  return trimmed;
}

function validateBirthCalendar(raw: unknown): CalendarType | undefined {
  if (raw === undefined || raw === null || raw === "") return undefined;
  if (raw !== "solar" && raw !== "lunar") {
    throw new ApiError(400, "invalid_calendar_type");
  }
  return raw;
}

function validateBirthIsLeapMonth(raw: unknown): boolean | undefined {
  if (raw === undefined || raw === null || raw === "") return undefined;
  if (typeof raw !== "boolean") {
    throw new ApiError(400, "invalid_calendar_type");
  }
  return raw;
}

function validateBirthDate(
  raw: unknown,
  calendarType: CalendarType = "solar",
  isLeapMonth = false
): string | null | undefined {
  if (raw === undefined) return undefined;
  if (raw === null || raw === "") return null;
  if (typeof raw !== "string") {
    throw new ApiError(400, "invalid_birthdate");
  }
  const trimmed = raw.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!match) {
    throw new ApiError(400, "invalid_birthdate");
  }
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  const currentYear = new Date().getFullYear();
  if (y < 1900 || y > currentYear || m < 1 || m > 12 || d < 1 || d > 31) {
    throw new ApiError(400, "invalid_birthdate");
  }
  if (calendarType === "lunar") {
    computeFourPillars(trimmed, null, {
      calendarType: "lunar",
      isLeapMonth,
    });
    return trimmed;
  }
  const check = new Date(Date.UTC(y, m - 1, d));
  if (
    check.getUTCFullYear() !== y ||
    check.getUTCMonth() !== m - 1 ||
    check.getUTCDate() !== d
  ) {
    throw new ApiError(400, "invalid_birthdate");
  }
  return trimmed;
}

function validateBirthHour(raw: unknown): number | null | undefined {
  if (raw === undefined) return undefined;
  if (raw === null) return null;
  if (typeof raw === "string" && raw.trim() === "") return null;
  if (typeof raw !== "number" && typeof raw !== "string") {
    throw new ApiError(400, "invalid_birthhour");
  }
  const num =
    typeof raw === "number"
      ? raw
      : /^\d+$/.test(raw.trim())
        ? Number(raw.trim())
        : NaN;
  if (!Number.isInteger(num) || num < 0 || num > 23) {
    throw new ApiError(400, "invalid_birthhour");
  }
  return num;
}

function validateBirthMinute(raw: unknown): number | null | undefined {
  if (raw === undefined) return undefined;
  if (raw === null) return null;
  if (typeof raw === "string" && raw.trim() === "") return null;
  if (typeof raw !== "number" && typeof raw !== "string") {
    throw new ApiError(400, "invalid_birthminute");
  }
  const num =
    typeof raw === "number"
      ? raw
      : /^\d+$/.test(raw.trim())
        ? Number(raw.trim())
        : NaN;
  if (!Number.isInteger(num) || num < 0 || num > 59) {
    throw new ApiError(400, "invalid_birthminute");
  }
  return num;
}

function validateBirthYear(raw: unknown): number {
  if (
    raw === undefined ||
    raw === null ||
    (typeof raw === "string" && raw.trim() === "")
  ) {
    throw new ApiError(400, "birthyear_required");
  }
  if (typeof raw !== "number" && typeof raw !== "string") {
    throw new ApiError(400, "invalid_birthyear");
  }
  const year = typeof raw === "number" ? raw : Number(raw.trim());
  const currentYear = new Date().getFullYear();
  if (!Number.isInteger(year) || year < 1900 || year > currentYear) {
    throw new ApiError(400, "invalid_birthyear");
  }
  if (currentYear - year < 14) {
    throw new ApiError(403, "under_age");
  }
  return year;
}

export type UserGender = "female" | "male";

/** undefined = not provided, null = clear. */
export function validateGender(raw: unknown): UserGender | null | undefined {
  if (raw === undefined) return undefined;
  if (raw === null || raw === "") return null;
  if (raw === "female" || raw === "male") return raw;
  throw new ApiError(400, "invalid_gender");
}

export interface UserSummary {
  id: number;
  nickname: string;
  birthYear: number;
  birthDate: string | null;
  birthHour: number | null;
  birthMinute: number | null;
  birthCalendar: CalendarType;
  birthIsLeapMonth: boolean;
  /** Optional; only used for 사주 대운 direction. */
  gender: UserGender | null;
  /** Village name without "마을" (default 별숲). */
  villageName: string;
  points: number;
  clovers: number;
  activePetId: number | null;
  createdAt: string;
  updatedAt: string;
}

export function serializeUser(user: {
  id: number;
  nickname: string;
  birthYear: number;
  birthDate: string | null;
  birthHour: number | null;
  birthMinute: number | null;
  birthCalendar: string;
  birthIsLeapMonth: boolean;
  gender?: string | null;
  villageName?: string | null;
  points: number;
  clovers?: number;
  activePetId: number | null;
  createdAt: Date;
  updatedAt: Date;
}): UserSummary {
  return {
    id: user.id,
    nickname: user.nickname,
    birthYear: user.birthYear,
    birthDate: user.birthDate,
    birthHour: user.birthHour,
    birthMinute: user.birthMinute,
    birthCalendar: user.birthCalendar === "lunar" ? "lunar" : "solar",
    birthIsLeapMonth: user.birthIsLeapMonth,
    gender: user.gender === "female" || user.gender === "male" ? user.gender : null,
    villageName: user.villageName?.trim() || DEFAULT_VILLAGE_NAME,
    points: user.points,
    clovers: user.clovers ?? 0,
    activePetId: user.activePetId,
    createdAt: user.createdAt.toISOString(),
    updatedAt: user.updatedAt.toISOString(),
  };
}

export const DEFAULT_VILLAGE_NAME = "별숲";
export const VILLAGE_NAME_MAX = 8;

/** 1–8 characters of Korean/letters/digits/spaces; a trailing "마을" is dropped (we add it). */
export function validateVillageName(raw: unknown): string | null | undefined {
  if (raw === undefined) return undefined;
  if (raw === null) return null;
  if (typeof raw !== "string") throw new ApiError(400, "invalid_village_name");
  const v = raw.trim().replace(/\s*마을$/, "").replace(/\s+/g, " ");
  if (!v) return null;
  if (v.length > VILLAGE_NAME_MAX || !/^[0-9A-Za-z가-힣ㄱ-ㅎㅏ-ㅣ ]+$/.test(v)) throw new ApiError(400, "invalid_village_name");
  return v;
}

export async function requireUserByNickname(rawNickname: unknown) {
  const nickname = normalizeNickname(rawNickname);
  const user = await prisma.user.findUnique({ where: { nickname } });
  if (!user) {
    throw new ApiError(404, "user_not_found");
  }
  return user;
}

export async function enterUser(input: {
  nickname: string;
  birthYear?: number;
  birthDate?: string | null;
  birthHour?: number | null;
  birthMinute?: number | null;
  birthCalendar?: CalendarType;
  birthIsLeapMonth?: boolean;
  gender?: unknown;
  villageName?: unknown;
}): Promise<{ user: UserSummary; pets: PetSummary[] }> {
  const nickname = normalizeNickname(input.nickname);
  const birthCalendar = validateBirthCalendar(input.birthCalendar);
  const birthIsLeapMonth = validateBirthIsLeapMonth(input.birthIsLeapMonth);
  const birthHour = validateBirthHour(input.birthHour);
  const birthMinute = validateBirthMinute(input.birthMinute);
  const gender = validateGender(input.gender);
  const villageName = validateVillageName(input.villageName);

  const existing = await prisma.user.findUnique({ where: { nickname } });
  if (existing) {
    if (input.birthYear !== undefined && input.birthYear !== null) {
      validateBirthYear(input.birthYear);
    } else if (new Date().getFullYear() - existing.birthYear < 14) {
      throw new ApiError(403, "under_age");
    }

    const effectiveCalendar: CalendarType =
      birthCalendar ?? (existing.birthCalendar === "lunar" ? "lunar" : "solar");
    const effectiveLeap =
      effectiveCalendar === "lunar"
        ? (birthIsLeapMonth ?? existing.birthIsLeapMonth)
        : false;
    const birthDate = validateBirthDate(
      input.birthDate,
      effectiveCalendar,
      effectiveLeap
    );

    let user = existing;
    if (
      birthDate !== undefined ||
      birthHour !== undefined ||
      birthMinute !== undefined ||
      birthCalendar !== undefined ||
      birthIsLeapMonth !== undefined ||
      gender !== undefined ||
      villageName !== undefined
    ) {
      user = await prisma.user.update({
        where: { id: existing.id },
        data: {
          ...(birthDate !== undefined ? { birthDate } : {}),
          ...(birthHour !== undefined ? { birthHour } : {}),
          ...(birthMinute !== undefined ? { birthMinute } : {}),
          ...(birthCalendar !== undefined ? { birthCalendar } : {}),
          ...(gender !== undefined ? { gender } : {}),
          ...(villageName !== undefined ? { villageName } : {}),
          ...(birthIsLeapMonth !== undefined || birthCalendar === "solar"
            ? { birthIsLeapMonth: effectiveLeap }
            : {}),
        },
      });
    }
    const pets = await listUserPets(user.id);
    return { user: serializeUser(user), pets };
  }

  const birthYear = validateBirthYear(input.birthYear);
  const effectiveCalendar: CalendarType = birthCalendar ?? "solar";
  const effectiveLeap =
    effectiveCalendar === "lunar" ? (birthIsLeapMonth ?? false) : false;
  const birthDate = validateBirthDate(
    input.birthDate,
    effectiveCalendar,
    effectiveLeap
  );

  try {
    const created = await prisma.user.create({
      data: {
        nickname,
        birthYear,
        birthDate: birthDate ?? null,
        birthHour: birthHour ?? null,
        birthMinute: birthMinute ?? null,
        birthCalendar: effectiveCalendar,
        birthIsLeapMonth: effectiveLeap,
        gender: gender ?? null,
        villageName: villageName ?? null,
      },
    });
    return { user: serializeUser(created), pets: [] };
  } catch (err) {
    // Handle concurrent first-time enter for the same nickname
    if (
      typeof err === "object" &&
      err !== null &&
      "code" in err &&
      (err as { code?: string }).code === "P2002"
    ) {
      const winner = await prisma.user.findUnique({ where: { nickname } });
      if (winner) {
        const pets = await listUserPets(winner.id);
        return { user: serializeUser(winner), pets };
      }
    }
    throw err;
  }
}

export interface TodaySummary {
  completedToday: number;
  todoCount: number;
  pointsToday: number;
  petCount: number;
}

export async function getUserMe(rawNickname: unknown): Promise<{
  user: UserSummary;
  pets: PetSummary[];
  todaySummary: TodaySummary;
}> {
  const user = await requireUserByNickname(rawNickname);
  const pets = await listUserPets(user.id);

  const todayKey = kstDateKey(clockNow());
  const startOfToday = kstInstant(todayKey, "00:00");
  const startOfTomorrow = kstInstant(shiftKstDate(todayKey, 1), "00:00");

  const [completedToday, todoCount, pointsLogs] = await Promise.all([
    prisma.task.count({
      where: {
        pet: { userId: user.id },
        status: "done",
        completedAt: { gte: startOfToday, lt: startOfTomorrow },
      },
    }),
    prisma.task.count({
      where: {
        pet: { userId: user.id },
        status: "todo",
      },
    }),
    prisma.pointLog.findMany({
      where: {
        userId: user.id,
        currency: "points",
        delta: { gt: 0 },
        createdAt: { gte: startOfToday, lt: startOfTomorrow },
      },
      select: { delta: true },
    }),
  ]);

  const pointsToday = pointsLogs.reduce((acc, row) => acc + row.delta, 0);

  return {
    user: serializeUser(user),
    pets,
    todaySummary: {
      completedToday,
      todoCount,
      pointsToday,
      petCount: pets.length,
    },
  };
}

/** PATCH /api/users/me — small profile fields that are not part of entering (currently gender). */
export async function updateUserProfile(
  rawNickname: unknown,
  input: { gender?: unknown }
): Promise<UserSummary> {
  const user = await requireUserByNickname(rawNickname);
  const gender = validateGender(input.gender);
  if (gender === undefined) return serializeUser(user);
  const updated = await prisma.user.update({ where: { id: user.id }, data: { gender } });
  return serializeUser(updated);
}
