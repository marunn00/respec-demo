"use client";

import { useMemo } from "react";
import { useSession } from "@/components/shell/AppSession";
import { fallbackLifeState, type AgentLifeState } from "@/components/home/homeModel";

/** Life state for one pet: server value when the life engine exists, a routine-based fallback otherwise. */
export function useLifeState(petId: number | null | undefined): AgentLifeState | null {
  const { lifeStates, pets, now } = useSession();
  return useMemo(() => {
    if (!petId) return null;
    const live = lifeStates[petId];
    if (live) return live;
    const pet = pets.find((p) => p.id === petId);
    return pet ? fallbackLifeState(pet, now) : null;
  }, [petId, lifeStates, pets, now]);
}
