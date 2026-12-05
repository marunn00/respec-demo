import { describe, expect, it } from "vitest";
import { calculateSaju } from "@fullstackfamily/manseryeok";
import { computeFourPillars } from "@/lib/saju";
import { computeDaewoon } from "@/lib/saju/daewoon";
import { computeGongmang, computeShinsal, gongmangOf } from "@/lib/saju/shinsal";
import { branchPairRelations, chartRelations, stemPairRelations } from "@/lib/saju/relations";
import { chartPositions } from "@/lib/saju/core";
import { estimateYongsin } from "@/lib/saju/yongsin";
import {
  computeDailyFortuneV2,
  computeDayLuck,
  computeMonthFortune,
  computeMonthLuck,
  computeNewYearFortune,
  computeWeekFortune,
  computeYearLuck,
  FORTUNE_AREAS,
} from "@/lib/saju/luck";
import { computeCompatibilityV2 } from "@/lib/saju/compat";
import { buildChartV2 } from "@/lib/saju/chart";

const NOW_2026 = new Date("2026-12-05T12:00:00+09:00");
const idx = (ch: string) => "자축인묘진사오미신유술해".indexOf(ch);

describe("relations tables", () => {
  it("detects 육합·충·형·자형·파·해·원진·귀문 and 천간합·충", () => {
    const kinds = (a: string, b: string) => branchPairRelations(idx(a), idx(b)).map((r) => r.kind);
    expect(kinds("자", "축")).toContain("육합");
    expect(kinds("자", "오")).toContain("육충");
    expect(kinds("인", "사")).toEqual(expect.arrayContaining(["형", "해"]));
    expect(kinds("인", "신")).toEqual(expect.arrayContaining(["육충", "형"]));
    expect(kinds("자", "묘")).toContain("형");
    expect(kinds("진", "진")).toContain("자형");
    expect(kinds("자", "자")).not.toContain("자형");
    expect(kinds("인", "해")).toEqual(expect.arrayContaining(["육합", "파"]));
    expect(kinds("자", "미")).toEqual(expect.arrayContaining(["해", "원진"]));
    expect(kinds("자", "유")).toEqual(expect.arrayContaining(["파", "귀문"]));
    expect(kinds("인", "미")).toContain("귀문");
    expect(kinds("인", "유")).toContain("원진");
    expect(kinds("신", "자")).toContain("반합");
    expect(kinds("신", "진")).not.toContain("반합"); // 왕지(자) 없는 짝은 반합으로 보지 않음
    expect(stemPairRelations(0, 5)[0]).toMatchObject({ kind: "천간합", element: "earth" });
    expect(stemPairRelations(3, 8)[0]).toMatchObject({ kind: "천간합", element: "wood" });
    expect(stemPairRelations(0, 6)[0].kind).toBe("천간충");
    expect(stemPairRelations(4, 5)).toEqual([]);
  });

  it("gongmang by 순 (갑자순 술해 … 갑인순 자축)", () => {
    const g = (p: string) => gongmangOf(p).branchIdx.map((i) => "자축인묘진사오미신유술해"[i]).join("");
    expect(g("갑자")).toBe("술해");
    expect(g("계유")).toBe("술해");
    expect(g("갑술")).toBe("신유");
    expect(g("갑신")).toBe("오미");
    expect(g("갑오")).toBe("진사");
    expect(g("갑진")).toBe("인묘");
    expect(g("갑인")).toBe("자축");
    expect(g("계해")).toBe("자축");
  });
});

