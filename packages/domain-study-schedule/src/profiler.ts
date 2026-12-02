import type { StudyType } from "./timetableSolver";

export type Choice = "a" | "b" | "c";

export const ONBOARDING_QUESTIONS = [
  {
    id: "timing",
    text: "When do you usually study hardest?",
    options: { a: "Right before a test", b: "A little every day", c: "Long stretches on one subject" },
  },
  {
    id: "length",
    text: "How long can you focus in one go?",
    options: { a: "Short bursts, then a break", b: "About 30-50 minutes", c: "An hour or more" },
  },
  {
    id: "planning",
    text: "How do you plan your study?",
    options: { a: "I decide on the spot", b: "A daily checklist", c: "One subject per day or week" },
  },
  {
    id: "switching",
    text: "How do you feel about switching subjects?",
    options: { a: "I switch when bored", b: "I rotate on a schedule", c: "I prefer to finish one first" },
  },
] as const;

const TYPE_BY_CHOICE: Record<Choice, StudyType> = {
  a: "cram",
  b: "planner",
  c: "deep-focus-by-subject",
};

/** Majority vote of four answers; a tie falls back to planner. */
export function profileFromAnswers(answers: readonly [Choice, Choice, Choice, Choice]): StudyType {
  const votes: Record<StudyType, number> = { cram: 0, planner: 0, "deep-focus-by-subject": 0 };
  for (const a of answers) votes[TYPE_BY_CHOICE[a]] += 1;
  const max = Math.max(...Object.values(votes));
  const leaders = (Object.keys(votes) as StudyType[]).filter((t) => votes[t] === max);
  return leaders.length === 1 ? leaders[0] : "planner";
}

export interface SessionLog {
  /** Seoul calendar date, YYYY-MM-DD. */
  date: string;
  /** Minute of day (Seoul) when the session finished; ignored when aborted. */
  completedAtMin: number;
  aborted: boolean;
  /** Minutes studied beyond the planned block. */
  extensionMin: number;
}

export const LATE_MIN = 22 * 60;

export function adjustAfterWeek(current: StudyType, logs: readonly SessionLog[]): StudyType {
  if (logs.length === 0) return current;
  const completed = logs.filter((l) => !l.aborted);
  const abortRate = (logs.length - completed.length) / logs.length;
  const activeDays = new Set(completed.map((l) => l.date)).size;
  const lateShare = completed.length
    ? completed.filter((l) => l.completedAtMin >= LATE_MIN).length / completed.length
    : 0;
  const avgExtension = completed.length
    ? completed.reduce((n, l) => n + l.extensionMin, 0) / completed.length
    : 0;

  if (completed.length > 0 && activeDays <= 3 && lateShare >= 0.5) return "cram";
  if (completed.length > 0 && avgExtension >= 10 && abortRate < 0.25) return "deep-focus-by-subject";
  if (activeDays >= 5 && abortRate < 0.3) return "planner";
  return current;
}

export const ONBOARDING_QUESTIONS_KO = [
  {
    id: "timing",
    text: "평소에 공부가 가장 잘되는 시기는 언제인가요?",
    options: {
      a: "시험 직전 마감 압박이 올 때 집중해요",
      b: "매일 조금씩 정해진 분량을 끝내요",
      c: "하루에 한 과목만 길게 파고들어요",
    },
  },
  {
    id: "length",
    text: "한 번 앉으면 보통 얼마나 집중하나요?",
    options: {
      a: "15~25분 짧게 집중하고 자주 쉬어요",
      b: "30~50분 정도 규칙적으로 공부해요",
      c: "한 번 몰입하면 1시간 이상 쭉 해요",
    },
  },
  {
    id: "planning",
    text: "공부 계획은 주로 어떻게 세우나요?",
    options: {
      a: "그때그때 급한 것부터 골라서 해요",
      b: "오늘 할 일 체크리스트를 미리 적어요",
      c: "요일이나 주 단위로 과목을 통째로 잡아요",
    },
  },
  {
    id: "switching",
    text: "과목을 바꿔 가며 공부하는 건 어떤가요?",
    options: {
      a: "지루해지면 바로 다른 과목으로 넘어가요",
      b: "시간표대로 여러 과목을 골고루 돌려요",
      c: "한 과목을 끝낼 때까지 바꾸지 않아요",
    },
  },
] as const;

export interface StudyTypeMeta {
  type: StudyType;
  label: string;
  defaultBlockMin: number;
  maxBlocksPerDay: number;
  coachingTip: string;
}

export const STUDY_TYPE_META_KO: Readonly<Record<StudyType, StudyTypeMeta>> = {
  cram: {
    type: "cram",
    label: "벼락치기형",
    defaultBlockMin: 25,
    maxBlocksPerDay: 3,
    coachingTip: "긴 계획 대신 15~25분 짧은 블록으로 시작 보너스를 챙기고, 시험 D-14부터 핵심만 압축해요.",
  },
  planner: {
    type: "planner",
    label: "모범생형",
    defaultBlockMin: 40,
    maxBlocksPerDay: 5,
    coachingTip: "학교·학원 빈 시간에 30~40분 블록을 고르게 배치하고 누적 학습일 배율로 리듬을 지켜요.",
  },
  "deep-focus-by-subject": {
    type: "deep-focus-by-subject",
    label: "과목 몰입형",
    defaultBlockMin: 60,
    maxBlocksPerDay: 3,
    coachingTip: "짧은 워밍업 뒤 선호 과목 60분 몰입 블록을 이어 붙여 브리지 보너스를 챙겨요.",
  },
};
