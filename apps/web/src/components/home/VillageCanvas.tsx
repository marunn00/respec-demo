"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "@/components/shell/AppSession";
import { haptic } from "@/components/shell/haptics";
import { useGame } from "@/components/game/GameProvider";
import type { ClashResultDto, HouseDecorDto } from "@/lib/contracts";
import { classifyTimePeriod } from "@/scene/clock";
import { getMealToday } from "@/lib/apiClient";
import { computeLocalSeason } from "@/scene/village/sunModel";
import { buildHomeModel, kstHour } from "./homeModel";
import { getVillageEngine } from "./getVillageEngine";
import { useVillage } from "./VillageProvider";
import { categoryColor } from "./petColors";
import { useSheets } from "@/components/shell/sheetsContext";
import { consumeFirstValue } from "./firstValue";
import { useToast } from "@/components/shell/Toast";
import { GROWTH_UNLOCKS, villageLevel, villageScore } from "./villageGrowth";
import { measureWorldInsets } from "./worldInsets";

type RoomContextEngine = {
  setMealContext?: (
    petIdOrCtx: number | { foods?: string[]; water?: { ml: number; goalMl: number; cupMl: number } | null },
    ctx?: { foods?: string[]; water?: { ml: number; goalMl: number; cupMl: number } | null }
  ) => void;
  setSajuElement?: (petIdOrEl: number | string | null, el?: string | null) => void;
  setPlazaClashState?: (result: Pick<ClashResultDto, "ownerTotal" | "outcome"> | null) => void;
  playPlazaCelebration?: (result: Pick<ClashResultDto, "ownerTotal" | "outcome">) => Promise<void>;
  setReducedMotion?: (on: boolean) => void;
};

