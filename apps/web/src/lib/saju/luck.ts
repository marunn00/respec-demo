/**
 * 세운(年) · 월운(月) · 일진(日) readings against the 원국, plus the explainable
 * 분야별 점수 model used by computeDailyFortuneV2 / week / month / newyear.
 *
 * Pillars come from @fullstackfamily/manseryeok (절입 기준 연·월주, 일진). 세운은 입춘 기준,
 * 월운은 해당 양력 달 15일 정오의 월주(그 달 대부분을 차지하는 절월)로 대표한다.
 */
import { calculateSaju, getSolarTermsByYear } from "@fullstackfamily/manseryeok";
import type { FiveElement, FullSajuProfile, TenGodName, TwelveStageName } from "@/lib/saju";
import {
  branchIdx,
  chartPositions,
  clamp,
  hashSeed,
  readGanzhi,
  stemIdx,
  tenGodGroupOf,
} from "./core";
import { incomingRelations, type RelationHit } from "./relations";
import { branchStarsFor, gongmangOf, type ShinsalName } from "./shinsal";
import { estimateYongsin, type YongsinEstimate } from "./yongsin";

export type FortuneArea = "wealth" | "love" | "study" | "health" | "social";
export const FORTUNE_AREAS: readonly FortuneArea[] = ["wealth", "love", "study", "health", "social"];
export const FORTUNE_AREA_KO: Record<FortuneArea, string> = {
  wealth: "재물",
  love: "연애",
  study: "학업",
  health: "건강",
  social: "대인",
};

export interface LuckPillarReading {
  scope: "year" | "month" | "day";
  label: string;
  pillar: string;
  hanja: string;
  stemTenGod: TenGodName;
  branchTenGod: TenGodName;
  twelveStage: TwelveStageName;
  stemElement: FiveElement;
  branchElement: FiveElement;
  relations: RelationHit[];
  stars: ShinsalName[];
  gongmang: boolean;
  yongsinSupport: "용신" | "희신" | "기신" | "구신" | "중립";
}

export interface FortuneFactor {
  /** stable i18n-ish key, 예: "tengod_stem_재성" */
  key: string;
  label: string;
  delta: number;
  areas: Array<FortuneArea | "overall">;
}

export interface LuckyItems {
  element: FiveElement;
  color: string;
  colorHex: string;
  number: number;
  direction: string;
}

export interface FortuneScoreResult {
  date: string;
  overall: number;
  scores: Record<FortuneArea, number>;
  factors: FortuneFactor[];
  day: LuckPillarReading;
  lucky: LuckyItems;
  /** 한 줄 조언 템플릿 키 + 문장 */
  adviceKey: string;
  advice: string;
  yongsin: Pick<YongsinEstimate, "yongsin" | "heesin" | "gisin" | "method">;
}

const LUCKY: Record<FiveElement, { color: string; hex: string; numbers: [number, number]; direction: string }> = {
  wood: { color: "초록", hex: "#4f9d69", numbers: [3, 8], direction: "동쪽" },
  fire: { color: "빨강", hex: "#e0605e", numbers: [2, 7], direction: "남쪽" },
  earth: { color: "노랑", hex: "#d9a72f", numbers: [5, 10], direction: "가운데(집 근처)" },
  metal: { color: "흰색", hex: "#c9d3e0", numbers: [4, 9], direction: "서쪽" },
  water: { color: "남색", hex: "#3d5a99", numbers: [1, 6], direction: "북쪽" },
};

function parseYmd(date: string): [number, number, number] {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) throw new Error("invalid_date");
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

function supportOf(y: YongsinEstimate, el: FiveElement): LuckPillarReading["yongsinSupport"] {
  if (el === y.yongsin) return "용신";
  if (el === y.heesin) return "희신";
  if (el === y.gisin) return "기신";
  if (el === y.gusin) return "구신";
  return "중립";
}

