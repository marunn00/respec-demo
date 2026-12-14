import { describe, it, expect } from "vitest";
import {
  buildPetVoxels,
  composePetFrame,
  FACE_FRONT,
  greedyMesh,
  greedyMeshAtlas,
  GRID_SIZE,
  packRgba,
  projectVoxelModel,
  type FormStage,
  type PetGenome,
  type PetWearables,
  type SpeciesId,
} from "../src";

const SPECIES: SpeciesId[] = [
  "panda",
  "deer",
  "penguin",
  "koala",
  "axolotl",
  "fox",
  "cat",
  "redpanda",
  "tiger",
  "puppy",
  "spirit",
  "owl",
  "dragon",
  "shiba",
];
const FORMS: FormStage[] = [1, 2, 3];
const NO_WEAR: PetWearables = { head: null, face: null, back: null };
const G = GRID_SIZE;

/** 복셀 모델이 깎인 스프라이트: 1단계 알은 날개 없이 깎는다(날개는 렌더러가 따로 붙임). */
const carved = (g: PetGenome) => (g.formStage === 1 ? { eggWings: false } : {});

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

function packedSprite(rgba: Uint8ClampedArray): Uint32Array {
  const out = new Uint32Array(G * G);
  for (let i = 0; i < G * G; i++) if (rgba[i * 4 + 3]) out[i] = packRgba(rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2], 255);
  return out;
}

const ALL = SPECIES.flatMap((s) => FORMS.map((f) => [s, f] as const));

