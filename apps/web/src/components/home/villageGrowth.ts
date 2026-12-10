/**
 * Village growth (2026-12-10): the island starts plain and fills in as the user keeps going.
 * Score = days together + 3 per pet + every pet's level. Thresholds keep day one at level 0.
 */
export const GROWTH_THRESHOLDS = [0, 6, 12, 20, 32] as const;

export const GROWTH_UNLOCKS: Record<number, string> = {
  1: "덤불과 꽃, 가로등이 생겼어요",
  2: "분수와 벤치, 이정표가 생겼어요",
  3: "피크닉 자리가 생겼어요",
  4: "나무가 우거진 마을이 됐어요",
};

export function villageScore(input: { createdAt: string | null | undefined; pets: { level: number }[]; now: Date }): number {
  const start = input.createdAt ? new Date(input.createdAt).getTime() : input.now.getTime();
  const days = Math.max(0, Math.floor((input.now.getTime() - start) / 86_400_000));
  return days + input.pets.length * 3 + input.pets.reduce((s, p) => s + Math.max(0, p.level - 1), 0);
}

export function villageLevel(score: number): number {
  let lv = 0;
  GROWTH_THRESHOLDS.forEach((t, i) => {
    if (score >= t) lv = i;
  });
  return lv;
}

/** Points left until the next level (null at the top). */
export function toNextLevel(score: number): number | null {
  const lv = villageLevel(score);
  return lv >= GROWTH_THRESHOLDS.length - 1 ? null : GROWTH_THRESHOLDS[lv + 1] - score;
}
