export type Category = "diet" | "study" | "cert" | "custom";

export interface PlanTaskDraft {
  title: string;
  difficulty: 1 | 2 | 3;
  weekday?: number; // 0 = Sun, 1 = Mon, ..., 6 = Sat
}

export interface PlanPhaseDraft {
  index: number;
  title: string;
  weeks: number;
  tasks: PlanTaskDraft[];
}

export interface PlanDraft {
  summary: string;
  phases: PlanPhaseDraft[];
}

export interface ScheduledTask {
  title: string;
  phase: number;
  dueDate: string; // YYYY-MM-DD
  difficulty: 1 | 2 | 3;
  points: number;
}

export interface PlanInput {
  category: Category;
  title?: string;
  ageYears?: number;
  weightKg?: number;
  targetKg?: number;
  weeks?: number;
  answers?: Record<string, string>;
  rawText?: string;
  instruction?: string;
}

export interface InterviewOption {
  label: string;
  tag?: string;
}

export interface InterviewQuestion {
  key: string;
  question: string;
  options: InterviewOption[] | null;
}