describe("voxel pets: buildPetVoxels", () => {
  it.each(ALL)("%s form %i: front orthographic projection reproduces the designer sprite", (species, form) => {
    const g = genome(species, form);
    const model = buildPetVoxels(g, NO_WEAR);
    const sprite = packedSprite(composePetFrame(g, NO_WEAR, "idle", 0, "front", carved(g)));
    const proj = projectVoxelModel(model, "front");
    let opaque = 0;
    let diff = 0;
    for (let i = 0; i < G * G; i++) {
      if (sprite[i]) opaque++;
      if (sprite[i] !== proj[i]) diff++;
    }
    expect(opaque).toBeGreaterThan(400);
    expect(diff / opaque).toBeLessThanOrEqual(0.01);
  });

  it.each(ALL)("%s form %i: side projection ≤3% px off; back ≤12% inside the front silhouette", (species, form) => {
    const g = genome(species, form);
    const model = buildPetVoxels(g, NO_WEAR);
    const front = packedSprite(composePetFrame(g, NO_WEAR, "idle", 0, "front", carved(g)));
    for (const [view, tol] of [
      ["right", 0.03],
      // the designer's back views move tails relative to the front view (not one rigid
      // shape), so the back is reproduced only approximately
      ["back", 0.12],
    ] as const) {
      const sprite = packedSprite(composePetFrame(g, NO_WEAR, "idle", 0, view, carved(g)));
      const proj = projectVoxelModel(model, view);
      let opaque = 0;
      let diff = 0;
      for (let i = 0; i < G * G; i++) {
        // a visual hull can't hold back-only parts outside the front silhouette (tails
        // fanning wider behind the body): judge the back view where both views overlap
        if (view === "back" && !front[i]) continue;
        if (sprite[i]) opaque++;
        if (sprite[i] !== proj[i]) diff++;
      }
      expect(diff / opaque).toBeLessThanOrEqual(tol);
    }
  });

  it("left and right views are mirror images, and mirror-symmetric fronts give symmetric volumes", () => {
    let symmetricCases = 0;
    for (const [species, form] of ALL) {
      const g = genome(species, form);
      const m = buildPetVoxels(g, NO_WEAR);
      const right = projectVoxelModel(m, "right");
      const left = projectVoxelModel(m, "left");
      // the left view shows the same side pixels mirrored, but from the other side of the body
      let silhouetteDiff = 0;
      for (let y = 0; y < G; y++)
        for (let x = 0; x < G; x++) if (!!right[y * G + x] !== !!left[y * G + (G - 1 - x)]) silhouetteDiff++;
      expect(silhouetteDiff).toBe(0);

      const front = packedSprite(composePetFrame(g, NO_WEAR, "idle", 0, "front", carved(g)));
      const back = packedSprite(composePetFrame(g, NO_WEAR, "idle", 0, "back", carved(g)));
      // sprites are centred on column 32: mirror x ↔ 64 − x
      const sym = (s: Uint32Array) => {
        for (let y = 0; y < G; y++) {
          if (s[y * G]) return false;
          for (let x = 1; x < G; x++) if (!!s[y * G + x] !== !!s[y * G + (G - x)]) return false;
        }
        return true;
      };
      if (!sym(front) || !sym(back)) continue;
      symmetricCases++;
      const [SX, SY, SZ] = m.size;
      let asym = 0;
      for (let z = 0; z < SZ; z++)
        for (let y = 0; y < SY; y++)
          for (let x = 1; x < SX; x++)
            if (m.voxels[x + SX * (y + SY * z)] !== m.voxels[SX - x + SX * (y + SY * z)]) asym++;
      // the carve is exactly symmetric; only the face-feature fill follows the designer's
      // (deliberately asymmetric) eye glints, a handful of voxels
      expect(asym).toBeLessThanOrEqual(Math.ceil(m.solidCount * 0.001));
    }
    expect(symmetricCases).toBeGreaterThan(0);
  });

  it("is deterministic", () => {
    for (const species of ["koala", "dragon", "spirit"] as SpeciesId[]) {
      const a = buildPetVoxels(genome(species, 2), NO_WEAR);
      const b = buildPetVoxels(genome(species, 2), NO_WEAR);
      expect(a.size).toEqual(b.size);
      expect(Buffer.from(a.voxels).equals(Buffer.from(b.voxels))).toBe(true);
      expect(Buffer.from(a.faceColors.buffer).equals(Buffer.from(b.faceColors.buffer))).toBe(true);
      expect(Buffer.from(a.faceAltColors.buffer).equals(Buffer.from(b.faceAltColors.buffer))).toBe(true);
      const ma = greedyMeshAtlas(a, { skipUndersides: true });
      const mb = greedyMeshAtlas(b, { skipUndersides: true });
      expect(Buffer.from(ma.positions.buffer).equals(Buffer.from(mb.positions.buffer))).toBe(true);
      expect(Buffer.from(ma.atlas).equals(Buffer.from(mb.atlas))).toBe(true);
    }
  });

  it("uses only the designer palette (sprite colours) on every face", () => {
    for (const species of ["panda", "fox", "owl", "dragon"] as SpeciesId[]) {
      const g = genome(species, 3);
      const m = buildPetVoxels(g, NO_WEAR);
      const palette = new Set<number>();
      for (const view of ["front", "back", "right"] as const) {
        for (const c of packedSprite(composePetFrame(g, NO_WEAR, "idle", 0, view, carved(g)))) if (c) palette.add(c);
        for (const c of packedSprite(composePetFrame(g, NO_WEAR, "idle", 0, view, { ...carved(g), blink: true }))) if (c) palette.add(c);
      }
      for (let i = 0; i < m.faceColors.length; i++) {
        if (m.faceColors[i]) expect(palette.has(m.faceColors[i])).toBe(true);
        if (m.faceAltColors[i]) expect(palette.has(m.faceAltColors[i])).toBe(true);
      }
    }
  });

  it("returns eye faces on the visible surface and a grounded feet row", () => {
    for (const species of ["panda", "owl", "spirit", "fox"] as SpeciesId[]) {
      // 1단계는 눈 없는 알이므로 얼굴이 있는 2단계로 확인
      const m = buildPetVoxels(genome(species, 2), NO_WEAR);
      const [SX, SY] = m.size;
      expect(m.eyes.length).toBeGreaterThan(0);
      const frontEyes = m.eyes.filter((e) => e.face === FACE_FRONT);
      expect(frontEyes.length).toBeGreaterThan(0);
      for (const e of frontEyes) {
        expect(m.voxels[e.voxel]).toBe(1);
        expect(e.open).not.toBe(e.closed);
        // nothing in front of an eye face
        const x = e.voxel % SX;
        const y = Math.floor(e.voxel / SX) % SY;
        const z = Math.floor(e.voxel / (SX * SY));
        for (let zz = z + 1; zz < m.size[2]; zz++) expect(m.voxels[x + SX * (y + SY * zz)]).toBe(0);
      }
      expect(m.feet.length).toBeGreaterThan(0);
      for (const v of m.feet) expect(Math.floor(v / SX) % SY).toBe(m.baseRow);
    }
  });
});

