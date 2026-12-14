import { PLAN_TUNING } from "./tuning.mjs";
import { isKoreanHoliday, weekdayOf, addDays } from "./holidays-kr.mjs";

export const PERSONALITY_PRESETS = {
  crammer: {
    blockMin: 15,
    blockMax: 25,
    dailyCards: 2,
    layer1Visible: 2,
    bufferRatio: 0,
  },
  steady: {
    blockMin: 45,
    blockMax: 45,
    dailyCards: 3,
    layer1Visible: 3,
    bufferRatio: PLAN_TUNING.STEADY_BUFFER_RATIO,
  },
  deep_focus: {
    blockMin: 60,
    blockMax: 90,
    otherMin: 15,
    dailyCards: 2,
    layer1Visible: 2,
    bufferRatio: 0,
  },
  recovery: {
    blockMin: 10,
    blockMax: 15,
    dailyCards: 1,
    layer1Visible: 1,
    bufferRatio: 0,
  },
};

export const DIAGNOSIS_QUESTIONS_KO = [
  {
    id: "q1",
    prompt: "시험이나 마감은 보통 언제 시작해?",
    options: [
      { id: "two_weeks", label: "2주 전부터 조금씩" },
      { id: "one_week", label: "1주 전부터" },
      { id: "last_days", label: "2~3일 전 몰아서" },
    ],
  },
  {
    id: "q2",
    prompt: "한 번 앉으면 얼마나 편하게 집중돼?",
    options: [
      { id: "short", label: "15~25분 짧게" },
      { id: "standard", label: "45분 표준" },
      { id: "long", label: "좋아하는 건 60~90분 쭉" },
    ],
  },
  {
    id: "q3",
    prompt: "계획이 하루 밀리면 어떤 기분이야?",
    options: [
      { id: "guilt", label: "다 접고 싶음" },
      { id: "continue", label: "다음 날 이어 함" },
      { id: "binge", label: "몰아서 해결" },
    ],
  },
  {
    id: "q4",
    prompt: "요즘 제일 재밌거나 더 파고 싶은 과목은?",
    options: [
      { id: "math", label: "수학", favorite: "수학", weak: "영어" },
      { id: "cs", label: "코딩", favorite: "코딩", weak: "영어" },
      { id: "science", label: "과학", favorite: "과학", weak: "사회" },
      { id: "english", label: "영어", favorite: "영어", weak: "수학" },
      { id: "korean", label: "국어", favorite: "국어", weak: "수학" },
    ],
  },
];

const SCORE = {
  two_weeks: { steady: 2 },
  one_week: { steady: 1, crammer: 1 },
  last_days: { crammer: 3 },
  short: { crammer: 1, recovery: 1 },
  standard: { steady: 2 },
  long: { deep_focus: 4 },
  guilt: { recovery: 3 },
  continue: { steady: 1 },
  binge: { crammer: 2 },
};

function diffDays(from, to) {
  const [ay, am, ad] = from.split("-").map(Number);
  const [by, bm, bd] = to.split("-").map(Number);
  const a = Date.UTC(ay, am - 1, ad);
  const b = Date.UTC(by, bm - 1, bd);
  return Math.round((b - a) / 86_400_000);
}

export function daysBetween(from, to) {
  if (!from || !to) return null;
  return diffDays(String(from).slice(0, 10), String(to).slice(0, 10));
}

export function detectPeriodMode({
  dateStr,
  weekday = weekdayOf(dateStr),
  examDate = null,
  isVacation = false,
  fixedMinutesToday = 0,
  recentOverworkDays = 0,
} = {}) {
  const holiday = isKoreanHoliday(dateStr);
  const daysUntil = examDate ? daysBetween(dateStr, examDate) : null;
  const weekend = weekday === 0 || weekday === 6;
  if (holiday.isHoliday) {
    return { mode: "holiday_recovery", phase: null, daysUntil, holidayName: holiday.name, weekday };
  }
  if (Number(fixedMinutesToday) >= PLAN_TUNING.ACADEMY_HEAVY_MIN) {
    return { mode: "academy_heavy", phase: null, daysUntil, holidayName: null, weekday };
  }
  if (weekend || Number(recentOverworkDays) >= PLAN_TUNING.OVERWORK_DAYS) {
    return { mode: "holiday_recovery", phase: null, daysUntil, holidayName: holiday.name, weekday };
  }
  if (isVacation) {
    return { mode: "vacation", phase: null, daysUntil, holidayName: null, weekday };
  }
  if (daysUntil !== null && daysUntil >= 0 && daysUntil <= PLAN_TUNING.EXAM_D14_DAYS) {
    return {
      mode: "exam",
      phase: daysUntil <= PLAN_TUNING.EXAM_D7_DAYS ? "d7" : "d14",
      daysUntil,
      holidayName: null,
      weekday,
    };
  }
  return { mode: "semester", phase: null, daysUntil, holidayName: null, weekday };
}

