import * as THREE from "three";
import type { IslandLevel } from "../lib/island";
import type { LightingState } from "./clock";
import { applyIllustratedLook, INK_COLOR } from "./illustratedStyle";
import { mountKenneyPlacements, type KenneyPlacement } from "./kenneyAssets";
import { buildStylizedWater } from "./stylizedWater";

export interface FairytaleHouseDoor {
  index: number;
  houseX: number;
  doorWorldPos: THREE.Vector3;
  approachPos: THREE.Vector3;
  wallColor: string;
  roofColor: string;
  doorPivot: THREE.Group;
  interiorGlowMat: THREE.MeshBasicMaterial;
}

export interface FairytaleHarborHandle {
  group: THREE.Group;
  islandLevel: IslandLevel;
  houseDoors: FairytaleHouseDoor[];
  setDoorOpen: (houseIndex: number, openAmount: number) => void;
  update: (elapsedSec: number, lighting: LightingState, lampMult: number) => void;
  dispose: () => void;
}

interface AnimatedBoat {
  group: THREE.Group;
  baseY: number;
  baseX: number;
  phase: number;
}

interface FloatingCrystal {
  mesh: THREE.Mesh;
  baseY: number;
  phase: number;
}

interface SmokePuff {
  mesh: THREE.Mesh;
  baseX: number;
  baseY: number;
  baseZ: number;
  phase: number;
}

interface CirclingGull {
  group: THREE.Group;
  leftWing: THREE.Object3D;
  rightWing: THREE.Object3D;
  centerX: number;
  centerZ: number;
  radius: number;
  baseY: number;
  speed: number;
  phase: number;
}

interface DistantSailboat {
  group: THREE.Group;
  baseX: number;
  baseZ: number;
  driftAmp: number;
  speed: number;
  phase: number;
}

function makePlankTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.fillStyle = "#c99562";
    ctx.fillRect(0, 0, 256, 256);
    const plankCount = 8;
    const h = 256 / plankCount;
    for (let i = 0; i < plankCount; i++) {
      const shade = i % 2 === 0 ? "#d19d6a" : "#c28c5a";
      ctx.fillStyle = shade;
      ctx.fillRect(0, i * h + 1, 256, h - 2);
      ctx.fillStyle = "rgba(96, 56, 28, 0.38)";
      ctx.fillRect(0, i * h, 256, 2.5);
      // Warm painted wood grain streaks
      ctx.fillStyle = "rgba(255, 240, 212, 0.18)";
      ctx.fillRect(0, i * h + 6, 256, 3);
      ctx.fillStyle = "rgba(130, 82, 42, 0.14)";
      ctx.fillRect(28 + (i % 3) * 40, i * h + 16, 110, 2);
      // Joint & iron nail dots
      const jointX = ((i * 89 + 44) % 210) + 20;
      ctx.fillStyle = "rgba(96, 56, 28, 0.35)";
      ctx.fillRect(jointX, i * h, 2, h);
      ctx.fillStyle = "rgba(74, 44, 24, 0.5)";
      ctx.fillRect(jointX - 8, i * h + h * 0.45, 3, 3);
      ctx.fillRect(jointX + 7, i * h + h * 0.45, 3, 3);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 3);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeStoneWallTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.fillStyle = "#8a7f74";
    ctx.fillRect(0, 0, 256, 128);
    const rows = 5;
    const rh = 128 / rows;
    for (let r = 0; r < rows; r++) {
      const offset = (r % 2) * 24;
      for (let c = -1; c < 6; c++) {
        const tone = ["#a99e8f", "#9b9082", "#b3a896", "#8e8478"][(r * 3 + c + 4) % 4];
        ctx.fillStyle = tone;
        ctx.beginPath();
        ctx.roundRect(c * 48 + offset + 2, r * rh + 2, 44, rh - 4, 4);
        ctx.fill();
        ctx.fillStyle = "rgba(255,248,236,0.18)";
        ctx.fillRect(c * 48 + offset + 6, r * rh + 4, 36, 3);
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(7, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeCobblestoneTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.fillStyle = "#b5a694";
    ctx.fillRect(0, 0, 256, 256);
    const palette = ["#f2e6d5", "#e7d8c5", "#d9cbb8", "#efe0cd", "#d4c4b2"];
    const rows = 8;
    const cols = 6;
    const rh = 256 / rows;
    const cw = 256 / cols;
    for (let r = 0; r < rows; r++) {
      const shift = (r % 2) * (cw * 0.5);
      for (let c = -1; c <= cols; c++) {
        const idx = Math.abs(r * 7 + c * 3) % palette.length;
        ctx.fillStyle = palette[idx];
        ctx.beginPath();
        ctx.roundRect(c * cw + shift + 2.5, r * rh + 2.5, cw - 5, rh - 5, 7);
        ctx.fill();
        ctx.strokeStyle = "rgba(122, 92, 66, 0.25)";
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3.5, 4);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeMeadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 256, 256);
    grad.addColorStop(0, "#7ec468");
    grad.addColorStop(0.5, "#72ba5e");
    grad.addColorStop(1, "#66ad58");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);
    // Painted storybook grass tufts & clover dabs
    for (let i = 0; i < 140; i++) {
      const x = (i * 73) % 248 + 4;
      const y = (i * 119) % 248 + 4;
      ctx.fillStyle = i % 3 === 0 ? "rgba(164, 224, 114, 0.52)" : "rgba(74, 138, 66, 0.34)";
      ctx.beginPath();
      ctx.ellipse(x, y, 6 + (i % 4) * 2, 3, (i % 5) * 0.3, 0, Math.PI * 2);
      ctx.fill();
      if (i % 11 === 0) {
        ctx.fillStyle = i % 22 === 0 ? "#fff5b8" : "#ffb5c8";
        ctx.beginPath();
        ctx.arc(x, y, 2.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3.5);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeShingleRoofTexture(baseHex: string): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const base = new THREE.Color(baseHex);
    const dark = base.clone().multiplyScalar(0.8);
    const light = base.clone().lerp(new THREE.Color("#fff5e0"), 0.22);
    ctx.fillStyle = `#${base.getHexString()}`;
    ctx.fillRect(0, 0, 256, 256);
    const rows = 8;
    const cols = 8;
    const rh = 256 / rows;
    const cw = 256 / cols;
    for (let r = 0; r < rows; r++) {
      const off = (r % 2) * (cw * 0.5);
      for (let c = -1; c <= cols; c++) {
        ctx.fillStyle = (r + c) % 3 === 0 ? `#${light.getHexString()}` : `#${base.getHexString()}`;
        ctx.beginPath();
        ctx.roundRect(c * cw + off + 1, r * rh + 1, cw - 2, rh - 2, [2, 2, 10, 10]);
        ctx.fill();
        ctx.strokeStyle = `#${dark.getHexString()}`;
        ctx.lineWidth = 2.2;
        ctx.stroke();
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeWallPlasterTexture(baseHex: string): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const base = new THREE.Color(baseHex);
    const light = base.clone().lerp(new THREE.Color("#fff9ef"), 0.16);
    const shade = base.clone().multiplyScalar(0.9);
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, `#${light.getHexString()}`);
    grad.addColorStop(0.7, `#${base.getHexString()}`);
    grad.addColorStop(1, `#${shade.getHexString()}`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);
    // Subtle clapboard timber lines & watercolor brush texture
    ctx.fillStyle = "rgba(116, 70, 36, 0.08)";
    for (let y = 0; y < 256; y += 22) {
      ctx.fillRect(0, y, 256, 2);
    }
    for (let i = 0; i < 90; i++) {
      ctx.fillStyle = i % 2 === 0 ? "rgba(255,255,255,0.08)" : "rgba(120,76,40,0.05)";
      ctx.beginPath();
      ctx.arc((i * 59) % 256, (i * 97) % 256, 4 + (i % 5) * 2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeStripedAwningTexture(stripeHex: string): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 64;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const stripes = 8;
    const sw = 128 / stripes;
    for (let i = 0; i < stripes; i++) {
      ctx.fillStyle = i % 2 === 0 ? stripeHex : "#fffaf0";
      ctx.fillRect(i * sw, 0, sw, 64);
    }
    ctx.fillStyle = "rgba(120, 68, 30, 0.14)";
    ctx.fillRect(0, 52, 128, 12);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Painted storybook window: sky reflection glass, lace curtains, wooden mullions, glint. */
function makeWindowPaneTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 160;
  const ctx = c.getContext("2d");
  if (ctx) {
    const glass = ctx.createLinearGradient(0, 0, 0, 160);
    glass.addColorStop(0, "#86d5f7");
    glass.addColorStop(0.55, "#bce8fa");
    glass.addColorStop(1, "#ffe8bf");
    ctx.fillStyle = glass;
    ctx.fillRect(0, 0, 128, 160);
    // Warm cozy interior curtains tied neatly at sides
    ctx.fillStyle = "#fff4df";
    for (const side of [0, 1]) {
      const x0 = side === 0 ? 8 : 120;
      const x1 = side === 0 ? 44 : 84;
      ctx.beginPath();
      ctx.moveTo(x0, 8);
      ctx.lineTo(x1, 8);
      ctx.quadraticCurveTo(x1 - (side === 0 ? 18 : -18), 76, x0 + (side === 0 ? 10 : -10), 152);
      ctx.lineTo(x0, 152);
      ctx.closePath();
      ctx.fill();
    }
    // Crisp diagonal anime glass glints
    ctx.strokeStyle = "rgba(255,255,255,0.85)";
    ctx.lineWidth = 7;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(52, 42);
    ctx.lineTo(78, 18);
    ctx.moveTo(50, 62);
    ctx.lineTo(86, 30);
    ctx.stroke();
    // Crisp cream mullions
    ctx.fillStyle = "#fffaf2";
    ctx.fillRect(0, 0, 128, 11);
    ctx.fillRect(0, 149, 128, 11);
    ctx.fillRect(0, 0, 11, 160);
    ctx.fillRect(117, 0, 11, 160);
    ctx.fillRect(59, 0, 10, 160);
    ctx.fillRect(0, 76, 128, 9);
    ctx.strokeStyle = INK_COLOR;
    ctx.lineWidth = 3.5;
    ctx.strokeRect(1.5, 1.5, 125, 157);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function addBox(
  parent: THREE.Object3D,
  size: [number, number, number],
  mat: THREE.Material,
  pos: [number, number, number],
  rotY = 0
): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(size[0], size[1], size[2]), mat);
  m.position.set(pos[0], pos[1], pos[2]);
  m.rotation.y = rotY;
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

/**
 * Builds a rich, vibrant fairytale coastal village harbor:
 * - Translucent animated GLSL anime water with visible seabed, caustics, and shoreline foam
 * - Half-timbered Nordic-storybook gable houses with shingled roofs, shutters, flower boxes,
 *   striped awnings, signboards, curling chimney smoke & swinging doors
 * - CC0 Kenney 3D models (detailed trees, bushes, flowers, market stalls, benches, stone fountain,
 *   sailboats & fishing boats) styled seamlessly with warm cel shading & caramel ink outlines
 * - Scenic layered distant mountains, coastal lighthouse islands & sunlit 3D cumulus cloud banks
 */
export function buildFairytaleHarborScene(
  islandLevel: IslandLevel = 1
): FairytaleHarborHandle {
  const group = new THREE.Group();
  const disposables: (THREE.BufferGeometry | THREE.Material | THREE.Texture)[] = [];
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposables.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    disposables.push(t);
    return t;
  };

  const plankTex = trackTex(makePlankTexture());
  const stoneTex = trackTex(makeStoneWallTexture());
  const cobbleTex = trackTex(makeCobblestoneTexture());
  const meadowTex = trackTex(makeMeadowTexture());
  const windowPaneTex = trackTex(makeWindowPaneTexture());

  const windowGlowMaterials: THREE.MeshStandardMaterial[] = [];
  const lanternBulbMaterials: THREE.MeshStandardMaterial[] = [];
  const lanternLights: THREE.PointLight[] = [];
  const boats: AnimatedBoat[] = [];
  const crystals: FloatingCrystal[] = [];
  const smokePuffs: SmokePuff[] = [];
  const houseDoors: FairytaleHouseDoor[] = [];
  const kenneyPlacements: KenneyPlacement[] = [];
  let windmillBlades: THREE.Group | null = null;
  let hotAirBalloon: THREE.Group | null = null;
  const lighthouseBeams: THREE.Group[] = [];

  // Shared vibrant storybook materials
  const deckMat = trackMat(
    new THREE.MeshStandardMaterial({ map: plankTex, roughness: 0.78, metalness: 0.04 })
  );
  const darkWoodMat = trackMat(
    new THREE.MeshStandardMaterial({ color: "#7d5134", roughness: 0.85 })
  );
  const timberBeamMat = trackMat(
    new THREE.MeshStandardMaterial({ color: "#8c5b3a", roughness: 0.82 })
  );
  const trimWhiteMat = trackMat(
    new THREE.MeshStandardMaterial({ color: "#fffaf0", roughness: 0.62 })
  );
  const stoneMat = trackMat(
    new THREE.MeshStandardMaterial({ map: stoneTex, roughness: 0.9 })
  );
  const cobbleMat = trackMat(
    new THREE.MeshStandardMaterial({ map: cobbleTex, roughness: 0.82 })
  );
  const meadowMat = trackMat(
    new THREE.MeshStandardMaterial({ map: meadowTex, roughness: 0.86 })
  );
  const cliffRockMat = trackMat(
    new THREE.MeshStandardMaterial({ color: "#8b8378", roughness: 0.92, flatShading: true })
  );
  const grassMat = trackMat(
    new THREE.MeshStandardMaterial({ color: "#77b562", roughness: 0.85 })
  );
  const hillForestMat = trackMat(
    new THREE.MeshStandardMaterial({ color: "#4f8a58", roughness: 0.88 })
  );
  const goldTrimMat = trackMat(
    new THREE.MeshStandardMaterial({ color: "#ffd25c", roughness: 0.36, metalness: 0.35 })
  );
  const bushMat = trackMat(
    new THREE.MeshStandardMaterial({ color: "#5fa35a", roughness: 0.84 })
  );

  // 1. TRANSLUCENT ANIMATED GLSL HARBOR WATER + VISIBLE SANDY SEABED & FOAM
  const waterHandle = buildStylizedWater(islandLevel);
  group.add(waterHandle.group);

  // 2. FOREGROUND WOODEN PROMENADE PIER (playable walkable stage for pets!)
  addBox(group, [10.6, 0.24, 8.2], deckMat, [0, -0.12, 0.3]);
  addBox(group, [10.8, 0.18, 0.26], darkWoodMat, [0, -0.19, 4.42]);
  addBox(group, [0.26, 0.18, 8.4], darkWoodMat, [-5.32, -0.19, 0.3]);
  addBox(group, [0.26, 0.18, 8.4], darkWoodMat, [5.32, -0.19, 0.3]);

  // Wooden support pilings extending visibly DOWN into the clear translucent water!
  const pilingGeom = new THREE.CylinderGeometry(0.15, 0.17, 2.0, 10);
  disposables.push(pilingGeom);
  for (const px of [-4.9, -2.45, 0, 2.45, 4.9]) {
    const pFront = new THREE.Mesh(pilingGeom, darkWoodMat);
    pFront.position.set(px, -0.95, 4.28);
    group.add(pFront);
  }
  for (const pz of [-2.8, 0.5, 3.4]) {
    for (const px of [-5.15, 5.15]) {
      const pSide = new THREE.Mesh(pilingGeom, darkWoodMat);
      pSide.position.set(px, -0.95, pz);
      group.add(pSide);
    }
  }

  // Lush flower boxes along rear pier border (outside main walk lane)
  const flowerColors = ["#ff7ea0", "#ffd954", "#fff9ed", "#8ce6c2", "#c99bff"];
  for (const fx of [-4.4, -2.2, 2.2, 4.4]) {
    addBox(group, [1.2, 0.34, 0.44], darkWoodMat, [fx, 0.17, -3.48]);
    addBox(group, [1.26, 0.08, 0.5], trimWhiteMat, [fx, 0.34, -3.48]);
    const foliage = new THREE.Mesh(new THREE.DodecahedronGeometry(0.3, 1), bushMat);
    foliage.position.set(fx, 0.45, -3.48);
    foliage.scale.set(1.85, 0.72, 0.88);
    group.add(foliage);
    for (let k = -2; k <= 2; k++) {
      const flMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: flowerColors[(Math.abs(Math.round(fx * 2)) + k + 5) % flowerColors.length],
          roughness: 0.58,
        })
      );
      const blossom = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 6), flMat);
      blossom.position.set(fx + k * 0.21, 0.58 + (k % 2 === 0 ? 0.04 : 0), -3.42);
      group.add(blossom);
    }
  }

  // Warm fairy-tale promenade lantern posts
  const buildLantern = (lx: number, lz: number, addLight: boolean) => {
    const post = new THREE.Group();
    post.position.set(lx, 0, lz);
    addBox(post, [0.22, 0.16, 0.22], stoneMat, [0, 0.08, 0]);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.075, 2.15, 8), darkWoodMat);
    pole.position.y = 1.12;
    pole.castShadow = true;
    post.add(pole);
    addBox(post, [0.5, 0.07, 0.07], darkWoodMat, [lx < 0 ? 0.2 : -0.2, 2.12, 0]);
    const bulbMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: "#fff5cc",
        emissive: new THREE.Color("#ffd670"),
        emissiveIntensity: 0.95,
        roughness: 0.22,
      })
    );
    lanternBulbMaterials.push(bulbMat);
    const bulbX = lx < 0 ? 0.36 : -0.36;
    const lantern = new THREE.Mesh(new THREE.OctahedronGeometry(0.19, 0), bulbMat);
    lantern.position.set(bulbX, 1.92, 0);
    post.add(lantern);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.2, 4), darkWoodMat);
    cap.position.set(bulbX, 2.12, 0);
    cap.rotation.y = Math.PI / 4;
    post.add(cap);

    if (addLight) {
      const pt = new THREE.PointLight("#ffd67c", 1.9, 10, 1.45);
      pt.position.set(bulbX, 1.88, 0);
      post.add(pt);
      lanternLights.push(pt);
    }
    group.add(post);
  };

  buildLantern(-4.75, 2.8, true);
  buildLantern(4.75, 2.8, true);
  buildLantern(-4.75, -2.9, false);
  buildLantern(4.75, -2.9, false);

  // Festive colorful storybook bunting flags draped between back lantern posts
  const buntingColors = ["#ff7ea0", "#ffd954", "#74d8f5", "#9be8a8", "#cfa8ff"];
  const buntingSteps = 14;
  for (let i = 0; i < buntingSteps; i++) {
    const t = (i + 0.5) / buntingSteps;
    const bx = -4.6 + t * 9.2;
    const sag = Math.sin(t * Math.PI) * 0.42;
    const by = 2.02 - sag;
    const flagMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: buntingColors[i % buntingColors.length],
        roughness: 0.6,
        side: THREE.DoubleSide,
      })
    );
    const flag = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.26, 3), flagMat);
    flag.position.set(bx, by, -2.9);
    flag.rotation.x = Math.PI;
    flag.rotation.z = (t - 0.5) * 0.25;
    flag.userData.noOutline = true;
    group.add(flag);
  }

  // Pier waterfront railing with rope-swag accent
  for (const rx of [-4.8, -3.2, -1.6, 1.6, 3.2, 4.8]) {
    addBox(group, [0.15, 0.58, 0.15], darkWoodMat, [rx, 0.29, 4.2]);
    addBox(group, [0.2, 0.08, 0.2], goldTrimMat, [rx, 0.6, 4.2]);
  }
  addBox(group, [3.4, 0.08, 0.08], darkWoodMat, [-3.2, 0.49, 4.2]);
  addBox(group, [3.4, 0.08, 0.08], darkWoodMat, [3.2, 0.49, 4.2]);

  // Cozy wooden dock props on rear pier corner (keeps center promenade open for pets)
  kenneyPlacements.push(
    { asset: "town/cart", pos: [-4.45, 0, -2.0], rotY: 0.42, scale: 0.64 }
  );

  // 3. ARCHITECTURALLY RICH FAIRYTALE HALF-TIMBERED GABLE HOUSES
  const houseSpecs: {
    x: number;
    z: number;
    w: number;
    h: number;
    d: number;
    wall: string;
    roof: string;
    shutter: string;
    glassFront?: boolean;
  }[] = [
    { x: -7.1, z: -5.3, w: 2.35, h: 3.15, d: 2.8, wall: "#c2b5a8", roof: "#d96a43", shutter: "#4a8fa3" },
    { x: -4.65, z: -5.2, w: 2.3, h: 3.5, d: 2.7, wall: "#eb6f49", roof: "#ba4d38", shutter: "#fff3d6" },
    { x: -2.25, z: -5.1, w: 2.25, h: 3.7, d: 2.7, wall: "#fff5e8", roof: "#d45a46", shutter: "#56a68c" },
    { x: 0.1, z: -5.15, w: 2.25, h: 3.45, d: 2.7, wall: "#e35a4b", roof: "#ab4235", shutter: "#ffd86b" },
    { x: 2.45, z: -5.1, w: 2.3, h: 3.6, d: 2.7, wall: "#f5c84c", roof: "#cf6042", shutter: "#5386b8" },
    { x: 5.05, z: -5.25, w: 2.7, h: 3.3, d: 2.8, wall: "#c9e6f5", roof: "#5b7d9e", shutter: "#ff9ab5", glassFront: true },
    { x: 7.9, z: -5.5, w: 2.4, h: 3.1, d: 2.7, wall: "#d45348", roof: "#9c3f34", shutter: "#ffe8a3" },
  ];

  const createWindowMat = () => {
    const m = trackMat(
      new THREE.MeshStandardMaterial({
        map: windowPaneTex,
        emissiveMap: windowPaneTex,
        emissive: new THREE.Color("#ffd986"),
        emissiveIntensity: 0.25,
        roughness: 0.2,
        metalness: 0.12,
      })
    );
    windowGlowMaterials.push(m);
    return m;
  };
  const sharedWinMat = createWindowMat();

  const addDetailedWindow = (
    parent: THREE.Object3D,
    wx: number,
    wy: number,
    wz: number,
    shutterMat: THREE.Material,
    withFlowerBox: boolean,
    seed: number
  ) => {
    // Cream outer surround & sill
    addBox(parent, [0.58, 0.66, 0.08], trimWhiteMat, [wx, wy, wz]);
    addBox(parent, [0.44, 0.52, 0.1], sharedWinMat, [wx, wy, wz + 0.02]);
    // Wooden window shutters flanking left & right!
    addBox(parent, [0.16, 0.64, 0.06], shutterMat, [wx - 0.36, wy, wz + 0.02]);
    addBox(parent, [0.16, 0.64, 0.06], shutterMat, [wx + 0.36, wy, wz + 0.02]);
    // Sculpted sill & overflowing hanging flower box
    addBox(parent, [0.74, 0.09, 0.22], timberBeamMat, [wx, wy - 0.36, wz + 0.08]);
    if (withFlowerBox) {
      addBox(parent, [0.64, 0.16, 0.2], darkWoodMat, [wx, wy - 0.44, wz + 0.12]);
      const bush = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), bushMat);
      bush.position.set(wx, wy - 0.33, wz + 0.15);
      bush.scale.set(2.2, 0.65, 0.85);
      parent.add(bush);
      for (const bx of [-0.18, 0, 0.18]) {
        const fl = new THREE.Mesh(
          new THREE.SphereGeometry(0.06, 7, 6),
          trackMat(
            new THREE.MeshStandardMaterial({
              color: flowerColors[Math.abs(seed + Math.round(bx * 10)) % flowerColors.length],
              roughness: 0.55,
            })
          )
        );
        fl.position.set(wx + bx, wy - 0.26, wz + 0.18);
        parent.add(fl);
      }
    }
  };

  houseSpecs.forEach((spec, houseIdx) => {
    const hGroup = new THREE.Group();
    hGroup.position.set(spec.x, -0.42, spec.z);

    const wallTex = trackTex(makeWallPlasterTexture(spec.wall));
    const roofTex = trackTex(makeShingleRoofTexture(spec.roof));
    const awningTex = trackTex(makeStripedAwningTexture(spec.roof));

    const wallMat = trackMat(new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.78 }));
    const roofMat = trackMat(new THREE.MeshStandardMaterial({ map: roofTex, roughness: 0.8 }));
    const shutterMat = trackMat(new THREE.MeshStandardMaterial({ color: spec.shutter, roughness: 0.72 }));
    const awningMat = trackMat(new THREE.MeshStandardMaterial({ map: awningTex, roughness: 0.68 }));

    // Stone masonry base foundation
    addBox(hGroup, [spec.w + 0.1, 0.48, spec.d + 0.1], stoneMat, [0, 0.24, 0]);
    // Main timber-plaster facade
    addBox(hGroup, [spec.w, spec.h, spec.d], wallMat, [0, spec.h / 2, 0]);

    // Half-timbered corner posts & horizontal story beams!
    for (const sx of [-spec.w / 2 + 0.04, spec.w / 2 - 0.04]) {
      addBox(hGroup, [0.12, spec.h, 0.12], timberBeamMat, [sx, spec.h / 2, spec.d / 2 + 0.01]);
    }
    addBox(hGroup, [spec.w + 0.06, 0.12, 0.12], timberBeamMat, [0, 1.54, spec.d / 2 + 0.02]);
    addBox(hGroup, [spec.w + 0.06, 0.12, 0.12], timberBeamMat, [0, 2.52, spec.d / 2 + 0.02]);

    if (spec.glassFront) {
      // Sunlit Nordic harbor bay-window conservatory with floral balconies
      for (let floor = 0; floor < 3; floor++) {
        const fy = 0.72 + floor * 0.94;
        addBox(hGroup, [spec.w + 0.2, 0.14, 0.48], trimWhiteMat, [0, fy - 0.34, spec.d / 2 + 0.16]);
        addBox(hGroup, [spec.w - 0.28, 0.68, 0.08], sharedWinMat, [0, fy, spec.d / 2 + 0.05]);
      }
      // Pitched conservatory cap roof
      const capSlope = new THREE.Mesh(
        new THREE.ConeGeometry(spec.w * 0.82, 1.15, 4),
        roofMat
      );
      capSlope.position.set(0, spec.h + 0.56, 0);
      capSlope.rotation.y = Math.PI / 4;
      hGroup.add(capSlope);
    } else {
      // Steep triangular storybook gable roof
      const gableH = 1.5;
      const gableShape = new THREE.Shape();
      gableShape.moveTo(-spec.w / 2, 0);
      gableShape.lineTo(spec.w / 2, 0);
      gableShape.lineTo(0, gableH);
      gableShape.closePath();

      const gableGeom = new THREE.ExtrudeGeometry(gableShape, {
        depth: spec.d,
        bevelEnabled: false,
      });
      disposables.push(gableGeom);
      const gableMesh = new THREE.Mesh(gableGeom, wallMat);
      gableMesh.position.set(0, spec.h, -spec.d / 2);
      gableMesh.castShadow = true;
      gableMesh.receiveShadow = true;
      hGroup.add(gableMesh);

      // Decorative white bargeboard trim & shingled overhanging roof slopes
      const slopeLen = Math.hypot(spec.w / 2 + 0.28, gableH + 0.18);
      const slopeAngle = Math.atan2(gableH, spec.w / 2);
      const leftSlope = new THREE.Mesh(
        new THREE.BoxGeometry(slopeLen, 0.15, spec.d + 0.38),
        roofMat
      );
      leftSlope.position.set(-spec.w / 4 - 0.04, spec.h + gableH / 2 + 0.06, 0);
      leftSlope.rotation.z = slopeAngle;
      leftSlope.castShadow = true;
      hGroup.add(leftSlope);

      const rightSlope = new THREE.Mesh(
        new THREE.BoxGeometry(slopeLen, 0.15, spec.d + 0.38),
        roofMat
      );
      rightSlope.position.set(spec.w / 4 + 0.04, spec.h + gableH / 2 + 0.06, 0);
      rightSlope.rotation.z = -slopeAngle;
      rightSlope.castShadow = true;
      hGroup.add(rightSlope);

      // Decorative gable timber crown & finial
      addBox(hGroup, [0.1, 0.36, 0.1], goldTrimMat, [0, spec.h + gableH + 0.18, spec.d / 2 + 0.08]);

      // Cozy brick chimney + curling animated smoke puffs!
      const chX = spec.w * 0.24;
      const chY = spec.h + gableH * 0.72;
      addBox(hGroup, [0.36, 0.78, 0.36], stoneMat, [chX, chY, -0.25]);
      addBox(hGroup, [0.44, 0.1, 0.44], darkWoodMat, [chX, chY + 0.42, -0.25]);
      if (houseIdx % 2 === 1) {
        const smokeMat = trackMat(
          new THREE.MeshBasicMaterial({
            color: "#fffcf7",
            transparent: true,
            opacity: 0.62,
          })
        );
        for (let s = 0; s < 3; s++) {
          const puff = new THREE.Mesh(new THREE.SphereGeometry(0.14 + s * 0.04, 10, 8), smokeMat);
          puff.userData.noOutline = true;
          group.add(puff);
          smokePuffs.push({
            mesh: puff,
            baseX: spec.x + chX,
            baseY: -0.42 + chY + 0.56,
            baseZ: spec.z - 0.25,
            phase: houseIdx * 1.3 + s * 2.1,
          });
        }
      }

      // Detailed shuttered windows with flower boxes!
      for (let row = 1; row < 3; row++) {
        const wy = 0.88 + row * 0.96;
        for (const wx of [-0.54, 0.54]) {
          addDetailedWindow(
            hGroup,
            wx,
            wy,
            spec.d / 2 + 0.02,
            shutterMat,
            row === 1,
            houseIdx * 7 + row * 3 + (wx > 0 ? 1 : 0)
          );
        }
      }
      // Attic gable round/arched window
      const atticFrame = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.08, 16), trimWhiteMat);
      atticFrame.rotation.x = Math.PI / 2;
      atticFrame.position.set(0, spec.h + 0.56, spec.d / 2 + 0.03);
      hGroup.add(atticFrame);
      const atticGlass = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.1, 16), sharedWinMat);
      atticGlass.rotation.x = Math.PI / 2;
      atticGlass.position.set(0, spec.h + 0.56, spec.d / 2 + 0.04);
      hGroup.add(atticGlass);

      // Cute hanging wooden cafe signboard on alternating houses
      if (houseIdx % 2 === 0 && houseIdx > 0 && houseIdx < 6) {
        addBox(hGroup, [0.46, 0.06, 0.06], darkWoodMat, [spec.w * 0.36, 2.24, spec.d / 2 + 0.26]);
        addBox(hGroup, [0.34, 0.28, 0.05], shutterMat, [spec.w * 0.42, 2.02, spec.d / 2 + 0.26]);
      }
    }

    // Colorful hinged fairytale entrance door + striped fabric awning + warm portal glow!
    const doorZ = spec.d / 2 + 0.05;
    const doorW = 0.88;
    const doorH = 1.26;
    addBox(hGroup, [doorW + 0.22, doorH + 0.18, 0.12], trimWhiteMat, [0, 0.42 + doorH / 2, doorZ - 0.01]);
    const interiorGlowMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: "#ffefc0",
        transparent: true,
        opacity: 0.92,
      })
    );
    const glowPlane = new THREE.Mesh(new THREE.PlaneGeometry(doorW, doorH), interiorGlowMat);
    glowPlane.position.set(0, 0.42 + doorH / 2, doorZ + 0.03);
    hGroup.add(glowPlane);

    const doorPivot = new THREE.Group();
    doorPivot.position.set(-doorW / 2, 0.42, doorZ + 0.06);
    const doorColorMat = trackMat(
      new THREE.MeshStandardMaterial({ color: spec.roof, roughness: 0.65 })
    );
    addBox(doorPivot, [doorW, doorH, 0.08], doorColorMat, [doorW / 2, doorH / 2, 0]);
    // Recessed wooden door panel + brass knob
    addBox(doorPivot, [doorW * 0.68, doorH * 0.38, 0.04], trimWhiteMat, [doorW / 2, doorH * 0.66, 0.04]);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.052, 8, 8), goldTrimMat);
    knob.position.set(doorW - 0.13, doorH * 0.46, 0.07);
    doorPivot.add(knob);
    hGroup.add(doorPivot);

    // Striped slanted fabric cafe awning above the door
    const awningMesh = new THREE.Mesh(new THREE.BoxGeometry(doorW + 0.64, 0.1, 0.6), awningMat);
    awningMesh.position.set(0, 0.42 + doorH + 0.18, doorZ + 0.26);
    awningMesh.rotation.x = 0.26;
    awningMesh.castShadow = true;
    hGroup.add(awningMesh);
    addBox(hGroup, [1.18, 0.2, 0.98], deckMat, [0, 0.3, doorZ + 0.45]);

    const doorIndex = houseDoors.length;
    houseDoors.push({
      index: doorIndex,
      houseX: spec.x,
      doorWorldPos: new THREE.Vector3(spec.x, 0.6, spec.z + doorZ + 0.25),
      approachPos: new THREE.Vector3(Math.max(-4.3, Math.min(4.3, spec.x)), 0, -2.9),
      wallColor: spec.wall,
      roofColor: spec.roof,
      doorPivot,
      interiorGlowMat,
    });

    group.add(hGroup);
  });

  // 4. STONE RETAINING WALL, CLIFFSIDE, HILLSIDE & HILLTOP ACADEMY CASTLE
  addBox(group, [28, 3.0, 1.8], stoneMat, [0, 1.1, -8.3]);
  const cliffCoords: [number, number, number, number, number, number][] = [
    [-8.5, 2.3, -9.8, 3.6, 2.6, 2.4],
    [-3.2, 2.6, -10.2, 4.0, 3.0, 2.5],
    [2.6, 2.8, -9.9, 4.2, 3.2, 2.6],
    [7.8, 2.4, -10.1, 3.8, 2.7, 2.4],
  ];
  for (const [cx, cy, cz, sx, sy, sz] of cliffCoords) {
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(1, 0), cliffRockMat);
    rock.position.set(cx, cy, cz);
    rock.scale.set(sx, sy, sz);
    rock.rotation.set(0.2, cx * 0.4, 0.1);
    group.add(rock);
  }

  // Lush rolling foothills framing the town
  const hill1 = new THREE.Mesh(new THREE.SphereGeometry(12.5, 20, 14), hillForestMat);
  hill1.position.set(-7.5, -1.2, -17.5);
  hill1.scale.set(1.55, 1.08, 0.85);
  group.add(hill1);

  const hill2 = new THREE.Mesh(new THREE.SphereGeometry(11.5, 20, 14), grassMat);
  hill2.position.set(4.5, -1.5, -16.8);
  hill2.scale.set(1.45, 0.98, 0.8);
  group.add(hill2);

  // 5. LAYERED SCENIC ROLLING MOUNTAINS & COASTAL LIGHTHOUSE ARCHIPELAGO
  const midMountainMat = trackMat(
    new THREE.MeshStandardMaterial({ color: "#529a86", roughness: 0.92 })
  );
  const farMountainMat = trackMat(
    new THREE.MeshStandardMaterial({ color: "#709ec7", roughness: 0.94 })
  );
  const distantRidgeSpecs: [number, number, number, number, number, number, boolean][] = [
    [-19, -1.2, -24, 12, 8.2, 6.5, false],
    [-8, -1.0, -28, 15, 10.5, 7.2, true],
    [4, -0.8, -30, 16, 11.2, 7.5, true],
    [15.5, -1.5, -25, 13, 8.8, 6.8, false],
    [25.5, -1.8, -22, 12, 7.6, 6.2, true],
  ];
  for (const [mx, my, mz, sx, sy, sz, isFar] of distantRidgeSpecs) {
    const ridge = new THREE.Mesh(
      new THREE.SphereGeometry(1, 20, 14),
      isFar ? farMountainMat : midMountainMat
    );
    ridge.position.set(mx, my, mz);
    ridge.scale.set(sx, sy, sz);
    ridge.userData.noOutline = true;
    group.add(ridge);
  }

  // Always-visible Scenic Coastal Lighthouse Island framed cleanly on the right sea bay!
  const buildLighthouseIsland = (ix: number, iz: number, scale = 1) => {
    const island = new THREE.Group();
    island.position.set(ix, -0.6, iz);
    island.scale.setScalar(scale);

    const baseRock = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 3.3, 1.3, 14), cliffRockMat);
    baseRock.position.y = 0.2;
    island.add(baseRock);
    const grassTop = new THREE.Mesh(new THREE.SphereGeometry(2.55, 16, 12), grassMat);
    grassTop.position.y = 0.72;
    grassTop.scale.set(1.05, 0.36, 0.95);
    island.add(grassTop);

    const lhRed = trackMat(new THREE.MeshStandardMaterial({ color: "#e85f6a", roughness: 0.65 }));
    for (let seg = 0; seg < 4; seg++) {
      const cyl = new THREE.Mesh(
        new THREE.CylinderGeometry(0.46 - seg * 0.04, 0.52 - seg * 0.04, 0.85, 14),
        seg % 2 === 0 ? trimWhiteMat : lhRed
      );
      cyl.position.set(0.25, 1.35 + seg * 0.85, -0.1);
      island.add(cyl);
    }
    const lhLantern = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.55, 12), goldTrimMat);
    lhLantern.position.set(0.25, 4.65, -0.1);
    island.add(lhLantern);
    const lhRoof = new THREE.Mesh(new THREE.ConeGeometry(0.52, 0.72, 12), lhRed);
    lhRoof.position.set(0.25, 5.26, -0.1);
    island.add(lhRoof);

    const beamGroup = new THREE.Group();
    beamGroup.position.set(0.25, 4.65, -0.1);
    const beamMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: "#ffeb99",
        transparent: true,
        opacity: 0.28,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    const beamCone = new THREE.Mesh(new THREE.ConeGeometry(0.85, 5.4, 12, 1, true), beamMat);
    beamCone.rotation.z = Math.PI / 2;
    beamCone.position.x = 2.7;
    beamCone.userData.noOutline = true;
    beamGroup.add(beamCone);
    island.add(beamGroup);
    lighthouseBeams.push(beamGroup);

    group.add(island);
  };

  buildLighthouseIsland(18.0, -5.8, 0.92);
  // Secondary emerald pine sea islet further right
  const islet2 = new THREE.Group();
  islet2.position.set(23.2, -0.62, -0.8);
  const isletRock = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.8, 1.1, 12), cliffRockMat);
  isletRock.position.y = 0.25;
  islet2.add(isletRock);
  const isletCap = new THREE.Mesh(new THREE.SphereGeometry(2.1, 14, 10), grassMat);
  isletCap.position.y = 0.65;
  isletCap.scale.set(1.1, 0.35, 1.0);
  islet2.add(isletCap);
  group.add(islet2);

  kenneyPlacements.push(
    { asset: "nature/tree_pineRoundA", pos: [16.4, 0.42, -6.9], scale: 1.32 },
    { asset: "nature/tree_oak", pos: [19.6, 0.42, -6.5], scale: 1.32 },
    { asset: "nature/rock_largeA", pos: [15.9, -0.25, -4.9], scale: 1.35 },
    { asset: "nature/tree_pineRoundA", pos: [22.5, 0.42, -0.6], scale: 1.75 },
    { asset: "nature/tree_oak", pos: [23.9, 0.42, -1.2], scale: 1.65 },
    { asset: "nature/rock_largeB", pos: [21.4, -0.25, 0.1], scale: 1.45 }
  );

  // 6. HILLTOP FAIRYTALE ACADEMY CASTLE & SPIRES
  const castleGroup = new THREE.Group();
  castleGroup.position.set(0.4, 4.15, -10.9);
  const castleWallMat = trackMat(new THREE.MeshStandardMaterial({ color: "#fff0e3", roughness: 0.7 }));
  const castleRoofMat = trackMat(new THREE.MeshStandardMaterial({ color: "#c95d63", roughness: 0.74 }));
  addBox(castleGroup, [5.6, 2.2, 2.2], castleWallMat, [0, 1.1, 0]);
  addBox(castleGroup, [2.1, 2.9, 2.4], castleWallMat, [-1.4, 1.45, 0.15]);
  addBox(castleGroup, [2.0, 2.7, 2.3], castleWallMat, [1.8, 1.35, 0.1]);

  for (const [sx, sy, sz, rad] of [
    [-1.4, 3.85, 0.15, 1.25],
    [1.8, 3.65, 0.1, 1.15],
    [0.2, 3.35, -0.1, 1.05],
  ] as const) {
    const spire = new THREE.Mesh(new THREE.ConeGeometry(rad, 2.1, 6), castleRoofMat);
    spire.position.set(sx, sy, sz);
    castleGroup.add(spire);
    const finial = new THREE.Mesh(new THREE.OctahedronGeometry(0.18, 0), goldTrimMat);
    finial.position.set(sx, sy + 1.25, sz);
    castleGroup.add(finial);
  }
  for (const wx of [-2.0, -0.8, 0.2, 1.2, 2.2]) {
    addBox(castleGroup, [0.42, 0.56, 0.08], sharedWinMat, [wx, 1.4, 1.22]);
    addBox(castleGroup, [0.42, 0.56, 0.08], sharedWinMat, [wx, 0.6, 1.22]);
  }
  group.add(castleGroup);

  // Rich CC0 Kenney hillside forest trees replacing primitive dodecahedron trees!
  const hillsideTrees: [number, number, number, number, "nature/tree_detailed" | "nature/tree_detailed_fall" | "nature/tree_oak" | "nature/tree_pineRoundA"][] = [
    [-6.2, 2.4, -9.1, 2.1, "nature/tree_detailed"],
    [-3.5, 2.8, -9.4, 2.35, "nature/tree_detailed_fall"],
    [-0.9, 2.7, -9.3, 2.0, "nature/tree_oak"],
    [3.8, 2.9, -9.4, 2.25, "nature/tree_detailed"],
    [6.4, 2.5, -9.1, 2.1, "nature/tree_detailed_fall"],
    [-8.9, 2.7, -11.0, 2.5, "nature/tree_pineRoundA"],
    [8.8, 2.6, -11.0, 2.4, "nature/tree_pineRoundA"],
    [10.8, 2.1, -9.8, 2.15, "nature/tree_oak"],
  ];
  for (const [tx, ty, tz, sc, asset] of hillsideTrees) {
    kenneyPlacements.push({ asset, pos: [tx, ty, tz], rotY: tx * 0.6, scale: sc });
  }

  // Distant hillside tiny storybook cottages
  const hillsideCottages: [number, number, number, string, string][] = [
    [-8.4, 5.2, -13.2, "#fff3e4", "#d4624a"],
    [-6.6, 5.8, -13.8, "#ffe28a", "#c45a44"],
    [-4.8, 6.2, -14.1, "#e8f3fa", "#d4624a"],
    [5.8, 5.4, -13.5, "#ffe9df", "#c45646"],
    [7.6, 4.9, -13.1, "#ffdc7a", "#cf6148"],
  ];
  for (const [hx, hy, hz, wallCol, roofCol] of hillsideCottages) {
    const cWall = trackMat(new THREE.MeshStandardMaterial({ color: wallCol, roughness: 0.85 }));
    const cRoof = trackMat(new THREE.MeshStandardMaterial({ color: roofCol, roughness: 0.85 }));
    addBox(group, [1.05, 0.72, 0.85], cWall, [hx, hy, hz]);
    const cTop = new THREE.Mesh(new THREE.ConeGeometry(0.84, 0.56, 4), cRoof);
    cTop.position.set(hx, hy + 0.62, hz);
    cTop.rotation.y = Math.PI / 4;
    group.add(cTop);
  }

  // Sculpted 3D sunlit Ghibli cumulus cloud banks visible cleanly in the upper camera frame!
  const cloudMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: "#fffdf8",
      emissive: new THREE.Color("#fff0dc"),
      emissiveIntensity: 0.34,
      roughness: 0.92,
    })
  );
  const cloudSpots: [number, number, number, number][] = [
    [-11.5, 8.2, -19.5, 1.5],
    [-2.5, 9.6, -21.0, 1.75],
    [8.2, 8.4, -19.2, 1.65],
    [16.5, 7.1, -18.0, 1.45],
  ];
  for (const [cx, cy, cz, sc] of cloudSpots) {
    const cg = new THREE.Group();
    cg.position.set(cx, cy, cz);
    const puffs: [number, number, number, number][] = [
      [0, 0.25, 0, 1.25],
      [-1.15, -0.08, 0.1, 0.95],
      [1.15, -0.1, -0.05, 0.98],
      [-0.55, 0.58, -0.08, 0.82],
      [0.62, 0.48, 0.06, 0.78],
    ];
    for (const [px, py, pz, pr] of puffs) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(pr * sc, 14, 10), cloudMat);
      m.position.set(px * sc, py * sc, pz * sc);
      m.userData.noOutline = true;
      cg.add(m);
    }
    cg.scale.set(1.38, 0.68, 0.72);
    group.add(cg);
  }

  // Floating magic crystals above castle
  const crystalMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: "#8ef7ee",
      emissive: new THREE.Color("#69ebe0"),
      emissiveIntensity: 0.78,
      roughness: 0.18,
    })
  );
  for (const [idx, [cx, cy, cz]] of ([
    [-3.6, 5.4, -9.2],
    [3.9, 5.8, -9.4],
    [0.4, 7.6, -10.5],
  ] as [number, number, number][]).entries()) {
    const cMesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), crystalMat);
    cMesh.position.set(cx, cy, cz);
    group.add(cMesh);
    crystals.push({ mesh: cMesh, baseY: cy, phase: idx * 2.1 });
  }

  // 7. REWARD-UNLOCKED ISLAND EXPANSION TERRACES & LANDMARKS (Lv.2 -> Lv.4)
  if (islandLevel >= 2) {
    // Lv.2: Lush Terraced West Meadow Garden with Stone Retaining Border + Kenney Trees, Flowers & Windmill!
    addBox(group, [6.4, 0.42, 7.8], stoneMat, [-8.5, -0.32, 0.4]);
    addBox(group, [6.15, 0.24, 7.55], meadowMat, [-8.5, -0.08, 0.4]);
    addBox(group, [2.4, 0.22, 3.2], deckMat, [-5.4, -0.06, 0.6]);

    // Stepping stones across the meadow garden
    for (const [sx, sz] of [[-6.5, 0.6], [-7.4, 0.3], [-8.2, -0.2], [-8.9, -0.9]]) {
      const step = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.4, 0.08, 10), cobbleMat);
      step.position.set(sx, 0.06, sz);
      group.add(step);
    }

    // Replace foreground blocky tree with lush green oak/pine + storybook flowers & mushrooms!
    kenneyPlacements.push(
      { asset: "nature/tree_oak", pos: [-10.6, 0.04, 2.8], rotY: 0.4, scale: 1.95 },
      { asset: "nature/tree_pineRoundA", pos: [-7.2, 0.04, 3.2], rotY: 1.8, scale: 1.65 },
      { asset: "nature/tree_oak", pos: [-11.0, 0.04, -0.5], rotY: 2.3, scale: 1.85 },
      { asset: "nature/plant_bushDetailed", pos: [-6.6, 0.04, 2.5], scale: 1.35 },
      { asset: "nature/plant_bushDetailed", pos: [-9.8, 0.04, 1.4], scale: 1.5 },
      { asset: "nature/plant_bushDetailed", pos: [-8.4, 0.04, 3.3], scale: 1.4 },
      { asset: "nature/flower_redA", pos: [-6.3, 0.04, 1.9], scale: 1.9 },
      { asset: "nature/flower_yellowA", pos: [-7.8, 0.04, 2.4], scale: 2.0 },
      { asset: "nature/flower_purpleA", pos: [-9.2, 0.04, 2.8], scale: 2.1 },
      { asset: "nature/flower_redA", pos: [-9.5, 0.04, 0.4], scale: 1.9 },
      { asset: "nature/flower_yellowA", pos: [-6.8, 0.04, -1.8], scale: 1.95 },
      { asset: "nature/flower_purpleA", pos: [-8.0, 0.04, 1.6], scale: 1.9 },
      { asset: "nature/mushroom_redGroup", pos: [-10.1, 0.04, 2.1], scale: 1.9 },
      { asset: "nature/rock_largeA", pos: [-11.1, 0.04, 3.4], scale: 1.25 },
      { asset: "town/fence", pos: [-7.5, 0.04, 3.95], rotY: 0, scale: 0.65 },
      { asset: "town/fence", pos: [-9.3, 0.04, 3.95], rotY: 0, scale: 0.65 },
      { asset: "town/stall-bench", pos: [-7.8, 0.04, -2.1], rotY: 0.25, scale: 0.65 }
    );

    // Storybook Spinning Windmill on the West Flower Hill
    const mill = new THREE.Group();
    mill.position.set(-9.5, 0.04, -2.5);
    const millWall = trackMat(new THREE.MeshStandardMaterial({ color: "#fff5e6", roughness: 0.72 }));
    const millRoof = trackMat(new THREE.MeshStandardMaterial({ color: "#f28aa4", roughness: 0.7 }));
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 1.02, 3.1, 12), millWall);
    tower.position.y = 1.55;
    tower.castShadow = true;
    mill.add(tower);
    const dome = new THREE.Mesh(new THREE.ConeGeometry(0.92, 1.1, 12), millRoof);
    dome.position.y = 3.55;
    mill.add(dome);

    const blades = new THREE.Group();
    blades.position.set(0, 2.55, 0.85);
    const sailMat = trackMat(new THREE.MeshStandardMaterial({ color: "#ffe382", roughness: 0.6 }));
    for (let b = 0; b < 4; b++) {
      const arm = new THREE.Group();
      arm.rotation.z = (b * Math.PI) / 2;
      addBox(arm, [0.1, 1.8, 0.06], darkWoodMat, [0, 0.9, 0]);
      addBox(arm, [0.46, 1.35, 0.04], sailMat, [0.22, 1.05, 0.02]);
      blades.add(arm);
    }
    blades.add(new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), goldTrimMat));
    mill.add(blades);
    windmillBlades = blades;
    group.add(mill);

    // Extra colorful cottages on west expansion
    for (const [cx, cz, wall, roof] of [
      [-9.8, -5.8, "#ffb3c6", "#9d7fe8"],
      [-12.1, -5.6, "#9be8c8", "#f07c64"],
    ] as const) {
      const cw = trackMat(new THREE.MeshStandardMaterial({ color: wall, roughness: 0.75 }));
      const cr = trackMat(new THREE.MeshStandardMaterial({ color: roof, roughness: 0.75 }));
      addBox(group, [2.1, 2.6, 2.2], cw, [cx, 1.1, cz]);
      const top = new THREE.Mesh(new THREE.ConeGeometry(1.7, 1.3, 4), cr);
      top.position.set(cx, 3.05, cz);
      top.rotation.y = Math.PI / 4;
      group.add(top);
    }
  }

  if (islandLevel >= 3) {
    // Lv.3: Warm Sunlit Cobblestone East Harbor Plaza (NO blank white/grey concrete slab!)
    addBox(group, [6.6, 0.4, 8.0], stoneMat, [8.6, -0.32, 0.4]);
    addBox(group, [6.35, 0.24, 7.75], cobbleMat, [8.6, -0.08, 0.4]);
    addBox(group, [2.4, 0.22, 3.2], deckMat, [5.4, -0.06, 0.6]);

    // Pastel Rainbow Arch over the East Bridge
    const rainbowCols = ["#ff85a8", "#ffd466", "#8ce8b2", "#7cc6ff", "#c49eff"];
    rainbowCols.forEach((rc, idx) => {
      const arch = new THREE.Mesh(
        new THREE.TorusGeometry(2.1 - idx * 0.14, 0.075, 10, 28, Math.PI),
        trackMat(
          new THREE.MeshStandardMaterial({
            color: rc,
            roughness: 0.48,
            emissive: new THREE.Color(rc),
            emissiveIntensity: 0.2,
          })
        )
      );
      arch.position.set(5.4, 0.1, 0.6);
      arch.rotation.y = Math.PI / 2;
      group.add(arch);
    });

    // Sparkling Crystal Fountain on East Cobblestone Plaza + CC0 Kenney Market Stalls, Benches & Greenery!
    const fountain = new THREE.Group();
    fountain.position.set(8.5, 0.04, 0.7);
    const basin = new THREE.Mesh(new THREE.CylinderGeometry(1.38, 1.54, 0.44, 18), stoneMat);
    basin.position.y = 0.22;
    fountain.add(basin);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(1.38, 0.12, 10, 24), trimWhiteMat);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.44;
    fountain.add(rim);
    const pool = new THREE.Mesh(
      new THREE.CylinderGeometry(1.24, 1.24, 0.36, 18),
      trackMat(
        new THREE.MeshStandardMaterial({
          color: "#5ce8f2",
          emissive: new THREE.Color("#4cd8eb"),
          emissiveIntensity: 0.42,
          roughness: 0.18,
        })
      )
    );
    pool.position.y = 0.3;
    fountain.add(pool);
    const spire = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), crystalMat);
    spire.position.y = 1.28;
    fountain.add(spire);
    crystals.push({ mesh: spire, baseY: 1.28, phase: 1.4 });
    group.add(fountain);

    // Rich CC0 Kenney marketplace, benches, hedges, banners & flowering trees filling the East Plaza!
    kenneyPlacements.push(
      { asset: "town/stall-red", pos: [8.8, 0.04, -2.2], rotY: -0.25, scale: 0.85 },
      { asset: "town/stall-green", pos: [10.6, 0.04, 0.3], rotY: -Math.PI / 2, scale: 0.85 },
      { asset: "town/stall-bench", pos: [6.8, 0.04, 2.8], rotY: Math.PI, scale: 0.65 },
      { asset: "town/banner-red", pos: [6.0, 0.04, -2.5], rotY: 0.2, scale: 0.8 },
      { asset: "town/banner-green", pos: [11.2, 0.04, -2.5], rotY: -0.2, scale: 0.8 },
      { asset: "town/fence", pos: [8.4, 0.04, 4.05], rotY: 0, scale: 0.68 },
      { asset: "town/fence", pos: [10.2, 0.04, 4.05], rotY: 0, scale: 0.68 },
      { asset: "nature/tree_detailed", pos: [11.0, 0.04, 3.0], rotY: 0.8, scale: 1.75 },
      { asset: "nature/plant_bushDetailed", pos: [6.7, 0.04, -2.7], scale: 1.35 },
      { asset: "nature/plant_bushDetailed", pos: [10.9, 0.04, -2.0], scale: 1.35 },
      { asset: "nature/flower_yellowA", pos: [7.2, 0.04, 3.4], scale: 1.9 },
      { asset: "nature/flower_purpleA", pos: [9.8, 0.04, 3.3], scale: 1.9 },
      { asset: "nature/flower_redA", pos: [7.1, 0.04, -1.8], scale: 1.8 }
    );

    // Drifting Pastel Striped Hot-Air Balloon floating cleanly in the sky!
    const balloon = new THREE.Group();
    balloon.position.set(7.2, 7.4, -8.5);
    const envMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: "#ff8fb0",
        roughness: 0.56,
        emissive: new THREE.Color("#ff8fb0"),
        emissiveIntensity: 0.16,
      })
    );
    const stripeMat = trackMat(new THREE.MeshStandardMaterial({ color: "#ffe37a", roughness: 0.56 }));
    const env = new THREE.Mesh(new THREE.SphereGeometry(1.35, 20, 16), envMat);
    env.scale.set(1, 1.18, 1);
    balloon.add(env);
    const band = new THREE.Mesh(new THREE.TorusGeometry(1.32, 0.12, 10, 24), stripeMat);
    band.rotation.x = Math.PI / 2;
    balloon.add(band);
    addBox(balloon, [0.55, 0.45, 0.55], darkWoodMat, [0, -2.05, 0]);
    hotAirBalloon = balloon;
    group.add(balloon);

    // Extra candy cottages on east shore
    for (const [cx, cz, wall, roof] of [
      [10.2, -5.6, "#b7e4fc", "#ff8fab"],
      [12.5, -5.4, "#ffe28a", "#7ec49c"],
    ] as const) {
      const cw = trackMat(new THREE.MeshStandardMaterial({ color: wall, roughness: 0.75 }));
      const cr = trackMat(new THREE.MeshStandardMaterial({ color: roof, roughness: 0.75 }));
      addBox(group, [2.15, 2.75, 2.2], cw, [cx, 1.15, cz]);
      const top = new THREE.Mesh(new THREE.ConeGeometry(1.75, 1.35, 4), cr);
      top.position.set(cx, 3.15, cz);
      top.rotation.y = Math.PI / 4;
      group.add(top);
    }
  }

  if (islandLevel >= 4) {
    // Lv.4: Sunlit Starlight Front Cobblestone Terrace & Cherry Blossom Grove!
    addBox(group, [12.4, 0.24, 3.2], cobbleMat, [0, -0.1, 5.8]);
    const starRing = new THREE.Mesh(new THREE.RingGeometry(0.95, 1.3, 24), goldTrimMat);
    starRing.rotation.x = -Math.PI / 2;
    starRing.position.set(0, 0.04, 5.8);
    group.add(starRing);

    const sakuraMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: "#ffb7cf",
        roughness: 0.78,
        emissive: new THREE.Color("#ffb7cf"),
        emissiveIntensity: 0.14,
      })
    );
    for (const [sx, sz] of [[-5.6, 5.4], [5.6, 5.4], [-9.2, 3.2], [9.2, 3.2]]) {
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 1.4, 8), darkWoodMat);
      trunk.position.set(sx, 0.7, sz);
      group.add(trunk);
      const canopy = new THREE.Mesh(new THREE.DodecahedronGeometry(1.05, 1), sakuraMat);
      canopy.position.set(sx, 1.85, sz);
      canopy.scale.set(1.2, 0.85, 1.1);
      group.add(canopy);
    }
  }

  // 8. CC0 KENNEY SAILBOATS & HARBOR FISHING BOATS BOBBING ON THE SPARKLING BAY!
  const gulls: CirclingGull[] = [];
  const distantSails: DistantSailboat[] = [];
  const mistRibbons: THREE.Mesh[] = [];
  const castlePennants: { mesh: THREE.Mesh; phase: number }[] = [];

  // 8a. Warm promenade string fairy-lights draped across front & back lantern posts
  const stringBulbColors = ["#ffe89c", "#ffd1dc", "#c7f5e8", "#ffe49e"];
  const addFairyLightStrand = (x1: number, z1: number, x2: number, z2: number, count: number) => {
    for (let i = 0; i < count; i++) {
      const t = (i + 0.5) / count;
      const bx = x1 + (x2 - x1) * t;
      const bz = z1 + (z2 - z1) * t;
      const sag = Math.sin(t * Math.PI) * 0.45;
      const bMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: stringBulbColors[i % stringBulbColors.length],
          emissive: new THREE.Color(stringBulbColors[i % stringBulbColors.length]),
          emissiveIntensity: 0.9,
          roughness: 0.25,
        })
      );
      lanternBulbMaterials.push(bMat);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.065, 8, 6), bMat);
      bulb.position.set(bx, 2.06 - sag, bz);
      bulb.userData.noOutline = true;
      group.add(bulb);
    }
  };
  addFairyLightStrand(-4.4, 2.8, 4.4, 2.8, 12);
  addFairyLightStrand(-4.4, -2.9, -4.4, 2.8, 8);
  addFairyLightStrand(4.4, -2.9, 4.4, 2.8, 8);

  // 8b. Fluttering hilltop castle pennants
  const pennantCols = ["#ff85a8", "#ffd966", "#74d8f5"];
  const spireCoords: [number, number, number][] = [
    [-1.0, 9.25, -10.75],
    [2.2, 9.05, -10.8],
    [0.6, 8.75, -11.0],
  ];
  spireCoords.forEach(([px, py, pz], idx) => {
    const pMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: pennantCols[idx % pennantCols.length],
        roughness: 0.55,
        side: THREE.DoubleSide,
      })
    );
    const pen = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.22), pMat);
    pen.position.set(px + 0.3, py, pz);
    pen.userData.noOutline = true;
    group.add(pen);
    castlePennants.push({ mesh: pen, phase: idx * 1.4 });
  });

  // 8c. Soft atmospheric mist ribbons separating far mountain ridge from coastal village
  const mistMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: "#eef7ff",
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  for (const [mx, my, mz, mw] of [
    [-14, 1.3, -19.5, 16],
    [2, 1.5, -21.5, 19],
    [17, 1.2, -18.5, 15],
  ] as const) {
    const ribbon = new THREE.Mesh(new THREE.PlaneGeometry(mw, 2.4), mistMat);
    ribbon.position.set(mx, my, mz);
    ribbon.userData.noOutline = true;
    group.add(ribbon);
    mistRibbons.push(ribbon);
  }

  // 8d. Animated circling coastal seagulls above harbor bay & lighthouse
  const gullBodyMat = trackMat(
    new THREE.MeshStandardMaterial({ color: "#fffdf8", roughness: 0.65 })
  );
  const gullTipMat = trackMat(
    new THREE.MeshStandardMaterial({ color: "#5e6f84", roughness: 0.72 })
  );
  const gullSpecs: [number, number, number, number, number, number][] = [
    [-2.5, -4.5, 6.8, 6.2, 0.36, 0.2],
    [4.2, -5.8, 7.6, 7.1, 0.31, 1.5],
    [14.5, -5.5, 5.2, 6.5, 0.42, 2.8],
    [-9.5, -6.5, 6.4, 7.8, 0.28, 4.1],
    [9.8, -1.5, 5.8, 5.6, 0.39, 5.0],
  ];
  for (const [cx, cz, rad, by, spd, ph] of gullSpecs) {
    const gRoot = new THREE.Group();
    const body = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.34, 6), gullBodyMat);
    body.rotation.x = Math.PI / 2;
    body.userData.noOutline = true;
    gRoot.add(body);

    const makeWing = (side: -1 | 1) => {
      const pivot = new THREE.Group();
      const inner = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.025, 0.12), gullBodyMat);
      inner.position.x = side * 0.14;
      inner.userData.noOutline = true;
      const tip = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.02, 0.08), gullTipMat);
      tip.position.x = side * 0.34;
      tip.userData.noOutline = true;
      pivot.add(inner, tip);
      return pivot;
    };
    const lw = makeWing(-1);
    const rw = makeWing(1);
    gRoot.add(lw, rw);
    group.add(gRoot);
    gulls.push({
      group: gRoot,
      leftWing: lw,
      rightWing: rw,
      centerX: cx,
      centerZ: cz,
      radius: rad,
      baseY: by,
      speed: spd,
      phase: ph,
    });
  }

  // 8e. Distant horizon sailboats gliding along the far bay for parallax depth
  const sailHullMat = trackMat(new THREE.MeshStandardMaterial({ color: "#a86c48", roughness: 0.78 }));
  const sailClothA = trackMat(new THREE.MeshStandardMaterial({ color: "#fff7ea", roughness: 0.65, side: THREE.DoubleSide }));
  const sailClothB = trackMat(new THREE.MeshStandardMaterial({ color: "#ffd8c4", roughness: 0.65, side: THREE.DoubleSide }));
  for (const [idx, [sx, sz, amp, spd]] of ([
    [-17.5, -11.5, 3.8, 0.14],
    [22.0, -14.2, 4.4, 0.11],
  ] as [number, number, number, number][]).entries()) {
    const sb = new THREE.Group();
    const hull = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.28, 0.42), sailHullMat);
    hull.position.y = 0.08;
    hull.userData.noOutline = true;
    sb.add(hull);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 1.35, 6), darkWoodMat);
    mast.position.y = 0.78;
    mast.userData.noOutline = true;
    sb.add(mast);
    const sail = new THREE.Mesh(new THREE.ConeGeometry(0.48, 1.15, 3), idx === 0 ? sailClothA : sailClothB);
    sail.position.set(0.16, 0.85, 0);
    sail.scale.set(1.0, 1.0, 0.18);
    sail.userData.noOutline = true;
    sb.add(sail);
    sb.position.set(sx, -0.52, sz);
    group.add(sb);
    distantSails.push({ group: sb, baseX: sx, baseZ: sz, driftAmp: amp, speed: spd, phase: idx * 2.4 });
  }

  const registerBoat = (x: number, z: number, rotY: number, scale: number, asset: "watercraft/boat-sail-a" | "watercraft/boat-sail-b" | "watercraft/boat-fishing-small" | "watercraft/boat-row-large", phase: number) => {
    kenneyPlacements.push({
      asset,
      pos: [x, -0.58, z],
      rotY,
      scale,
      onMounted: (root) => {
        boats.push({ group: root, baseY: -0.58, baseX: x, phase });
      },
    });
  };

  registerBoat(islandLevel >= 2 ? -12.6 : -7.4, 2.8, 0.55, 0.65, "watercraft/boat-fishing-small", 0.4);
  registerBoat(islandLevel >= 3 ? 13.6 : 8.2, 2.2, -0.68, 0.72, "watercraft/boat-sail-a", 1.7);
  registerBoat(4.2, 7.6, -1.1, 0.55, "watercraft/boat-row-large", 2.9);
  registerBoat(16.8, -6.2, -0.4, 0.65, "watercraft/boat-sail-b", 4.1);

  const unmountKenney = mountKenneyPlacements(group, kenneyPlacements);

  const setDoorOpen = (houseIndex: number, openAmount: number) => {
    const clamped = Math.max(0, Math.min(1, openAmount));
    for (const door of houseDoors) {
      const amt = door.index === houseIndex ? clamped : 0;
      door.doorPivot.rotation.y = -amt * (Math.PI * 0.58);
      door.interiorGlowMat.opacity = 0.35 + amt * 0.65;
    }
  };

  disposables.push(
    ...applyIllustratedLook(group, {
      outlineThickness: 0.024,
      outlineColor: INK_COLOR,
      keep: new Set<THREE.Material>([...windowGlowMaterials, ...lanternBulbMaterials]),
    })
  );

  const update = (elapsedSec: number, lighting: LightingState, lampMult: number) => {
    waterHandle.update(elapsedSec, lighting);

    // Warm windows & fairy lanterns glow brighter at sunset & night
    const nightBoost =
      lighting.period === "night"
        ? 1.28
        : lighting.period === "sunset"
          ? 0.85
          : 0.24;
    const winGlow = nightBoost * lampMult;
    for (const m of windowGlowMaterials) {
      m.emissiveIntensity = winGlow;
    }
    for (const b of lanternBulbMaterials) {
      b.emissiveIntensity = Math.max(0.38, nightBoost * 1.15 * lampMult);
    }
    for (const l of lanternLights) {
      l.intensity = Math.max(0.38, nightBoost * 2.3 * lampMult);
    }

    // Bobbing harbor boats, floating crystals, curling chimney smoke & island landmarks
    for (const boat of boats) {
      boat.group.position.y = boat.baseY + Math.sin(elapsedSec * 1.55 + boat.phase) * 0.07;
      boat.group.rotation.z = Math.sin(elapsedSec * 1.25 + boat.phase) * 0.04;
    }
    for (const cr of crystals) {
      cr.mesh.position.y = cr.baseY + Math.sin(elapsedSec * 1.8 + cr.phase) * 0.22;
      cr.mesh.rotation.y = elapsedSec * 0.9 + cr.phase;
    }
    for (const sp of smokePuffs) {
      const cycle = ((elapsedSec * 0.38 + sp.phase) % 1 + 1) % 1;
      sp.mesh.position.set(
        sp.baseX + Math.sin(cycle * Math.PI * 2 + sp.phase) * 0.22 + cycle * 0.35,
        sp.baseY + cycle * 1.55,
        sp.baseZ - cycle * 0.15
      );
      const sc = 0.65 + cycle * 1.15;
      sp.mesh.scale.setScalar(sc);
    }
    if (windmillBlades) {
      windmillBlades.rotation.z = -elapsedSec * 0.65;
    }
    if (hotAirBalloon) {
      hotAirBalloon.position.y = 7.4 + Math.sin(elapsedSec * 0.85) * 0.48;
      hotAirBalloon.position.x = 7.2 + Math.cos(elapsedSec * 0.42) * 0.55;
    }
    for (const beam of lighthouseBeams) {
      beam.rotation.y = elapsedSec * 0.85;
    }
    for (const g of gulls) {
      const ang = elapsedSec * g.speed + g.phase;
      const gx = g.centerX + Math.cos(ang) * g.radius;
      const gz = g.centerZ + Math.sin(ang) * (g.radius * 0.58);
      const gy = g.baseY + Math.sin(elapsedSec * 1.4 + g.phase) * 0.35;
      g.group.position.set(gx, gy, gz);
      g.group.rotation.y = -ang;
      const flap = Math.sin(elapsedSec * 6.8 + g.phase) * 0.42;
      g.leftWing.rotation.z = flap;
      g.rightWing.rotation.z = -flap;
    }
    for (const ds of distantSails) {
      const drift = Math.sin(elapsedSec * ds.speed + ds.phase);
      ds.group.position.x = ds.baseX + drift * ds.driftAmp;
      ds.group.position.y = -0.52 + Math.sin(elapsedSec * 1.3 + ds.phase) * 0.05;
      ds.group.rotation.z = Math.cos(elapsedSec * 1.1 + ds.phase) * 0.04;
    }
    for (const cp of castlePennants) {
      cp.mesh.rotation.y = Math.sin(elapsedSec * 3.8 + cp.phase) * 0.28;
    }
    for (const [idx, m] of mistRibbons.entries()) {
      m.position.x += Math.sin(elapsedSec * 0.18 + idx) * 0.002;
    }
  };

  const dispose = () => {
    unmountKenney();
    waterHandle.dispose();
    group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
      }
    });
    for (const d of disposables) {
      d.dispose();
    }
  };

  return { group, islandLevel, houseDoors, setDoorOpen, update, dispose };
}

