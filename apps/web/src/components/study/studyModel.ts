/**
 * Ported from LeesuY008(이수용)'s study-pet MVP (branch LEESUYONG, study-pet/apps/web/src/components/*.tsx):
 * the labels, copy and small helpers the screens share. Their words are kept as written.
 */
import type { StudySourceDto, StudyUnitDraftDto } from "@/lib/apiClient";

export const MODE_LABEL = { normal: "오늘 분량", ten: "10분 모드", return: "복귀 퀘스트" } as const;

export const NEED_TEXT = {
  time: "타이머로 공부 시간을 채우면 인정돼요.",
  content: "타이머는 끝났어. 오늘 배운 걸 한 줄로 알려 줄래?",
  reflection: "오늘 공부를 한 줄로 돌아봐 줄래?",
} as const;

export const STAGE_NAMES = ["", "일용", "이룡", "삼룡"] as const;
export const STAGE_ROMAN = ["", "I", "II", "III"] as const;

export const SUBJECTS = ["일본어", "영어", "수학", "한국사", "파이썬"];
export const DAYS = ["일", "월", "화", "수", "목", "금", "토"];
export const LEVEL_KO = { beginner: "처음", basic: "기초", intermediate: "중급" } as const;
export const GRADE_KO = { middle: "중학생", high: "고등학생", univ: "대학생" } as const;
export const KIND_KO: Record<string, string> = { exam: "시험형", language: "어학형", reading: "독서형", skill: "스킬형", habit: "습관형" };
export const PERIODS = [
  { days: 30, label: "1개월" },
  { days: 90, label: "3개월" },
  { days: 180, label: "6개월" },
  { days: 365, label: "1년" },
];

export const VERDICT = {
  correct: { label: "맞음", mood: "happy" },
  partial: { label: "일부 맞음", mood: "curious" },
  wrong: { label: "틀림", mood: "comforting" },
  unsure: { label: "확인 필요", mood: "thinking" },
} as const;

/** Who judged (their JudgeBadge SOURCE_LABEL, mapped onto our local chain). */
export const SOURCE_LABEL: Record<StudySourceDto, string> = {
  raon: "이 기기 · Raon",
  ollama: "이 기기 · Ollama",
  "spark-qwen": "서버 모델",
  template: "규칙 템플릿",
  rule: "규칙",
  cached: "저장된 질문",
};

export const SOURCE_DETAIL: Record<StudySourceDto, string> = {
  raon: "이 기기의 로컬 모델(Raon)이 판단했어요.",
  ollama: "이 기기의 Ollama 모델이 판단했어요.",
  "spark-qwen": "서버 모델이 판단했어요.",
  template: "로컬 모델이 꺼져 있어 규칙 템플릿으로 판단했어요.",
  rule: "정해진 규칙으로 판단했어요.",
  cached: "아까 만든 질문을 다시 보여 줘요.",
};

/** 학년 단계 기본 하루 시간 (pet-domain GRADE_DEFAULTS). */
export const GRADE_DEFAULTS = {
  middle: { minDaily: 10, maxDaily: 20 },
  high: { minDaily: 20, maxDaily: 40 },
  univ: { minDaily: 30, maxDaily: 60 },
} as const;

/** 미리보기에서 순서를 바꾸면 다시 묶는다 (6개 이하 2개씩, 그보다 많으면 3개씩). */
export function regroup(units: StudyUnitDraftDto[]): StudyUnitDraftDto[] {
  const per = units.length <= 6 ? 2 : 3;
  return units.map((u, i) => ({ ...u, milestone: Math.floor(i / per) + 1 }));
}

export function swap<T>(a: T[], i: number, j: number): T[] {
  const b = [...a];
  [b[i], b[j]] = [b[j], b[i]];
  return b;
}

/** Their 7 moods onto our pixel pet's animation states. */
export type StudyMood = "idle" | "thinking" | "happy" | "comforting" | "celebrate" | "curious" | "sleep";
export function moodToAnim(m: StudyMood): "idle" | "talk" | "happy" | "rest" {
  if (m === "happy" || m === "celebrate") return "happy";
  if (m === "sleep") return "rest";
  if (m === "thinking" || m === "curious") return "talk";
  return "idle";
}

export function newKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return `k${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}