/** Persistent village stage. Lives in the (app) layout so tab switches never re-create the WebGL scene. */
export function VillageCanvas() {
  const router = useRouter();
  const { nickname, user, pets, lifeStates, threads, now, devClock, weather, lastEvent } = useSession();
  const toast = useToast();
  const { setApi, api, selectPet, enterRoom, roomPetId } = useVillage();
  const { clash, activeSheet } = useGame();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [failed, setFailed] = useState(false);
  const [shown, setShown] = useState(false);
  const sheets = useSheets();
  const petsRef = useRef(pets);
  petsRef.current = pets;
  const threadsRef = useRef(threads);
  threadsRef.current = threads;
  const sheetsRef = useRef(sheets);
  sheetsRef.current = sheets;
  const wasClashOpenRef = useRef(false);
  const wasPlayedOnOpenRef = useRef(false);
  const celebratedSeedRef = useRef<string | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let engine: ReturnType<typeof getVillageEngine> | null = null;
    try {
      const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
      engine = getVillageEngine(canvas, { reducedMotion });
    } catch {
      setFailed(true);
      return;
    }
    setApi(engine);
    const offs = [
      engine.onPetTap((petId) => {
        haptic("tap");
        engine?.playReaction(petId, "happy");
        // a pet with news goes straight to the conversation (UX §6.5)
        const unread = threadsRef.current.find((t) => t.petId === petId)?.unread ?? 0;
        if (unread > 0) {
          const pet = petsRef.current.find((p) => p.id === petId);
          sheetsRef.current.openChat(petId, { action: pet ? consumeFirstValue(petId, pet.category) : null });
          return;
        }
        // bring the pet to 45% height first; the ring opens right away and re-tracks it while the camera eases
        void engine?.panToPet(petId, 0.45);
        selectPet(petId);
      }),
      engine.onHouseTap((petId) => {
        const pet = petsRef.current.find((p) => p.id === petId);
        void enterRoom(petId, categoryColor(pet?.category ?? "custom"));
      }),
      engine.onEmptyLotTap(() => router.push("/adopt")),
      // The plaza board opens 별숲 한판 (GameProvider subscribes to onBoardTap); here only the haptic.
      engine.onBoardTap?.(() => haptic("tap")) ?? (() => {}),
      engine.onDecorPickUp?.(() => haptic("tap")) ?? (() => {}),
      engine.onDecorDrop?.((e) => haptic(e.valid ? "success" : "warn")) ?? (() => {}),
    ];
    const t = window.setTimeout(() => setShown(true), 250);
    return () => {
      window.clearTimeout(t);
      offs.forEach((off) => off());
      setApi(null);
      engine?.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const model = useMemo(() => buildHomeModel({ pets, lifeStates, threads, now }), [pets, lifeStates, threads, now]);
  const villageKey = JSON.stringify(model.villagePets);

  // village growth: set the level before the pets so the island is built once at the right density
  const growth = villageLevel(villageScore({ createdAt: user?.createdAt, pets, now }));
  useEffect(() => {
    if (!api?.setVillageLevel || !user) return;
    api.setVillageLevel(growth);
    try {
      const key = `respec.villageLevel.${user.nickname}`;
      const prev = Number(window.localStorage.getItem(key) ?? "-1");
      window.localStorage.setItem(key, String(growth));
      if (prev >= 0 && growth > prev) toast.show(`마을이 자랐어요! ${GROWTH_UNLOCKS[growth] ?? ""}`, "success");
    } catch {
      // ignore
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, growth, user?.nickname]);

  useEffect(() => {
    api?.setVillagePets(model.villagePets);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, villageKey]);

  // Refresh viewport insets once home chrome settles after initial session load
  useEffect(() => {
    if (!api?.setViewportInsets || pets.length === 0) return;
    const push = () => api.setViewportInsets?.(measureWorldInsets(true));
    push();
    const t1 = window.setTimeout(push, 150);
    const t2 = window.setTimeout(push, 450);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [api, pets.length]);

  useEffect(() => {
    if (!api) return;
    if (!devClock.overridden) {
      api.setClockTime?.(null);
      api.setTimeOverride(null);
      return;
    }
    if (api.setClockTime) {
      // continuous real-sun lighting follows the dev clock
      api.setTimeOverride(null);
      api.setClockTime(now.toISOString());
      return;
    }
    const minutes = kstHour(now) * 60 + now.getUTCMinutes();
    api.setTimeOverride(classifyTimePeriod(minutes));
  }, [api, devClock.overridden, now]);

  // Real weather + real sun at the user's location (weather sync, spec addendum 2026-12-05).
  const wNow = weather?.now ?? null;
  const weatherKey = wNow ? `${wNow.condition}|${wNow.intensity.toFixed(2)}|${Math.round(wNow.windKmh ?? 0)}` : "none";
  useEffect(() => {
    if (!api?.setWeather) return;
    api.setWeather(wNow ? { condition: wNow.condition, intensity: wNow.intensity, windKmh: wNow.windKmh ?? undefined } : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, weatherKey]);
  useEffect(() => {
    if (!api?.setSunTimes || !wNow?.sunrise || !wNow?.sunset) return;
    api.setSunTimes(wNow.sunrise, wNow.sunset);
  }, [api, wNow?.sunrise, wNow?.sunset]);

  // Immediate local KST seasonal palette on first mount; GameProvider keeps it synced with /api/season/now.
  const seasonDayKey = useMemo(() => {
    const k = new Date(now.getTime() + 9 * 3_600_000);
    return `${k.getUTCFullYear()}-${String(k.getUTCMonth() + 1).padStart(2, "0")}-${String(k.getUTCDate()).padStart(2, "0")}`;
  }, [now]);

  useEffect(() => {
    if (!api?.setSeason) return;
    const local = computeLocalSeason(now);
    api.setSeason({ season: local.season, solarTermKey: local.solarTerm.key, festivalId: local.festivalId });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, seasonDayKey]);

  // Forward owner dominant 오행 to saju rooms (crystal & dome tint) via read-only chart view.
  const sajuPetId = pets.find((p) => p.category === "saju")?.id ?? null;
  useEffect(() => {
    const ext = api as RoomContextEngine | null;
    if (!ext?.setSajuElement) return;
    if (!nickname || !user?.birthDate || sajuPetId === null) {
      ext.setSajuElement(null);
      return;
    }
    const ctrl = new AbortController();
    fetch(`/api/pets/${sajuPetId}/life/reading?nickname=${encodeURIComponent(nickname)}&kind=chart`, {
      signal: ctrl.signal,
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { ok?: boolean; view?: { chart?: { elements?: Record<string, number> } } } | null) => {
        if (ctrl.signal.aborted) return;
        const els = data?.view?.chart?.elements;
        if (!els) return;
        let dom: string | null = null;
        let best = -Infinity;
        for (const [k, v] of Object.entries(els)) {
          if (typeof v === "number" && v > best) {
            best = v;
            dom = k;
          }
        }
        ext.setSajuElement?.(sajuPetId, dom);
        ext.setSajuElement?.(dom);
      })
      .catch(() => {});
    return () => ctrl.abort();
  }, [api, nickname, sajuPetId, user?.birthDate, user?.birthHour, user?.birthMinute, user?.birthCalendar, user?.birthIsLeapMonth]);

  // Forward real logged foods & today's water gauge into meal rooms.
  const mealEvent = lastEvent?.type === "meal_logged" || lastEvent?.type === "water_logged" ? lastEvent : null;
  useEffect(() => {
    const ext = api as RoomContextEngine | null;
    if (!ext?.setMealContext || !nickname || roomPetId === null) return;
    const active = pets.find((p) => p.id === roomPetId);
    if (!active || active.category !== "meal") return;
    let alive = true;
    getMealToday(nickname, roomPetId)
      .then((res) => {
        if (!alive || res.today.needsSetup) return;
        const foods = res.today.logs
          .flatMap((l) => l.items.map((it) => it.name))
          .filter(Boolean)
          .slice(-6);
        const water = {
          ml: res.today.water.ml,
          goalMl: res.today.water.goalMl,
          cupMl: res.today.profile.cupMl,
        };
        ext.setMealContext?.(roomPetId, { foods, water });
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [api, nickname, roomPetId, pets, mealEvent]);

  // Load each pet's house skin & 3x2 yard decor on mount and on room_updated / pet_updated events.
  const petIdsKey = pets.map((p) => p.id).join(",");
  const decorEvent = lastEvent?.type === "room_updated" || lastEvent?.type === "pet_updated" ? lastEvent : null;
  useEffect(() => {
    if (!api?.setHouseDecor || !nickname || pets.length === 0) return;
    const targetIds =
      decorEvent?.petId && pets.some((p) => p.id === decorEvent.petId) ? [decorEvent.petId] : pets.map((p) => p.id);
    const ctrl = new AbortController();
    const qNick = encodeURIComponent(nickname);
    void Promise.all(
      targetIds.map((pid) =>
        fetch(`/api/pets/${pid}/house-decor?nickname=${qNick}`, { signal: ctrl.signal })
          .then((res) => (res.ok ? res.json() : null))
          .then((data: { ok?: boolean; houseDecor?: HouseDecorDto } | null) => {
            if (!ctrl.signal.aborted && data?.ok && data.houseDecor) {
              api.setHouseDecor?.(pid, data.houseDecor);
            }
          })
          .catch(() => {})
      )
    );
    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, nickname, petIdsKey, decorEvent]);

  // Keep plaza star jar & pennant synced with today's 별숲 한판 state.
  useEffect(() => {
    const ext = api as RoomContextEngine | null;
    if (!ext?.setPlazaClashState) return;
    ext.setPlazaClashState(clash?.alreadyPlayed && clash.lastResult ? clash.lastResult : null);
  }, [api, clash?.alreadyPlayed, clash?.lastResult]);

  // Gather & cheer once when the user finishes 별숲 한판 and closes the clash sheet.
  useEffect(() => {
    const ext = api as RoomContextEngine | null;
    const isClashOpen = activeSheet?.kind === "clash";
    if (isClashOpen) {
      if (!wasClashOpenRef.current) {
        wasClashOpenRef.current = true;
        wasPlayedOnOpenRef.current = Boolean(clash?.alreadyPlayed);
      }
      return;
    }
    if (wasClashOpenRef.current) {
      wasClashOpenRef.current = false;
      if (
        !wasPlayedOnOpenRef.current &&
        clash?.alreadyPlayed &&
        clash.lastResult &&
        celebratedSeedRef.current !== clash.lastResult.seed
      ) {
        celebratedSeedRef.current = clash.lastResult.seed;
        void ext?.playPlazaCelebration?.(clash.lastResult);
      }
    }
  }, [api, activeSheet?.kind, clash?.alreadyPlayed, clash?.lastResult]);

  useEffect(() => {
    if (!api?.setAudioEnabled) return;
    const readPref = () => {
      try {
        return window.localStorage.getItem("respec.audio") === "1";
      } catch {
        return false;
      }
    };
    api.setAudioEnabled(readPref());
    const onStorage = (e: StorageEvent) => {
      if (e.key === null || e.key === "respec.audio") api.setAudioEnabled?.(readPref());
    };
    const onToggle = (e: Event) => {
      const detail = (e as CustomEvent<{ enabled?: boolean }>).detail;
      const next = typeof detail?.enabled === "boolean" ? detail.enabled : readPref();
      api.setAudioEnabled?.(next);
    };
    window.addEventListener("storage", onStorage);
    window.addEventListener("respec:audio-toggle", onToggle);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("respec:audio-toggle", onToggle);
    };
  }, [api]);

  useEffect(() => {
    const ext = api as RoomContextEngine | null;
    if (!ext?.setReducedMotion || typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = (matches: boolean) => ext.setReducedMotion?.(matches);
    sync(mq.matches);
    const onChange = (e: MediaQueryListEvent) => sync(e.matches);
    if (typeof mq.addEventListener === "function") {
      mq.addEventListener("change", onChange);
      return () => mq.removeEventListener("change", onChange);
    }
    mq.addListener?.(onChange);
    return () => mq.removeListener?.(onChange);
  }, [api]);

  return (
    <div className={`rs-village ${shown ? "is-shown" : ""}`} aria-label="섬 마을">
      <canvas ref={canvasRef} className="rs-village__canvas" />
      {failed ? (
        <div className="rs-village__fallback">
          <p>이 기기에서는 3D 마을을 그릴 수 없어요.</p>
          <span>소식과 기록은 그대로 쓸 수 있어요.</span>
        </div>
      ) : null}
    </div>
  );
}
