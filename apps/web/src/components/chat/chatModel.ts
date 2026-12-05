import type { MealDraftDto } from "@/lib/apiClient";
import type { ChatMessageSummary, PetDialogueResult } from "@/lib/llm/agent";
import type { DailyFortuneSummary } from "@/lib/sajuMeta";
import type { LastAction } from "@/components/home/homeModel";

export type ChatAttachment =
  | { kind: "meal_draft"; draft: MealDraftDto; saved?: boolean }
  | {
      kind: "saju";
      headline: string;
      summary: string;
      fortune: DailyFortuneSummary | null;
      rewarded?: boolean;
    };

export interface ChatItem {
  key: string;
  id?: number;
  role: "pet" | "user";
  text: string;
  createdAt: string;
  isProactive: boolean;
  factBadge?: string | null;
  /** "왜 연락했어?" line for proactive messages (agent reason). */
  reason?: string | null;
  attachment?: ChatAttachment;
  pending?: boolean;
}

export function itemsFromHistory(messages: ChatMessageSummary[]): ChatItem[] {
  return messages.map((m) => ({
    key: `m${m.id}`,
    id: m.id,
    role: m.role === "user" ? "user" : "pet",
    text: m.content,
    createdAt: m.createdAt,
    isProactive: m.isProactive,
    factBadge: m.factBadge,
  }));
}

/** Appends the pet's reply (split into bubbles). A recognised meal draft is attached to the last bubble. */
export function appendDialogueResult(
  items: ChatItem[],
  result: Pick<PetDialogueResult, "reply" | "replyParts" | "factBadge" | "mealDraft">,
  now = new Date()
): ChatItem[] {
  const parts = (result.replyParts?.length ? result.replyParts : [result.reply]).filter((p) => p && p.trim());
  const stamp = now.toISOString();
  const base = now.getTime();
  const draft = result.mealDraft as MealDraftDto | null | undefined;
  const hasDraft = Boolean(draft && draft.items && draft.items.length > 0);
  const replies: ChatItem[] = parts.map((text, i) => ({
    key: `r${base}-${i}`,
    role: "pet",
    text,
    createdAt: stamp,
    isProactive: false,
    factBadge: i === parts.length - 1 ? result.factBadge : null,
    attachment: hasDraft && i === parts.length - 1 ? { kind: "meal_draft", draft: draft as MealDraftDto } : undefined,
  }));
  if (replies.length === 0 && hasDraft) {
    replies.push({
      key: `r${base}-d`,
      role: "pet",
      text: "이렇게 먹은 거 맞아?",
      createdAt: stamp,
      isProactive: false,
      attachment: { kind: "meal_draft", draft: draft as MealDraftDto },
    });
  }
  return [...items.filter((it) => !it.pending || it.role === "user").map((it) => ({ ...it, pending: false })), ...replies];
}

export function userItem(text: string, now = new Date()): ChatItem {
  return { key: `u${now.getTime()}`, role: "user", text, createdAt: now.toISOString(), isProactive: false, pending: true };
}

/** Puts the agent's reason under the most recent proactive pet message. */
export function annotateReason(items: ChatItem[], lastAction: LastAction | null | undefined): ChatItem[] {
  if (!lastAction?.reason) return items;
  let idx = -1;
  for (let i = items.length - 1; i >= 0; i -= 1) {
    if (items[i].role === "pet" && items[i].isProactive) {
      idx = i;
      break;
    }
  }
  if (idx < 0) return items;
  return items.map((it, i) => (i === idx ? { ...it, reason: lastAction.reason } : it));
}

/** Groups consecutive bubbles of the same sender so only the last one shows time / avatar. */
export function isGroupEnd(items: ChatItem[], i: number): boolean {
  const next = items[i + 1];
  if (!next) return true;
  if (next.role !== items[i].role) return true;
  return new Date(next.createdAt).getTime() - new Date(items[i].createdAt).getTime() > 5 * 60_000;
}
