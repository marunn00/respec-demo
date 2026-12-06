"use client";

import { useSyncExternalStore } from "react";

export interface YardEditorStoreState {
  open: boolean;
  petId: number | null;
}

const SERVER_SNAPSHOT: YardEditorStoreState = { open: false, petId: null };

let state: YardEditorStoreState = { open: false, petId: null };
const listeners = new Set<() => void>();

function emit(): void {
  for (const cb of listeners) cb();
}

export function getYardState(): YardEditorStoreState {
  return state;
}

export function subscribeYardState(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

/** Opens the house skin & 3x2 yard editor for `petId`. */
export function openYard(petId: number): void {
  if (!Number.isInteger(petId) || petId <= 0) return;
  if (state.open && state.petId === petId) return;
  state = { open: true, petId };
  emit();
}

/** Closes the yard editor overlay. */
export function closeYard(): void {
  if (!state.open && state.petId === null) return;
  state = { open: false, petId: null };
  emit();
}

export function useYardEditorState(): YardEditorStoreState {
  return useSyncExternalStore(subscribeYardState, getYardState, () => SERVER_SNAPSHOT);
}
