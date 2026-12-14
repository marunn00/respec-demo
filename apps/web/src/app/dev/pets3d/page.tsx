"use client";

/**
 * W6 dev preview: volumetric (voxel) pixel pets next to the designer's sprites.
 * Not linked from the app. URL params: ?sp=koala&form=2&mode=grid|single&state=idle
 * &time=day|night&yaw=45&auto=1&pitch=48&stretch=1&toon=0&ui=0
 */
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  createPetSpriteDataUrl,
  type FormStage,
  type PetGenome,
  type PetWearables,
  type SpeciesId,
} from "@respec/pixel-engine";
import type { PetPreview, PreviewPet } from "@/scene/pet3d/petPreview";
import type { PetVoxelReaction, PetVoxelState } from "@/scene/pet3d/PetVoxelActor";

const SPECIES: SpeciesId[] = [
  "koala",
  "panda",
  "spirit",
  "fox",
  "dragon",
  "owl",
  "deer",
  "penguin",
  "axolotl",
  "cat",
  "redpanda",
  "tiger",
  "puppy",
  "shiba",
  "rabbit",
];
const STATES: PetVoxelState[] = ["idle", "walk", "talk", "happy", "rest"];
const REACTIONS: PetVoxelReaction[] = ["happy", "surprise", "nod", "shake", "spin"];
const NO_WEAR: PetWearables = { head: null, face: null, back: null };

function genome(species: SpeciesId, formStage: FormStage): PetGenome {
  return {
    species,
    formStage,
    paletteId: "default",
    rarity: "common",
    traits: { headGear: "none", tailBack: "tail_1", auraWing: "none", eyes: "default", effect: "none" },
    archetype: "default",
  };
}

type Mode = "single" | "grid" | "forms";

