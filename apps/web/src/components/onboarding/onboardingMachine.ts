/**
 * First-run + adoption step machine (spec §6.2 steps 1–3). Pure, so the flow rules are testable:
 *  name → birth → (server enter) → type → species → petName → [mealProfile] → build → done
 * /adopt starts at "type" for an existing user.
 */
import type { MealProfileDto } from "@/lib/apiClient";
import type { SpeciesId } from "@/lib/types";

export const MIN_AGE = 14;
export const MEAL_ADULT_AGE = 19;

export type OnboardingStep =
  | "name"
  | "birth"
  | "age_blocked"
  | "type"
  | "species"
  | "petName"
  | "mealProfile"
  | "build"
  | "done";

export type AdoptType = "saju" | "meal";
export type MealMode = MealProfileDto["mode"];

export interface MealProfileDraft {
  sex: "F" | "M";
  heightCm: string;
  activity: 1 | 2 | 3 | 4;
  mode: MealMode;
}

export interface OnboardingState {
  step: OnboardingStep;
  nickname: string;
  birthYear: string;
  birthDate: string; // YYYY-MM-DD or ""
  birthHour: string; // "" = unknown
  type: AdoptType | null;
  species: SpeciesId | null;
  petName: string;
  meal: MealProfileDraft;
  error: string | null;
  /** Known after the server accepted the user. */
  userBirthYear: number | null;
  userBirthDate: string | null;
  createdPetId: number | null;
}

export type OnboardingAction =
  | { type: "set"; field: "nickname" | "birthYear" | "birthDate" | "birthHour" | "petName"; value: string }
  | { type: "submitName" }
  | { type: "submitBirth"; now: Date }
  | { type: "entered"; birthYear: number; birthDate: string | null; hasPets: boolean }
  | { type: "serverError"; code: string; message: string }
  | { type: "pickType"; adopt: AdoptType }
  | { type: "pickSpecies"; species: SpeciesId }
  | { type: "submitPetName" }
  | { type: "setMeal"; patch: Partial<MealProfileDraft> }
  | { type: "petCreated"; petId: number }
  | { type: "mealSaved" }
  | { type: "buildDone" }
  | { type: "back" };

export function initialOnboarding(start: "name" | "type" = "name", user?: { birthYear: number; birthDate: string | null }): OnboardingState {
  return {
    step: start,
    nickname: "",
    birthYear: "",
    birthDate: "",
    birthHour: "",
    type: null,
    species: null,
    petName: "",
    meal: { sex: "F", heightCm: "", activity: 2, mode: "balance" },
    error: null,
    userBirthYear: user?.birthYear ?? null,
    userBirthDate: user?.birthDate ?? null,
    createdPetId: null,
  };
}

/** Age in full years. Without a birth date we assume the birthday has not come yet (conservative). */
export function ageOn(birthYear: number, birthDate: string | null, now: Date): number {
  const kst = new Date(now.getTime() + 9 * 3600_000);
  const y = kst.getUTCFullYear();
  if (birthDate && /^\d{4}-\d{2}-\d{2}$/.test(birthDate)) {
    const [, m, d] = birthDate.split("-").map(Number);
    const passed = kst.getUTCMonth() + 1 > m || (kst.getUTCMonth() + 1 === m && kst.getUTCDate() >= d);
    return y - birthYear - (passed ? 0 : 1);
  }
  return y - birthYear - 1;
}

/** Under-14 check uses the server's rule (birth year only) so we never block someone the server would accept. */
export function isUnderMinAge(birthYear: number, now: Date): boolean {
  const kst = new Date(now.getTime() + 9 * 3600_000);
  return kst.getUTCFullYear() - birthYear < MIN_AGE;
}

/** Same rule as the server (`ageFromBirthYear` in lib/meal/targets.ts: year difference), unknown → minor. */
export function isMealMinorOnboarding(state: Pick<OnboardingState, "userBirthYear" | "userBirthDate">, now: Date): boolean {
  if (state.userBirthYear === null) return true;
  const year = new Date(now.getTime() + 9 * 3600_000).getUTCFullYear();
  return year - state.userBirthYear < MEAL_ADULT_AGE;
}

