import type { FeaturePackContract } from "@respec/feature-contract";
import { buildSystemPromptAddons } from "./prompts";
import { evaluateReward } from "./rewardPolicy";

export const pack: FeaturePackContract = {
  id: "domain-study-schedule",
  version: "0.1.0",
  supportedIntents: ["study.schedule", "study.plan", "study.mode", "study.verify"],
  buildSystemPromptAddons,
  evaluateReward,
};

export * from "./dates";
export * from "./holidaysKr";
export * from "./timetableSolver";
export * from "./profiler";
export * from "./modeSwitcher";
export * from "./rewardPolicy";
export * from "./prompts";
export * from "./icsExport";
export * from "./verification/webhook";
export * from "./verification/pdfDiff";
