/**
 * Ported from eunji's exercise-pet prototype (branch eunji, docs/prototypes/exercise-pet).
 *
 * 운동 펫 규칙 (결정론, 순수 함수). 프로토타입 "1. 규칙" + "3. 서버 계산"을 그대로 옮겼다.
 *   원칙: 목표치·보상·난이도는 규칙이 정한다. LLM은 답변과 의도(JSON)만 만든다.
 *   설정은 탭 3번, 하루는 버튼 1개.
 *
 * 날짜는 모두 서울 기준 "YYYY-MM-DD" (src/lib/life/clock.ts). 브라우저 시간은 쓰지 않는다.
 */
import { shiftKstDate } from "../life/clock";

/* ───────── 1. 규칙: 기획서 표 그대로 ───────── */

export type ExerciseSport = "gym" | "run" | "home" | "custom";
export type StartAnswer = "none" | "some" | "often";
export type ExerciseKind = "main" | "planB";

/** 종목 버튼 3개 + 기타 직접 입력 (프로토타입: 걷기는 '홈트/걷기'에 들어 있다). */
export const SPORTS: readonly (readonly [Exclude<ExerciseSport, "custom">, string])[] = [
  ["gym", "헬스장"],
  ["run", "러닝"],
  ["home", "홈트/걷기"],
];
export const START_ANSWERS: readonly (readonly [StartAnswer, string])[] = [
  ["none", "거의 안 해"],
  ["some", "가끔 해"],
  ["often", "자주 해"],
];
/** 지금 얼마나 하는지 → 시작 단계 + 주간 횟수 */
export const START: Record<StartAnswer, { level: number; weekly: number }> = {
  none: { level: 2, weekly: 2 },
  some: { level: 3, weekly: 3 },
  often: { level: 4, weekly: 3 },
};
/** 6단계 사다리. run은 km, 나머지는 분. */
export const LADDER: Record<ExerciseSport, readonly number[]> = {
  gym: [10, 20, 30, 40, 50, 60],
  run: [1, 1.5, 2, 3, 4, 5],
  home: [5, 10, 15, 20, 25, 30],
  custom: [10, 20, 30, 40, 50, 60],
};
export const MAX_LEVEL = 6;
export const MAX_WEEKLY = 7;
/** 플랜 B: 모두 3분 이하, 모두에게 같은 후보 */
export const PLAN_B = ["앉아서 팔 뻗기 10번", "천천히 스트레칭 3분", "편하게 걷기 3분"] as const;
export const PLAN_B_MINUTES = 3;

/**
 * 프로토타입 보상: 메인 20XP·10코인 / 플랜 B 10XP·5코인 (하루 한 번, 플랜 B 뒤 메인은 차액).
 *
 * 우리 성장 단위로 옮기는 법 (2026-12-11 결정):
 *  - 프로토타입은 100XP마다 1레벨, Lv5 → 형태 II, Lv10 → 형태 III.
 *  - 우리 앱은 50XP마다 1레벨 (pets.computeLevelFromXp), 진화도 Lv5 → II, Lv10 → III (evolution.ts).
 *  - 그래서 XP는 절반으로 넣는다 (메인 10 / 플랜 B 5) → 같은 횟수를 하면 같은 레벨·같은 형태에 닿는다.
 *  - 코인은 우리 포인트로 그대로 (메인 10P / 플랜 B 5P). 유대(bond)는 우리 XP와 같게.
 *  - 운동 펫은 주 단위 규칙만 쓴다: 일일 스트릭(pet.streak)을 건드리지 않고, 쉬어도 깎는 것이 없다.
 *    난이도를 낮춰도 펫은 작아지지 않는다 (XP·레벨은 늘기만 한다).
 */
export const REWARD: Record<ExerciseKind, { xp: number; coins: number }> = {
  main: { xp: 20, coins: 10 },
  planB: { xp: 10, coins: 5 },
};
export function toOurProgress(r: { xp: number; coins: number }): { xp: number; bondXp: number; points: number } {
  return { xp: Math.round(r.xp / 2), bondXp: Math.round(r.xp / 2), points: r.coins };
}

export const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));