/**
 * Golden charts. Pillars cross-checked against @fullstackfamily/manseryeok (KASI 표) and:
 *  A. 1990-08-30 21:00 — existing project golden (tests/lib/saju.test.ts), hand-derived 신살.
 *  B. 1950-06-25 04:00 남 — wiki.onul.works 「대운 (사주팔자)」 worked example: 경인년 임오월 신묘일,
 *     순행, 대운수 4, 계미(4)·갑신(14)·을유(24)… The article gives 경인시; with 1950 Korean summer
 *     time (korea-legal clock) the library reads 03:00 standard → 기축시. We keep the library value.
 *  C. 1945-08-15 남 — same article: 을유년 갑신월, 역행, 대운수 2~3 (we round 2.4 → 2), 계미→임오.
 *  D. 1990-05-15 14:30 — manseryeok README getJeolAround example: 입하 5/6 03:35, 망종 6/6 07:46
 *     → 남 순행 21.7일/3 = 7, 여 역행 9.5일/3 = 3.
 *  E. 2024-02-04 17:00 / 17:30 — 입춘 17:27 boundary (existing golden), 대운수 edge (0 → 1).
 */
describe("golden charts", () => {
  it("A: 1990-08-30 21:00 shinsal, gongmang, relations", () => {
    const p = computeFourPillars("1990-08-30", 21, { birthMinute: 0 });
    expect([p.yearPillar, p.monthPillar, p.dayPillar, p.hourPillar]).toEqual(["경오", "갑신", "정묘", "경술"]);
    const lib = calculateSaju(1990, 8, 30, 21, 0, { clock: "korea-legal", longitude: 127.5 });
    expect(lib.dayPillar).toBe(p.dayPillar);
    expect(lib.hourPillar).toBe(p.hourPillar);

    const stars = computeShinsal(p);
    const find = (name: string) => stars.find((s) => s.name === name);
    expect(find("도화")?.positions).toEqual(["일지"]); // 년지 오(인오술) → 도화 묘
    expect(find("역마")?.positions).toEqual(["월지"]); // → 역마 신
    expect(find("화개")?.positions).toEqual(["시지"]); // → 화개 술
    expect(find("괴강")?.positions).toEqual(["시주"]); // 경술
    expect(find("원진")?.positions).toEqual(["월지", "일지"]); // 신-묘
    expect(find("귀문")?.positions).toEqual(["월지", "일지"]); // 묘-신 (붙은 자리)
    expect(find("천을귀인")).toBeUndefined(); // 정 → 해·유 없음
    expect(find("백호")).toBeUndefined();

    const gm = computeGongmang(p);
    expect(gm.sun).toBe("갑자순");
    expect(gm.branches).toEqual(["술", "해"]);
    expect(gm.positions).toEqual(["시지"]);

    const rel = chartRelations(chartPositions(p));
    expect(rel.some((r) => r.kind === "육합" && r.chars === "묘술")).toBe(true);
    expect(rel.some((r) => r.kind === "반합" && r.chars === "오술")).toBe(true);
    expect(rel.some((r) => r.kind === "천간충" && r.chars === "갑경")).toBe(true);
    expect(rel.some((r) => r.kind === "파" && r.chars === "오묘")).toBe(true);
  });

  it("B: 1950-06-25 04:00 male → 순행 대운수 4 (wiki worked example)", () => {
    const p = computeFourPillars("1950-06-25", 4, { birthMinute: 0 });
    expect([p.yearPillar, p.monthPillar, p.dayPillar]).toEqual(["경인", "임오", "신묘"]);
    expect(p.hourPillar).toBe("기축"); // korea-legal DST, see header
    const d = computeDaewoon(p, "M", { now: NOW_2026 });
    expect(d.direction).toBe("forward");
    expect(d.jeol.name).toBe("소서");
    expect(d.daewoonsu).toBe(4);
    expect(d.pillars.slice(0, 4).map((x) => `${x.pillar}${x.startAge}`)).toEqual([
      "계미4", "갑신14", "을유24", "병술34",
    ]);
    expect(d.pillars[0].startYear).toBe(1954);
    expect(d.pillars).toHaveLength(10);
  });

  it("C: 1945-08-15 male → 역행 from 갑신월, 대운수 2", () => {
    const p = computeFourPillars("1945-08-15", null);
    expect([p.yearPillar, p.monthPillar]).toEqual(["을유", "갑신"]);
    const d = computeDaewoon(p, "M", { now: NOW_2026 });
    expect(d.direction).toBe("backward");
    expect(d.jeol.name).toBe("입추");
    expect(d.daewoonsu).toBe(2);
    expect(d.hourAssumed).toBe(true);
    expect(d.pillars.slice(0, 2).map((x) => x.pillar)).toEqual(["계미", "임오"]);
  });

  it("D: 1990-05-15 14:30 → 남 순행 7, 여 역행 3 (README 절입 예시)", () => {
    const p = computeFourPillars("1990-05-15", 14, { birthMinute: 30 });
    expect(p.yearPillar).toBe("경오");
    const m = computeDaewoon(p, "M", { now: NOW_2026 });
    const f = computeDaewoon(p, "F", { now: NOW_2026 });
    expect(m.direction).toBe("forward");
    expect(m.jeol).toEqual({ name: "망종", at: "1990-06-06 07:46" });
    expect(m.daewoonsu).toBe(7);
    expect(m.preciseStart).toEqual({ years: 7, months: 3 });
    expect(f.direction).toBe("backward");
    expect(f.jeol).toEqual({ name: "입하", at: "1990-05-06 03:35" });
    expect(f.daewoonsu).toBe(3);
    // 월주 신사 → 남 임오, 여 경진
    expect(p.monthPillar).toBe("신사");
    expect(m.pillars[0].pillar).toBe("임오");
    expect(f.pillars[0].pillar).toBe("경진");
    // current highlight for 2026 (만 36세): 남 대운수 7 → 27~36세 index 2
    expect(m.pillars.find((x) => x.isCurrent)?.startAge).toBe(27);
  });

  it("E: 입춘 boundary day changes year stem → direction, and 0-day 대운수 clamps to 1", () => {
    const before = computeFourPillars("2024-02-04", 17, { birthMinute: 0 });
    const after = computeFourPillars("2024-02-04", 17, { birthMinute: 30 });
    expect(before.yearPillar).toBe("계묘");
    expect(after.yearPillar).toBe("갑진");
    expect(computeDaewoon(before, "M").direction).toBe("backward");
    expect(computeDaewoon(after, "M").direction).toBe("forward");
    const fAfter = computeDaewoon(after, "F");
    expect(fAfter.direction).toBe("backward");
    expect(fAfter.jeol.name).toBe("입춘");
    expect(fAfter.daysToJeol).toBeLessThan(0.01);
    expect(fAfter.daewoonsu).toBe(1);
    expect(fAfter.pillars[0].pillar).toBe("을축"); // 병인월 역행
  });

  it("lunar leap month input gives same daewoon as its solar equivalent", () => {
    const lunar = computeFourPillars("2023-02-01", 9, { birthMinute: 30, calendarType: "lunar", isLeapMonth: true });
    const solar = computeFourPillars("2023-03-22", 9, { birthMinute: 30 });
    expect(lunar.solarDate).toBe("2023-03-22");
    expect(computeDaewoon(lunar, "F")).toEqual(computeDaewoon(solar, "F"));
  });

  it("자시 handling stays 야자시 (23:40 keeps the same day pillar) across V2 chart", () => {
    const p = computeFourPillars("1990-08-30", 23, { birthMinute: 40 });
    const chart = buildChartV2(p);
    expect(chart.columns[1].stem?.char).toBe("정");
    expect(chart.columns[1].branch?.char).toBe("묘");
    expect(chart.columns[0].branch?.char).toBe("자");
  });

  it("unknown birth hour → 3-pillar mode everywhere", () => {
    const p = computeFourPillars("1998-05-14", null);
    const chart = buildChartV2(p);
    expect(chart.threePillarMode).toBe(true);
    expect(chart.columns[0]).toMatchObject({ key: "hour", known: false, stem: null });
    expect(chart.notes.join(" ")).toContain("3주");
    const y = estimateYongsin(p);
    expect(y.reasons.join(" ")).toContain("3주");
    expect(computeDaewoon(p, "F").hourAssumed).toBe(true);
    const f = computeDailyFortuneV2(p, "2026-12-05");
    expect(f.overall).toBeGreaterThan(0);
  });
});

