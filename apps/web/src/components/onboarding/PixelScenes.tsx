"use client";

import React, { useEffect, useRef } from "react";
import { composePetFrame, type AnimState, type FacingDirection, type PetGenome } from "@respec/pixel-engine";
import { previewGenome } from "@/components/shell/PetAvatar";

/*
 * Onboarding illustrations, drawn in code as pixel art (original drawings, no image files):
 *  - WelcomeIsland: a small island where the residents wave hello (첫 화면)
 *  - CalendarResident: an owl resident checking a wall calendar (태어난 해)
 * Each scene is a low-res canvas scaled up with crisp pixels; the residents are the app's own pet sprites.
 */

type Ctx = CanvasRenderingContext2D;

function px(ctx: Ctx, color: string, x: number, y: number, w = 1, h = 1) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}

/** Filled ellipse made of whole pixels (rows of spans). */
function blob(ctx: Ctx, color: string, cx: number, cy: number, rx: number, ry: number) {
  ctx.fillStyle = color;
  for (let y = -ry; y <= ry; y++) {
    const half = Math.round(rx * Math.sqrt(Math.max(0, 1 - (y * y) / (ry * ry))));
    ctx.fillRect(cx - half, cy + y, half * 2 + 1, 1);
  }
}

const frameCache = new Map<string, ImageData>();
function spriteData(ctx: Ctx, g: PetGenome, state: AnimState, frame: number, facing: FacingDirection): ImageData {
  const key = `${g.species}|${g.formStage}|${state}|${frame}|${facing}`;
  const hit = frameCache.get(key);
  if (hit) return hit;
  const rgba = composePetFrame(g, { head: null, face: null, back: null }, state, frame, facing);
  const img = ctx.createImageData(64, 64);
  img.data.set(rgba);
  frameCache.set(key, img);
  return img;
}

/** Draws a 64×64 pet sprite with its feet at (x, footY), alpha-composited. */
function drawPet(
  ctx: Ctx,
  scratch: HTMLCanvasElement,
  species: string,
  x: number,
  footY: number,
  state: AnimState,
  frame: number,
  facing: FacingDirection = "front"
) {
  const sctx = scratch.getContext("2d")!;
  sctx.clearRect(0, 0, 64, 64);
  sctx.putImageData(spriteData(sctx, previewGenome(species, 2), state, frame, facing), 0, 0);
  // sprite feet sit near row 58 of the 64-px cell
  ctx.drawImage(scratch, Math.round(x - 32), Math.round(footY - 58));
}

function useScene(
  w: number,
  h: number,
  draw: (ctx: Ctx, scratch: HTMLCanvasElement, tick: number) => void,
  periodMs = 200
) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    const scratch = document.createElement("canvas");
    scratch.width = 64;
    scratch.height = 64;
    let tick = 0;
    const paint = () => {
      ctx.clearRect(0, 0, w, h);
      try {
        draw(ctx, scratch, tick);
      } catch {
        // a failed sprite never breaks onboarding
      }
      tick++;
    };
    paint();
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const id = window.setInterval(paint, periodMs);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [w, h, periodMs]);
  return ref;
}

/* ───────────────────────── welcome island ───────────────────────── */

const ISLAND_W = 240;
const ISLAND_H = 150;
export const WELCOME_RESIDENTS = [
  { species: "spirit", x: 30, line: "오늘 기운 알려 줄게", role: "기운" },
  { species: "panda", x: 60, line: "끼니랑 물 챙겨 줄게", role: "식단" },
  { species: "penguin", x: 90, line: "비 오기 전에 말해 줄게", role: "날씨" },
  // 은지's exercise pet (shiba) and 이수용's study pet (fox) live on the island too (team integration 2026-12-11)
  { species: "shiba", x: 120, line: "3분만 같이 움직이자", role: "운동" },
  { species: "fox", x: 150, line: "오늘 분량만 같이 하자", role: "공부" },
  { species: "rabbit", x: 180, line: "같이 한 장 읽을까", role: "독서" },
  { species: "cat", x: 210, line: "네 목표도 같이 할래", role: "내 목표" },
] as const;