function buildReading(
  profile: FullSajuProfile,
  scope: LuckPillarReading["scope"],
  label: string,
  pillar: string,
  y: YongsinEstimate
): LuckPillarReading {
  const s = stemIdx(pillar[0] ?? "");
  const b = branchIdx(pillar[1] ?? "");
  const g = readGanzhi(stemIdx(profile.dayMaster), s, b);
  const gm = gongmangOf(profile.dayPillar);
  return {
    scope,
    label,
    pillar: g.pillar,
    hanja: g.hanja,
    stemTenGod: g.stemTenGod,
    branchTenGod: g.branchTenGod,
    twelveStage: g.twelveStage,
    stemElement: g.stemElement,
    branchElement: g.branchElement,
    relations: incomingRelations(chartPositions(profile), s, b),
    stars: branchStarsFor(profile, b),
    gongmang: gm.branchIdx.includes(b),
    yongsinSupport: supportOf(y, g.stemElement),
  };
}

/** 세운: 그 해 입춘 이후의 연주. */
export function computeYearLuck(profile: FullSajuProfile, year: number): LuckPillarReading {
  const r = calculateSaju(year, 6, 15, undefined, undefined, { clock: "korea-legal" });
  return buildReading(profile, "year", `${year}년 세운`, r.yearPillar, estimateYongsin(profile));
}

/** 월운: 양력 해당 달 15일의 월주(절월). 절입일도 함께 준다. */
export function computeMonthLuck(
  profile: FullSajuProfile,
  year: number,
  month: number
): LuckPillarReading & { jeolName: string | null; jeolDate: string | null } {
  const r = calculateSaju(year, month, 15, undefined, undefined, { clock: "korea-legal" });
  const reading = buildReading(profile, "month", `${year}년 ${month}월 월운`, r.monthPillar, estimateYongsin(profile));
  const jeol = getSolarTermsByYear(year).find((t) => t.type === "jeolgi" && t.month === month) ?? null;
  return {
    ...reading,
    jeolName: jeol ? jeol.name : null,
    jeolDate: jeol ? `${jeol.year}-${String(jeol.month).padStart(2, "0")}-${String(jeol.day).padStart(2, "0")}` : null,
  };
}

/** 일진: 그날의 일주. */
export function computeDayLuck(profile: FullSajuProfile, date: string): LuckPillarReading {
  const [y, m, d] = parseYmd(date);
  const r = calculateSaju(y, m, d, undefined, undefined, { clock: "korea-legal" });
  return buildReading(profile, "day", `${date} 일진`, r.dayPillar, estimateYongsin(profile));
}

const STEM_GROUP_EFFECT: Record<string, Partial<Record<FortuneArea, number>>> = {
  비겁: { social: 8, wealth: -5, health: 4 },
  식상: { love: 8, social: 5, study: 3 },
  재성: { wealth: 12, love: 5 },
  관성: { study: 8, social: 4 },
  인성: { study: 12, health: 6 },
};

const STAGE_STRONG = new Set<TwelveStageName>(["장생", "관대", "건록", "제왕"]);
const STAGE_REST = new Set<TwelveStageName>(["병", "사", "묘", "절"]);

/**
 * 하나의 운 기둥(보통 일진)을 원국에 대어 분야별 점수와 근거(factor)를 만든다.
 * 점수는 base 60에서 근거별 가감 후 25..97로 자른다 (극단적인 0점·100점은 쓰지 않는다).
 */
