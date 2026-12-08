import { describe, it, expect } from "vitest";
import {
  buildLitSetFromSprites,
  buildPetLitSet,
  buildSelOut,
  buildShadeRamps,
  buildSpriteHeightNormal,
  collectPalette,
  composePetFrame,
  composePetLitSprites,
  litFrameKey,
  LitSpriteCache,
  luma,
  petFeatureColors,
  petInkColor,
  rgbToHsl,
  shadeSpriteCPU,
  STEP_BASE,
  STEP_DEEP,
  STEP_HIGHLIGHT,
  STEP_SHADOW,
  type FormStage,
  type PetGenome,
  type PetWearables,
  type SpeciesId,
} from "../src";

const SPECIES: SpeciesId[] = ["panda", "deer", "penguin", "koala", "axolotl", "fox", "cat", "redpanda", "tiger", "puppy", "spirit", "owl", "dragon", "shiba"];
const FORMS: FormStage[] = [1, 2, 3];
const NO_WEAR: PetWearables = { head: null, face: null, back: null };
const genome = (species: SpeciesId, formStage: FormStage): PetGenome => ({
  species,
  formStage,
  paletteId: "default",
  rarity: "common",
  traits: { headGear: "none", tailBack: "tail_1", auraWing: "none", eyes: "default", effect: "none" },
  archetype: "default",
});

const S = 64;
type Px = [number, number, number];
/** Synthetic sprite: list of filled discs/rects, with an ink ring around the union. */
function synth(paint: (x: number, y: number) => Px | null, ink: Px = [40, 30, 50]): Uint8ClampedArray {
  const out = new Uint8ClampedArray(S * S * 4);
  const fill = (x: number, y: number) => x >= 0 && y >= 0 && x < S && y < S && paint(x, y) !== null;
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const c = paint(x, y);
      let col: Px | null = c;
      if (!c && (fill(x - 1, y) || fill(x + 1, y) || fill(x, y - 1) || fill(x, y + 1))) col = ink;
      if (!col) continue;
      const o = (y * S + x) * 4;
      out[o] = col[0];
      out[o + 1] = col[1];
      out[o + 2] = col[2];
      out[o + 3] = 255;
    }
  return out;
}
const disc = (cx: number, cy: number, r: number, c: Px) => (x: number, y: number) => ((x - cx) ** 2 + (y - cy) ** 2 <= r * r ? c : null);
const nrm = (n: Uint8Array, i: number) => [n[i * 4] / 127.5 - 1, n[i * 4 + 1] / 127.5 - 1, n[i * 4 + 2] / 127.5 - 1];

