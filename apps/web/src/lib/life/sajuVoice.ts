/**
 * Pet-voice (반말, short, no numbers) lines built from the deterministic saju results, plus the
 * persisted chat-card shapes (QA P1-1/P1-3/P1-4). Cards may hold details; bubbles stay short.
 */
import type { DailyFortuneSummary, SajuReadingReport } from "../sajuMeta";
import { ELEMENT_ACTION_TIPS, ELEMENT_EASY_LABELS } from "../sajuMeta";
import type { SajuProfile } from "../sajuMeta";
import type { WeatherCard } from "../weather/petCopy";

export type ChatCard =
  | { kind: "saju"; headline: string; summary: string; fortune: DailyFortuneSummary | null }
  | { kind: "meal_saved"; slot: string; items: { name: string; portion: number }[]; kcal?: number }
  | WeatherCard;

function hasBatchim(word: string): boolean {
  const code = word.trim().slice(-1).charCodeAt(0);
  if (code < 0xac00 || code > 0xd7a3) return false;
  return (code - 0xac00) % 28 !== 0;
}

/** "X래" / "X이래" (reported speech). */
function rae(word: string): string {
  return `${word}${hasBatchim(word) ? "이래" : "래"}`;
}

/** One short morning line; the card carries the details. */
export function sajuMorningLine(f: DailyFortuneSummary | null): string {
  if (!f) return "좋은 아침이야. 오늘 기운 카드 가져왔어.";
  return `좋은 아침이야. 오늘 키워드는 ${rae(f.theme)}.`;
}

export function sajuCard(input: {
  report?: Pick<SajuReadingReport, "headline"> | null;
  summaryText: string;
  fortune: DailyFortuneSummary | null;
}): ChatCard {
  return {
    kind: "saju",
    headline: input.report?.headline ?? input.fortune?.theme ?? "오늘의 기운",
    summary: input.summaryText,
    fortune: input.fortune,
  };
}

/** First item of a "a, b, c" tip list. */
function firstTip(tips: string): string {
  return tips.split(",")[0]?.trim() ?? tips;
}

/**
 * Direct answer to a saju question from the deterministic reading (QA P1-4): flow, what to
 * lean into, what to watch out for, one routine. 반말, ≤3 short sentences, no jargon or numbers.
 */
export function sajuAnswer(
  saju: Pick<SajuProfile, "yongshin" | "lacking">,
  f: DailyFortuneSummary | null,
  question = ""
): string {
  const boost = saju.yongshin ?? saju.lacking;
  const tip = firstTip(ELEMENT_ACTION_TIPS[boost]);
  if (!f) {
    return `너한테는 ${ELEMENT_EASY_LABELS[boost]} 기운이 힘이 돼. 오늘은 ${tip}부터 해 보자.`;
  }
  const focus = f.yongshinMatch
    ? "미뤄 둔 일이나 중요한 결정을 밀고 나가기 좋대."
    : f.missingMatch
      ? "평소 부족한 기운이 채워지는 날이래. 하고 싶던 일 하나 해 보자."
      : "꼭 끝내고 싶은 일 하나만 깔끔하게 마무리해 보자.";
  const caution =
    f.dayBranchRelation === "일정 변수 챙기기 좋은 날"
      ? "약속이나 이동 시간이 바뀔 수 있으니 여유 있게 잡아 둬."
      : f.dayBranchRelation === "사람 만나기 좋은 날"
        ? "조심할 건 크게 없어. 먼저 안부를 건네 보면 더 좋아."
        : "한꺼번에 여러 일을 벌이지만 않으면 괜찮아.";
  const asksCaution = /(조심|주의|피해|나쁜|안 좋)/.test(question);
  const lead = `오늘 키워드는 ${rae(f.theme)}.`;
  return asksCaution ? `${lead} ${caution} ${focus}` : `${lead} ${focus} ${tip} 같은 걸 해 보면 좋아.`;
}

/** Compatibility in words, never a score (QA P1-14). */
export function compatWords(score: number): string {
  if (score >= 80) return "아주 잘 맞는 편";
  if (score >= 65) return "잘 맞는 편";
  if (score >= 50) return "서로 맞춰 가면 좋은 편";
  return "다른 점이 많아서 배려가 필요한 편";
}

export function parseCard(raw: string | null | undefined): ChatCard | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as ChatCard;
    return v && (v.kind === "saju" || v.kind === "meal_saved" || v.kind === "weather") ? v : null;
  } catch {
    return null;
  }
}
