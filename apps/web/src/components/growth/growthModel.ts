import type { Rarity } from "@/lib/types";

export const FORM_STAGES: { stage: 1 | 2 | 3; label: string; title: string }[] = [
  { stage: 1, label: "Form I", title: "기본형" },
  { stage: 2, label: "Form II", title: "성장형" },
  { stage: 3, label: "Form III", title: "각성형" },
];

export const RARITY_KO: Record<Rarity, string> = {
  common: "커먼",
  rare: "레어",
  epic: "에픽",
  shiny: "샤이니",
};

export function bondStageTitle(bondLevel: number): string {
  if (bondLevel >= 9) return "오래 함께할 단짝";
  if (bondLevel >= 7) return "든든한 친구";
  if (bondLevel >= 5) return "마음이 통하는 사이";
  if (bondLevel >= 3) return "익숙해진 사이";
  return "다정한 시작";
}

export function progressPercent(current: number, remainingToNext: number): number {
  const safeCur = Math.max(0, current);
  const safeRem = Math.max(0, remainingToNext);
  const total = safeCur + safeRem;
  if (total <= 0) return 100;
  return Math.min(100, Math.max(0, Math.round((safeCur / total) * 100)));
}

export function formatKstShortDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const k = new Date(d.getTime() + 9 * 3600_000);
  return `${k.getUTCMonth() + 1}월 ${k.getUTCDate()}일`;
}
