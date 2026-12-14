/**
 * Ported from LeesuY008(이수용)'s study-pet MVP (branch LEESUYONG, study-pet/packages/pet-domain/src/index.ts).
 * Pure rules, kept as written: no streaks, no punishment, every number lives in DEFAULT_RULES.
 * Change: the service uses the app clock's Asia/Seoul date keys instead of `localDate`; it stays here for parity.
 *
 * 공부 펫 도메인 규칙 (순수 함수).
 * 기획서 05장(공부 인정) · 06장(선생님 모드) · 07장(펫 만들기) · 08장(성장) 기준.
 * 수치는 모두 RULES 설정값으로 분리해 조정할 수 있다.
 */

export type GradeStage = "middle" | "high" | "univ";
export type ExplainLevel = "easy" | "textbook" | "expert";
export type StudyLevel = "beginner" | "basic" | "intermediate";
export type GoalKind = "exam" | "language" | "reading" | "skill" | "habit";
export type TaskMode = "normal" | "ten" | "return";
export type Verdict = "recognized" | "retry" | "later";
export type TeacherVerdict = "correct" | "partial" | "wrong" | "unsure";
export type Stage = 1 | 2 | 3;

export interface Rules {
  dailyPointCap: number;
  weeklyRatio: number;
  weeklyPoints: number;
  milestonePoints: number;
  returnGapDays: number; // 이 일수 이상 인정이 없으면 복귀 퀘스트
  tenMinutes: number;
  timerMinRatio: number; // 계획 시간 대비 실제 공부 시간 비율
  awayExcludeSeconds: number; // 이보다 길게 벗어난 구간은 공부 시간에서 뺀다
  stage2: { returns: number; milestones: number; points: number };
  stage3: { returns: number; milestoneRatio: number; points: number };
  teacherPassRatio: number;
}

export const DEFAULT_RULES: Rules = {
  dailyPointCap: 3,
  weeklyRatio: 0.8,
  weeklyPoints: 5,
  milestonePoints: 20,
  returnGapDays: 2,
  tenMinutes: 10,
  timerMinRatio: 0.8,
  awayExcludeSeconds: 300,
  stage2: { returns: 12, milestones: 1, points: 40 },
  stage3: { returns: 50, milestoneRatio: 0.6, points: 200 },
  teacherPassRatio: 0.7,
};

export const STAGE_NAMES: Record<Stage, string> = { 1: "일용", 2: "이룡", 3: "삼룡" };

// ---------- 날짜 ----------

/** 로컬 기준 YYYY-MM-DD */
export function localDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function daysBetween(a: string, b: string): number {
  const [ay, am, ad] = a.split("-").map(Number);
  const [by, bm, bd] = b.split("-").map(Number);
  const ua = Date.UTC(ay, am - 1, ad);
  const ub = Date.UTC(by, bm - 1, bd);
  return Math.round((ub - ua) / 86400000);
}