describe("yongsin estimate", () => {
  it("재다신약 1990-08-30 21:00 → 비겁(화) 억부, reasons explain", () => {
    const p = computeFourPillars("1990-08-30", 21, { birthMinute: 0 });
    const y = estimateYongsin(p);
    expect(p.strength.band).toBe("신약");
    expect(y.method).toBe("억부");
    expect(y.yongsin).toBe("fire");
    expect(y.heesin).toBe("wood");
    expect(y.gisin).toBe("water");
    expect(y.reasons[1]).toContain("재성");
    expect(y.confidence).toBeGreaterThan(0.4);
  });

  it("picks 조후 for an extreme summer chart without water", () => {
    // Search a deterministic window of hot-season births for a chart with no water and 화+토 ≥ 4.
    let found = null as null | ReturnType<typeof computeFourPillars>;
    for (let d = 0; d < 60 && !found; d++) {
      const t = new Date(Date.UTC(1966, 5, 10 + d));
      const ymd = t.toISOString().slice(0, 10);
      for (const h of [8, 12, 14]) {
        const p = computeFourPillars(ymd, h, { birthMinute: 0 });
        const mb = p.monthPillar[1];
        if (["사", "오", "미"].includes(mb) && p.elements.water === 0 && p.elements.fire + p.elements.earth >= 4) {
          found = p;
          break;
        }
      }
    }
    expect(found).not.toBeNull();
    const y = estimateYongsin(found!);
    expect(y.johuHint).toBe("water");
    expect(y.yongsin).toBe("water");
    expect(y.reasons.join(" ")).toMatch(/조후/);
  });
});