function drawIsland(ctx: Ctx, scratch: HTMLCanvasElement, tick: number) {
  // sea with drifting wave dashes
  px(ctx, "#5ea9dd", 0, 0, ISLAND_W, ISLAND_H);
  px(ctx, "#6db6e6", 0, 0, ISLAND_W, 40);
  for (let i = 0; i < 14; i++) {
    const y = 12 + ((i * 37) % 120);
    const x = ((i * 53 + tick) % (ISLAND_W + 20)) - 10;
    px(ctx, "#a9dbf5", x, y, 6, 1);
    px(ctx, "#a9dbf5", x + 2, y - 1, 2, 1);
  }
  // island: shallow ring, sand, grass
  blob(ctx, "#8fd0ec", 120, 104, 112, 40);
  blob(ctx, "#f1d9a2", 120, 102, 104, 34);
  blob(ctx, "#e2c587", 120, 108, 100, 28);
  blob(ctx, "#79c25a", 120, 96, 92, 26);
  blob(ctx, "#69b04d", 120, 102, 88, 20);
  // grass tufts
  for (let i = 0; i < 18; i++) px(ctx, "#4f9a3c", 40 + ((i * 29) % 160), 86 + ((i * 7) % 26), 2, 1);
  // cottage (back left)
  px(ctx, "#f4ead6", 22, 64, 26, 18);
  px(ctx, "#d9c9a8", 22, 80, 26, 2);
  for (let r = 0; r < 9; r++) px(ctx, r % 2 ? "#c8553f" : "#d8644b", 20 + r, 64 - r, 30 - r * 2, 1);
  px(ctx, "#8a5a3a", 32, 72, 6, 10);
  px(ctx, "#9cd3f0", 25, 68, 5, 5);
  px(ctx, "#9cd3f0", 40, 68, 5, 5);
  // chimney smoke puffs
  px(ctx, "#7b6a5a", 42, 52, 3, 6);
  const puff = tick % 12;
  px(ctx, "#eef4f6", 42 + (puff > 5 ? 1 : 0), 48 - (puff % 6), 3, 2);
  // pine tree (back right)
  px(ctx, "#7b4f2c", 213, 74, 3, 10);
  for (let r = 0; r < 4; r++) blob(ctx, r % 2 ? "#3f8a4a" : "#357a40", 214, 56 + r * 6, 6 + r * 2, 4);
  // signpost with a heart
  px(ctx, "#8a5a3a", 118, 66, 2, 14);
  px(ctx, "#c58a52", 108, 60, 22, 9);
  px(ctx, "#5a3a22", 108, 60, 22, 1);
  px(ctx, "#e8604a", 116, 62, 2, 2);
  px(ctx, "#e8604a", 120, 62, 2, 2);
  px(ctx, "#e8604a", 117, 64, 4, 2);
  px(ctx, "#e8604a", 118, 66, 2, 1);
  // residents waving: staggered happy hops
  WELCOME_RESIDENTS.forEach((r, i) => {
    const t = tick + i * 2;
    const hop = t % 10 < 4;
    drawPet(ctx, scratch, r.species, r.x, 124, hop ? "happy" : "idle", hop ? t % 4 : (t >> 2) % 2);
  });
}

