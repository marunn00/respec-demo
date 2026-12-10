/**
 * Nature: instanced pixel billboards (trees, pines, bushes, grass tufts, flowers, reeds,
 * rocks, shells, veggies) with wind sway, plus butterflies (day) and fireflies (night).
 */
import * as THREE from "three";
import type { Season } from "../../lib/contracts";
import { hash2, type VillageLayout } from "./layout";
import { getSpriteSheet, TEXELS_PER_TILE, type SpriteName } from "./pixelArt";
import { patchWorldMaterial, type WorldUniforms } from "./worldShader";
import { isPlaza, surfaceY, tileToWorld } from "./terrain";
import { PixelQuadParticles } from "./effects";

interface Placement {
  name: SpriteName;
  x: number;
  y: number;
  z: number;
  s: number;
}

type MatKind = "tree" | "grass" | "rigid";

const SWAY: Record<MatKind, number> = { tree: 0.018, grass: 0.1, rigid: 0 };

export interface NatureBuild {
  group: THREE.Group;
  setSeason(season: Season): void;
  update(dt: number, t: number, night: number, reducedMotion: boolean, px?: number): void;
  dispose(): void;
}

function spritePlane(name: SpriteName): THREE.PlaneGeometry {
  const sheet = getSpriteSheet();
  const [w, h] = sheet.sizes[name];
  const g = new THREE.PlaneGeometry(w / TEXELS_PER_TILE, h / TEXELS_PER_TILE);
  g.translate(0, h / TEXELS_PER_TILE / 2, 0);
  const [u0, v0, u1, v1] = sheet.frames[name];
  const uv = g.getAttribute("uv") as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) < 0.5 ? u0 : u1, uv.getY(i) < 0.5 ? v0 : v1);
  return g;
}

function kindOf(name: SpriteName): MatKind {
  if (name.startsWith("tree") || name.startsWith("pine") || name.startsWith("bush")) return "tree";
  if (name.startsWith("tuft") || name.startsWith("flower") || name.startsWith("reeds") || name.startsWith("veg")) return "grass";
  return "rigid";
}

