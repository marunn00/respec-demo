import type { MealDraftDto } from "@/lib/apiClient";
import type { AgentReasonFields, CommitmentDto } from "@/lib/contracts";
import type { ChatMessageSummary, PetDialogueResult } from "@/lib/llm/agent";
import type { DailyFortuneSummary } from "@/lib/sajuMeta";
import type { LastAction } from "@/components/home/homeModel";
import { splitReplyParts } from "@/lib/llm/templates";
import { parseWeatherCard, type WeatherCardData } from "@/components/weather/weatherModel";

export type ChatAttachment =
  | { kind: "meal_draft"; draft: MealDraftDto; saved?: boolean }
  | {
      kind: "saju";
      headline: string;
      summary: string;
      fortune: DailyFortuneSummary | null;
      rewarded?: boolean;
    }
  | { kind: "meal_profile" }
  | { kind: "birthday" }
  | { kind: "meal_saved"; slot: string | null; names: string[] }
  | { kind: "weather"; data: WeatherCardData }
  | { kind: "commitment"; commitment: CommitmentDto };

export interface ChatItem {
  key: string;
  id?: number;
  role: "pet" | "user";
  text: string;
  createdAt: string;
  isProactive: boolean;
  factBadge?: string | null;
  /** "왜?" line for proactive messages (agent reason). */
  reason?: string | null;
  reasonSource?: "agent" | "rules" | null;
  /** Server intent key for "이런 연락 줄이기" (POST /api/pets/[id]/quiet). */
  intent?: string | null;
  /** Local object URL for a photo the user just sent. */
  photoUrl?: string;
  attachment?: ChatAttachment;
  pending?: boolean;
  failed?: boolean;
}

type Loose = Record<string, unknown>;
const str = (v: unknown) => (typeof v === "string" ? v : "");

/**
 * Cards the server persisted on a chat message (W4: `card` on ChatMessage, kinds "saju-today" and
 * "meal_saved"). Parsed defensively so older/newer shapes render or are ignored, never crash.
 */
export function cardFromServer(raw: unknown): ChatAttachment | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const c = raw as Loose;
  const kind = str(c.kind).replace(/-/g, "_");
  const data = (c.data && typeof c.data === "object" ? c.data : c) as Loose;
  if (kind === "saju_today" || kind === "saju") {
    const fortune = (data.fortune ?? data.dailyFortune ?? null) as DailyFortuneSummary | null;
    return {
      kind: "saju",
      headline: str(data.headline) || str((data.report as Loose | undefined)?.headline),
      summary: str(data.summary) || str(data.summaryText),
      fortune: fortune && typeof fortune === "object" ? fortune : null,
    };
  }
  if (kind === "weather") {
    const w = parseWeatherCard(data);
    return w ? { kind: "weather", data: w } : undefined;
  }
  if (kind === "meal_saved") {
    const items = Array.isArray(data.items) ? (data.items as Loose[]) : [];
    const names = Array.isArray(data.names)
      ? (data.names as unknown[]).map(str).filter(Boolean)
      : items.map((i) => str(i.name)).filter(Boolean);
    return { kind: "meal_saved", slot: str(data.slot) || null, names };
  }
  if (kind === "commitment") {
    const rawCom = (data.commitment && typeof data.commitment === "object" ? data.commitment : data) as Loose;
    if (typeof rawCom.id === "number" && typeof rawCom.title === "string") {
      return { kind: "commitment", commitment: rawCom as unknown as CommitmentDto };
    }
  }
  return undefined;
}