/** Welcome step art: the island with the seven kinds of residents waving, each saying what it does. */
export function WelcomeIsland() {
  const ref = useScene(ISLAND_W, ISLAND_H, drawIsland, 180);
  return (
    <figure className="rs-scene rs-scene--island" aria-label="섬 앞에서 펫 주민들이 반겨 주는 그림">
      <ul className="rs-scene__bubbles" aria-label="펫마다 하는 일">
        {WELCOME_RESIDENTS.map((r, i) => (
          <li
            key={r.species}
            className="rs-scene__bubble rs-pixel"
            style={{ left: `${(r.x / ISLAND_W) * 100}%`, "--i": i } as React.CSSProperties}
          >
            <span>{r.line}</span>
            <small>{r.role}</small>
          </li>
        ))}
      </ul>
      <canvas ref={ref} width={ISLAND_W} height={ISLAND_H} className="rs-scene__canvas" />
    </figure>
  );
}

/* ───────────────────────── calendar resident ───────────────────────── */

const CAL_W = 180;
const CAL_H = 120;

function drawCalendar(ctx: Ctx, scratch: HTMLCanvasElement, tick: number) {
  // cosy wall and floor
  px(ctx, "#f6ecd9", 0, 0, CAL_W, CAL_H);
  for (let x = 0; x < CAL_W; x += 12) px(ctx, "#efe2c9", x, 0, 6, 92);
  px(ctx, "#c99a6b", 0, 92, CAL_W, 28);
  for (let x = 0; x < CAL_W; x += 18) px(ctx, "#b8875a", x, 92, 1, 28);
  px(ctx, "#a97a50", 0, 92, CAL_W, 2);
  // wall calendar
  const cx = 92;
  const cy = 14;
  px(ctx, "#6a4a32", cx + 30, cy - 4, 2, 4); // nail
  px(ctx, "#ffffff", cx, cy, 62, 56);
  px(ctx, "#e3d6c0", cx, cy + 55, 62, 1);
  px(ctx, "#e8604a", cx, cy, 62, 12);
  px(ctx, "#c94e3a", cx, cy + 11, 62, 1);
  // ring binders
  for (const rx of [cx + 10, cx + 26, cx + 42]) px(ctx, "#5b5b66", rx, cy - 2, 3, 5);
  // "year" bars on the header
  px(ctx, "#ffffff", cx + 22, cy + 4, 18, 3);
  // day grid 7×4 with one day circled (blinking)
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 7; c++) {
      const x = cx + 4 + c * 8;
      const y = cy + 17 + r * 9;
      px(ctx, c === 0 ? "#f2a294" : "#c9ccd6", x, y, 5, 4);
    }
  }
  const on = tick % 8 < 5;
  if (on) {
    const x = cx + 4 + 4 * 8 - 2;
    const y = cy + 17 + 2 * 9 - 2;
    ctx.strokeStyle = "#2e7a57";
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, 8, 7);
  }
  // little plant on the floor
  px(ctx, "#b76b45", 160, 82, 10, 10);
  blob(ctx, "#5aa04a", 165, 76, 6, 5);
  // the owl resident turns toward the calendar and nods
  const talk = tick % 10 < 5;
  drawPet(ctx, scratch, "owl", 50, 110, talk ? "talk" : "idle", (tick >> 1) % 2, "right");
}

/** Birth-year step art: an owl resident looking at a wall calendar. */
export function CalendarResident() {
  const ref = useScene(CAL_W, CAL_H, drawCalendar, 260);
  return (
    <figure className="rs-scene rs-scene--calendar" aria-label="달력을 보는 부엉이 주민 그림">
      <canvas ref={ref} width={CAL_W} height={CAL_H} className="rs-scene__canvas" />
    </figure>
  );
}

/** Village-name step art: the same island, quiet, with the chosen name on a big wooden sign. */
export function VillageIsland({ name }: { name: string }) {
  const ref = useScene(ISLAND_W, ISLAND_H, drawIsland, 180);
  return (
    <figure className="rs-scene rs-scene--island" aria-label={`${name} 마을 섬 그림`}>
      <span className="rs-scene__sign rs-pixel" key={name}>
        {name} 마을
      </span>
      <canvas ref={ref} width={ISLAND_W} height={ISLAND_H} className="rs-scene__canvas" />
    </figure>
  );
}
