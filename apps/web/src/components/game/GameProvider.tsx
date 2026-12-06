"use client";

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type {
  CollectionDto,
  CollectionKind,
  PetGiftDto,
  RitualTodayDto,
  SeasonDto,
  WorldCollectibleDto,
} from "@/lib/contracts";
import { useSession } from "@/components/shell/AppSession";
import { useToast } from "@/components/shell/Toast";
import { useVillage } from "@/components/home/VillageProvider";
import {
  claimGift,
  claimWeeklyRitual,
  collectWorldCollectibleApi,
  fetchCollections,
  fetchGifts,
  fetchRitualToday,
  fetchSeasonNow,
  fetchWorldCollectibles,
} from "./gameApi";
import { nextUnclaimedGift } from "./gameModel";

export type GameSheetState =
  | { kind: "collection"; filter: CollectionKind | "all" }
  | { kind: "gift"; giftId: number | null }
  | null;

interface GameContextValue {
  ritual: RitualTodayDto | null;
  season: SeasonDto | null;
  collections: CollectionDto | null;
  gifts: PetGiftDto[];
  unclaimedGifts: PetGiftDto[];
  collectibles: WorldCollectibleDto[];
  activeSheet: GameSheetState;
  busy: boolean;
  openCollection: (filter?: CollectionKind | "all") => void;
  openGift: (giftId?: number | null) => void;
  closeSheet: () => void;
  claimWeekly: () => Promise<void>;
  claimGiftById: (giftId: number) => Promise<void>;
  refreshGame: () => Promise<void>;
}

const GameContext = createContext<GameContextValue | null>(null);

export function useGame(): GameContextValue {
  const ctx = useContext(GameContext);
  if (!ctx) {
    throw new Error("useGame must be used inside GameProvider");
  }
  return ctx;
}