/** ISO 주 식별자 (예: 2026-W49) */
export function isoWeek(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  const dayNum = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((t.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${t.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

/** 0=일 … 6=토 */
export function weekday(date: string): number {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

// ---------- 펫 만들기 (07장) ----------

export type SchoolAnswer = "middle" | "high" | "univ" | "none";
export type PurposeAnswer = "school" | "entrance" | "career" | "hobby";
export type ExplainAnswer = "easy" | "textbook" | "expert";

/** Q1~Q3 답으로 학년 단계와 설명 수준을 정한다. */
export function decideGradeStage(
  school: SchoolAnswer,
  purpose: PurposeAnswer,
  explain: ExplainAnswer,
): { gradeStage: GradeStage; explainLevel: ExplainLevel } {
  let gradeStage: GradeStage;
  if (school !== "none") gradeStage = school;
  else if (purpose === "entrance") gradeStage = "high";
  else if (purpose === "career" || explain === "expert") gradeStage = "univ";
  else gradeStage = "middle";
  // 설명 수준은 Q3를 따른다 (학년과 달라도 설명만 바뀐다)
  return { gradeStage, explainLevel: explain };
}

export type ExperienceAnswer = "none" | "little" | "some";

/** Q4 경험 + Q5 진단 정답 수로 현재 수준을 정한다. 진단은 불이익을 주지 않는다. */
export function decideLevel(experience: ExperienceAnswer, correct: number | null): StudyLevel {
  if (experience === "none") return "beginner";
  if (correct === null) return experience === "some" ? "basic" : "beginner";
  if (correct >= 3) return "intermediate";
  if (correct >= 1) return "basic";
  return "beginner";
}

export const GRADE_DEFAULTS: Record<GradeStage, { minDaily: number; maxDaily: number; label: string }> = {
  middle: { minDaily: 10, maxDaily: 20, label: "중학생" },
  high: { minDaily: 20, maxDaily: 40, label: "고등학생" },
  univ: { minDaily: 30, maxDaily: 60, label: "대학생" },
};

/** 기간 × 하루 시간으로 커리큘럼을 끝낼 수 있는지 본다. 실패로 단정하지 않고 대안을 낸다. */
export function checkFeasibility(input: {
  totalMinutes: number;
  periodDays: number;
  studyDaysPerWeek: number;
  dailyMinutes: number;
}): { ok: boolean; availableMinutes: number; neededDailyMinutes: number } {
  const studyDays = Math.max(1, Math.floor((input.periodDays / 7) * input.studyDaysPerWeek));
  const availableMinutes = studyDays * input.dailyMinutes;
  const neededDailyMinutes = Math.ceil(input.totalMinutes / studyDays / 5) * 5;
  return { ok: input.totalMinutes <= availableMinutes * 1.1, availableMinutes, neededDailyMinutes };
}

// ---------- 오늘 분량 ----------

/** 마지막 인정일로부터 오늘까지 비어 있던 날이 returnGapDays 이상이면 복귀 퀘스트 */
export function isReturnDay(lastRecognized: string | null, today: string, rules = DEFAULT_RULES): boolean {
  if (!lastRecognized) return false;
  return daysBetween(lastRecognized, today) - 1 >= rules.returnGapDays;
}

export function taskMinutes(mode: TaskMode, dailyMinutes: number, rules = DEFAULT_RULES): number {
  if (mode === "ten") return rules.tenMinutes;
  if (mode === "return") return Math.max(rules.tenMinutes, Math.round(dailyMinutes / 2 / 5) * 5);
  return dailyMinutes;
}

// ---------- 공부 인정 (05장) ----------

/** 타이머 기록에서 실제 공부 시간(초)과 시간 증거 여부를 계산한다. */
export function timerEvidence(
  input: { plannedMinutes: number; elapsedSeconds: number; awaySegments: number[] },
  rules = DEFAULT_RULES,
): { effectiveSeconds: number; valid: boolean } {
  const excluded = input.awaySegments
    .filter((s) => s > rules.awayExcludeSeconds)
    .reduce((a, b) => a + b, 0);
  const effectiveSeconds = Math.max(0, input.elapsedSeconds - excluded);
  const valid = effectiveSeconds >= input.plannedMinutes * 60 * rules.timerMinRatio;
  return { effectiveSeconds, valid };
}

export interface EvidenceState {
  time: boolean;
  content: boolean;
  reflection: boolean;
}

/** 인정 조건 (5-2). 무엇이 더 필요한지도 돌려준다. */
export function evaluateRecognition(
  mode: TaskMode,
  goalKind: GoalKind,
  ev: EvidenceState,
): { recognized: boolean; need: "time" | "content" | "reflection" | null } {
  if (mode === "ten" || mode === "return") {
    return ev.content ? { recognized: true, need: null } : { recognized: false, need: "content" };
  }
  if (goalKind === "habit") {
    if (!ev.time) return { recognized: false, need: "time" };
    if (!ev.reflection && !ev.content) return { recognized: false, need: "reflection" };
    return { recognized: true, need: null };
  }
  if (!ev.time) return { recognized: false, need: "time" };
  if (!ev.content) return { recognized: false, need: "content" };
  return { recognized: true, need: null };
}

/** 펫에게 가르치기 판정 (5-3). 관련 있으면 틀려도 인정, 한 번 더는 한 차례만. */
export function teachVerdict(related: "yes" | "no" | "unsure", attempt: number): Verdict {
  if (related === "yes") return "recognized";
  return attempt <= 1 ? "retry" : "later";
}

// ---------- 성장 (08장) ----------

export interface GrowthStats {
  returns: number;
  points: number;
  milestonesDone: number;
  milestonesTotal: number;
}

export function computeStage(s: GrowthStats, rules = DEFAULT_RULES): Stage {
  const ratio = s.milestonesTotal > 0 ? s.milestonesDone / s.milestonesTotal : 0;
  const r3 = rules.stage3;
  if (s.returns >= r3.returns && ratio >= r3.milestoneRatio && s.points >= r3.points) return 3;
  const r2 = rules.stage2;
  if (s.returns >= r2.returns && s.milestonesDone >= r2.milestones && s.points >= r2.points) return 2;
  return 1;
}

export function nextStageTarget(s: GrowthStats, rules = DEFAULT_RULES) {
  const stage = computeStage(s, rules);
  if (stage === 1) {
    return {
      stage: 2 as Stage,
      returns: rules.stage2.returns,
      milestones: rules.stage2.milestones,
      points: rules.stage2.points,
    };
  }
  if (stage === 2) {
    return {
      stage: 3 as Stage,
      returns: rules.stage3.returns,
      milestones: Math.ceil(s.milestonesTotal * rules.stage3.milestoneRatio),
      points: rules.stage3.points,
    };
  }
  return null;
}

/** 주간 목표: 이번 주 공부 요일 수의 80% 이상 인정되면 달성 */
export function weeklyAchieved(recognizedDays: number, plannedDays: number, rules = DEFAULT_RULES): boolean {
  if (plannedDays <= 0) return false;
  return recognizedDays >= Math.ceil(plannedDays * rules.weeklyRatio);
}

// ---------- 선생님 모드 (06장) ----------

export function teacherScore(verdicts: TeacherVerdict[], rules = DEFAULT_RULES) {
  const scored = verdicts.filter((v) => v !== "unsure");
  if (scored.length === 0) return { ratio: null as number | null, passed: null as boolean | null };
  const sum = scored.reduce((a, v) => a + (v === "correct" ? 1 : v === "partial" ? 0.5 : 0), 0);
  const ratio = sum / scored.length;
  return { ratio, passed: ratio >= rules.teacherPassRatio };
}

// ---------- 문구 ----------

/** 수치심을 주는 표현을 쓰지 않기 위한 금지어 (테스트에서 사용) */
export const BANNED_PHRASES = ["연속 기록이 끊", "실패", "뒤처"];

/** 아주 단순한 키워드 겹침 판정 (템플릿 폴백용). 정답 여부가 아니라 범위 관련성만 본다. */
export function keywordRelated(text: string, keywords: string[]): boolean {
  const norm = (s: string) => s.toLowerCase().replace(/\s+/g, "");
  const t = norm(text);
  return keywords.some((k) => {
    const nk = norm(k);
    return nk.length >= 1 && t.includes(nk);
  });
}
