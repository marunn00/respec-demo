"use client";

import { useSyncExternalStore } from "react";
import { closeDecorStudio, openDecorStudio } from "@/components/decor/decorStore";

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

/** Opens the Decor Studio in yard scope for `petId`. */
export function openYard(petId: number): void {
  if (!Number.isInteger(petId) || petId <= 0) return;
  openDecorStudio({ petId, scope: "yard" });
  if (state.open && state.petId === petId) return;
  state = { open: true, petId };
  emit();
}

/** Closes the yard editor / Decor Studio. */
export function closeYard(): void {
  closeDecorStudio();
  if (!state.open && state.petId === null) return;
  state = { open: false, petId: null };
  emit();
}

export function useYardEditorState(): YardEditorStoreState {
  return useSyncExternalStore(subscribeYardState, getYardState, () => SERVER_SNAPSHOT);
}