export function scoreReading(
  profile: FullSajuProfile,
  reading: LuckPillarReading,
  y: YongsinEstimate
): { overall: number; scores: Record<FortuneArea, number>; factors: FortuneFactor[] } {
  const factors: FortuneFactor[] = [];
  const add = (key: string, label: string, delta: number, areas: FortuneFactor["areas"]) => {
    if (delta !== 0) factors.push({ key, label, delta, areas });
  };

  const stemGroup = tenGodGroupOf(reading.stemTenGod);
  const branchGroup = tenGodGroupOf(reading.branchTenGod);
  for (const [which, group, tg, weight] of [
    ["stem", stemGroup, reading.stemTenGod, 1],
    ["branch", branchGroup, reading.branchTenGod, 0.6],
  ] as const) {
    const eff = STEM_GROUP_EFFECT[group];
    for (const area of FORTUNE_AREAS) {
      const v = Math.round((eff[area] ?? 0) * weight);
      add(`tengod_${which}_${group}_${area}`, `${which === "stem" ? "천간" : "지지"} ${tg}(${group})`, v, [area]);
    }
  }
  if (reading.stemTenGod === "겁재") add("geopjae_spend", "겁재: 지출·경쟁 주의", -3, ["wealth"]);
  if (reading.stemTenGod === "편관") add("pyeongwan_pressure", "편관: 부담감", -3, ["health"]);

  // 용신 지원
  const supportDelta = { 용신: 10, 희신: 5, 중립: 0, 구신: -3, 기신: -7 } as const;
  add(`yongsin_stem_${reading.yongsinSupport}`, `천간이 ${reading.yongsinSupport} 오행`, supportDelta[reading.yongsinSupport], ["overall"]);
  const branchSupport = supportOf(y, reading.branchElement);
  add(`yongsin_branch_${branchSupport}`, `지지가 ${branchSupport} 오행`, Math.round(supportDelta[branchSupport] * 0.6), ["overall"]);

  // 12운성
  if (STAGE_STRONG.has(reading.twelveStage)) add(`stage_${reading.twelveStage}`, `12운성 ${reading.twelveStage}: 기운 충만`, 6, ["health", "overall"]);
  else if (STAGE_REST.has(reading.twelveStage)) add(`stage_${reading.twelveStage}`, `12운성 ${reading.twelveStage}: 쉬어 가기`, -4, ["health"]);

  // 일지·월지와의 관계
  for (const rel of reading.relations) {
    const target = rel.positions[1];
    if (target === "일지") {
      if (rel.kind === "육합" || rel.kind === "반합") add(`dayji_${rel.kind}`, `일지와 ${rel.kind}`, 9, ["love", "social"]);
      else if (rel.kind === "육충") add("dayji_충", "일지와 충", -7, ["social", "overall"]);
      else if (rel.kind === "형" || rel.kind === "자형") add("dayji_형", "일지와 형", -4, ["social"]);
      else if (rel.kind === "파" || rel.kind === "해") add(`dayji_${rel.kind}`, `일지와 ${rel.kind}`, -3, ["social"]);
      else if (rel.kind === "원진") add("dayji_원진", "일지와 원진", -4, ["love"]);
      else if (rel.kind === "귀문") add("dayji_귀문", "일지와 귀문", -3, ["health"]);
    } else if (target === "월지") {
      if (rel.kind === "육합" || rel.kind === "반합") add(`wolji_${rel.kind}`, `월지와 ${rel.kind}`, 3, ["overall"]);
      else if (rel.kind === "육충") add("wolji_충", "월지와 충: 환경 변화", -4, ["overall"]);
    } else if (target === "일간") {
      if (rel.kind === "천간합") add("daystem_합", "일간과 천간합", 6, ["love"]);
      else if (rel.kind === "천간충") add("daystem_충", "일간과 천간충", -3, ["social"]);
    }
    if (rel.kind === "삼합") add("samhap", "삼합 완성", 5, ["overall", "social"]);
  }

  // 신살
  for (const s of reading.stars) {
    if (s === "천을귀인") add("star_천을귀인", "천을귀인 날", 6, ["overall", "social"]);
    if (s === "문창귀인") add("star_문창귀인", "문창귀인 날", 8, ["study"]);
    if (s === "도화") add("star_도화", "도화 날", 8, ["love"]);
    if (s === "역마") add("star_역마", "역마 날: 이동·변화", 3, ["social"]);
    if (s === "화개") add("star_화개", "화개 날: 몰입", 4, ["study"]);
  }
  if (reading.gongmang) add("gongmang", "공망 날: 비우고 정리", -4, ["overall"]);

  const overallDelta = factors.filter((f) => f.areas.includes("overall")).reduce((a, f) => a + f.delta, 0);
  const scores = {} as Record<FortuneArea, number>;
  for (const area of FORTUNE_AREAS) {
    const d = factors.filter((f) => f.areas.includes(area)).reduce((a, f) => a + f.delta, 0);
    scores[area] = clamp(Math.round(60 + d + overallDelta * 0.5), 25, 97);
  }
  const mean = FORTUNE_AREAS.reduce((a, k) => a + scores[k], 0) / FORTUNE_AREAS.length;
  const overall = clamp(Math.round(mean + overallDelta * 0.5), 25, 97);
  return { overall, scores, factors };
}