describe("lit sprites: height + normal maps", () => {
  it("normals point up (toward the viewer) at the centre and outward at the silhouette", () => {
    const rgba = synth(disc(32, 32, 18, [200, 160, 120]));
    const m = buildSpriteHeightNormal(rgba, S, S);
    const c = nrm(m.normal, 32 * S + 32);
    expect(c[2]).toBeGreaterThan(0.97);
    let edges = 0;
    let outward = 0;
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        const i = y * S + x;
        if (!rgba[i * 4 + 3]) continue;
        const r = Math.hypot(x - 32, y - 32);
        if (r < 17.5) continue;
        edges++;
        const n = nrm(m.normal, i);
        // image y grows down, normal y grows up
        const dot = (n[0] * (x - 32) - n[1] * (y - 32)) / (r * Math.hypot(n[0], n[1]) || 1);
        if (dot > 0.5 && Math.hypot(n[0], n[1]) > 0.3) outward++;
      }
    expect(outward / edges).toBeGreaterThan(0.95);
  });

  it("real pets: outward at the silhouette, facing the viewer at the highest point", () => {
    for (const species of SPECIES) {
      const rgba = composePetFrame(genome(species, 2), NO_WEAR, "idle", 0, "front");
      const g = genome(species, 2);
      const m = buildSpriteHeightNormal(rgba, S, S, { ink: petInkColor(g), flatColors: petFeatureColors(g) });
      let top = 0;
      for (let i = 0; i < S * S; i++) if (m.height[i] > m.height[top]) top = i;
      expect(nrm(m.normal, top)[2]).toBeGreaterThan(0.9);
      let edges = 0;
      let ok = 0;
      for (let y = 1; y < S - 1; y++)
        for (let x = 1; x < S - 1; x++) {
          const i = y * S + x;
          if (!rgba[i * 4 + 3]) continue;
          let ox = 0;
          let oy = 0;
          for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]])
            if (!rgba[((y + dy) * S + x + dx) * 4 + 3]) {
              ox += dx;
              oy += dy;
            }
          if (!ox && !oy) continue;
          edges++;
          const n = nrm(m.normal, i);
          if (n[0] * ox - n[1] * oy > 0) ok++;
        }
      expect(ok / edges).toBeGreaterThan(0.9);
    }
  }, 30_000);

  it("interior ink lines crease: two parts read as two volumes", () => {
    // head (top disc) over body (bottom disc), separated by an ink line where they meet
    const head = disc(32, 22, 12, [220, 200, 180]);
    const body = disc(32, 42, 12, [220, 200, 180]);
    const rgba = synth((x, y) => {
      const a = head(x, y);
      const b = body(x, y);
      if (a && b && Math.abs(Math.hypot(x - 32, y - 22) - 12) < 1) return [40, 30, 50];
      return a ?? b;
    });
    const m = buildSpriteHeightNormal(rgba, S, S, { ink: (40 | (30 << 8) | (50 << 16) | (255 << 24)) >>> 0 });
    const seam = m.height[34 * S + 32];
    expect(m.height[22 * S + 32]).toBeGreaterThan(seam + 0.08);
    expect(m.height[44 * S + 32]).toBeGreaterThan(seam + 0.08);
  });

  it("face features stay flat: they never bend the surface", () => {
    const skin: Px = [220, 180, 150];
    const eye: Px = [20, 20, 30];
    const plain = synth(disc(32, 32, 18, skin));
    const withEye = synth((x, y) => (x >= 26 && x < 28 && y >= 28 && y < 31 ? eye : disc(32, 32, 18, skin)(x, y)));
    const flatColors = [(20 | (20 << 8) | (30 << 16) | (255 << 24)) >>> 0];
    const a = buildSpriteHeightNormal(plain, S, S);
    const b = buildSpriteHeightNormal(withEye, S, S, { flatColors });
    expect(Buffer.from(b.normal).equals(Buffer.from(a.normal))).toBe(true);
    expect(b.feature[29 * S + 26]).toBe(1);
  });

  it("is translation-equivariant (a 1-px bob moves the normals with it: no shimmer)", () => {
    const rgba = composePetFrame(genome("koala", 2), NO_WEAR, "idle", 0, "front");
    const shifted = new Uint8ClampedArray(rgba.length);
    for (let y = 0; y < S - 1; y++)
      for (let x = 0; x < S - 1; x++)
        for (let k = 0; k < 4; k++) shifted[((y + 1) * S + x + 1) * 4 + k] = rgba[(y * S + x) * 4 + k];
    const g = genome("koala", 2);
    const o = { ink: petInkColor(g), flatColors: petFeatureColors(g) };
    const a = buildSpriteHeightNormal(rgba, S, S, o);
    const b = buildSpriteHeightNormal(shifted, S, S, o);
    let diff = 0;
    for (let y = 2; y < S - 3; y++)
      for (let x = 2; x < S - 3; x++)
        for (let k = 0; k < 4; k++) if (a.normal[(y * S + x) * 4 + k] !== b.normal[((y + 1) * S + x + 1) * 4 + k]) diff++;
    expect(diff).toBe(0);
  });

  it("is stable across animation frames: unchanged neighbourhoods keep identical normals", () => {
    const g = genome("panda", 2);
    const o = { ink: petInkColor(g), flatColors: petFeatureColors(g) };
    let total = 0;
    for (const [state, f0, f1] of [["idle", 0, 1], ["talk", 0, 1], ["walk", 0, 2]] as const) {
      const A = composePetFrame(g, NO_WEAR, state, f0, "front");
      const B = composePetFrame(g, NO_WEAR, state, f1, "front");
      const a = buildSpriteHeightNormal(A, S, S, o);
      const b = buildSpriteHeightNormal(B, S, S, o);
      const R = 13;
      let checked = 0;
      for (let y = 0; y < S; y++)
        for (let x = 0; x < S; x++) {
          const i = y * S + x;
          if (!A[i * 4 + 3]) continue;
          let same = true;
          for (let dy = -R; dy <= R && same; dy++)
            for (let dx = -R; dx <= R && same; dx++) {
              const xx = x + dx;
              const yy = y + dy;
              if (xx < 0 || yy < 0 || xx >= S || yy >= S) continue;
              const j = (yy * S + xx) * 4;
              if (A[j] !== B[j] || A[j + 1] !== B[j + 1] || A[j + 2] !== B[j + 2] || A[j + 3] !== B[j + 3]) same = false;
            }
          if (!same) continue;
          checked++;
          for (let k = 0; k < 3; k++) expect(a.normal[i * 4 + k]).toBe(b.normal[i * 4 + k]);
        }
      total += checked;
    }
    expect(total).toBeGreaterThan(50);
  });

  it("is deterministic", () => {
    const g = genome("fox", 3);
    const a = buildPetLitSet(g, NO_WEAR, { cache: new LitSpriteCache() });
    const b = buildPetLitSet(g, NO_WEAR, { cache: new LitSpriteCache() });
    expect(Buffer.from(a.ramps.texture).equals(Buffer.from(b.ramps.texture))).toBe(true);
    expect([...a.frames.keys()]).toEqual([...b.frames.keys()]);
    for (const [k, fa] of a.frames) {
      const fb = b.frames.get(k)!;
      expect(Buffer.from(fa.maps.normal).equals(Buffer.from(fb.maps.normal))).toBe(true);
      expect(Buffer.from(fa.index).equals(Buffer.from(fb.index))).toBe(true);
      expect(Buffer.from(fa.selout.buffer).equals(Buffer.from(fb.selout.buffer))).toBe(true);
    }
  }, 30_000);
});

