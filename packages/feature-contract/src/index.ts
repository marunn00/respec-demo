export interface AgentContext {
  userId: number;
  petId: number;
  nickname: string;
  petSpecies?: "dog" | "cat" | "none";
  now: Date;
  memorySummary?: string;
}

export interface SafetyBlockResult {
  kind: "emergency" | "crisis";
  message: string;
  logPayload?: Record<string, unknown>;
  suppressReward: true;
}

export interface RagSnippet {
  id: string;
  title: string;
  text: string;
  source: string;
  score: number;
}

export interface DomainEvent {
  type: string;
  userId: number;
  at: Date;
  payload: Record<string, unknown>;
}

export interface RewardGrant {
  points: number;
  xp: number;
  reason: string;
  dedupeKey: string;
}

export interface RoutineProposal {
  title: string;
  schedule: string;
  difficulty: 1 | 2 | 3;
  durationMin: number;
  programDays?: number;
}

export interface FeaturePackContract {
  id: string;
  version: string;
  supportedIntents: readonly string[];
  preSafetyCheck?: (text: string) => SafetyBlockResult | null;
  buildSystemPromptAddons: (ctx: AgentContext) => string;
  retrieveRagSnippets?: (query: string, topK: number) => RagSnippet[];
  evaluateReward?: (event: DomainEvent, history: DomainEvent[]) => RewardGrant | null;
  suggestRoutineAction?: (intent: string, payload: unknown) => RoutineProposal | null;
}
