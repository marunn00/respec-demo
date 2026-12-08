"use client";

/**
 * W3 dev preview for the 3D village engine (not linked from the app).
 * Mounts createVillageEngine with mock VillagePetInput data.
 */
import React, { useEffect, useRef, useState } from "react";
import type { ActivitySpot, PetActivityKind, VillageEngineApi, VillageLocation, VillagePetInput, RoutineSlot, WeatherCondition } from "@/lib/contracts";

const WX_CONDITIONS: WeatherCondition[] = ["clear", "partly_cloudy", "cloudy", "fog", "drizzle", "rain", "heavy_rain", "snow", "thunder"];
import type { TimePeriod } from "@/lib/types";

const MOCK: VillagePetInput[] = [
  { id: 11, name: "별이", species: "spirit", formStage: 2, category: "saju", location: "observatory", routineSlot: "evening", hasUnread: true },
  { id: 12, name: "콩이", species: "panda", formStage: 1, category: "meal", location: "kitchen", routineSlot: "meal", hasUnread: false },
  { id: 13, name: "구름이", species: "redpanda", formStage: 1, category: "weather", location: "home", routineSlot: "rest", hasUnread: false },
];

const LOCATIONS: VillageLocation[] = ["home", "plaza", "garden", "observatory", "kitchen"];
const SLOTS: RoutineSlot[] = ["wake", "morning", "meal", "rest", "evening", "sleep"];

/** Mock activities (kind → typical spot/emote/thought) for exercising the life-sim engine. */
const MOCK_ACTIVITIES: Record<PetActivityKind, { spot: ActivitySpot; thought?: string; withOther?: boolean }> = {
  sleep: { spot: "room:bed" },
  nap: { spot: "bench", thought: "조금만 눈 붙일래" },
  cook: { spot: "kitchen_stove", thought: "오늘은 된장국!" },
  eat: { spot: "home_door" },
  tidy_home: { spot: "home_door" },
  decorate: { spot: "room:desk" },
  garden: { spot: "garden_bed", thought: "상추가 쑥쑥 크네" },
  water_plants: { spot: "garden_bed" },
  fish: { spot: "pier", thought: "오늘은 꼭 잡을 거야" },
  read: { spot: "bench" },
  stargaze: { spot: "observatory_scope", thought: "저 별 이름 뭐였지" },
  stroll: { spot: "beach" },
  chat_friend: { spot: "plaza_fountain", withOther: true },
  visit_friend: { spot: "friend_door", withOther: true },
  exercise: { spot: "flower_field" },
  daydream: { spot: "flower_field", thought: "구름이 솜사탕 같아" },
};
const ACT_KINDS = Object.keys(MOCK_ACTIVITIES) as PetActivityKind[];

function mockActivity(kind: PetActivityKind | "", self: number, other: number | undefined): VillagePetInput["activity"] {
  if (!kind) return null;
  const m = MOCK_ACTIVITIES[kind];
  return { kind, spot: m.spot, thought: m.thought ?? null, withPetId: m.withOther ? other ?? null : null, emote: null };
}