describe("lit sprites: hue-shifted ramps", () => {
  it("orders every ramp by luminance (deep < shadow < base ≤ highlight) and keeps highlights off white", () => {
    const all = new Set<number>();
    for (const s of SPECIES) for (const f of FORMS) for (const c of collectPalette([composePetFrame(genome(s, f), NO_WEAR, "idle", 0, "front")])) all.add(c);
    const ramps = buildShadeRamps([...all].sort((a, b) => a - b));
    const L = (pi: number, st: number) => {
      const c = ramps.step(pi, st);
      return luma([c & 255, (c >>> 8) & 255, (c >>> 16) & 255]);
    };
    for (let pi = 0; pi < ramps.palette.length; pi++) {
      const base = L(pi, STEP_BASE);
      if (base > 0.03) {
        expect(L(pi, STEP_DEEP)).toBeLessThan(L(pi, STEP_SHADOW));
        expect(L(pi, STEP_SHADOW)).toBeLessThan(base);
      } else {
        expect(L(pi, STEP_DEEP)).toBeLessThanOrEqual(L(pi, STEP_SHADOW));
        expect(L(pi, STEP_SHADOW)).toBeLessThanOrEqual(base);
      }
      expect(L(pi, STEP_HIGHLIGHT)).toBeGreaterThanOrEqual(base);
      if (base < 0.9) expect(L(pi, STEP_HIGHLIGHT)).toBeLessThan(0.97);
      // the designer colour itself is the base step
      expect(ramps.step(pi, STEP_BASE)).toBe(ramps.palette[pi]);
    }
  }, 30_000);

  it("caps the shadow steps: hue within ±20°, no saturated red from pale warm lights", () => {
    const rgb = (c: number): [number, number, number] => [c & 255, (c >>> 8) & 255, (c >>> 16) & 255];
    const chroma = (c: number) => {
      const v = rgb(c);
      return (Math.max(...v) - Math.min(...v)) / 255;
    };
    const hueDist = (a: number, b: number) => Math.abs(((rgbToHsl(rgb(a))[0] - rgbToHsl(rgb(b))[0] + 540) % 360) - 180);
    const all = new Set<number>();
    for (const s of SPECIES) for (const f of FORMS) for (const c of collectPalette(composePetLitSprites(genome(s, f), NO_WEAR).map((x) => x.rgba))) all.add(c);
    // the regression colours: peach and cream used to go to #b73539 / #a7363b
    const hex = (h: string) => {
      const n = parseInt(h.slice(1), 16);
      return ((n >> 16) | (((n >> 8) & 255) << 8) | ((n & 255) << 16) | (255 << 24)) >>> 0;
    };
    all.add(hex("#ffcca4"));
    all.add(hex("#fbba8e"));
    const ramps = buildShadeRamps([...all].sort((a, b) => a - b));
    for (let pi = 0; pi < ramps.palette.length; pi++) {
      const base = ramps.palette[pi];
      if (chroma(base) < 0.1) continue; // near-greys get a fixed cool tint instead
      const pale = rgbToHsl(rgb(base))[2] > 0.7;
      for (const st of [STEP_SHADOW, STEP_DEEP]) {
        const c = ramps.step(pi, st);
        if (chroma(c) > 0.04) expect(hueDist(c, base)).toBeLessThanOrEqual(20.5);
        expect(chroma(c)).toBeLessThanOrEqual(chroma(base) + (pale ? 0.01 : 0.11));
      }
    }
    for (const h of ["#ffcca4", "#fbba8e"]) {
      const pi = ramps.index.get(hex(h))!;
      const deep = ramps.step(pi, STEP_DEEP);
      expect(chroma(deep)).toBeLessThanOrEqual(chroma(hex(h)) + 0.01);
      expect(hueDist(deep, hex(h))).toBeLessThanOrEqual(15);
    }
  }, 30_000);

  it("shifts shadows toward cool and highlights toward warm hues", () => {
    const orange = (230 | (140 << 8) | (80 << 16) | (255 << 24)) >>> 0;
    const r = buildShadeRamps([orange]);
    const hue = (c: number) => rgbToHsl([c & 255, (c >>> 8) & 255, (c >>> 16) & 255])[0];
    const base = hue(orange);
    const cool = (h: number) => ((250 - h + 540) % 360) - 180;
    expect(Math.abs(cool(hue(r.step(0, STEP_SHADOW))))).toBeLessThan(Math.abs(cool(base)));
    expect(Math.abs(cool(hue(r.step(0, STEP_DEEP))))).toBeLessThan(Math.abs(cool(hue(r.step(0, STEP_SHADOW)))));
    const warm = (h: number) => Math.abs(((48 - h + 540) % 360) - 180);
    expect(warm(hue(r.step(0, STEP_HIGHLIGHT)))).toBeLessThanOrEqual(warm(base));
    expect(r.texture.length).toBe(4 * 4);
  });

  it.each(SPECIES)("%s: palette covers 100% of every frame and facing (all forms)", (species) => {
    for (const f of FORMS) {
      const set = buildPetLitSet(genome(species, f), NO_WEAR, { cache: new LitSpriteCache() });
      expect(set.missing).toBe(0);
      expect(set.ramps.palette.length).toBeLessThan(255);
      expect(set.frames.size).toBe(80);
      for (const fr of set.frames.values())
        for (let i = 0; i < S * S; i++) expect(fr.index[i] === 255).toBe(fr.rgba[i * 4 + 3] < 128);
    }
  }, 30_000);

  it.each(SPECIES)("%s: produces valid outward lit normals on 3/4 diagonals", (species) => {
    const g = genome(species, 2);
    const set = buildPetLitSet(g, NO_WEAR, { cache: new LitSpriteCache() });
    for (const facing of ["front_right", "back_right"] as const) {
      const fr = set.frames.get(litFrameKey(g, NO_WEAR, "idle", 0, facing, false));
      expect(fr, `${species} ${facing}`).toBeDefined();
      let litPixels = 0;
      for (let i = 0; i < S * S; i++) {
        if (fr!.rgba[i * 4 + 3] >= 128 && fr!.maps.normal[i * 4 + 3] === 255) litPixels++;
      }
      expect(litPixels).toBeGreaterThan(250);
    }
  }, 30_000);
});

