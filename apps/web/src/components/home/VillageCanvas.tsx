"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "@/components/shell/AppSession";
import { haptic } from "@/components/shell/haptics";
import { classifyTimePeriod } from "@/scene/clock";
import { buildHomeModel, kstHour } from "./homeModel";
import { getVillageEngine } from "./getVillageEngine";
import { useVillage } from "./VillageProvider";
import { categoryColor } from "./petColors";
import { useSheets } from "@/components/shell/sheetsContext";
import { consumeFirstValue } from "./firstValue";

/** Persistent village stage. Lives in the (app) layout so tab switches never re-create the WebGL scene. */
export function VillageCanvas() {
  const router = useRouter();
  const { pets, lifeStates, threads, now, devClock } = useSession();
  const { setApi, api, selectPet, enterRoom } = useVillage();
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

  // real weather + real sunrise/sunset at the owner's location (any pet's life-state carries it)
  const weather = useMemo(() => Object.values(lifeStates).find((s) => s?.weather)?.weather ?? null, [lifeStates]);
  const weatherKey = weather ? `${weather.condition}|${weather.intensity}|${weather.windKmh ?? ""}|${weather.sunrise}|${weather.sunset}` : "";
  useEffect(() => {
    if (!api) return;
    if (weather?.sunrise && weather.sunset) api.setSunTimes?.(weather.sunrise, weather.sunset);
    api.setWeather?.(weather ? { condition: weather.condition, intensity: weather.intensity, windKmh: weather.windKmh ?? undefined } : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, weatherKey]);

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
