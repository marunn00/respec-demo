/**
 * 식단 펫 목표 계산 (순수 함수 · 서버와 클라이언트 공용).
 * LLM은 이 숫자를 만들지 않는다.
 *
 * 기준값 출처: 한국인 영양소 섭취기준. 에너지필요추정량 식과 수분 충분섭취량은 2020 기준값이
 * 들어 있으며, 2025 원문 계수로 바꿀 때는 이 파일의 상수만 고치면 된다.
 */

export type MealSex = "F" | "M";
export type MealMode = "balance" | "maintain" | "lose" | "gain";

export interface MealProfileInput {
  sex: MealSex;
  heightCm: number;
  weightKg: number | null;
  activity: 1 | 2 | 3 | 4;
  mode: MealMode;
  adjustKcal: number;
}

export interface MealTargets {
  eer: number;
  min: number;
  max: number;
  floor: number;
  adjust: number;
  macros: { carbPct: [number, number]; proteinPct: [number, number]; fatPct: [number, number] };
  waterGoalMl: number;
  minor: boolean;
}

/** 감량·증량 모드, 체중 기록, 주간 점검을 막는 기준 (만 나이 19세 미만). */
export const MEAL_ADULT_AGE = 19;

export function ageFromBirthYear(birthYear: number, now = new Date()): number {
  return now.getFullYear() - birthYear;
}

export function isMealMinor(age: number): boolean {
  return age < MEAL_ADULT_AGE;
}

const round10 = (n: number) => Math.round(n / 10) * 10;

// 신체활동계수 (비활동, 저활동, 활동적, 매우 활동적)
const PA = {
  M19: [1, 1.11, 1.25, 1.48],
  F19: [1, 1.12, 1.27, 1.45],
  M18: [1, 1.13, 1.26, 1.42],
  F18: [1, 1.16, 1.31, 1.56],
} as const;

/** 미성년이거나 체중을 입력하지 않았으면 표준체중(BMI 20.5)을 쓴다. */
export function weightForCalc(p: MealProfileInput, age: number, latestKg?: number | null): number {
  if (!isMealMinor(age)) {
    if (latestKg && latestKg > 0) return latestKg;
    if (p.weightKg && p.weightKg > 0) return p.weightKg;
  }
  const h = p.heightCm / 100;
  return Math.round(20.5 * h * h * 10) / 10;
}

export function estimateEer(p: MealProfileInput, age: number, latestKg?: number | null): number {
  const h = p.heightCm / 100;
  const w = weightForCalc(p, age, latestKg);
  const act = Math.min(3, Math.max(0, p.activity - 1));
  if (age >= 19) {
    const pa = (p.sex === "M" ? PA.M19 : PA.F19)[act];
    return p.sex === "M"
      ? 662 - 9.53 * age + pa * (15.91 * w + 539.6 * h)
      : 354 - 6.91 * age + pa * (9.36 * w + 726 * h);
  }
  const pa = (p.sex === "M" ? PA.M18 : PA.F18)[act];
  return p.sex === "M"
    ? 88.5 - 61.9 * age + pa * (26.7 * w + 903 * h) + 25
    : 135.3 - 30.8 * age + pa * (10 * w + 934 * h) + 25;
}

/** 수분 충분섭취량(총량, 2020 기준). */
export function totalWaterAi(sex: MealSex, age: number): number {
  const m = sex === "M";
  if (age <= 18) return m ? 2600 : 2000;
  if (age <= 29) return m ? 2600 : 2100;
  if (age <= 49) return m ? 2500 : 2000;
  if (age <= 64) return m ? 2200 : 1900;
  return m ? 2100 : 1800;
}

export function mealTargets(p: MealProfileInput, age: number, latestKg?: number | null): MealTargets {
  const e = estimateEer(p, age, latestKg);
  const minor = isMealMinor(age);
  // 하한선: 전문가 검토 전 초안
  const floor = minor ? round10(e * 0.7) : round10(Math.max(e * 0.8, p.sex === "M" ? 1500 : 1200));
  let lo: number;
  let hi: number;
  if (p.mode === "lose" && !minor) {
    lo = Math.max(e - 500, floor);
    hi = Math.max(e - 300, floor + 100);
  } else if (p.mode === "gain" && !minor) {
    lo = e + 200;
    hi = e + 300;
  } else {
    lo = e * 0.9;
    hi = e * 1.1;
  }
  const adjust = minor ? 0 : Math.max(-300, Math.min(300, Math.round(p.adjustKcal || 0)));
  lo = Math.max(lo + adjust, floor);
  hi = Math.max(hi + adjust, lo + 100);
  // 액체로 마실 양 = 총 수분 − 음식 속 수분(에너지필요추정량 × 0.53 mL/kcal)
  const waterGoalMl = Math.max(800, Math.round((totalWaterAi(p.sex, age) - e * 0.53) / 50) * 50);
  return {
    eer: round10(e),
    min: round10(lo),
    max: round10(hi),
    floor,
    adjust,
    // 2025 한국인 영양소 섭취기준 에너지적정비율
    macros: { carbPct: [50, 65], proteinPct: [10, 20], fatPct: [15, 30] },
    waterGoalMl,
    minor,
  };
}

/** 하루 합계를 목표와 비교한 상태 (기록 화면의 점 색). */
export function dayStatus(kcal: number, t: MealTargets, count: number): "none" | "under" | "in" | "over" {
  if (count === 0) return "none";
  if (kcal < t.min) return "under";
  if (kcal > t.max) return "over";
  return "in";
}