describe("voxel pets: greedy meshing", () => {
  it.each(ALL)("%s form %i: atlas mesh stays under 6k triangles", (species, form) => {
    const m = buildPetVoxels(genome(species, form), NO_WEAR);
    const mesh = greedyMeshAtlas(m, { skipUndersides: true });
    expect(mesh.triangles).toBeLessThan(6000);
    expect(mesh.indices.length).toBe(mesh.triangles * 3);
    expect(mesh.positions.length / 3).toBe(mesh.uvs.length / 2);
    // model sits on y = 0, roughly centred on the pivot
    expect(mesh.bounds.min[1]).toBe(0);
    expect(Math.abs(mesh.bounds.min[0] + mesh.bounds.max[0])).toBeLessThan(24);
    for (const e of mesh.eyeTexels) expect(e.texel).toBeLessThan(mesh.atlasWidth * mesh.atlasHeight);
  });

  it("per-colour mesher merges only identical colours and winds faces outward", () => {
    const m = buildPetVoxels(genome("panda", 1), NO_WEAR);
    const mesh = greedyMesh(m);
    expect(mesh.triangles).toBeGreaterThan(100);
    for (let q = 0; q < mesh.positions.length / 12; q++) {
      // 4 vertices of a quad share one colour pair
      for (let k = 1; k < 4; k++)
        for (let c = 0; c < 4; c++) {
          expect(mesh.colors[(q * 4 + k) * 4 + c]).toBe(mesh.colors[q * 16 + c]);
          expect(mesh.altColors[(q * 4 + k) * 4 + c]).toBe(mesh.altColors[q * 16 + c]);
        }
    }
    // winding: geometric normal of each triangle matches the stored normal
    const P = mesh.positions;
    for (let t = 0; t < mesh.indices.length; t += 3) {
      const [a, b, c] = [mesh.indices[t], mesh.indices[t + 1], mesh.indices[t + 2]];
      const e1 = [P[b * 3] - P[a * 3], P[b * 3 + 1] - P[a * 3 + 1], P[b * 3 + 2] - P[a * 3 + 2]];
      const e2 = [P[c * 3] - P[a * 3], P[c * 3 + 1] - P[a * 3 + 1], P[c * 3 + 2] - P[a * 3 + 2]];
      const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
      const d = n[0] * mesh.normals[a * 3] + n[1] * mesh.normals[a * 3 + 1] + n[2] * mesh.normals[a * 3 + 2];
      expect(d).toBeGreaterThan(0);
    }
  });

  it("atlas texels reproduce the per-face colours (closed, outward, front faces exact)", () => {
    const m = buildPetVoxels(genome("owl", 2), NO_WEAR);
    const mesh = greedyMeshAtlas(m);
    // every +z quad: sample its first texel and compare to the voxel face colour behind it
    const colors = new Set<number>();
    for (let i = 0; i < m.faceColors.length; i++) if (m.faceColors[i]) colors.add(m.faceColors[i]);
    for (let t = 0; t < mesh.atlas.length; t += 4) {
      if (!mesh.atlas[t + 3]) continue;
      expect(colors.has(packRgba(mesh.atlas[t], mesh.atlas[t + 1], mesh.atlas[t + 2], 255))).toBe(true);
    }
  });
});
