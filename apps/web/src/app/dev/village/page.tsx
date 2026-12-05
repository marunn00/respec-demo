"use client";

/**
 * W3 dev preview for the 3D village engine (not linked from the app).
 * Mounts createVillageEngine with mock VillagePetInput data.
 */
import React, { useEffect, useRef, useState } from "react";
import type { VillageEngineApi, VillageLocation, VillagePetInput, RoutineSlot } from "@/lib/contracts";
import type { TimePeriod } from "@/lib/types";

const MOCK: VillagePetInput[] = [
  { id: 11, name: "별이", species: "spirit", formStage: 2, category: "saju", location: "observatory", routineSlot: "evening", hasUnread: true },
  { id: 12, name: "콩이", species: "shiba", formStage: 1, category: "meal", location: "kitchen", routineSlot: "meal", hasUnread: false },
];

const LOCATIONS: VillageLocation[] = ["home", "plaza", "garden", "observatory", "kitchen"];
const SLOTS: RoutineSlot[] = ["wake", "morning", "meal", "rest", "evening", "sleep"];

export default function VillageDevPage() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const apiRef = useRef<VillageEngineApi | null>(null);
  const [count, setCount] = useState(2);
  const [pets, setPets] = useState<VillagePetInput[]>(MOCK);
  const [period, setPeriod] = useState<TimePeriod | null>("day");
  const [log, setLog] = useState<string>("");
  const [fps, setFps] = useState(0);
  const [inRoom, setInRoom] = useState<number | null>(null);
  const [hideUi, setHideUi] = useState(false);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const c = q.get("pets");
    if (c !== null) setCount(Math.max(0, Math.min(2, Number(c))));
    const t = q.get("time");
    if (t === "morning" || t === "day" || t === "sunset" || t === "night") setPeriod(t);
    if (q.get("ui") === "0") setHideUi(true);
  }, []);

  useEffect(() => {
    let disposed = false;
    let api: VillageEngineApi | null = null;
    (async () => {
      const mod = await import("@/scene/village");
      if (disposed || !canvasRef.current) return;
      const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      api = mod.createVillageEngine(canvasRef.current, { reducedMotion, onFps: (f) => setFps(Math.round(f)) });
      apiRef.current = api;
      api.onPetTap((id) => setLog(`pet tap ${id}`));
      api.onHouseTap((id) => {
        setLog(`house tap ${id}`);
        void api?.enterRoom(id).then(() => setInRoom(id));
      });
      api.onEmptyLotTap(() => setLog("empty lot tap → /adopt"));
      (window as unknown as { __village: VillageEngineApi }).__village = api;
      setReady((n) => n + 1);
    })();
    return () => {
      disposed = true;
      api?.dispose();
      apiRef.current = null;
    };
  }, []);
  const [ready, setReady] = useState(0);

  const shown = pets.slice(0, count);
  useEffect(() => {
    apiRef.current?.setVillagePets(shown);
  }, [ready, count, pets]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    apiRef.current?.setTimeOverride(period);
  }, [ready, period]);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const room = q.get("room");
    if (ready && room) {
      const id = Number(room);
      setTimeout(() => void apiRef.current?.enterRoom(id).then(() => setInRoom(id)), 300);
    }
  }, [ready]);

  const update = (id: number, patch: Partial<VillagePetInput>) => setPets((ps) => ps.map((p) => (p.id === id ? { ...p, ...patch } : p)));

  const btn: React.CSSProperties = { padding: "6px 10px", borderRadius: 10, border: "1px solid #d8d2c4", background: "#fffdf7", fontSize: 13, cursor: "pointer" };

  return (
    <div style={{ position: "fixed", inset: 0, background: "#0d111a" }}>
      <canvas ref={canvasRef} style={{ width: "100%", height: "100%", display: "block" }} />
      {!hideUi && (
        <div style={{ position: "absolute", left: 8, top: 8, right: 8, display: "flex", flexWrap: "wrap", gap: 6, fontFamily: "system-ui, sans-serif" }}>
          <span style={{ ...btn, background: "#1f2a24", color: "#fff" }}>{fps} fps</span>
          {[0, 1, 2].map((n) => (
            <button key={n} style={{ ...btn, fontWeight: count === n ? 700 : 400 }} onClick={() => setCount(n)}>
              펫 {n}
            </button>
          ))}
          {(["morning", "day", "sunset", "night"] as const).map((p) => (
            <button key={p} style={{ ...btn, fontWeight: period === p ? 700 : 400 }} onClick={() => setPeriod(p)}>
              {p}
            </button>
          ))}
          <button style={btn} onClick={() => setPeriod(null)}>
            realtime
          </button>
          {shown.map((p) => (
            <React.Fragment key={p.id}>
              <button style={btn} onClick={() => void apiRef.current?.enterRoom(p.id).then(() => setInRoom(p.id))}>
                {p.name} 방
              </button>
              <button style={btn} onClick={() => void apiRef.current?.focusHouse(p.id)}>
                {p.name} 집
              </button>
              <select
                style={btn}
                value={p.location}
                onChange={(e) => update(p.id, { location: e.target.value as VillageLocation })}
              >
                {LOCATIONS.map((l) => (
                  <option key={l}>{l}</option>
                ))}
              </select>
              <select style={btn} value={p.routineSlot} onChange={(e) => update(p.id, { routineSlot: e.target.value as RoutineSlot })}>
                {SLOTS.map((l) => (
                  <option key={l}>{l}</option>
                ))}
              </select>
              <button style={btn} onClick={() => update(p.id, { hasUnread: !p.hasUnread })}>
                ! {p.hasUnread ? "on" : "off"}
              </button>
              {(["happy", "eat", "drink", "levelup"] as const).map((k) => (
                <button key={k} style={btn} onClick={() => apiRef.current?.playReaction(p.id, k)}>
                  {k}
                </button>
              ))}
            </React.Fragment>
          ))}
          {inRoom !== null && (
            <button style={{ ...btn, background: "#4f8a6b", color: "#fff" }} onClick={() => void apiRef.current?.exitRoom().then(() => setInRoom(null))}>
              ← 마을
            </button>
          )}
          <span style={{ ...btn, background: "#fffdf7" }}>{log || "탭해 보세요"}</span>
        </div>
      )}
    </div>
  );
}
