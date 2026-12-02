import type { RoutineProposal } from "@respec/feature-contract";

export type PetSpecies = "dog" | "cat";
export type DogSize = "small" | "medium" | "large";
export type DogAge = "puppy" | "adult" | "senior";

export interface WalkGuidance {
  size: DogSize;
  age: DogAge;
  minMinutesPerDay: number;
  maxMinutesPerDay: number;
  source: string;
  isMedicalAdvice: false;
  needsVetReview: false;
}

const WALK_SOURCE =
  "일반 생활 루틴 참고치 (수의학적 기준 아님 — 관절·심폐 등 건강 상태에 맞는 시간은 동물병원 확인)";

const row = (size: DogSize, age: DogAge, min: number, max: number): WalkGuidance => ({
  size,
  age,
  minMinutesPerDay: min,
  maxMinutesPerDay: max,
  source: WALK_SOURCE,
  isMedicalAdvice: false,
  needsVetReview: false,
});

export const WALK_GUIDANCE_TABLE: readonly WalkGuidance[] = [
  row("small", "puppy", 15, 30),
  row("small", "adult", 30, 45),
  row("small", "senior", 15, 30),
  row("medium", "puppy", 20, 30),
  row("medium", "adult", 45, 60),
  row("medium", "senior", 20, 40),
  row("large", "puppy", 20, 30),
  row("large", "adult", 60, 90),
  row("large", "senior", 30, 45),
];

export function getWalkGuidance(size: DogSize, age: DogAge): WalkGuidance {
  return WALK_GUIDANCE_TABLE.find((r) => r.size === size && r.age === age)!;
}

export interface DefaultRoutine {
  id: string;
  proposal: RoutineProposal;
}

export const DEFAULT_ROUTINES: Record<PetSpecies, readonly DefaultRoutine[]> = {
  dog: [
    { id: "dog-walk", proposal: { title: "산책 알람", schedule: "매일 18:00", difficulty: 2, durationMin: 30 } },
    { id: "dog-meal", proposal: { title: "식사 챙기기", schedule: "매일 08:00,19:00", difficulty: 1, durationMin: 10 } },
    { id: "dog-stool-check", proposal: { title: "대변 상태 확인", schedule: "매일 산책 후", difficulty: 1, durationMin: 5 } },
  ],
  cat: [
    { id: "cat-litter", proposal: { title: "화장실 치우기", schedule: "매일 09:00,21:00", difficulty: 1, durationMin: 10 } },
    { id: "cat-water", proposal: { title: "물그릇 확인", schedule: "매일 08:00", difficulty: 1, durationMin: 5 } },
    { id: "cat-hunt-play", proposal: { title: "짧은 사냥 놀이", schedule: "매일 20:00", difficulty: 1, durationMin: 10 } },
  ],
};

export function getDefaultRoutines(species: PetSpecies): RoutineProposal[] {
  return DEFAULT_ROUTINES[species].map((r) => ({ ...r.proposal }));
}
