"use client";

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type {
  ClashResultDto,
  ClashTodayDto,
  CollectionDto,
  CollectionKind,
  PetGiftDto,
  RewardDto,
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
  fetchClashToday,
  fetchCollections,
  fetchGifts,
  fetchRitualToday,
  fetchSeasonNow,
  fetchWorldCollectibles,
  playClash,
} from "./gameApi";
import { nextUnclaimedGift, shouldFetchInitialGame } from "./gameModel";

export type GameSheetState =
  | { kind: "collection"; filter: CollectionKind | "all" }
  | { kind: "gift"; giftId: number | null }
  | { kind: "clash" }
  | null;

interface GameContextValue {
  ritual: RitualTodayDto | null;
  season: SeasonDto | null;
  collections: CollectionDto | null;
  gifts: PetGiftDto[];
  unclaimedGifts: PetGiftDto[];
  collectibles: WorldCollectibleDto[];
  clash: ClashTodayDto | null;
  activeSheet: GameSheetState;
  busy: boolean;
  openCollection: (filter?: CollectionKind | "all") => void;
  openGift: (giftId?: number | null) => void;
  openClash: () => void;
  closeSheet: () => void;
  claimWeekly: () => Promise<void>;
  claimGiftById: (giftId: number) => Promise<void>;
  submitClashPlay: (
    draftCardId: string,
    benchKeys: string[]
  ) => Promise<{ alreadyPlayed: boolean; result: ClashResultDto; reward: RewardDto } | null>;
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
  const { nickname, pets, lastEvent, devClock, devClockLoaded } = useSession();
  const toast = useToast();
  const village = useVillage();

  const [ritual, setRitual] = useState<RitualTodayDto | null>(null);
  const [season, setSeason] = useState<SeasonDto | null>(null);
  const [collections, setCollections] = useState<CollectionDto | null>(null);
  const [gifts, setGifts] = useState<PetGiftDto[]>([]);
  const [collectibles, setCollectibles] = useState<WorldCollectibleDto[]>([]);
  const [clash, setClash] = useState<ClashTodayDto | null>(null);
  const [activeSheet, setActiveSheet] = useState<GameSheetState>(null);
  const [busy, setBusy] = useState(false);
  const refreshSeqRef = useRef(0);

  const openCollection = useCallback((filter: CollectionKind | "all" = "all") => {
    setActiveSheet({ kind: "collection", filter });
  }, []);

  const openGift = useCallback((giftId?: number | null) => {
    setActiveSheet({ kind: "gift", giftId: giftId ?? null });
  }, []);

  const openClash = useCallback(() => {
    setActiveSheet({ kind: "clash" });
  }, []);

  const closeSheet = useCallback(() => {
    setActiveSheet(null);
  }, []);

  const refreshGame = useCallback(async () => {
    const seq = ++refreshSeqRef.current;
    const atIso = devClock.overridden ? devClock.at : undefined;
    const [r, s, c, g, w, ch] = await Promise.all([
      fetchRitualToday(nickname),
      fetchSeasonNow(atIso),
      fetchCollections(nickname),
      fetchGifts(nickname),
      fetchWorldCollectibles(nickname),
      fetchClashToday(nickname),
    ]);
    if (seq !== refreshSeqRef.current) return;
    setRitual(r);
    setSeason(s);
    setCollections(c);
    setGifts(g);
    setCollectibles(w);
    setClash(ch);
  }, [nickname, devClock.overridden, devClock.at]);

  useEffect(() => {
    if (!shouldFetchInitialGame(nickname, devClockLoaded)) return;
    void refreshGame();
  }, [nickname, devClockLoaded, refreshGame]);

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

  // Honor initial ?collection=1 / ?gift= / ?clash=1 deep links and tab re-tap reset
  useEffect(() => {
    if (typeof window === "undefined") return;
    const q = new URLSearchParams(window.location.search);
    if (q.get("collection") === "1") {
      setActiveSheet({ kind: "collection", filter: "all" });
    } else if (q.get("clash") === "1") {
      setActiveSheet({ kind: "clash" });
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
    // the plaza board opens the village notice board (growth, news, 오늘의 한판)
    const unsubBoard = api.onBoardTap?.(() => window.dispatchEvent(new CustomEvent("respec:open-board")));
    return () => {
      if (typeof unsubGift === "function") unsubGift();
      if (typeof unsubCol === "function") unsubCol();
      if (typeof unsubBoard === "function") unsubBoard();
    };
  }, [village.api, openGift, openClash]);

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

  const submitClashPlay = useCallback(
    async (draftCardId: string, benchKeys: string[]) => {
      if (busy) return null;
      setBusy(true);
      try {
        const res = await playClash(nickname, { draftCardId, benchKeys });
        setClash((prev) =>
          prev
            ? { ...prev, alreadyPlayed: true, lastResult: res.result }
            : prev
        );
        if (pets[0]?.id) {
          village.playReaction(pets[0].id, "happy");
        }
        void refreshGame();
        if (res.result.unlockedCard) {
          toast.show(`기억 카드 '${res.result.unlockedCard.name}'를 도감에 담았어요`, {
            tone: "success",
            action: { label: "도감 보기", onClick: () => openCollection("saju_card") },
          });
        }
        return res;
      } catch {
        toast.show("카드 조합을 다시 확인해 주세요", "error");
        return null;
      } finally {
        setBusy(false);
      }
    },
    [busy, nickname, pets, village, refreshGame, toast, openCollection]
  );

  const value = useMemo<GameContextValue>(
    () => ({
      ritual,
      season,
      collections,
      gifts,
      unclaimedGifts,
      collectibles,
      clash,
      activeSheet,
      busy,
      openCollection,
      openGift,
      openClash,
      closeSheet,
      claimWeekly,
      claimGiftById,
      submitClashPlay,
      refreshGame,
    }),
    [
      ritual,
      season,
      collections,
      gifts,
      unclaimedGifts,
      collectibles,
      clash,
      activeSheet,
      busy,
      openCollection,
      openGift,
      openClash,
      closeSheet,
      claimWeekly,
      claimGiftById,
      submitClashPlay,
      refreshGame,
    ]
  );

  return <GameContext.Provider value={value}>{children}</GameContext.Provider>;
}