export default function VillageDevPage() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const apiRef = useRef<VillageEngineApi | null>(null);
  const [count, setCount] = useState(2);
  const [wx, setWx] = useState<{ condition: WeatherCondition; intensity: number } | null>(null);
  const [clockHHMM, setClockHHMM] = useState<string>("");
  const [pets, setPets] = useState<VillagePetInput[]>(MOCK);
  const [period, setPeriod] = useState<TimePeriod | null>("day");
  const [log, setLog] = useState<string>("");
  const [fps, setFps] = useState(0);
  const [inRoom, setInRoom] = useState<number | null>(null);
  const [hideUi, setHideUi] = useState(false);
  const [decor, setDecor] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [ghostItem, setGhostItem] = useState<string | null>(null);
  const [draft, setDraft] = useState<{ key: string; itemId: string; x: number; y: number; rotation: 0 | 90 | 180 | 270 }[]>([
    { key: "a", itemId: "crystal_orb", x: 3, y: 1, rotation: 0 },
    { key: "b", itemId: "lantern_paper", x: 1, y: 1, rotation: 0 },
    { key: "c", itemId: "tea_table", x: 3, y: 4, rotation: 0 },
    { key: "d", itemId: "water_station", x: 6, y: 1, rotation: 0 },
  ]);
  const decorTapRef = useRef<((x: number, y: number) => void) | null>(null);
  const anchorRef = useRef<HTMLDivElement>(null);
  const [ringParam, setRingParam] = useState(false);
  const [insetBox, setInsetBox] = useState<{ top: number; right: number; bottom: number; left: number } | null>(null);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const c = q.get("pets");
    if (c !== null) setCount(Math.max(0, Math.min(3, Number(c))));
    // ?wx=rain&i=0.7 (weather) and ?t=18:40 (scene clock, today)
    const wx = q.get("wx");
    if (wx) setWx({ condition: wx as WeatherCondition, intensity: Number(q.get("i") ?? 0.7) });
    const tq = q.get("t");
    if (tq) setClockHHMM(tq);
    const t = q.get("time");
    if (t === "morning" || t === "day" || t === "sunset" || t === "night") setPeriod(t);
    if (q.get("ui") === "0") setHideUi(true);
    if (q.get("ring") === "1") setRingParam(true);
    // ?act=11:fish,12:cook sets mock activities; ?cycle=1 steps pet 11 through all 16 kinds
    const act = q.get("act");
    if (act)
      setPets((ps) =>
        ps.map((p) => {
          const hit = act.split(",").map((x) => x.split(":")).find(([id]) => Number(id) === p.id);
          const other = ps.find((o) => o.id !== p.id)?.id;
          return hit ? { ...p, activity: mockActivity(hit[1] as PetActivityKind, p.id, other) } : p;
        })
      );
    if (q.get("cycle") === "1") {
      let i = 0;
      const tick = () => {
        const kind = ACT_KINDS[i % ACT_KINDS.length];
        i++;
        setPets((ps) => ps.map((p) => (p.id === 11 ? { ...p, activity: mockActivity(kind, 11, 12) } : p)));
        setLog(`activity: ${kind}`);
      };
      tick();
      const h = window.setInterval(tick, Number(q.get("every") ?? 7000));
      return () => window.clearInterval(h);
    }
    // ?sp=12:koala,11:spirit overrides mock species (designer v4 ids)
    const sp = q.get("sp");
    if (sp)
      setPets((ps) =>
        ps.map((p) => {
          const hit = sp.split(",").map((x) => x.split(":")).find(([id]) => Number(id) === p.id);
          return hit ? { ...p, species: hit[1] } : p;
        })
      );
  }, []);

  useEffect(() => {
    let disposed = false;
    let api: VillageEngineApi | null = null;
    (async () => {
      const mod = await import("@/scene/village");
      if (disposed || !canvasRef.current) return;
      const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const qp = new URLSearchParams(window.location.search);
      const f8 = qp.get("f8") === "1";
      const vdRaw = Number(qp.get("vd"));
      const villageDensity = vdRaw === 16 || vdRaw === 24 || vdRaw === 32 ? vdRaw : undefined;
      const petMotion = qp.get("pm") !== "0";
      const litSprites = qp.get("lit") !== "0";
      api = mod.createVillageEngine(canvasRef.current, { reducedMotion, builtInWipe: true, facings8: f8, villageDensity, petMotion, litSprites, onFps: (f) => setFps(Math.round(f)) });
      apiRef.current = api;
      api.onPetTap((id) => setLog(`pet tap ${id}`));
      api.onHouseTap((id) => {
        setLog(`house tap ${id}`);
        void api?.enterRoom(id).then(() => setInRoom(id));
      });
      api.onEmptyLotTap(() => setLog("empty lot tap → /adopt"));
      api.onDecorTileTap((x, y) => {
        setLog(`decor tile ${x},${y}`);
        decorTapRef.current?.(x, y);
      });
      api.onDecorItemTap((key) => {
        setLog(`decor item ${key}`);
        setSelected(key);
        api?.selectDecorItem(key);
      });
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
    // an explicit clock time wins over the period buttons
    apiRef.current?.setTimeOverride(clockHHMM ? null : period);
  }, [ready, period, clockHHMM]);

  useEffect(() => {
    apiRef.current?.setWeather?.(wx);
  }, [ready, wx]);

  useEffect(() => {
    const api = apiRef.current;
    if (!api) return;
    if (!clockHHMM) {
      api.setClockTime?.(null);
      return;
    }
    const m = /^(\d{1,2}):(\d{2})$/.exec(clockHHMM);
    if (!m) return;
    const d = new Date();
    d.setHours(Number(m[1]), Number(m[2]), 0, 0);
    api.setClockTime?.(d.toISOString());
  }, [ready, clockHHMM]);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const room = q.get("room");
    const focus = q.get("focus");
    // ?insets=top,right,bottom,left (CSS px): floating-panel framing check
    const ins = q.get("insets");
    if (ready && ins) {
      const [top, right, bottom, left] = ins.split(",").map(Number);
      apiRef.current?.setViewportInsets?.({ top, right, bottom, left });
      setInsetBox({ top, right, bottom, left });
    }
    if (ready && q.get("pf") === "1") setTimeout(() => apiRef.current?.setPetFocus?.(pets[0]?.id ?? null), 600);
    const panQ = q.get("pan");
    // ?pan=1 → first pet, ?pan=<id> → that pet (re-applied after a zoom so the pet stays centred)
    if (ready && panQ) {
      const pid = panQ === "1" ? pets[0]?.id ?? 0 : Number(panQ);
      setTimeout(() => void apiRef.current?.panToPet(pid), 500);
      setTimeout(() => void apiRef.current?.panToPet(pid), 3500);
    }
    if (ready && focus) setTimeout(() => void apiRef.current?.focusHouse(Number(focus)), 300);
    if (ready && q.get("decor") === "1" && room)
      setTimeout(() => {
        apiRef.current?.setDecorPreview({ themeId: null, items: draft });
        apiRef.current?.setDecorMode(true);
        setDecor(true);
        apiRef.current?.setDecorGhost({ itemId: "bookshelf_tall", x: 3, y: 4, rotation: 0, valid: false });
        apiRef.current?.selectDecorItem("a");
      }, 1200);
    if (ready && room) {
      const id = Number(room);
      setTimeout(() => void apiRef.current?.enterRoom(id).then(() => setInRoom(id)), 300);
    }
  }, [ready]);

  decorTapRef.current = (x, y) => {
    const api = apiRef.current;
    if (!api) return;
    const occupied = draft.some((d) => d.x === x && d.y === y && d.key !== selected);
    if (ghostItem) {
      api.setDecorGhost({ itemId: ghostItem, x, y, rotation: 0, valid: !occupied });
      if (!occupied) {
        const next = [...draft, { key: `n${Date.now()}`, itemId: ghostItem, x, y, rotation: 0 as const }];
        setDraft(next);
        api.setDecorPreview({ themeId: null, items: next });
        setGhostItem(null);
        setTimeout(() => api.setDecorGhost(null), 400);
      }
      return;
    }
    if (selected && !occupied) {
      const next = draft.map((d) => (d.key === selected ? { ...d, x, y } : d));
      setDraft(next);
      api.setDecorPreview({ themeId: null, items: next });
    } else {
      setSelected(null);
      api.selectDecorItem(null);
    }
  };

  useEffect(() => {
    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const el = anchorRef.current;
      const id = pets[0]?.id;
      const a = id != null ? apiRef.current?.getPetScreenAnchor(id) : null;
      if (el) {
        el.style.display = a && a.visible ? "block" : "none";
        // mock of the app's action ring: a circle around the body centre, anchor.radius + 12 px out
        if (a) {
          const r = (a.radius ?? 16) + 12;
          el.style.width = el.style.height = `${r * 2}px`;
          el.style.borderRadius = `${r}px`;
          el.style.transform = `translate(${a.x - r}px, ${a.y - r}px)`;
        }
      }
    };
    loop();
    return () => cancelAnimationFrame(raf);
  }, [pets]);

  const update = (id: number, patch: Partial<VillagePetInput>) => setPets((ps) => ps.map((p) => (p.id === id ? { ...p, ...patch } : p)));

  const btn: React.CSSProperties = { padding: "6px 10px", borderRadius: 10, border: "1px solid #d8d2c4", background: "#fffdf7", fontSize: 13, cursor: "pointer" };

  return (
    <div style={{ position: "fixed", inset: 0, background: "#0d111a" }}>
      <canvas ref={canvasRef} style={{ width: "100%", height: "100%", display: "block" }} />
      {insetBox && (
        <div
          style={{
            position: "absolute",
            top: insetBox.top,
            right: insetBox.right,
            bottom: insetBox.bottom,
            left: insetBox.left,
            border: "2px dashed rgba(255,255,255,0.8)",
            pointerEvents: "none",
          }}
        />
      )}
      {(!hideUi || ringParam) && (
        <div ref={anchorRef} style={{ position: "absolute", left: 0, top: 0, width: 12, height: 12, borderRadius: 6, border: "3px solid rgba(255,255,255,0.9)", boxShadow: "0 0 0 2px rgba(31,42,36,0.35)", pointerEvents: "none" }}>
          <div style={{ position: "absolute", left: "50%", top: "50%", width: 6, height: 6, margin: -3, borderRadius: 3, background: "#e8a33d" }} />
        </div>
      )}
      {!hideUi && (
        <div style={{ position: "absolute", left: 8, top: 8, right: 8, display: "flex", flexWrap: "wrap", gap: 6, fontFamily: "system-ui, sans-serif" }}>
          <span style={{ ...btn, background: "#1f2a24", color: "#fff" }}>{fps} fps</span>
          {[0, 1, 2, 3].map((n) => (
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
          <input
            style={{ ...btn, width: 70 }}
            placeholder="HH:MM"
            value={clockHHMM}
            onChange={(e) => setClockHHMM(e.target.value)}
            aria-label="scene time"
          />
          <select
            style={btn}
            value={wx?.condition ?? ""}
            onChange={(e) => setWx(e.target.value ? { condition: e.target.value as WeatherCondition, intensity: wx?.intensity ?? 0.7 } : null)}
            aria-label="weather"
          >
            <option value="">날씨 없음</option>
            {WX_CONDITIONS.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={wx?.intensity ?? 0.7}
            onChange={(e) => wx && setWx({ ...wx, intensity: Number(e.target.value) })}
            aria-label="weather intensity"
          />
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
              <select
                style={btn}
                value={p.activity?.kind ?? ""}
                onChange={(e) => {
                  const other = pets.find((q) => q.id !== p.id)?.id;
                  const act = mockActivity(e.target.value as PetActivityKind | "", p.id, other);
                  update(p.id, { activity: act });
                  // the friend joins a chat at the same spot (and hosts a visit at home)
                  if (act && other != null && act.kind === "chat_friend") update(other, { activity: { kind: "chat_friend", spot: act.spot, withPetId: p.id, emote: "music" } });
                  if (act && other != null && act.kind === "visit_friend") update(other, { activity: { kind: "chat_friend", spot: "home_door", withPetId: p.id, emote: "heart" } });
                }}
              >
                <option value="">활동 없음</option>
                {ACT_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {k}
                  </option>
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
          {shown.map((p) => (
            <React.Fragment key={`b${p.id}`}>
              <button style={btn} onClick={() => void apiRef.current?.playHouseBuild(p.id).then(() => setLog("build done"))}>
                {p.name} 집짓기
              </button>
              <button style={btn} onClick={() => void apiRef.current?.panToPet(p.id, 0.55)}>
                {p.name} 팬
              </button>
            </React.Fragment>
          ))}
          {inRoom !== null && (
            <>
              <button
                style={{ ...btn, fontWeight: decor ? 700 : 400 }}
                onClick={() => {
                  const on = !decor;
                  setDecor(on);
                  if (on) apiRef.current?.setDecorPreview({ themeId: null, items: draft });
                  apiRef.current?.setDecorMode(on);
                }}
              >
                꾸미기 {decor ? "on" : "off"}
              </button>
              {decor &&
                ["bookshelf_tall", "plant_monstera", "bed_cozy", "globe_antique"].map((it) => (
                  <button key={it} style={{ ...btn, fontWeight: ghostItem === it ? 700 : 400 }} onClick={() => {
                    setGhostItem(it);
                    apiRef.current?.setDecorGhost({ itemId: it, x: 4, y: 4, rotation: 0, valid: !draft.some((d) => d.x === 4 && d.y === 4) });
                  }}>
                    + {it}
                  </button>
                ))}
              {decor && selected && (
                <button style={btn} onClick={() => {
                  const next = draft.map((d) => (d.key === selected ? { ...d, rotation: ((d.rotation + 90) % 360) as 0 | 90 | 180 | 270 } : d));
                  setDraft(next);
                  apiRef.current?.setDecorPreview({ themeId: null, items: next });
                }}>
                  회전
                </button>
              )}
              {decor && (
                <select style={btn} onChange={(e) => apiRef.current?.setDecorPreview({ themeId: e.target.value || null, items: draft })}>
                  <option value="">기본 테마</option>
                  {["theme_study", "theme_gym", "theme_observatory", "theme_rooftop", "theme_teahouse", "theme_cozy_loft"].map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
              )}
            </>
          )}
          {inRoom !== null && (
            <button style={{ ...btn, background: "#4f8a6b", color: "#fff" }} onClick={() => {
              setDecor(false);
              void apiRef.current?.exitRoom().then(() => setInRoom(null));
            }}>
              ← 마을
            </button>
          )}
          <span style={{ ...btn, background: "#fffdf7" }}>{log || "탭해 보세요"}</span>
        </div>
      )}
    </div>
  );
}
