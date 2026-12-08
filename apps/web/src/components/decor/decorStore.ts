"use client";

import { useSyncExternalStore } from "react";
import type { DecorScope } from "@/lib/contracts";
import { getCatalogItem, getCatalogItemMeta } from "@/lib/catalog";

export type StudioScope = DecorScope | "pet";

export interface DecorStudioState {
  open: boolean;
  petId: number | null;
  scope: StudioScope;
  initialItemId: string | null;
  seq: number;
}

const SERVER_SNAPSHOT: DecorStudioState = {
  open: false,
  petId: null,
  scope: "room",
  initialItemId: null,
  seq: 0,
};

let state: DecorStudioState = { ...SERVER_SNAPSHOT };
const listeners = new Set<() => void>();

function emit(): void {
  for (const cb of listeners) cb();
}

export function inferScopeFromItem(itemId: string | null | undefined, fallback: StudioScope = "room"): StudioScope {
  if (!itemId) return fallback;
  const item = getCatalogItem(itemId);
  if (item?.type === "wearable") return "pet";
  const meta = getCatalogItemMeta(itemId);
  if (meta.zone === "yard") return "yard";
  return "room";
}

export function getDecorStudioState(): DecorStudioState {
  return state;
}

export function subscribeDecorStudio(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

/** Open the v4.1 full-screen Decor Studio on a pet, scope (`room | yard | pet`), and optional hand item. */
export function openDecorStudio(opts: {
  petId: number;
  scope?: StudioScope;
  initialItemId?: string | null;
}): void {
  if (!Number.isInteger(opts.petId) || opts.petId <= 0) return;
  const resolvedScope = opts.scope ?? inferScopeFromItem(opts.initialItemId, "room");
  state = {
    open: true,
    petId: opts.petId,
    scope: resolvedScope,
    initialItemId: opts.initialItemId ?? null,
    seq: state.seq + 1,
  };
  emit();
}

export function setDecorStudioScope(scope: StudioScope): void {
  if (!state.open || state.scope === scope) return;
  state = { ...state, scope, initialItemId: null };
  emit();
}

export function clearDecorInitialItem(): void {
  if (!state.initialItemId) return;
  state = { ...state, initialItemId: null };
  emit();
}

export function closeDecorStudio(): void {
  if (!state.open && state.petId === null && state.initialItemId === null) return;
  state = {
    ...state,
    open: false,
    petId: null,
    initialItemId: null,
  };
  emit();
}

export function useDecorStudioState(): DecorStudioState {
  return useSyncExternalStore(subscribeDecorStudio, getDecorStudioState, () => SERVER_SNAPSHOT);
}