export function buildNature(
  layout: VillageLayout,
  uniforms: WorldUniforms,
  extra: { veggies: { x: number; z: number; v: number }[] }
): NatureBuild {
  const group = new THREE.Group();
  group.name = "nature";
  const placements: Placement[] = [];
  const N = layout.size;

  const put = (name: SpriteName, wx: number, wz: number, s = 1) =>
    placements.push({ name, x: wx, y: surfaceY(layout, wx, wz), z: wz, s });

  for (const d of layout.decor) {
    const w = tileToWorld(0, 0);
    const wx = d.x - 0.5 + w.x;
    const wz = d.z - 0.5 + w.z;
    const s = 0.9 + hash2(Math.floor(d.x * 10), Math.floor(d.z * 10), 3) * 0.25;
    switch (d.kind) {
      case "tree":
        put(d.variant === 2 ? "tree2" : d.variant === 1 ? "tree1" : "tree0", wx, wz, s);
        break;
      case "pine":
        put(d.variant === 1 ? "pine1" : "pine0", wx, wz, s);
        break;
      case "bush":
        put(d.variant ? "bush1" : "bush0", wx, wz, s);
        break;
      case "rock":
        put(d.variant === 2 ? "rockBig" : d.variant ? "rock1" : "rock0", wx, wz, 1);
        break;
      case "shell":
        put("shell", wx, wz, 1);
        break;
      case "reeds":
        put(d.variant ? "reeds1" : "reeds0", wx, wz, 1);
        break;
      default:
        break;
    }
  }

  // Ground cover: tufts on grass, dense clumps on flower tiles.
  const flowerNames: SpriteName[] = ["flowerW", "flowerP", "flowerY", "flowerB"];
  for (let z = 0; z < N; z++) {
    for (let x = 0; x < N; x++) {
      const t = layout.tiles[z][x];
      if (layout.blocked[z][x]) continue;
      const c = tileToWorld(x, z);
      if (t === "grass") {
        // a young village has sparse grass and no wild flowers; both fill in as it grows
        const lv = layout.level ?? 4;
        const n = Math.floor(hash2(x, z, 31) * (lv === 0 ? 1.6 : lv === 1 ? 2.4 : 3.2));
        const flowerP = lv === 0 ? 0 : lv === 1 ? 0.06 : lv === 2 ? 0.12 : 0.18;
        for (let i = 0; i < n; i++) {
          const ox = (hash2(x, z, 40 + i) - 0.5) * 0.85;
          const oz = (hash2(x, z, 50 + i) - 0.5) * 0.85;
          const r = hash2(x, z, 60 + i);
          put(r < flowerP ? flowerNames[Math.floor(r * 22) % 4] : r < 0.6 ? "tuft0" : "tuft1", c.x + ox, c.z + oz, 1);
        }
      } else if (t === "flower") {
        for (let i = 0; i < 4; i++) {
          const ox = (hash2(x, z, 70 + i) - 0.5) * 0.9;
          const oz = (hash2(x, z, 80 + i) - 0.5) * 0.9;
          put(flowerNames[Math.floor(hash2(x, z, 90 + i) * 4)], c.x + ox, c.z + oz, 1);
        }
      } else if (t === "path" && !isPlaza(x, z) && hash2(x, z, 33) < 0.12) {
        // a weed in the cracks
        put("tuft1", c.x + (hash2(x, z, 34) - 0.5) * 0.7, c.z + 0.42, 0.7);
      }
    }
  }
  for (const v of extra.veggies) put((["veg0", "veg1", "veg2"] as const)[v.v % 3], v.x, v.z, 1);

  // Group per sprite name → InstancedMesh.
  const sheet = getSpriteSheet();
  const mats = new Map<MatKind, THREE.MeshLambertMaterial>();
  const depthMats = new Map<MatKind, THREE.MeshDepthMaterial>();
  const getMat = (k: MatKind) => {
    let m = mats.get(k);
    if (!m) {
      m = patchWorldMaterial(
        new THREE.MeshLambertMaterial({ map: sheet.texture, alphaTest: 0.5, side: THREE.DoubleSide }),
        uniforms,
        { billboard: true, sway: SWAY[k], cloud: true }
      );
      mats.set(k, m);
      const dm = patchWorldMaterial(
        new THREE.MeshDepthMaterial({ map: sheet.texture, alphaTest: 0.5, depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide }),
        uniforms,
        { billboard: true, sway: SWAY[k] }
      );
      depthMats.set(k, dm);
    }
    return m;
  };
  const byName = new Map<SpriteName, Placement[]>();
  for (const p of placements) {
    const list = byName.get(p.name) ?? [];
    list.push(p);
    byName.set(p.name, list);
  }
  const dummy = new THREE.Object3D();
  const meshes: THREE.InstancedMesh[] = [];
  for (const [name, list] of byName) {
    const kind = kindOf(name);
    const geom = spritePlane(name);
    const mesh = new THREE.InstancedMesh(geom, getMat(kind), list.length);
    list.forEach((p, i) => {
      dummy.position.set(p.x, p.y - 0.02, p.z);
      dummy.scale.set(p.s, p.s, p.s);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    const big = name.startsWith("tree") || name.startsWith("pine") || name === "rockBig" || name.startsWith("bush");
    mesh.castShadow = big;
    mesh.receiveShadow = true;
    if (big) mesh.customDepthMaterial = depthMats.get(kind);
    mesh.frustumCulled = false;
    mesh.name = `nature:${name}`;
    group.add(mesh);
    meshes.push(mesh);
  }

  /* butterflies */
  const flyTex = makeButterflyTexture();
  const butterflies: { sprite: THREE.Sprite; cx: number; cz: number; r: number; ph: number; sp: number; y: number }[] = [];
  const flyColors = ["#ffffff", "#ffe08a", "#ffb3d1", "#bfe3ff"];
  const flowerSpots: { x: number; z: number }[] = [];
  for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) if (layout.tiles[z][x] === "flower") flowerSpots.push(tileToWorld(x, z));
  for (let i = 0; i < 7; i++) {
    const spot = flowerSpots[Math.floor(hash2(i, 3, 99) * flowerSpots.length)] ?? { x: 0, z: 0 };
    const mat = new THREE.SpriteMaterial({ map: flyTex, color: flyColors[i % flyColors.length], alphaTest: 0.5 });
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(0.28, 0.28, 1);
    group.add(sprite);
    butterflies.push({ sprite, cx: spot.x, cz: spot.z, r: 0.6 + hash2(i, 1, 4) * 0.9, ph: i * 1.7, sp: 0.5 + hash2(i, 2, 5) * 0.5, y: surfaceY(layout, spot.x, spot.z) });
  }

  /* fireflies: 1–2 RT px crisp billboard quads */
  const FF = 70;
  const ffBase: { x: number; y: number; z: number; ph: number; sp: number }[] = [];
  const treeSpots = layout.decor.filter((d) => d.kind === "tree" || d.kind === "pine" || d.kind === "reeds");
  for (let i = 0; i < FF; i++) {
    const d = treeSpots[Math.floor(hash2(i, 7, 7) * treeSpots.length)];
    const w = d ? tileToWorld(Math.floor(d.x), Math.floor(d.z)) : { x: 0, z: 0 };
    const bx = w.x + (hash2(i, 8, 8) - 0.5) * 2.2;
    const bz = w.z + (hash2(i, 9, 9) - 0.5) * 2.2;
    ffBase.push({ x: bx, y: surfaceY(layout, bx, bz) + 0.4 + hash2(i, 10, 10) * 1.4, z: bz, ph: hash2(i, 11, 11) * 6.28, sp: 0.4 + hash2(i, 12, 12) * 0.6 });
  }
  const fireflies = new PixelQuadParticles(FF, { blending: THREE.AdditiveBlending, renderOrder: 7 });
  group.add(fireflies.mesh);

  return {
    group,
    setSeason(season: Season) {
      const next = getSpriteSheet(season).texture;
      mats.forEach((m) => {
        if (m.map !== next) m.map = next;
      });
      depthMats.forEach((m) => {
        if (m.map !== next) m.map = next;
      });
    },
    update(dt, t, night, reducedMotion, px = 1 / 32) {
      const day = 1 - night;
      for (const b of butterflies) {
        b.sprite.visible = day > 0.5;
        if (!b.sprite.visible) continue;
        const tt = reducedMotion ? b.ph : t * b.sp + b.ph;
        b.sprite.position.set(b.cx + Math.cos(tt) * b.r, b.y + 0.55 + Math.sin(tt * 2.3) * 0.18, b.cz + Math.sin(tt * 1.3) * b.r * 0.7);
        const flap = reducedMotion ? 1 : Math.abs(Math.sin(t * 14 + b.ph));
        b.sprite.scale.set(0.08 + 0.2 * flap, 0.26, 1);
      }
      fireflies.mesh.visible = night > 0.05;
      if (fireflies.mesh.visible) {
        for (let i = 0; i < FF; i++) {
          const f = ffBase[i];
          const tt = reducedMotion ? f.ph : t * f.sp + f.ph;
          const fx = f.x + Math.sin(tt * 0.7) * 0.5;
          const fy = f.y + Math.sin(tt * 1.3) * 0.25;
          const fz = f.z + Math.cos(tt * 0.5) * 0.5;
          const blink = Math.max(0, Math.sin(tt * 2.2)) ** 2 * night;
          fireflies.setParticle(i, fx, fy, fz, 1.0 * blink, 0.84 * blink, 0.22 * blink, blink, blink > 0.55 ? 2.0 : 1.0);
        }
        fireflies.commit(px);
      }
      void dt;
    },
    dispose() {
      for (const m of meshes) m.geometry.dispose();
      mats.forEach((m) => m.dispose());
      depthMats.forEach((m) => m.dispose());
      for (const b of butterflies) b.sprite.material.dispose();
      flyTex.dispose();
      fireflies.dispose();
    },
  };
}

function makeButterflyTexture(): THREE.CanvasTexture {
  const cv = document.createElement("canvas");
  cv.width = 8;
  cv.height = 8;
  const ctx = cv.getContext("2d")!;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 1, 3, 3);
  ctx.fillRect(5, 1, 3, 3);
  ctx.fillRect(1, 4, 2, 2);
  ctx.fillRect(5, 4, 2, 2);
  ctx.fillStyle = "#3a2a2a";
  ctx.fillRect(3, 1, 2, 5);
  const tex = new THREE.CanvasTexture(cv);
  tex.magFilter = tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function makeDotTexture(): THREE.CanvasTexture {
  const cv = document.createElement("canvas");
  cv.width = 8;
  cv.height = 8;
  const ctx = cv.getContext("2d")!;
  ctx.fillStyle = "rgba(255,255,255,0.35)";
  ctx.fillRect(1, 1, 6, 6);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(2, 2, 4, 4);
  ctx.fillRect(3, 1, 2, 6);
  ctx.fillRect(1, 3, 6, 2);
  const tex = new THREE.CanvasTexture(cv);
  tex.magFilter = tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  return tex;
}
