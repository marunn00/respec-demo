import { daysBetween } from "./dates";

export type StudyMode = "semester" | "exam-prep" | "vacation" | "recovery" | "academy-heavy";

export const EXAM_PREP_DAYS = 14;
export const ACADEMY_HEAVY_MIN = 180;

export const LOAD_MULTIPLIER: Record<StudyMode, number> = {
  semester: 1,
  "exam-prep": 1.3,
  vacation: 0.8,
  recovery: 0.4,
  "academy-heavy": 0.6,
};

export interface ModeContext {
  /** Seoul calendar date, YYYY-MM-DD. */
  today: string;
  examDates?: string[];
  isVacation?: boolean;
  isHolidayOrRecovery?: boolean;
  academyMinutesToday?: number;
}

/** Rest days win over everything so a holiday is never loaded up. */
export function selectMode(ctx: ModeContext): StudyMode {
  if (ctx.isHolidayOrRecovery) return "recovery";
  const inExamWindow = (ctx.examDates ?? []).some((d) => {
    const left = daysBetween(ctx.today, d);
    return left >= 0 && left <= EXAM_PREP_DAYS;
  });
  if (inExamWindow) return "exam-prep";
  if ((ctx.academyMinutesToday ?? 0) >= ACADEMY_HEAVY_MIN) return "academy-heavy";
  if (ctx.isVacation) return "vacation";
  return "semester";
}

export function scaledLoadMin(normalMin: number, mode: StudyMode): number {
  return Math.round(normalMin * LOAD_MULTIPLIER[mode]);
}

export const MODE_MESSAGE: Record<StudyMode, string> = {
  semester: "A steady day. Pick what feels right and begin.",
  "exam-prep": "Test time is getting closer. A few focused blocks are plenty.",
  vacation: "Relaxed pace today. A small block keeps the rhythm.",
  recovery: "Rest day. Anything you do today is a bonus.",
  "academy-heavy": "Busy academy day. One light block is enough.",
};
