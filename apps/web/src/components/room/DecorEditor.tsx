"use client";

import { useEffect } from "react";
import type { PetSummary } from "@/lib/pets";
import { openDecorStudio } from "@/components/decor";

/**
 * Legacy RoomView decor entry adapter: opens the v4.1 full-screen Decor Studio on the room scope
 * and yields ownership to `DecorStudioHost` so scope switches between 방 / 마당 / 펫 stay mounted.
 */
export function DecorEditor({ pet, onExit }: { pet: PetSummary; onExit: () => void }) {
  useEffect(() => {
    openDecorStudio({ petId: pet.id, scope: "room" });
    const t = window.setTimeout(onExit, 0);
    return () => window.clearTimeout(t);
  }, [pet.id, onExit]);

  return null;
}