export default function Pets3dDevPage() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const previewRef = useRef<PetPreview | null>(null);
  const [ready, setReady] = useState(false);
  const [species, setSpecies] = useState<SpeciesId>("koala");
  const [form, setForm] = useState<FormStage>(1);
  const [mode, setMode] = useState<Mode>("single");
  const [state, setState] = useState<PetVoxelState>("idle");
  const [time, setTime] = useState<"day" | "night">("day");
  const [yawDeg, setYawDeg] = useState(0);
  const [auto, setAuto] = useState(false);
  const [pitchDeg, setPitchDeg] = useState(48);
  const [stretch, setStretch] = useState(false);
  const [leanDeg, setLeanDeg] = useState(-1); // -1 = auto (pitch / 2)
  const [toon, setToon] = useState(true);
  const [hideUi, setHideUi] = useState(false);
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const on = () => setNarrow(window.innerWidth < 700);
    on();
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  const [stats, setStats] = useState({ triangles: 0, calls: 0, fps: 0, buildMs: 0, petTriangles: 0 });

  // URL params
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const sp = q.get("sp");
    if (sp && (SPECIES as string[]).includes(sp)) setSpecies(sp as SpeciesId);
    const f = Number(q.get("form"));
    if (f === 1 || f === 2 || f === 3) setForm(f);
    const m = q.get("mode");
    if (m === "single" || m === "grid" || m === "forms") setMode(m);
    const st = q.get("state");
    if (st && (STATES as string[]).includes(st)) setState(st as PetVoxelState);
    if (q.get("time") === "night") setTime("night");
    if (q.get("yaw")) setYawDeg(Number(q.get("yaw")) || 0);
    if (q.get("auto") === "1") setAuto(true);
    if (q.get("pitch")) setPitchDeg(Number(q.get("pitch")) || 48);
    if (q.get("stretch") === "1") setStretch(true);
    if (q.get("lean") !== null) setLeanDeg(Number(q.get("lean")));
    if (q.get("toon") === "0") setToon(false);
    if (q.get("ui") === "0") setHideUi(true);
  }, []);

  // engine
  useEffect(() => {
    let alive = true;
    let pv: PetPreview | null = null;
    (async () => {
      const mod = await import("@/scene/pet3d/petPreview");
      if (!alive || !canvasRef.current) return;
      const rq = Number(new URLSearchParams(window.location.search).get("round"));
      pv = new mod.PetPreview(canvasRef.current, { onStats: setStats, roundness: rq > 0 ? rq : undefined, depthScale: Number(new URLSearchParams(window.location.search).get("depth")) || undefined, highlight: new URLSearchParams(window.location.search).has("hl") ? Number(new URLSearchParams(window.location.search).get("hl")) : undefined });
      previewRef.current = pv;
      pv.start();
      setReady(true);
    })();
    return () => {
      alive = false;
      pv?.dispose();
      previewRef.current = null;
    };
  }, []);

  const pets = useMemo<PreviewPet[]>(() => {
    if (mode === "single") return [{ genome: genome(species, form), wearables: NO_WEAR, yaw: 0, col: 0, row: 0 }];
    if (mode === "forms")
      return ([1, 2, 3] as FormStage[]).map((f, i) => ({ genome: genome(species, f), wearables: NO_WEAR, yaw: 0, col: i, row: 0 }));
    // 8 angles (45° apart) of the chosen form, 4 × 2
    return Array.from({ length: 8 }, (_, c) => ({
      genome: genome(species, form),
      wearables: NO_WEAR,
      yaw: (c * Math.PI) / 4,
      col: c % 4,
      row: Math.floor(c / 4),
    }));
  }, [species, form, mode]);

  useEffect(() => {
    const pv = previewRef.current;
    if (!pv) return;
    pv.setPets(pets);
    pv.setState(state);
    pv.applyTurn((yawDeg * Math.PI) / 180);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, pets]);
  useEffect(() => previewRef.current?.setState(state), [ready, state]);
  useEffect(() => previewRef.current?.setTime(time), [ready, time]);
  useEffect(() => previewRef.current?.setToon(toon), [ready, toon]);
  useEffect(() => {
    const pv = previewRef.current;
    if (!pv) return;
    pv.pitch = (pitchDeg * Math.PI) / 180;
    pv.stretch = stretch;
    pv.tilt = ((leanDeg < 0 ? pitchDeg / 2 : leanDeg) * Math.PI) / 180;
  }, [ready, pitchDeg, stretch, leanDeg]);
  useEffect(() => {
    const pv = previewRef.current;
    if (!pv) return;
    pv.autoTurn = auto ? 0.9 : 0;
    if (!auto) pv.applyTurn((yawDeg * Math.PI) / 180);
  }, [ready, auto, yawDeg]);

  const sprites = useMemo(() => {
    const g = genome(species, form);
    return (["front", "right", "back"] as const).map((f) => createPetSpriteDataUrl(g, NO_WEAR, "idle", 0, 1, f));
  }, [species, form]);

  const btn = (on: boolean): React.CSSProperties => ({
    padding: "4px 8px",
    borderRadius: 6,
    border: "1px solid #2a2230",
    background: on ? "#2a2230" : "#fffaf0",
    color: on ? "#fffaf0" : "#2a2230",
    fontSize: 12,
    cursor: "pointer",
  });

  return (
    <div style={{ position: "fixed", inset: 0, background: "#1b1726", display: "flex", flexDirection: "column" }}>
      <canvas ref={canvasRef} style={{ flex: 1, width: "100%", minHeight: 0, display: "block", imageRendering: "pixelated" }} />
      {!hideUi && (
        <div
          style={{
            // phones: panel below the stage (never over the pet); desktop: floating panel
            position: narrow ? "relative" : "absolute",
            left: narrow ? 0 : 8,
            top: narrow ? 0 : 8,
            right: narrow ? 0 : 8,
            margin: narrow ? 8 : 0,
            maxHeight: narrow ? "46vh" : undefined,
            overflowY: narrow ? "auto" : undefined,
            maxWidth: 560,
            padding: 10,
            borderRadius: 10,
            background: "rgba(255,250,240,0.92)",
            color: "#2a2230",
            fontSize: 12,
            display: "flex",
            flexDirection: "column",
            gap: 6,
          }}
        >
          <div style={{ display: "flex", flexWrap: "wrap", gap: 4, alignItems: "center" }}>
            <select aria-label="species" value={species} onChange={(e) => setSpecies(e.target.value as SpeciesId)}>
              {SPECIES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            {([1, 2, 3] as FormStage[]).map((f) => (
              <button key={f} style={btn(form === f)} onClick={() => setForm(f)}>
                form {f}
              </button>
            ))}
            {(["single", "forms", "grid"] as Mode[]).map((m) => (
              <button key={m} style={btn(mode === m)} onClick={() => setMode(m)}>
                {m === "grid" ? "8 angles" : m}
              </button>
            ))}
            <button style={btn(time === "night")} onClick={() => setTime(time === "day" ? "night" : "day")}>
              {time}
            </button>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 4, alignItems: "center" }}>
            {STATES.map((s) => (
              <button key={s} style={btn(state === s)} onClick={() => setState(s)}>
                {s}
              </button>
            ))}
            <span style={{ width: 8 }} />
            {REACTIONS.map((r) => (
              <button key={r} style={btn(false)} onClick={() => previewRef.current?.react(r)}>
                {r}
              </button>
            ))}
            <button style={btn(false)} onClick={() => previewRef.current?.blink()}>
              blink
            </button>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
            <label>
              yaw {yawDeg}°{" "}
              <input type="range" min={-180} max={180} step={15} value={yawDeg} onChange={(e) => setYawDeg(Number(e.target.value))} />
            </label>
            <button style={btn(auto)} onClick={() => setAuto(!auto)}>
              turntable
            </button>
            <label>
              pitch {pitchDeg}°{" "}
              <input type="range" min={0} max={70} step={1} value={pitchDeg} onChange={(e) => setPitchDeg(Number(e.target.value))} />
            </label>
            <label>
              lean {leanDeg < 0 ? `auto ${(pitchDeg / 2).toFixed(0)}` : leanDeg}°{" "}
              <input type="range" min={-1} max={45} step={1} value={leanDeg} onChange={(e) => setLeanDeg(Number(e.target.value))} />
            </label>
            <button style={btn(stretch)} onClick={() => setStretch(!stretch)}>
              1/cos stretch
            </button>
            <button style={btn(toon)} onClick={() => setToon(!toon)}>
              toon
            </button>
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "flex-end" }}>
            {sprites.map((src, i) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={i} src={src} alt={["front", "side", "back"][i]} width={96} height={96} style={{ imageRendering: "pixelated", background: "#c8d2dc", borderRadius: 4 }} />
            ))}
            <div style={{ fontFamily: "monospace", fontSize: 11, lineHeight: 1.5 }}>
              sprite (designer) →
              <br />
              pet tris {stats.petTriangles} · build {stats.buildMs.toFixed(1)} ms
              <br />
              frame tris {stats.triangles} · calls {stats.calls} · {stats.fps.toFixed(0)} fps
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
