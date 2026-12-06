import type { WeeklyRecapDto, WeeklyWarmthDayDto } from "@/lib/recap";

export interface WarmthChartPoint {
  date: string;
  dayLabel: string;
  warmth: number;
  lit: number;
  shielded: boolean;
  x: number;
  y: number;
}

const WEEKDAY_KO = ["일", "월", "화", "수", "목", "금", "토"] as const;

export function kstParts(at: Date): {
  year: number;
  month: number;
  day: number;
  hour: number;
  dow: number;
  dateKey: string;
} {
  const kst = new Date(at.getTime() + 9 * 3600_000);
  const year = kst.getUTCFullYear();
  const month = kst.getUTCMonth() + 1;
  const day = kst.getUTCDate();
  const hour = kst.getUTCHours();
  const dow = kst.getUTCDay(); // 0=Sun..6=Sat
  const dateKey = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  return { year, month, day, hour, dow, dateKey };
}

export function kstMondayOf(at: Date): string {
  const { dateKey, dow } = kstParts(at);
  const offset = dow === 0 ? -6 : 1 - dow;
  return shiftDateKey(dateKey, offset);
}

export function shiftDateKey(dateKey: string, days: number): string {
  const base = new Date(`${dateKey}T12:00:00+09:00`);
  if (Number.isNaN(base.getTime())) return dateKey;
  return kstParts(new Date(base.getTime() + days * 86_400_000)).dateKey;
}

export function weekdayKo(dateKey: string): string {
  const d = new Date(`${dateKey}T12:00:00+09:00`);
  if (Number.isNaN(d.getTime())) return "";
  return WEEKDAY_KO[kstParts(d).dow];
}

export function formatWeekRangeKo(weekStart: string, weekEnd: string): string {
  const [, sm, sd] = weekStart.split("-").map(Number);
  const [, em, ed] = weekEnd.split("-").map(Number);
  if (!sm || !sd || !em || !ed) return `${weekStart} ~ ${weekEnd}`;
  if (sm === em) return `${sm}월 ${sd}일 – ${ed}일`;
  return `${sm}월 ${sd}일 – ${em}월 ${ed}일`;
}