describe("luck readings & fortune V2", () => {
  const p = computeFourPillars("1990-08-30", 21, { birthMinute: 0 });

  it("세운/월운/일진 pillars match the calendar library", () => {
    expect(computeYearLuck(p, 2026).pillar).toBe("병오");
    expect(computeYearLuck(p, 2027).pillar).toBe("정미");
    expect(computeDayLuck(p, "2026-12-05").pillar).toBe("계축");
    expect(computeMonthLuck(p, 2026, 12).pillar).toBe(
      calculateSaju(2026, 12, 15, undefined, undefined, { clock: "korea-legal" }).monthPillar
    );
    const year = computeYearLuck(p, 2026);
    expect(year.stemTenGod).toBe("겁재"); // 정 일간 vs 병
    expect(year.relations.some((r) => r.kind === "반합" || r.kind === "삼합")).toBe(true); // 오 + 원국 술/오
  });

  it("daily V2 is deterministic, bounded and explainable", () => {
    const a = computeDailyFortuneV2(p, "2026-12-05");
    expect(computeDailyFortuneV2(p, "2026-12-05")).toEqual(a);
    expect(a.day.pillar).toBe("계축");
    for (const area of FORTUNE_AREAS) {
      expect(a.scores[area]).toBeGreaterThanOrEqual(25);
      expect(a.scores[area]).toBeLessThanOrEqual(97);
    }
    expect(a.factors.length).toBeGreaterThan(2);
    for (const f of a.factors) expect(Number.isFinite(f.delta)).toBe(true);
    expect(a.lucky.element).toBe(a.yongsin.yongsin);
    expect([2, 7]).toContain(a.lucky.number); // 용신 화 → 2·7
    expect(a.lucky.direction).toBe("남쪽");
    expect(a.advice).toMatch(/[가-힣]/);
    // 계(水) day stem is 정 일간's 편관 → 관성 → 학업 factor present
    expect(a.day.stemTenGod).toBe("편관");
    expect(a.factors.some((f) => f.key.startsWith("tengod_stem_관성_study"))).toBe(true);
  });

  it("week / month / newyear aggregates", () => {
    const w = computeWeekFortune(p, "2026-12-07");
    expect(w.days).toHaveLength(7);
    expect(w.endDate).toBe("2026-12-13");
    const m = computeMonthFortune(p, 2026, 2);
    expect(m.days).toHaveLength(28);
    expect(m.bestDays).toHaveLength(3);
    const ny = computeNewYearFortune(p, 2027);
    expect(ny.luck.pillar).toBe("정미");
    expect(ny.months).toHaveLength(12);
  });
});

