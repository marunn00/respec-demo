"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "@/components/shell/AppSession";
import { haptic } from "@/components/shell/haptics";
import { classifyTimePeriod } from "@/scene/clock";
import type { PetGiftDto, SeasonDto, WorldCollectibleDto } from "@/lib/contracts";
import { computeLocalSeason } from "@/scene/village/sunModel";
import { buildHomeModel, kstHour } from "./homeModel";
import { getVillageEngine } from "./getVillageEngine";
import { useVillage } from "./VillageProvider";
import { categoryColor } from "./petColors";
import { useSheets } from "@/components/shell/sheetsContext";
import { consumeFirstValue } from "./firstValue";
import { measureWorldInsets } from "./worldInsets";

/** Persistent village stage. Lives in the (app) layout so tab switches never re-create the WebGL scene. */
export function VillageCanvas() {
  const router = useRouter();
  const { nickname, pets, lifeStates, threads, now, devClock, weather, lastEvent, refresh } = useSession();
  const { setApi, api, selectPet, enterRoom } = useVillage();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [failed, setFailed] = useState(false);
  const [shown, setShown] = useState(false);
  const [gifts, setGifts] = useState<PetGiftDto[]>([]);
  const [collectibles, setCollectibles] = useState<WorldCollectibleDto[]>([]);
  const sheets = useSheets();
  const petsRef = useRef(pets);
  petsRef.current = pets;
  const threadsRef = useRef(threads);
  threadsRef.current = threads;
  const sheetsRef = useRef(sheets);
  sheetsRef.current = sheets;
  const nicknameRef = useRef(nickname);
  nicknameRef.current = nickname;
  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;
  const giftsRef = useRef(gifts);
  giftsRef.current = gifts;
  const collectiblesRef = useRef(collectibles);
  collectiblesRef.current = collectibles;
  const claimingGiftsRef = useRef(new Set<number>());
  const collectingIdsRef = useRef(new Set<number>());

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
      engine.onGiftTap?.((giftId) => {
        if (claimingGiftsRef.current.has(giftId)) return;
        const gift = giftsRef.current.find((g) => g.id === giftId) ?? null;
        haptic("tap");
        if (gift) engine?.playReaction(gift.petId, "happy");
        const nick = nicknameRef.current;
        if (!nick) return;
        claimingGiftsRef.current.add(giftId);
        setGifts((prev) => prev.filter((g) => g.id !== giftId));
        void (async () => {
          try {
            const res = await fetch(`/api/gifts/${giftId}/claim`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ nickname: nick }),
            });
            const data = (await res.json().catch(() => null)) as { ok?: boolean; entry?: unknown; reward?: unknown } | null;
            if (!res.ok || !data?.ok) {
              if (gift) setGifts((prev) => (prev.some((g) => g.id === giftId) ? prev : [...prev, gift]));
              return;
            }
            window.dispatchEvent(
              new CustomEvent("respec:gift-claimed", {
                detail: { giftId, gift, entry: data.entry ?? null, reward: data.reward ?? null },
              })
            );
            void refreshRef.current();
          } catch {
            if (gift) setGifts((prev) => (prev.some((g) => g.id === giftId) ? prev : [...prev, gift]));
          } finally {
            claimingGiftsRef.current.delete(giftId);
          }
        })();
      }) ?? (() => {}),
      engine.onCollectibleTap?.((collectibleId) => {
        if (collectingIdsRef.current.has(collectibleId)) return;
        const item = collectiblesRef.current.find((c) => c.id === collectibleId) ?? null;
        haptic("tap");
        const nick = nicknameRef.current;
        if (!nick) return;
        collectingIdsRef.current.add(collectibleId);
        setCollectibles((prev) => prev.filter((c) => c.id !== collectibleId));
        void (async () => {
          try {
            const res = await fetch("/api/village/collectibles/collect", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ nickname: nick, collectibleId }),
            });
            const data = (await res.json().catch(() => null)) as { ok?: boolean; entry?: unknown; reward?: unknown } | null;
            if (!res.ok || !data?.ok) {
              if (item) setCollectibles((prev) => (prev.some((c) => c.id === collectibleId) ? prev : [...prev, item]));
              return;
            }
            window.dispatchEvent(
              new CustomEvent("respec:collectible-collected", {
                detail: { collectibleId, item, entry: data.entry ?? null, reward: data.reward ?? null },
              })
            );
            void refreshRef.current();
          } catch {
            if (item) setCollectibles((prev) => (prev.some((c) => c.id === collectibleId) ? prev : [...prev, item]));
          } finally {
            collectingIdsRef.current.delete(collectibleId);
          }
        })();
      }) ?? (() => {}),
      engine.onBoardTap?.(() => {
        haptic("tap");
        // V4-WIRE: Wave 2 별숲 한판 / 게시판 전용 시트 연결 시 respec:board-tap preventDefault() 처리
        const ev = new CustomEvent("respec:board-tap", { cancelable: true });
        if (window.dispatchEvent(ev)) {
          sheetsRef.current.openToday();
        }
      }) ?? (() => {}),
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

  const seasonDayKey = useMemo(() => {
    const k = new Date(now.getTime() + 9 * 3_600_000);
    const day = `${k.getUTCFullYear()}-${String(k.getUTCMonth() + 1).padStart(2, "0")}-${String(k.getUTCDate()).padStart(2, "0")}`;
    return devClock.overridden ? `${day}T${String(k.getUTCHours()).padStart(2, "0")}` : day;
  }, [now, devClock.overridden]);

  // Real 24 solar terms & Korean festival palette (instant KST local fallback + BE-2 sync).
  useEffect(() => {
    if (!api?.setSeason) return;
    const local = computeLocalSeason(now);
    api.setSeason({ season: local.season, solarTermKey: local.solarTerm.key, festivalId: local.festivalId });

    const ctrl = new AbortController();
    const qs = devClock.overridden ? `?at=${encodeURIComponent(now.toISOString())}` : "";
    fetch(`/api/season/now${qs}`, { signal: ctrl.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { ok?: boolean; season?: SeasonDto } | null) => {
        if (!ctrl.signal.aborted && data?.ok && data.season) {
          api.setSeason?.({
            season: data.season.season,
            solarTermKey: data.season.solarTerm.key,
            festivalId: data.season.festivalId,
          });
        }
      })
      .catch(() => {
        // Keep local KST fallback when offline or aborted
      });
    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, seasonDayKey, devClock.overridden]);

  const pickupEvent = lastEvent?.type === "gift_found" || lastEvent?.type === "collection_unlocked" ? lastEvent : null;

  useEffect(() => {
    if (!nickname) {
      setGifts([]);
      setCollectibles([]);
      return;
    }
    const ctrl = new AbortController();
    const q = encodeURIComponent(nickname);
    void Promise.all([
      fetch(`/api/gifts?nickname=${q}`, { signal: ctrl.signal })
        .then((res) => (res.ok ? res.json() : null))
        .then((data: { ok?: boolean; gifts?: PetGiftDto[] } | null) => {
          if (!ctrl.signal.aborted && data?.ok && Array.isArray(data.gifts)) {
            setGifts(data.gifts.filter((g) => !g.claimed));
          }
        })
        .catch(() => {}),
      fetch(`/api/village/collectibles?nickname=${q}`, { signal: ctrl.signal })
        .then((res) => (res.ok ? res.json() : null))
        .then((data: { ok?: boolean; collectibles?: WorldCollectibleDto[] } | null) => {
          if (!ctrl.signal.aborted && data?.ok && Array.isArray(data.collectibles)) {
            setCollectibles(data.collectibles);
          }
        })
        .catch(() => {}),
    ]);
    return () => ctrl.abort();
  }, [nickname, seasonDayKey, pickupEvent]);

  const giftsSyncKey = JSON.stringify(gifts.map((g) => [g.id, g.petId, g.itemKey, g.claimed]));
  useEffect(() => {
    api?.setGifts?.(gifts.filter((g) => !g.claimed).map((g) => ({ id: g.id, petId: g.petId, itemKey: g.itemKey })));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, giftsSyncKey]);

  const collectiblesSyncKey = JSON.stringify(collectibles.map((c) => [c.id, c.itemKey, c.tileX, c.tileZ]));
  useEffect(() => {
    api?.setCollectibles?.(collectibles.map((c) => ({ id: c.id, itemKey: c.itemKey, tileX: c.tileX, tileZ: c.tileZ })));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, collectiblesSyncKey]);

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

  return (
    <div className={`rs-village ${shown ? "is-shown" : ""}`} aria-label="별숲 섬 마을">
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
