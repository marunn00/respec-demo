import type { AutonomyLevel } from "../contracts";

export interface InitiativeFacts {
  quiet: boolean; autonomy: AutonomyLevel; petContacts: number; userContacts: number; petCap: number; userCap: number;
  lastOwnerContact: Date | null; sameIntentUnread: boolean; safety: boolean; timeSensitive: boolean;
  /** Deadline reminders keep their scheduled moment: the owner-contact spacing does not delay them. */
  urgent?: boolean;
}
export function chooseInitiative(facts: InitiativeFacts, at: Date): { result: "push" | "inbox_only" | "coalesce" | "defer" | "drop"; nextCheckAt: Date | null } {
  if (facts.petContacts >= facts.petCap || facts.userContacts >= facts.userCap) return { result: "drop", nextCheckAt: null };
  if (facts.sameIntentUnread && !facts.safety) return { result: "coalesce", nextCheckAt: null };
  if (facts.quiet || facts.autonomy === "quiet") return { result: "inbox_only", nextCheckAt: null };
  if (facts.urgent) return { result: "push", nextCheckAt: null };
  const gap = (facts.autonomy === "proactive" ? 30 : 90) * 60_000;
  if (facts.lastOwnerContact && at.getTime() - facts.lastOwnerContact.getTime() < gap && !facts.safety) {
    if (facts.timeSensitive) return { result: "inbox_only", nextCheckAt: null };
    return { result: "defer", nextCheckAt: new Date(facts.lastOwnerContact.getTime() + gap) };
  }
  return { result: "push", nextCheckAt: null };
}