describe("compatibility V2", () => {
  it("is symmetric, sums its breakdown and flags 원진/충 cautions", () => {
    const a = computeFourPillars("1998-05-14", 10);
    const b = computeFourPillars("1999-09-21", 14);
    const ab = computeCompatibilityV2(a, b);
    expect(computeCompatibilityV2(b, a)).toEqual(ab);
    expect(ab.total).toBe(ab.breakdown.reduce((s, x) => s + x.score, 0));
    expect(ab.breakdown.map((x) => x.max)).toEqual([30, 25, 25, 20]);
    for (const k of [...ab.strengths, ...ab.cautions]) expect(ab.text[k]).toBeTruthy();
  });

  it("scores 천간합 일간 at full marks", () => {
    // 갑 일간 vs 기 일간: find two dates with those day stems
    const a = computeFourPillars("1990-08-27", 12);
    const b = computeFourPillars("1990-09-01", 12);
    expect([a.dayPillar, b.dayPillar]).toEqual(["갑자", "기사"]);
    const r = computeCompatibilityV2(a, b);
    expect(r.breakdown[0]).toMatchObject({ score: 30, detailKey: "dm_combine" });
    expect(r.strengths).toContain("dm_combine");
  });
});

describe("pet narrative guard", () => {
  it("templates pass the validator and LLM inventions are rejected", async () => {
    const { buildFacts, templateNarrative, validateNarrative, narrateSaju } = await import("@/lib/saju/narrative");
    const p = computeFourPillars("1990-08-30", 21, { birthMinute: 0 });
    const chart = buildChartV2(p);
    const today = computeDailyFortuneV2(p, "2026-12-05");
    const daewoon = computeDaewoon(p, "F", { now: NOW_2026 });
    const b = computeFourPillars("1999-09-21", 14);
    const compat = computeCompatibilityV2(p, b);
    for (const input of [
      { kind: "chart" as const, chart },
      { kind: "today" as const, chart, today },
      { kind: "daewoon" as const, chart, daewoon },
      { kind: "compat" as const, chart, compat, targetName: "지수" },
    ]) {
      const facts = buildFacts(input);
      const text = templateNarrative(input);
      expect(validateNarrative(text, facts)).toBe(text);
      expect(text).not.toMatch(/(습니다|해요|세요)/);
    }
    const facts = buildFacts({ kind: "today", chart, today });
    expect(() => validateNarrative("오늘은 갑자 일진이라 최고야, 진짜 좋아!", facts)).toThrow(/unknown_pillar/);
    expect(() => validateNarrative("오늘 행운 숫자는 42야. 기분 좋게 가자!", facts)).toThrow(/unknown_number/);
    expect(() => validateNarrative("조심해, 오늘은 사고가 날 수도 있어. 집에 있자.", facts)).toThrow(/banned/);
    expect(() => validateNarrative("오늘은 좋은 날입니다. 산책을 해 보세요.", facts)).toThrow(/not_banmal/);
    const r = await narrateSaju({ kind: "today", chart, today });
    expect(r.source).toBe("template");
  });
});