export function luckyItems(y: YongsinEstimate, seed: string): LuckyItems {
  const info = LUCKY[y.yongsin];
  const number = info.numbers[hashSeed(seed) % 2];
  return { element: y.yongsin, color: info.color, colorHex: info.hex, number, direction: info.direction };
}

const ADVICE: Record<string, string> = {
  재성: "오늘은 작은 돈 관리부터 챙기면 뿌듯해지는 날이야. 가계부 한 줄 써 보자.",
  관성: "약속과 마감을 하나씩 지키면 믿음이 쌓이는 날이야. 할 일 세 개만 정해 보자.",
  인성: "배우고 쉬는 게 힘이 되는 날이야. 책 몇 쪽이나 낮잠 15분 어때?",
  식상: "생각을 밖으로 꺼내면 잘 풀리는 날이야. 떠오른 아이디어를 메모해 두자.",
  비겁: "친구랑 함께하면 힘이 나는 날이야. 대신 충동 지출은 한 번 더 생각하자.",
};

export function computeDailyFortuneV2(profile: FullSajuProfile, date: string): FortuneScoreResult {
  const y = estimateYongsin(profile);
  const day = computeDayLuck(profile, date);
  const { overall, scores, factors } = scoreReading(profile, day, y);
  const group = tenGodGroupOf(day.stemTenGod);
  const adviceKey = `advice_${group}`;
  return {
    date,
    overall,
    scores,
    factors,
    day,
    lucky: luckyItems(y, `${profile.dayPillar}|${date}`),
    adviceKey,
    advice: ADVICE[group],
    yongsin: { yongsin: y.yongsin, heesin: y.heesin, gisin: y.gisin, method: y.method },
  };
}

function addDays(date: string, n: number): string {
  const [y, m, d] = parseYmd(date);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return t.toISOString().slice(0, 10);
}

export interface DaySummary {
  date: string;
  pillar: string;
  overall: number;
  topArea: FortuneArea;
}

function summarize(f: FortuneScoreResult): DaySummary {
  const topArea = [...FORTUNE_AREAS].sort((a, b) => f.scores[b] - f.scores[a])[0];
  return { date: f.date, pillar: f.day.pillar, overall: f.overall, topArea };
}

export function computeWeekFortune(profile: FullSajuProfile, startDate: string) {
  const days = Array.from({ length: 7 }, (_, i) => computeDailyFortuneV2(profile, addDays(startDate, i)));
  const summaries = days.map(summarize);
  const best = [...summaries].sort((a, b) => b.overall - a.overall)[0];
  const avg = (area: FortuneArea) => Math.round(days.reduce((a, d) => a + d.scores[area], 0) / days.length);
  return {
    startDate,
    endDate: addDays(startDate, 6),
    days: summaries,
    bestDay: best,
    averages: Object.fromEntries(FORTUNE_AREAS.map((a) => [a, avg(a)])) as Record<FortuneArea, number>,
    overall: Math.round(summaries.reduce((a, d) => a + d.overall, 0) / 7),
  };
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function computeMonthFortune(profile: FullSajuProfile, year: number, month: number) {
  const y = estimateYongsin(profile);
  const monthLuck = computeMonthLuck(profile, year, month);
  const monthScore = scoreReading(profile, monthLuck, y);
  const n = daysInMonth(year, month);
  const days = Array.from({ length: n }, (_, i) =>
    summarize(computeDailyFortuneV2(profile, `${year}-${String(month).padStart(2, "0")}-${String(i + 1).padStart(2, "0")}`))
  );
  const bestDays = [...days].sort((a, b) => b.overall - a.overall || a.date.localeCompare(b.date)).slice(0, 3);
  return { year, month, luck: monthLuck, ...monthScore, days, bestDays };
}

export function computeNewYearFortune(profile: FullSajuProfile, year: number) {
  const y = estimateYongsin(profile);
  const yearLuck = computeYearLuck(profile, year);
  const yearScore = scoreReading(profile, yearLuck, y);
  const months = Array.from({ length: 12 }, (_, i) => {
    const ml = computeMonthLuck(profile, year, i + 1);
    const sc = scoreReading(profile, ml, y);
    return { month: i + 1, pillar: ml.pillar, stemTenGod: ml.stemTenGod, overall: sc.overall, scores: sc.scores };
  });
  return { year, luck: yearLuck, ...yearScore, months };
}