/** 감량·증량 are never offered to under-19s (existing meal minor rule). */
export function allowedMealModes(minor: boolean): MealMode[] {
  return minor ? ["balance"] : ["balance", "maintain", "lose", "gain"];
}

export const NICKNAME_MAX = 20;
export const PET_NAME_MAX = 12;

export function validateNickname(raw: string): string | null {
  const v = raw.trim();
  if (!v) return "이름을 알려 주세요.";
  if (v.length > NICKNAME_MAX) return `${NICKNAME_MAX}자 안으로 적어 주세요.`;
  return null;
}

export function validateBirthYear(raw: string, now: Date): string | null {
  const y = Number(raw);
  const thisYear = new Date(now.getTime() + 9 * 3600_000).getUTCFullYear();
  if (!/^\d{4}$/.test(raw.trim()) || y < 1900 || y > thisYear) return "태어난 해를 네 자리로 적어 주세요.";
  return null;
}

const PREV: Partial<Record<OnboardingStep, OnboardingStep>> = {
  birth: "name",
  age_blocked: "birth",
  species: "type",
  petName: "species",
};

export function onboardingReducer(state: OnboardingState, action: OnboardingAction): OnboardingState {
  switch (action.type) {
    case "set":
      return { ...state, [action.field]: action.value, error: null };

    case "submitName": {
      const err = validateNickname(state.nickname);
      if (err) return { ...state, error: err };
      return { ...state, nickname: state.nickname.trim(), step: "birth", error: null };
    }

    case "submitBirth": {
      const err = validateBirthYear(state.birthYear, action.now);
      if (err) return { ...state, error: err };
      if (isUnderMinAge(Number(state.birthYear), action.now)) {
        return { ...state, step: "age_blocked", error: null };
      }
      if (state.birthDate && !state.birthDate.startsWith(state.birthYear.trim())) {
        return { ...state, error: "생일의 연도가 태어난 해와 달라요." };
      }
      return { ...state, error: null };
    }

    case "entered":
      return {
        ...state,
        userBirthYear: action.birthYear,
        userBirthDate: action.birthDate,
        step: action.hasPets ? "done" : "type",
        error: null,
      };

    case "serverError":
      if (action.code === "under_age") return { ...state, step: "age_blocked", error: null };
      return { ...state, error: action.message };

    case "pickType":
      return { ...state, type: action.adopt, species: null, step: "species", error: null };

    case "pickSpecies":
      return { ...state, species: action.species, step: "petName", error: null };

    case "submitPetName": {
      const v = state.petName.trim();
      if (!v) return { ...state, error: "이름을 지어 주세요." };
      if (v.length > PET_NAME_MAX) return { ...state, error: `${PET_NAME_MAX}자 안으로 지어 주세요.` };
      return { ...state, petName: v, error: null };
    }

    case "setMeal":
      return { ...state, meal: { ...state.meal, ...action.patch }, error: null };

    case "petCreated":
      return {
        ...state,
        createdPetId: action.petId,
        step: state.type === "meal" ? "mealProfile" : "build",
        error: null,
      };

    case "mealSaved":
      return { ...state, step: "build", error: null };

    case "buildDone":
      return { ...state, step: "done" };

    case "back": {
      const prev = PREV[state.step];
      return prev ? { ...state, step: prev, error: null } : state;
    }
  }
}

/** Meal profile payload with the minor rule enforced again on the way out. */
export function mealProfilePayload(state: OnboardingState, now: Date): Partial<MealProfileDto> | { error: string } {
  const h = Number(state.meal.heightCm);
  if (!Number.isFinite(h) || h < 100 || h > 230) return { error: "키를 cm로 적어 주세요. (100~230)" };
  const minor = isMealMinorOnboarding(state, now);
  const mode = allowedMealModes(minor).includes(state.meal.mode) ? state.meal.mode : "balance";
  return { sex: state.meal.sex, heightCm: h, activity: state.meal.activity, mode, showKcal: !minor };
}