export function GameProvider({ children }: { children: React.ReactNode }) {
  const { nickname, lastEvent, devClock } = useSession();
  const toast = useToast();
  const village = useVillage();

  const [ritual, setRitual] = useState<RitualTodayDto | null>(null);
  const [season, setSeason] = useState<SeasonDto | null>(null);
  const [collections, setCollections] = useState<CollectionDto | null>(null);
  const [gifts, setGifts] = useState<PetGiftDto[]>([]);
  const [collectibles, setCollectibles] = useState<WorldCollectibleDto[]>([]);
  const [activeSheet, setActiveSheet] = useState<GameSheetState>(null);
  const [busy, setBusy] = useState(false);

  const openCollection = useCallback((filter: CollectionKind | "all" = "all") => {
    setActiveSheet({ kind: "collection", filter });
  }, []);

  const openGift = useCallback((giftId?: number | null) => {
    setActiveSheet({ kind: "gift", giftId: giftId ?? null });
  }, []);

  const closeSheet = useCallback(() => {
    setActiveSheet(null);
  }, []);

  const refreshGame = useCallback(async () => {
    const atIso = devClock.overridden ? devClock.at : undefined;
    const [r, s, c, g, w] = await Promise.all([
      fetchRitualToday(nickname),
      fetchSeasonNow(atIso),
      fetchCollections(nickname),
      fetchGifts(nickname),
      fetchWorldCollectibles(nickname),
    ]);
    setRitual(r);
    setSeason(s);
    setCollections(c);
    setGifts(g);
    setCollectibles(w);
  }, [nickname, devClock.overridden, devClock.at]);

  useEffect(() => {
    void refreshGame();
  }, [refreshGame]);

  // Refresh game state on live SSE events
  useEffect(() => {
    if (!lastEvent) return;
    const kind = lastEvent.type;
    if (
      kind === "ritual_updated" ||
      kind === "gift_found" ||
      kind === "collection_unlocked" ||
      kind === "pet_progressed" ||
      kind === "meal_logged" ||
      kind === "water_logged" ||
      kind === "proactive_message"
    ) {
      void refreshGame();
    }
  }, [lastEvent, refreshGame]);

  // Honor initial ?collection=1 / ?gift= deep links and tab re-tap reset
  useEffect(() => {
    if (typeof window === "undefined") return;
    const q = new URLSearchParams(window.location.search);
    if (q.get("collection") === "1") {
      setActiveSheet({ kind: "collection", filter: "all" });
    } else if (q.has("gift")) {
      const id = Number(q.get("gift"));
      setActiveSheet({ kind: "gift", giftId: Number.isInteger(id) && id > 0 ? id : null });
    }
    const onTabReselect = () => setActiveSheet(null);
    window.addEventListener("respec:tab-reselect", onTabReselect);
    return () => window.removeEventListener("respec:tab-reselect", onTabReselect);
  }, []);

  const unclaimedGifts = useMemo(() => gifts.filter((g) => !g.claimed), [gifts]);

  // Sync v4 VillageEngineApi world state (season, gifts, collectibles)
  useEffect(() => {
    if (!village.api || !season) return;
    village.api.setSeason?.({
      season: season.season,
      solarTermKey: season.solarTerm.key,
      festivalId: season.festivalId,
    });
  }, [village.api, season]);

  useEffect(() => {
    if (!village.api) return;
    village.api.setGifts?.(unclaimedGifts.map((g) => ({ id: g.id, petId: g.petId, itemKey: g.itemKey })));
  }, [village.api, unclaimedGifts]);

  useEffect(() => {
    if (!village.api) return;
    village.api.setCollectibles?.(
      collectibles.map((c) => ({ id: c.id, itemKey: c.itemKey, tileX: c.tileX, tileZ: c.tileZ }))
    );
  }, [village.api, collectibles]);

  const collectItemRef = useRef<(id: number) => Promise<void>>(async () => {});
  collectItemRef.current = async (id: number) => {
    const res = await collectWorldCollectibleApi(id, nickname);
    if (!res) return;
    setCollectibles((prev) => prev.filter((item) => item.id !== id));
    void refreshGame();
    toast.show(`${res.entry?.name ?? "마을 조각"}을 도감에 담았어요`, {
      tone: "success",
      action: { label: "도감 보기", onClick: () => openCollection() },
    });
  };

  useEffect(() => {
    const api = village.api;
    if (!api) return;
    const unsubGift = api.onGiftTap?.((giftId) => openGift(giftId));
    const unsubCol = api.onCollectibleTap?.((id) => {
      void collectItemRef.current(id);
    });
    return () => {
      if (typeof unsubGift === "function") unsubGift();
      if (typeof unsubCol === "function") unsubCol();
    };
  }, [village.api, openGift]);

  const claimWeekly = useCallback(async () => {
    if (busy || !ritual?.weeklyClaimable) return;
    setBusy(true);
    try {
      const res = await claimWeeklyRitual(nickname);
      setRitual(res.ritual);
      toast.show(`주간 온기 보상을 받았어요 · 별조각 +${res.reward.points}`, {
        tone: "success",
      });
    } catch {
      toast.show("보상을 아직 받을 수 없어요", "error");
    } finally {
      setBusy(false);
    }
  }, [busy, ritual?.weeklyClaimable, nickname, toast]);

  const claimGiftById = useCallback(
    async (giftId: number) => {
      if (busy) return;
      const target = gifts.find((g) => g.id === giftId) ?? nextUnclaimedGift(gifts);
      if (!target) return;
      setBusy(true);
      try {
        const res = await claimGift(target.id, nickname);
        setGifts((prev) => prev.map((g) => (g.id === target.id ? { ...g, claimed: true } : g)));
        village.playReaction(target.petId, "happy");
        setActiveSheet(null);
        await refreshGame();
        const ptsText = res.reward?.points ? ` · 별조각 +${res.reward.points}` : "";
        toast.show(`${target.name} 선물을 도감에 담았어요${ptsText}`, {
          tone: "success",
          action: { label: "도감 보기", onClick: () => openCollection() },
        });
      } catch {
        toast.show("선물을 받지 못했어요", "error");
      } finally {
        setBusy(false);
      }
    },
    [busy, gifts, nickname, village, refreshGame, toast, openCollection]
  );

  const value = useMemo<GameContextValue>(
    () => ({
      ritual,
      season,
      collections,
      gifts,
      unclaimedGifts,
      collectibles,
      activeSheet,
      busy,
      openCollection,
      openGift,
      closeSheet,
      claimWeekly,
      claimGiftById,
      refreshGame,
    }),
    [
      ritual,
      season,
      collections,
      gifts,
      unclaimedGifts,
      collectibles,
      activeSheet,
      busy,
      openCollection,
      openGift,
      closeSheet,
      claimWeekly,
      claimGiftById,
      refreshGame,
    ]
  );

  return <GameContext.Provider value={value}>{children}</GameContext.Provider>;
}
