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
const TEN_GOD_EASY: Record<string, string> = {
  일간: "내 기운이 그대로 드러나는",
  비견: "내 페이스대로 밀고 가기 좋은",
  겁재: "경쟁심이 살짝 올라오는",
  식신: "하고 싶은 걸 즐기면서 풀어내기 좋은",
  상관: "말과 아이디어가 톡톡 튀는",
  편재: "여기저기 기회가 눈에 띄는",
  정재: "차근차근 챙긴 만큼 돌아오는",
  편관: "할 일이 몰려도 버티면 크는",
  정관: "약속과 규칙을 지키면 인정받는",
  편인: "혼자 생각이 깊어지는",
  정인: "배우고 도움받기 좋은",
};

const STAGE_CAUTION: Record<string, string> = {
  장생: "새로 시작하는 건 좋은데, 한 번에 여러 개 벌이진 마.",
  목욕: "기분 따라 결정이 흔들릴 수 있어. 큰 결정은 하루 묵혀 봐.",
  관대: "자신감이 넘쳐서 말이 앞설 수 있어. 한 번 더 듣고 말하자.",
  건록: "힘이 넘치는 날이라 무리하기 쉬워. 쉬는 시간도 잡아 둬.",
  제왕: "밀어붙이는 힘이 센 날이라 주변 말을 놓치기 쉬워.",
  쇠: "속도가 조금 느려지는 날이야. 마감은 여유 있게 잡아.",
  병: "에너지가 낮은 날이래. 일정은 꼭 필요한 것만 남겨.",
  사: "마무리하기 좋은 날이라 새 일은 내일로 미뤄도 돼.",
  묘: "모아 두기 좋은 날이라 돈 쓰는 건 한 번 더 생각해.",
  절: "끊어 낼 건 끊기 좋은 날이야. 미련 남는 약속은 정리해.",
  태: "구상하기 좋은 날이라 실행은 작게만 해 봐.",
  양: "준비하는 날이야. 서두르면 놓치는 게 생겨.",
};

/** Picks a tip that fits the time of day (no "아침 산책" in the evening). */
function tipFor(tips: string, at: Date): string {
  const list = tips.split(",").map((t) => t.trim()).filter(Boolean);
  const hour = Number(new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Seoul", hour: "numeric", hourCycle: "h23" }).format(at));
  const fit = list.filter((t) => (hour >= 11 ? !/아침/.test(t) : true));
  return fit[0] ?? list[0] ?? tips;
}

/** Compact UI copy from the same elements/stage as the spoken reading. */
export function sajuSurfaceGuidance(saju: Pick<SajuProfile, "yongshin" | "lacking">, f: DailyFortuneSummary, at: Date) {
  const shortCaution: Record<string, string> = {
    장생: "한 번에 여러 일을 벌이진 마.", 목욕: "큰 결정은 하루 묵혀 봐.", 관대: "한 번 더 듣고 말하자.",
    건록: "쉬는 시간도 잡아 둬.", 제왕: "주변 말에도 귀를 기울여 봐.", 쇠: "마감은 여유 있게 잡아.",
    병: "일정은 꼭 필요한 것만 남겨.", 사: "새 일은 내일로 미뤄도 돼.", 묘: "돈 쓰는 건 한 번 더 생각해.",
    절: "미련 남는 약속은 정리해.", 태: "실행은 작게만 해 봐.", 양: "서두르지 말고 준비부터 해.",
  };
  return { focus: tipFor(ELEMENT_ACTION_TIPS[saju.yongshin ?? saju.lacking], at).replace(/·/g, "이나 "), caution: shortCaution[f.twelveStage] ?? "한 번에 여러 일을 벌이진 마." };
}

/**
 * Direct answer to a saju question from the deterministic reading (QA P1-4). The shape follows the
 * question: a quick "오늘 어때", a fuller "풀이", or "조심할 거". 반말, ≤3 short sentences, no numbers.
 */
export function sajuAnswer(
  saju: Pick<SajuProfile, "yongshin" | "lacking">,
  f: DailyFortuneSummary | null,
  question = "",
  at: Date = new Date(),
  dayLabel = "오늘"
): string {
  const boost = saju.yongshin ?? saju.lacking;
  const tip = tipFor(ELEMENT_ACTION_TIPS[boost], at);
  if (!f) {
    return `너한테는 ${ELEMENT_EASY_LABELS[boost]} 기운이 힘이 돼. ${dayLabel}은 ${tip}부터 해 보자.`;
  }
  const focus = f.yongshinMatch
    ? "미뤄 둔 일이나 중요한 결정을 밀고 나가기 좋대."
    : f.missingMatch
      ? "평소 부족한 기운이 채워지는 날이래. 하고 싶던 일 하나 해 보자."
      : "꼭 끝내고 싶은 일 하나만 깔끔하게 마무리해 보자.";
  const relationCaution =
    f.dayBranchRelation === "일정 변수 챙기기 좋은 날"
      ? "약속이나 이동 시간이 바뀔 수 있으니 여유 있게 잡아 둬."
      : f.dayBranchRelation === "사람 만나기 좋은 날"
        ? "사람 일은 걱정 없어. 먼저 안부를 건네 보면 더 좋아."
        : null;
  const stageCaution = STAGE_CAUTION[f.twelveStage] ?? "한꺼번에 여러 일을 벌이지만 않으면 괜찮아.";
  const tenGod = TEN_GOD_EASY[f.stemTenGod] ?? "";

  if (/(조심|주의|피해|나쁜|안\s*좋|걱정)/.test(question)) {
    return relationCaution ? `${stageCaution} ${relationCaution}` : stageCaution;
  }
  if (/(풀이|자세히|왜|설명|분석)/.test(question)) {
    const lead = tenGod ? `${dayLabel}은 ${f.dayPillar}일이라 ${tenGod} 날이야.` : `${dayLabel}은 ${f.dayPillar}일이야.`;
    return `${lead} 키워드는 ${rae(f.theme)}. ${focus} ${tip} 같은 걸 해 보면 기운이 잘 맞아.`;
  }
  return `${dayLabel} 키워드는 ${rae(f.theme)}. ${focus} ${tip} 같은 걸 해 보면 좋아.`;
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
