import type {
  GoalCategory,
  PetSpecies,
  GoalSummary,
  InterviewQuestion,
  PlanDraft,
} from "@/lib/contractTypes";

export type InterviewStep =
  | "select_category"
  | "select_pet"
  | "interviewing"
  | "planning"
  | "plan_ready"
  | "confirmed"
  | "draft_limit";

export interface InterviewState {
  step: InterviewStep;
  category: GoalCategory | null;
  species: PetSpecies | null;
  petName: string;
  goalId: number | null;
  currentQuestion: InterviewQuestion | null;
  answers: Record<string, string>;
  plan: PlanDraft | null;
  error: string | null;
}

export const initialInterviewState: InterviewState = {
  step: "select_category",
  category: null,
  species: null,
  petName: "",
  goalId: null,
  currentQuestion: null,
  answers: {},
  plan: null,
  error: null,
};

export type InterviewAction =
  | { type: "SELECT_CATEGORY"; category: GoalCategory }
  | { type: "SET_PET"; species: PetSpecies; petName: string; goalId: number }
  | { type: "SET_QUESTION"; question: InterviewQuestion | null }
  | { type: "RECORD_ANSWER"; key: string; answer: string }
  | { type: "START_PLANNING" }
  | { type: "PLAN_READY"; plan: PlanDraft }
  | { type: "CONFIRM_PLAN" }
  | { type: "RESUME_DRAFT"; draft: GoalSummary; question?: InterviewQuestion | null; plan?: PlanDraft | null }
  | { type: "SET_ERROR"; error: string }
  | { type: "RESET" };

export function interviewReducer(
  state: InterviewState,
  action: InterviewAction
): InterviewState {
  switch (action.type) {
    case "SELECT_CATEGORY":
      return {
        ...state,
        step: "select_pet",
        category: action.category,
        error: null,
      };

    case "SET_PET":
      return {
        ...state,
        step: "interviewing",
        species: action.species,
        petName: action.petName,
        goalId: action.goalId,
        error: null,
      };

    case "SET_QUESTION":
      return {
        ...state,
        currentQuestion: action.question,
        step: action.question ? "interviewing" : "planning",
        error: null,
      };

    case "RECORD_ANSWER":
      return {
        ...state,
        answers: {
          ...state.answers,
          [action.key]: action.answer,
        },
        error: null,
      };

    case "START_PLANNING":
      return {
        ...state,
        step: "planning",
        error: null,
      };

    case "PLAN_READY":
      return {
        ...state,
        step: "plan_ready",
        plan: action.plan,
        error: null,
      };

    case "CONFIRM_PLAN":
      return {
        ...state,
        step: "confirmed",
        error: null,
      };

    case "RESUME_DRAFT": {
      const isPlanning = action.draft.status === "planning";
      return {
        ...state,
        step: isPlanning ? (action.plan ? "plan_ready" : "planning") : "interviewing",
        goalId: action.draft.id,
        category: action.draft.category,
        species: action.draft.petSpecies,
        petName: action.draft.petName,
        currentQuestion: action.question ?? null,
        plan: action.plan ?? null,
        error: null,
      };
    }

    case "SET_ERROR": {
      const isDraftLimit =
        action.error.includes("draft_limit") ||
        action.error.includes("draft limit") ||
        action.error === "draft_limit_reached";
      return {
        ...state,
        step: isDraftLimit ? "draft_limit" : state.step,
        error: action.error,
      };
    }

    case "RESET":
      return initialInterviewState;

    default:
      return state;
  }
}
