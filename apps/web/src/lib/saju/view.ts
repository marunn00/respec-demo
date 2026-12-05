/** Server-side assembler for the v3 사주 API kinds (pure, deterministic except LLM narration). */
import type { FullSajuProfile } from "@/lib/saju";
import { ApiError } from "@/lib/users";
import { buildChartV2, type SajuChartV2 } from "./chart";
import { computeCompatibilityV2, type CompatibilityV2 } from "./compat";
import { computeDaewoon, type DaewoonResult, type Gender } from "./daewoon";
import {
  computeDailyFortuneV2,
  computeMonthFortune,
  computeNewYearFortune,
  computeWeekFortune,
  type FortuneScoreResult,
} from "./luck";
import { narrateSaju, type NarrativeResult } from "./narrative";

export const SAJU_V2_KINDS = ["chart", "daewoon", "today", "week", "month", "newyear"] as const;
export type SajuV2Kind = (typeof SAJU_V2_KINDS)[number] | "compat";

export interface SajuV2Payload {
  kind: SajuV2Kind;
  chart: SajuChartV2;
  daewoon?: DaewoonResult | null;
  today?: FortuneScoreResult | null;
  week?: ReturnType<typeof computeWeekFortune> | null;
  month?: ReturnType<typeof computeMonthFortune> | null;
  newyear?: ReturnType<typeof computeNewYearFortune> | null;
  compat?: CompatibilityV2 | null;
  narrative: NarrativeResult;
}

export interface SajuV2Params {
  gender?: unknown;
  date?: unknown;
  year?: unknown;
  month?: unknown;
  narrate?: unknown;
  petName?: string;
  targetName?: string | null;
}

export function kstToday(now = new Date()): string {
  return new Date(now.getTime() + 9 * 3600_000).toISOString().slice(0, 10);
}

export function parseGender(raw: unknown): Gender | null {
  if (raw === undefined || raw === null || raw === "") return null;
  if (raw === "M" || raw === "F") return raw;
  if (raw === "male") return "M";
  if (raw === "female") return "F";
  throw new ApiError(400, "invalid_gender");
}

function parseDate(raw: unknown, fallback: string): string {
  if (raw === undefined || raw === null || raw === "") return fallback;
  if (typeof raw !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(raw)) throw new ApiError(400, "invalid_date");
  return raw;
}

function parseIntIn(raw: unknown, lo: number, hi: number, fallback: number, code: string): number {
  if (raw === undefined || raw === null || raw === "") return fallback;
  const n = typeof raw === "number" ? raw : Number(raw);
  if (!Number.isInteger(n) || n < lo || n > hi) throw new ApiError(400, code);
  return n;
}

/** Monday of the KST week containing date. */
function weekStart(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  const dow = (t.getUTCDay() + 6) % 7;
  t.setUTCDate(t.getUTCDate() - dow);
  return t.toISOString().slice(0, 10);
}

export async function buildSajuV2Payload(
  kind: SajuV2Kind,
  profile: FullSajuProfile,
  params: SajuV2Params,
  target?: FullSajuProfile | null,
  now = new Date()
): Promise<SajuV2Payload> {
  const today = kstToday(now);
  const [ty, tm] = today.split("-").map(Number);
  const chart = buildChartV2(profile);
  const payload: SajuV2Payload = {
    kind,
    chart,
    narrative: { text: "", source: "template", facts: [] },
  };
  const gender = parseGender(params.gender);

  switch (kind) {
    case "chart":
      break;
    case "daewoon":
      if (!gender) throw new ApiError(400, "gender_required");
      payload.daewoon = computeDaewoon(profile, gender, { now });
      break;
    case "today":
      payload.today = computeDailyFortuneV2(profile, parseDate(params.date, today));
      break;
    case "week":
      payload.week = computeWeekFortune(profile, weekStart(parseDate(params.date, today)));
      break;
    case "month":
      payload.month = computeMonthFortune(
        profile,
        parseIntIn(params.year, 1900, 2050, ty, "invalid_year"),
        parseIntIn(params.month, 1, 12, tm, "invalid_month")
      );
      break;
    case "newyear":
      // 12월에 보는 신년운세는 다음 해 기준 (앱 관례)
      payload.newyear = computeNewYearFortune(
        profile,
        parseIntIn(params.year, 1900, 2050, tm === 12 ? ty + 1 : ty, "invalid_year")
      );
      break;
    case "compat":
      if (!target) throw new ApiError(400, "target_birthdate_required");
      payload.compat = computeCompatibilityV2(profile, target);
      break;
  }
  if (gender && kind !== "daewoon") {
    payload.daewoon = computeDaewoon(profile, gender, { now });
  }

  const narrativeKind =
    kind === "daewoon" ? "daewoon" : kind === "compat" ? "compat" : kind === "today" ? "today" : "chart";
  payload.narrative = await narrateSaju(
    {
      kind: narrativeKind,
      petName: params.petName,
      chart,
      daewoon: payload.daewoon ?? undefined,
      today: payload.today ?? undefined,
      compat: payload.compat ?? undefined,
      targetName: params.targetName ?? null,
    },
    { useLlm: params.narrate === true }
  );
  return payload;
}
