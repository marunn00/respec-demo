import type { FeaturePackContract, RoutineProposal } from "@respec/feature-contract";
import { preSafetyCheck } from "./healthTriage";
import { buildSystemPromptAddons } from "./prompts";
import { retrieveRagSnippets } from "./rag";
import { evaluateReward, EVENT_TYPES } from "./rewardPolicy";
import { DEFAULT_ROUTINES, type PetSpecies } from "./speciesRules";
import { getTrainingCard, trainingCardToRoutineProposal } from "./trainingCatalog";

function suggestRoutineAction(intent: string, payload: unknown): RoutineProposal | null {
  const p = (payload ?? {}) as Record<string, unknown>;
  if (intent === "training_card" && typeof p.cardId === "string") {
    const card = getTrainingCard(p.cardId);
    return card ? trainingCardToRoutineProposal(card) : null;
  }
  if (intent === "default_routine" && (p.species === "dog" || p.species === "cat")) {
    const found = DEFAULT_ROUTINES[p.species as PetSpecies].find((r) => r.id === p.routineId);
    return found ? { ...found.proposal } : null;
  }
  return null;
}

export const pack: FeaturePackContract = {
  id: "domain-pet-care",
  version: "0.1.0",
  supportedIntents: [
    EVENT_TYPES.healthQuestion,
    EVENT_TYPES.curiosityQuestion,
    EVENT_TYPES.diary,
    EVENT_TYPES.dailyCare,
    "training_card",
    "default_routine",
  ],
  preSafetyCheck,
  buildSystemPromptAddons,
  retrieveRagSnippets,
  evaluateReward,
  suggestRoutineAction,
};

export * from "./healthTriage";
export * from "./speciesRules";
export * from "./trainingCatalog";
export * from "./rewardPolicy";
export * from "./rag";
export * from "./prompts";
export * from "./walkSafety";
export * from "./vetSummary";
export * from "./calendarExport";