export function unitOf(sport: ExerciseSport): "km" | "min" {
  return sport === "run" ? "km" : "min";
}
export function goalAmount(sport: ExerciseSport, level: number): string {
  const v = LADDER[sport][clamp(level, 1, MAX_LEVEL) - 1];
  return sport === "run" ? `${v}km` : `${v}분`;
}
export function goalText(sport: ExerciseSport, name: string, level: number): string {
  return `${name} ${goalAmount(sport, level)}`;
}
export function goalHint(sport: ExerciseSport): string | null {
  return sport === "run" ? "걷다 뛰어도 인정" : sport === "home" ? "아무거나" : null;
}
export function sportLabel(sport: ExerciseSport): string {
  return SPORTS.find((s) => s[0] === sport)?.[1] ?? "운동";
}
export function isSport(v: unknown): v is ExerciseSport {
  return v === "gym" || v === "run" || v === "home" || v === "custom";
}
export function isStartAnswer(v: unknown): v is StartAnswer {
  return v === "none" || v === "some" || v === "often";
}

/* ───────── 날짜 (서울 날짜 키) ───────── */

export const shift = (k: string, n: number) => shiftKstDate(k, n);
export function diffDays(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 864e5);
}
/** 월요일 시작 */
export function weekStart(k: string): string {
  const dow = new Date(`${k}T12:00:00Z`).getUTCDay();
  return shift(k, -((dow + 6) % 7));
}

/* ───────── 3. 서버 계산 ───────── */

export interface DayLike {
  date: string;
  done: string | null; // null | "main" | "planB"
  sick: boolean;
}

export interface WeekStat {
  start: string;
  done: number;
  sick: number;
  light: number;
  target: number;
}

/**
 * 한 주(월~일) 집계. 아프면 이번 주 횟수 −1 (아픈 날마다), 단 이미 한 횟수보다 낮아지지 않는다.
 */
export function weekOf(days: ReadonlyMap<string, DayLike>, start: string, weekly: number): WeekStat {
  let done = 0;
  let sick = 0;
  let light = 0;
  for (let i = 0; i < 7; i++) {
    const d = days.get(shift(start, i));
    if (!d) continue;
    if (d.done) done++;
    if (d.sick) sick++;
    if (d.done === "planB") light++;
  }
  const target = Math.max(0, weekly - sick, Math.min(done, weekly));
  return { start, done, sick, light, target };
}

/** 연속 일수 대신 연속 주. 목표가 0번이 된 주는 끊지 않고 넘어간다. 이번 주는 채웠을 때만 센다. */
export function streakWeeks(days: ReadonlyMap<string, DayLike>, weekly: number, startDate: string, today: string): number {
  let n = 0;
  const ws = weekStart(today);
  const first = weekStart(startDate);
  for (let w = shift(ws, -7); w >= first; w = shift(w, -7)) {
    const x = weekOf(days, w, weekly);
    if (x.target === 0) continue;
    if (x.done >= x.target) n++;
    else break;
  }
  const cur = weekOf(days, ws, weekly);
  if (cur.target > 0 && cur.done >= cur.target) n++;
  return n;
}

/** 마지막으로 운동한 날(없으면 시작일)부터 7일 이상이면 '복귀 첫날' → 플랜 B로 시작. */
export function lastDoneBefore(days: Iterable<DayLike>, today: string): string | null {
  let last: string | null = null;
  for (const d of days) if (d.date < today && d.done && (!last || d.date > last)) last = d.date;
  return last;
}
export function isReturnDay(lastDone: string | null, startDate: string, today: string): boolean {
  return diffDays(lastDone ?? startDate, today) >= 7;
}

/* ───────── 2주 난이도 제안 ①~④ ───────── */

export type SuggestionChange = "level-1" | "weekly-1" | "level+1";
export const SUGGEST_MSG: Record<1 | 2 | 3 | 4, string> = {
  1: "조금 줄여서 천천히 해 볼까?",
  2: "더 가볍게 해 볼까?",
  3: "목표를 조금 줄여 볼까?",
  4: "요즘 잘하던데, 조금 늘려 볼까?",
};

export interface PlanLike {
  level: number;
  weekly: number;
  basisDate: string;
  painHold: boolean;
  noUpUntil: string | null;
  lastAskDate: string | null;
}

/**
 * 지난 두 주(이번 주 제외, 월~일)를 보고 표의 위에서부터 하나만.
 *  ① 아파서 쉰 날이 있었다 → 줄이기
 *  ② 두 주 모두 못 채웠다 → 줄이기
 *  ③ 절반 이상이 플랜 B → 줄이기
 *  ④ 두 주 모두 메인으로 채웠다 → 늘리기 (최고 단계 아님, '늘리기' 거절 뒤 4주 지남)
 * 판단 구간은 basisDate(복귀 첫날이면 다시 시작) 이후만.
 */