export function formatMonthDayTimeKo(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const { month, day, hour } = kstParts(d);
  const minute = new Date(d.getTime() + 9 * 3600_000).getUTCMinutes();
  const period = hour < 12 ? "오전" : "오후";
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${month}월 ${day}일 · ${period} ${h12}:${String(minute).padStart(2, "0")}`;
}

export function isSundayEveningKst(at: Date): boolean {
  const { dow, hour } = kstParts(at);
  return dow === 0 && hour >= 18;
}

/**
 * Formats weekly meal/water summary without exposing or inventing calorie/fluid amounts
 * for under-19 users.
 */
export function formatMealsSummary(
  meals: WeeklyRecapDto["meals"],
  isMinor: boolean
): { primary: string; secondary: string | null } {
  const primary = `식사 ${meals.mealCount}끼 · 물 ${meals.waterCount}잔`;
  if (isMinor) {
    return { primary, secondary: null };
  }
  const details: string[] = [];
  if (typeof meals.avgDailyKcal === "number" && meals.avgDailyKcal > 0) {
    details.push(`하루 평균 약 ${meals.avgDailyKcal.toLocaleString("ko-KR")} kcal`);
  }
  if (typeof meals.totalWaterMl === "number" && meals.totalWaterMl > 0) {
    details.push(`물 총 ${meals.totalWaterMl.toLocaleString("ko-KR")} mL`);
  }
  return {
    primary,
    secondary: details.length > 0 ? details.join(" · ") : null,
  };
}

export function describeCommitments(c: WeeklyRecapDto["commitments"]): {
  headline: string;
  note: string;
} {
  if (c.total === 0) {
    return {
      headline: "아직 함께 정한 약속이 없어요",
      note: "펫과의 대화에서 작은 약속 하나를 골라 가볍게 시작해 보세요.",
    };
  }
  if (c.kept > 0 && c.missed === 0) {
    return {
      headline: `이번 주 약속 ${c.kept}건을 차분히 지켰어요`,
      note: c.active > 0 ? `지금 이어가고 있는 약속도 ${c.active}건 있어요.` : "작은 리듬이 예쁘게 쌓이고 있어요.",
    };
  }
  if (c.kept === 0 && c.missed > 0) {
    return {
      headline: `바쁜 날들이 지나간 약속 ${c.missed}건이 있어요`,
      note: "괜찮아요. 다음 주에는 가장 편한 순간에 맞는 약속 하나만 남겨 봐요.",
    };
  }
  if (c.kept > 0 && c.missed > 0) {
    return {
      headline: `${c.kept}건은 지켰고 ${c.missed}건은 잠시 쉬어 갔어요`,
      note: "모든 날을 완벽히 채우지 않아도 충분히 잘 걸어왔어요.",
    };
  }
  return {
    headline: `진행 중인 약속 ${c.active}건을 이어가고 있어요`,
    note: "펫들이 기억해 두고 알맞은 시간에 살며시 알려 줄 거예요.",
  };
}

export function resolveSuggestionAction(key: WeeklyRecapDto["suggestionKey"]): {
  lampLabel: string;
  ctaLabel: string;
  icon: string;
} {
  switch (key) {
    case "energy":
      return { lampLabel: "기운 등불", ctaLabel: "오늘 기운 살펴보기", icon: "sparkle" };
    case "meal":
      return { lampLabel: "끼니 등불", ctaLabel: "식단 · 물 남기러 가기", icon: "camera" };
    case "talk":
      return { lampLabel: "대화 등불", ctaLabel: "펫에게 먼저 말 걸기", icon: "chat" };
    case "commitment":
      return { lampLabel: "함께하는 약속", ctaLabel: "약속 정하러 가기", icon: "check" };
    case "clash":
      return { lampLabel: "별숲 한판", ctaLabel: "오늘의 한판 펼쳐 보기", icon: "star" };
    case "collectible":
      return { lampLabel: "섬 산책 · 도감", ctaLabel: "별숲 도감 구경하기", icon: "leaf" };
    default:
      return { lampLabel: "이번 주 리듬", ctaLabel: "펫과 가볍게 안부 나누기", icon: "heart" };
  }
}

export function buildWarmthChartPoints(
  trend: WeeklyWarmthDayDto[],
  width = 280,
  height = 92,
  padX = 18,
  padY = 16
): {
  points: WarmthChartPoint[];
  linePath: string;
  areaPath: string;
  maxWarmth: number;
} {
  if (trend.length === 0) {
    return { points: [], linePath: "", areaPath: "", maxWarmth: 1 };
  }
  const rawMax = Math.max(1, ...trend.map((d) => d.warmth));
  const rawMin = Math.min(...trend.map((d) => d.warmth));
  const span = Math.max(1, rawMax - Math.min(0, rawMin));
  const plotW = Math.max(1, width - padX * 2);
  const plotH = Math.max(1, height - padY * 2);
  const count = trend.length;

  const points: WarmthChartPoint[] = trend.map((d, i) => {
    const x = count === 1 ? width / 2 : padX + (i / (count - 1)) * plotW;
    const ratio = (d.warmth - Math.min(0, rawMin)) / span;
    const y = padY + plotH - ratio * plotH;
    return {
      date: d.date,
      dayLabel: weekdayKo(d.date),
      warmth: d.warmth,
      lit: d.lit,
      shielded: d.shielded,
      x: Math.round(x * 10) / 10,
      y: Math.round(y * 10) / 10,
    };
  });

  const linePath = points.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x} ${p.y}`).join(" ");
  const baseline = height - padY + 4;
  const areaPath =
    points.length > 0
      ? `${linePath} L ${points[points.length - 1].x} ${baseline} L ${points[0].x} ${baseline} Z`
      : "";

  return { points, linePath, areaPath, maxWarmth: rawMax };
}

export async function fetchWeeklyRecap(
  nickname: string,
  weekStart?: string
): Promise<WeeklyRecapDto> {
  const qs = new URLSearchParams({ nickname });
  if (weekStart) qs.set("week", weekStart);
  const res = await fetch(`/api/recap/weekly?${qs.toString()}`, { cache: "no-store" });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    error?: string;
    recap?: WeeklyRecapDto;
  };
  if (!res.ok || !data.ok || !data.recap) {
    throw new Error(data.error ?? "weekly_recap_failed");
  }
  return data.recap;
}