export function modeLabelKo(modeInfo, favoriteSubject = "수학") {
  if (!modeInfo) return "평시 학기";
  if (modeInfo.mode === "exam") return `시험 대비 D-${modeInfo.daysUntil}, ${favoriteSubject} 몰입일`;
  if (modeInfo.mode === "vacation") return "방학 리듬";
  if (modeInfo.mode === "holiday_recovery") return modeInfo.holidayName ? `휴일 회복, ${modeInfo.holidayName}` : "휴일 회복";
  if (modeInfo.mode === "academy_heavy") return "학원 과밀일";
  return "평시 학기";
}

export function diagnosePersonality(answers = {}) {
  const scores = { crammer: 0, steady: 0, deep_focus: 0, recovery: 0 };
  for (const key of ["q1", "q2", "q3", "startTiming", "focusSpan", "missFeeling"]) {
    const choice = answers[key];
    const row = SCORE[choice];
    if (!row) continue;
    for (const [name, value] of Object.entries(row)) scores[name] += value;
  }
  const ranked = Object.entries(scores).sort((a, b) => b[1] - a[1]);
  let personality = ranked[0][1] > 0 ? ranked[0][0] : "steady";
  const top = ranked[0][1];
  const tied = ranked.filter((row) => row[1] === top).map((row) => row[0]);
  if (tied.length > 1) {
    const focus = answers.q2 || answers.focusSpan;
    const miss = answers.q3 || answers.missFeeling;
    const start = answers.q1 || answers.startTiming;
    if (tied.includes("deep_focus") && focus === "long") personality = "deep_focus";
    else if (tied.includes("recovery") && miss === "guilt") personality = "recovery";
    else if (tied.includes("crammer") && start === "last_days") personality = "crammer";
    else personality = tied.includes("steady") ? "steady" : tied[0];
  }
  const subjectChoice = DIAGNOSIS_QUESTIONS_KO[3].options.find((opt) => opt.id === answers.q4 || opt.id === answers.favorite);
  const favoriteSubject = answers.favoriteSubject || subjectChoice?.favorite || "수학";
  const weakSubject = answers.weakSubject || subjectChoice?.weak || "영어";
  return {
    personality,
    preset: PERSONALITY_PRESETS[personality],
    scores,
    favoriteSubject,
    weakSubject,
  };
}

function consecutiveDays(dates) {
  const uniq = [...new Set(dates)].sort();
  let best = 0;
  let run = 0;
  let prev = null;
  for (const dateStr of uniq) {
    if (prev && daysBetween(prev, dateStr) === 1) run += 1;
    else run = 1;
    best = Math.max(best, run);
    prev = dateStr;
  }
  return best;
}

export function evaluateSevenDayDrift(recentBlocks = [], currentPersonality = "steady") {
  const attempted = recentBlocks.filter((block) => block.status === "completed" || block.status === "skipped");
  const aborted = attempted.filter(
    (block) => block.status === "skipped" || (Number(block.plannedMin) > 0 && Number(block.actualMin) < Number(block.plannedMin) * 0.5),
  );
  const abortRate = attempted.length ? aborted.length / attempted.length : 0;
  if (currentPersonality === "steady" && attempted.length >= 3 && abortRate >= 0.4) {
    return {
      suggest: true,
      nextPersonality: "steady",
      nextBlockMin: 25,
      reasonKo: "최근 7일 중단이 40%를 넘어서, 블록을 25분으로 낮추는 쪽을 제안해.",
    };
  }
  if (currentPersonality === "recovery") {
    const streak = consecutiveDays(recentBlocks.filter((block) => block.status === "completed").map((block) => block.date));
    if (streak >= 5) {
      return {
        suggest: true,
        nextPersonality: "recovery",
        nextBlockMin: 25,
        reasonKo: "5일 이어 착수했어. 다음엔 25분 블록으로 한 단계만 올려 볼 수 있어.",
      };
    }
  }
  if (currentPersonality === "crammer") {
    const longDone = recentBlocks.filter((block) => block.status === "completed" && Number(block.actualMin) >= 45);
    if (longDone.length >= 3) {
      return {
        suggest: true,
        nextPersonality: "steady",
        nextBlockMin: 45,
        reasonKo: "45분 블록을 여러 번 끝까지 했어. 계획형 리듬으로 올려 볼까?",
      };
    }
  }
  return { suggest: false, nextPersonality: currentPersonality, nextBlockMin: null, reasonKo: "아직 성향을 바꿀 신호는 없어." };
}

export function fixedMinutesForWeekday(classBlocks, weekday, isVacation) {
  return classBlocks
    .filter((block) => Number(block.weekday) === Number(weekday))
    .filter((block) => !(isVacation && block.kind === "school"))
    .reduce((sum, block) => sum + Math.max(0, Number(block.endMin) - Number(block.startMin)), 0);
}

export { addDays };