export function itemsFromHistory(messages: (ChatMessageSummary & AgentReasonFields & { card?: unknown })[]): ChatItem[] {
  return messages.flatMap((m) => {
    const base = {
      role: (m.role === "user" ? "user" : "pet") as ChatItem["role"],
      createdAt: m.createdAt,
      isProactive: m.isProactive,
    };
    // The server stores a pet reply as one message but returns it to the live chat split into bubbles
    // (splitReplyParts). Split history the same way so a reload matches what was shown and never duplicates.
    const parts = base.role === "pet" ? splitReplyParts(m.content) : [m.content];
    const texts = parts.length > 0 ? parts : [m.content];
    const last = texts.length - 1;
    return texts.map((text, i) => ({
      ...base,
      key: i === last ? `m${m.id}` : `m${m.id}-${i}`,
      // id rides on the last bubble only: cards re-attach by id onto the last part
      ...(i === last ? { id: m.id } : {}),
      text,
      factBadge: i === last ? m.factBadge : null,
      reason: i === last && m.isProactive && m.agentReason ? m.agentReason : undefined,
      reasonSource: i === last && m.isProactive ? (m.agentSource ?? null) : null,
      intent: i === last && m.isProactive ? (m.agentIntent ?? null) : null,
      ...(i === last && cardFromServer(m.card) ? { attachment: cardFromServer(m.card) } : {}),
    }));
  });
}

/**
 * Reload merge: server history wins. A local card (meal draft, saju…) whose bubble text the server also
 * stored is re-attached to that server message; purely local bubbles (e.g. "물 한 잔 기록했어") are kept
 * in time order. Local text-only bubbles the server already has are dropped (no duplicates).
 */
export function mergeLocalItems(server: ChatItem[], local: ChatItem[]): ChatItem[] {
  const merged = server.map((s) => ({ ...s }));
  const used = new Set<number>();
  for (const l of local) {
    if (l.id) {
      // a card already re-attached on an earlier reload keeps riding on its server message
      const byId = l.attachment ? merged.findIndex((m) => m.id === l.id) : -1;
      if (byId >= 0 && !merged[byId].attachment) merged[byId] = { ...merged[byId], attachment: l.attachment };
      continue;
    }
    const matchIdx = l.role === "pet" && l.text
      ? merged.findIndex((m, i) => !used.has(i) && m.role === "pet" && m.text.trim() === l.text.trim())
      : -1;
    if (matchIdx >= 0) {
      used.add(matchIdx);
      if (l.attachment && !merged[matchIdx].attachment) merged[matchIdx] = { ...merged[matchIdx], attachment: l.attachment, factBadge: merged[matchIdx].factBadge ?? l.factBadge };
      continue;
    }
    if (l.role === "user" && !l.photoUrl) continue; // the server stored the user's text
    const idx = merged.findIndex((m) => m.createdAt > l.createdAt);
    if (idx < 0) merged.push(l);
    else merged.splice(idx, 0, l);
  }
  return merged;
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

/**
 * Messages carry their own agentReason when the server provides it. Otherwise the life-state's
 * lastAction reason goes under the most recent proactive message. Never an empty "왜?".
 */
export function annotateReason(items: ChatItem[], lastAction: LastAction | null | undefined): ChatItem[] {
  if (!lastAction?.reason) return items;
  let idx = -1;
  for (let i = items.length - 1; i >= 0; i -= 1) {
    if (items[i].role === "pet" && items[i].isProactive) {
      idx = i;
      break;
    }
  }
  if (idx < 0 || items[idx].reason) return items;
  return items.map((it, i) => (i === idx ? { ...it, reason: lastAction.reason, reasonSource: lastAction.source } : it));
}

/** Groups consecutive bubbles of the same sender so only the last one shows time / avatar. */
export function isGroupEnd(items: ChatItem[], i: number): boolean {
  const next = items[i + 1];
  if (!next) return true;
  if (next.role !== items[i].role) return true;
  return new Date(next.createdAt).getTime() - new Date(items[i].createdAt).getTime() > 5 * 60_000;
}

/** "오늘 오후 1:30" style separators when the day changes or 1h passes. */
export function needsTimeSeparator(items: ChatItem[], i: number): boolean {
  if (i === 0) return true;
  const prev = new Date(items[i - 1].createdAt).getTime();
  const cur = new Date(items[i].createdAt).getTime();
  return cur - prev > 60 * 60_000;
}