export function evaluateSuggestion(plan: PlanLike, days: ReadonlyMap<string, DayLike>, today: string): { rule: 1 | 2 | 3 | 4; change: SuggestionChange } | null {
  const ws = weekStart(today);
  const w1 = weekOf(days, shift(ws, -14), plan.weekly);
  const w2 = weekOf(days, shift(ws, -7), plan.weekly);
  if (w1.start < weekStart(plan.basisDate)) return null;
  const down: SuggestionChange | null = plan.level > 1 ? "level-1" : plan.weekly > 1 ? "weekly-1" : null;
  const total = w1.done + w2.done;
  const light = w1.light + w2.light;
  if (w1.sick + w2.sick > 0) return down && { rule: 1, change: down };
  if (w1.done < w1.target && w2.done < w2.target) return down && { rule: 2, change: down };
  if (total > 0 && light * 2 >= total) return down && { rule: 3, change: down };
  if (w1.target > 0 && w2.target > 0 && w1.done >= w1.target && w2.done >= w2.target && light === 0) {
    if (plan.level >= MAX_LEVEL || (plan.noUpUntil && plan.noUpUntil > today)) return null;
    return { rule: 4, change: "level+1" };
  }
  return null;
}

/** 열린 제안은 7일 동안 안 누르면 '무시'로 보고 유지. */
export function isAskExpired(askDate: string, today: string): boolean {
  return diffDays(askDate, today) >= 7;
}
/** 새 제안을 물어도 되는가: 통증으로 멈춘 동안은 안 묻고, 2주에 한 번 이내. */
export function canAsk(plan: PlanLike, today: string): boolean {
  if (plan.painHold) return false;
  return !(plan.lastAskDate && diffDays(plan.lastAskDate, today) < 14);
}

/** 제안 응답 → 바뀔 값. '늘려 볼까?'를 거절하면 4주(28일) 동안 다시 묻지 않는다. */
export function answerPatch(plan: Pick<PlanLike, "level" | "weekly">, change: SuggestionChange, yes: boolean, today: string): Partial<PlanLike> {
  if (yes) {
    if (change === "level+1") return { level: Math.min(MAX_LEVEL, plan.level + 1) };
    if (change === "level-1") return { level: Math.max(1, plan.level - 1) };
    return { weekly: Math.max(1, plan.weekly - 1) };
  }
  return change === "level+1" ? { noUpUntil: shift(today, 28) } : {};
}

/** 쉽게/어렵게/횟수 (플랜 카드·대화). 바뀌지 않으면 null. */
export function adjustPatch(plan: Pick<PlanLike, "level" | "weekly">, action: "easier" | "harder" | "weekly", weekly?: number): Partial<PlanLike> | null {
  if (action === "weekly") {
    const w = clamp(Math.round(Number(weekly)), 1, MAX_WEEKLY);
    return Number.isFinite(w) ? { weekly: w } : null;
  }
  const lv = clamp(plan.level + (action === "harder" ? 1 : -1), 1, MAX_LEVEL);
  return lv === plan.level ? null : { level: lv };
}

/* ───────── 보상: 하루 한 번, 플랜 B 뒤 메인은 차액 ───────── */

/** 이미 받은 것(doneBefore)과 이번 인증 종류(kind) → 줄 보상. 줄 게 없으면 null. */
export function rewardDiff(doneBefore: string | null, kind: ExerciseKind): { xp: number; coins: number } | null {
  if (doneBefore === "main") return null;
  if (doneBefore === "planB" && kind === "planB") return null;
  const prev = doneBefore === "planB" ? REWARD.planB : { xp: 0, coins: 0 };
  return { xp: REWARD[kind].xp - prev.xp, coins: REWARD[kind].coins - prev.coins };
}

/* ───────── 저녁 말 걸기 ───────── */

/** 18시 이후 하루 한 번. 이번 주를 채웠거나, 이미 인증/쉬는 날이거나, 7일 이상 쉬었으면 말 걸지 않음. */
export function nudgeDue(input: {
  hour: number;
  todayDone: boolean;
  todaySick: boolean;
  painHold: boolean;
  week: Pick<WeekStat, "done" | "target">;
  gapDays: number;
}): boolean {
  return (
    input.hour >= 18 &&
    !input.todayDone &&
    !input.todaySick &&
    !input.painHold &&
    input.week.done < input.week.target &&
    input.gapDays < 7
  );
}
