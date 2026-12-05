"use client";

import React, { createContext, useCallback, useContext, useMemo, useRef, useState } from "react";
import type { VillageEngineApi } from "@/lib/contracts";

type Reaction = "happy" | "eat" | "drink" | "levelup";

interface VillageValue {
  api: VillageEngineApi | null;
  setApi: (api: VillageEngineApi | null) => void;
  roomPetId: number | null;
  selectedPetId: number | null;
  selectPet: (petId: number | null) => void;
  /** Camera to the house door + circle wipe in `color`, then the room. */
  enterRoom: (petId: number, color: string) => Promise<void>;
  exitRoom: (color?: string) => Promise<void>;
  playReaction: (petId: number, kind: Reaction) => void;
  wipe: { phase: "idle" | "in" | "out"; color: string; seq: number };
  /** Room decorating mode for the current room. */
  decorOn: boolean;
  setDecorOn: (on: boolean) => void;
}

const VillageContext = createContext<VillageValue | null>(null);

export function useVillage(): VillageValue {
  const v = useContext(VillageContext);
  if (!v) throw new Error("useVillage outside VillageProvider");
  return v;
}

const WIPE_OUT_MS = 300;

function reducedMotion() {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

export function VillageProvider({ children }: { children: React.ReactNode }) {
  const [api, setApiState] = useState<VillageEngineApi | null>(null);
  const apiRef = useRef<VillageEngineApi | null>(null);
  const [roomPetId, setRoomPetId] = useState<number | null>(null);
  const [selectedPetId, setSelectedPetId] = useState<number | null>(null);
  const [wipe, setWipe] = useState<VillageValue["wipe"]>({ phase: "idle", color: "#4f8a6b", seq: 0 });
  const busy = useRef(false);
  const [decorOn, setDecorOnState] = useState(false);
  const setDecorOn = useCallback((on: boolean) => {
    setDecorOnState(on);
    apiRef.current?.setDecorMode(on);
  }, []);

  const setApi = useCallback((next: VillageEngineApi | null) => {
    apiRef.current = next;
    setApiState(next);
  }, []);

  /**
   * UX §9: the engine moves the camera for 600 ms and resolves; the pet-colour wipe starts at 240 ms and
   * covers the screen exactly when the engine resolves (scene swap hidden), then opens again.
   */
  const runWipe = useCallback(
    async (color: string, engineCall: () => Promise<void> | undefined, after: () => void) => {
      if (reducedMotion()) {
        await engineCall();
        after();
        return;
      }
      const startWipe = window.setTimeout(() => setWipe((w) => ({ phase: "in", color, seq: w.seq + 1 })), 240);
      await Promise.all([engineCall(), new Promise((r) => window.setTimeout(r, 600))]);
      window.clearTimeout(startWipe);
      setWipe((w) => (w.phase === "in" ? w : { phase: "in", color, seq: w.seq + 1 }));
      after();
      await new Promise((r) => window.setTimeout(r, 60));
      setWipe((w) => ({ phase: "out", color, seq: w.seq + 1 }));
      await new Promise((r) => window.setTimeout(r, WIPE_OUT_MS));
      setWipe((w) => ({ ...w, phase: "idle" }));
    },
    []
  );

  const enterRoom = useCallback(
    async (petId: number, color: string) => {
      if (busy.current) return;
      busy.current = true;
      setSelectedPetId(null);
      try {
        await runWipe(
          color,
          () => apiRef.current?.enterRoom(petId),
          () => setRoomPetId(petId)
        );
      } finally {
        busy.current = false;
      }
    },
    [runWipe]
  );

  const exitRoom = useCallback(
    async (color = "#4f8a6b") => {
      if (busy.current) return;
      busy.current = true;
      try {
        setDecorOnState(false);
        await runWipe(
          color,
          () => apiRef.current?.exitRoom(),
          () => setRoomPetId(null)
        );
      } finally {
        busy.current = false;
      }
    },
    [runWipe]
  );

  const playReaction = useCallback((petId: number, kind: Reaction) => {
    apiRef.current?.playReaction(petId, kind);
  }, []);

  const value = useMemo<VillageValue>(
    () => ({
      api,
      setApi,
      roomPetId,
      selectedPetId,
      selectPet: setSelectedPetId,
      enterRoom,
      exitRoom,
      playReaction,
      wipe,
      decorOn,
      setDecorOn,
    }),
    [api, setApi, roomPetId, selectedPetId, enterRoom, exitRoom, playReaction, wipe, decorOn, setDecorOn]
  );

  return <VillageContext.Provider value={value}>{children}</VillageContext.Provider>;
}