describe("lit sprites: selective outline", () => {
  it("recolours only the outer ink ring, darker than and hue-shifted from the colour inside", () => {
    for (const species of ["panda", "fox", "spirit", "koala"] as SpeciesId[]) {
      const g = genome(species, 2);
      const rgba = composePetFrame(g, NO_WEAR, "idle", 0, "front");
      const ink = petInkColor(g);
      const sel = buildSelOut(rgba, S, S, { ink });
      expect(sel.count).toBeGreaterThan(100);
      const colours = new Set<number>();
      for (let i = 0; i < S * S; i++) {
        const c = ((rgba[i * 4] | (rgba[i * 4 + 1] << 8) | (rgba[i * 4 + 2] << 16) | (255 << 24)) >>> 0);
        if (!sel.outline[i]) {
          // everything else untouched
          for (let k = 0; k < 4; k++) expect(sel.rgba[i * 4 + k]).toBe(rgba[i * 4 + k]);
          continue;
        }
        expect(c).toBe(ink);
        expect(sel.outline[i]).not.toBe(ink);
        colours.add(sel.outline[i]);
      }
      // several colours (follows the parts), not one flat ink
      expect(colours.size).toBeGreaterThan(3);
    }
  });
});

describe("lit sprites: performance + CPU reference shader", () => {
  it("builds all frames for one species within the frame budget (median of 5 runs)", () => {
    const g = genome("panda", 3);
    const sprites = composePetLitSprites(g, NO_WEAR);
    const o = { ink: petInkColor(g), flatColors: petFeatureColors(g) };
    buildLitSetFromSprites(sprites, { ...o, cache: new LitSpriteCache() }); // warm-up (JIT)
    const samples: number[] = [];
    for (let r = 0; r < 5; r++) {
      const t = performance.now();
      buildLitSetFromSprites(sprites, { ...o, cache: new LitSpriteCache() });
      samples.push(performance.now() - t);
    }
    samples.sort((a, b) => a - b);
    const median = samples[Math.floor(samples.length / 2)];
    expect(median).toBeLessThan(process.env.CI ? 90 : 60);
  }, 30_000);

  it("CPU shader keeps the designer colour at base light and uses only ramp colours", () => {
    const g = genome("spirit", 2);
    const set = buildPetLitSet(g, NO_WEAR, { cache: new LitSpriteCache() });
    const fr = [...set.frames.values()][0];
    const allowed = new Set<number>();
    for (let pi = 0; pi < set.ramps.palette.length; pi++) for (let s = 0; s < 4; s++) allowed.add(set.ramps.step(pi, s));
    for (const c of fr.selout) if (c) allowed.add(c);
    const out = shadeSpriteCPU(fr.rgba, S, S, fr.maps, set.ramps, { light: [-0.5, 0.6, 0.62], selout: fr.selout });
    let n = 0;
    for (let i = 0; i < S * S; i++) {
      if (!out[i * 4 + 3]) continue;
      n++;
      expect(allowed.has((out[i * 4] | (out[i * 4 + 1] << 8) | (out[i * 4 + 2] << 16) | (255 << 24)) >>> 0)).toBe(true);
    }
    expect(n).toBeGreaterThan(400);
  });
});
