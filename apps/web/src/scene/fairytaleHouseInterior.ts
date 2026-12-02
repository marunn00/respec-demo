import * as THREE from "three";
import type { SpeciesId } from "../lib/types";
import type { LightingState } from "./clock";
import { applyIllustratedLook } from "./illustratedStyle";
import type { TextureRegistry } from "./textures";

export interface FairytaleHousePalette {
  name: string;
  wallBase: string;
  wallStripe: string;
  wainscot: string;
  trim: string;
  shutter: string;
  rugOuter: string;
  rugMid: string;
  rugInner: string;
  bunting: readonly string[];
  doorColor: string;
  accentGlow: string;
}

export const SPECIES_HOUSE_PALETTES: Record<SpeciesId, FairytaleHousePalette> = {
  lumi: {
    name: "딸기크림 · 민트 하우스",
    wallBase: "#ffe8ef",
    wallStripe: "#ffd7e4",
    wainscot: "#bfead8",
    trim: "#fffaf0",
    shutter: "#ff95b3",
    rugOuter: "#ff9ab5",
    rugMid: "#ffe694",
    rugInner: "#bff0dc",
    bunting: ["#ff8fab", "#ffd966", "#8ce0c0", "#95ccf8", "#d2a8ff"],
    doorColor: "#ff88a8",
    accentGlow: "#ffd8e4",
  },
  shiba: {
    name: "버터옐로 · 스카이 하우스",
    wallBase: "#fff4cf",
    wallStripe: "#ffe8aa",
    wainscot: "#bde3fb",
    trim: "#fffdf6",
    shutter: "#ff9874",
    rugOuter: "#ff9e7a",
    rugMid: "#ffe484",
    rugInner: "#bfe8ff",
    bunting: ["#ff9671", "#ffd75e", "#7dd6c4", "#8ec5fc", "#ffb3c6"],
    doorColor: "#ff9166",
    accentGlow: "#ffeab0",
  },
  cat: {
    name: "라벤더밀크 · 로즈 하우스",
    wallBase: "#f1e8ff",
    wallStripe: "#e4d5ff",
    wainscot: "#ffd0e0",
    trim: "#fffaf5",
    shutter: "#a898f2",
    rugOuter: "#c4a8ff",
    rugMid: "#ffb8cf",
    rugInner: "#fff0b8",
    bunting: ["#c5a3ff", "#ff9ec4", "#ffe07d", "#8fe0d8", "#9bc5ff"],
    doorColor: "#b496f5",
    accentGlow: "#e8d9ff",
  },
  fox: {
    name: "살구피치 · 세이지 하우스",
    wallBase: "#ffece0",
    wallStripe: "#ffddc9",
    wainscot: "#bfe6ce",
    trim: "#fffaf2",
    shutter: "#7ec49c",
    rugOuter: "#f59d78",
    rugMid: "#ffe596",
    rugInner: "#bde8cf",
    bunting: ["#f79c77", "#ffd86b", "#82d1a8", "#9ec9f5", "#f5a3be"],
    doorColor: "#ef8d68",
    accentGlow: "#ffe2cc",
  },
  owl: {
    name: "스카이블루 · 허니 하우스",
    wallBase: "#e4f0ff",
    wallStripe: "#d3e5ff",
    wainscot: "#fde5ac",
    trim: "#fffdf7",
    shutter: "#88b6f2",
    rugOuter: "#8ebbf7",
    rugMid: "#ffe28a",
    rugInner: "#d4b8ff",
    bunting: ["#89b8f5", "#ffd66b", "#c5a3ff", "#8cdbc4", "#ffa1ba"],
    doorColor: "#7aaef2",
    accentGlow: "#d9ebff",
  },
  dragon: {
    name: "민트피스타치오 · 피치 하우스",
    wallBase: "#e2f8ec",
    wallStripe: "#ccf2de",
    wainscot: "#ffd6b0",
    trim: "#fffdf5",
    shutter: "#69c79b",
    rugOuter: "#7dd4ab",
    rugMid: "#ffc994",
    rugInner: "#9be0ff",
    bunting: ["#77d4a6", "#ffba7a", "#8fd3fa", "#ffe06e", "#f79ec0"],
    doorColor: "#6bc99c",
    accentGlow: "#d5f7e6",
  },
  spirit: {
    name: "별빛라일락 · 코튼캔디 하우스",
    wallBase: "#eee8ff",
    wallStripe: "#e0d6ff",
    wainscot: "#ffd4ec",
    trim: "#fffdf8",
    shutter: "#9ad6ff",
    rugOuter: "#b7a2ff",
    rugMid: "#ffaddb",
    rugInner: "#9ce5ff",
    bunting: ["#b59dff", "#ffa3d4", "#8ce0ff", "#ffe275", "#9be8c8"],
    doorColor: "#a792f8",
    accentGlow: "#e7deff",
  },
};

export interface FairytaleHouseInteriorHandle {
  group: THREE.Group;
  palette: FairytaleHousePalette;
  skyWindowMaterial: THREE.MeshBasicMaterial;
  skyWindowTexture: THREE.CanvasTexture;
  lightShaftMaterial: THREE.MeshBasicMaterial;
  floorPoolMaterial: THREE.MeshBasicMaterial;
  windowFillLight: THREE.PointLight;
  entrySpawn: THREE.Vector3;
  centerSpot: THREE.Vector3;
  update: (elapsedSec: number, lighting: LightingState, lampMult: number) => void;
  dispose: () => void;
}

function makeStripedWallpaperTexture(
  baseHex: string,
  stripeHex: string,
  wainscotHex: string,
  trimHex: string
): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    // Upper pastel candy-striped wallpaper
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, 512, 256);
    const stripeW = 32;
    ctx.fillStyle = stripeHex;
    for (let x = 0; x < 512; x += stripeW * 2) {
      ctx.fillRect(x, 0, stripeW, 176);
    }

    // Tiny subtle pastel stars/polka accents in wallpaper
    ctx.fillStyle = "rgba(255, 255, 255, 0.55)";
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 8; col++) {
        const cx = col * 64 + (row % 2 === 0 ? 16 : 48);
        const cy = 24 + row * 38;
        ctx.beginPath();
        ctx.arc(cx, cy, 4.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Lower colorful wooden wainscoting panels
    ctx.fillStyle = wainscotHex;
    ctx.fillRect(0, 174, 512, 82);
    ctx.strokeStyle = "rgba(255, 255, 255, 0.55)";
    ctx.lineWidth = 3;
    for (let x = 16; x < 512; x += 64) {
      ctx.strokeRect(x, 186, 46, 56);
    }

    // Crisp cream chair-rail molding & scalloped trim
    ctx.fillStyle = trimHex;
    ctx.fillRect(0, 168, 512, 10);
    for (let x = 12; x < 512; x += 24) {
      ctx.beginPath();
      ctx.arc(x, 178, 8, 0, Math.PI);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeHoneyFloorTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.fillStyle = "#f2cfa1";
    ctx.fillRect(0, 0, 512, 512);
    const rows = 12;
    const rh = 512 / rows;
    const tones = ["#f3d2a5", "#ecc493", "#f6dab0", "#e9bf8c"];
    for (let r = 0; r < rows; r++) {
      const offset = (r % 2) * 64;
      for (let c = -1; c < 5; c++) {
        ctx.fillStyle = tones[(r * 3 + c + 8) % tones.length];
        ctx.fillRect(c * 128 + offset + 1, r * rh + 1, 126, rh - 2);
      }
      ctx.fillStyle = "rgba(154, 104, 62, 0.24)";
      ctx.fillRect(0, r * rh, 512, 2);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeBraidedRugTexture(palette: FairytaleHousePalette): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.clearRect(0, 0, 512, 512);
    const rings: [number, string][] = [
      [246, palette.trim],
      [234, palette.rugOuter],
      [186, palette.trim],
      [172, palette.rugMid],
      [120, palette.trim],
      [108, palette.rugInner],
      [52, palette.trim],
    ];
    for (const [r, col] of rings) {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(256, 256, r, 0, Math.PI * 2);
      ctx.fill();
    }
    // Cute pastel stitched dots around middle ring
    ctx.fillStyle = "#ffffff";
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(256 + Math.cos(a) * 206, 256 + Math.sin(a) * 206, 6, 0, Math.PI * 2);
      ctx.fill();
    }
    // Tiny cute heart/star center motif
    ctx.fillStyle = palette.rugOuter;
    ctx.beginPath();
    ctx.arc(256, 256, 22, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function addBox(
  parent: THREE.Object3D,
  size: [number, number, number],
  mat: THREE.Material,
  pos: [number, number, number],
  rot: [number, number, number] = [0, 0, 0]
): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(size[0], size[1], size[2]), mat);
  m.position.set(pos[0], pos[1], pos[2]);
  m.rotation.set(rot[0], rot[1], rot[2]);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

/**
 * Builds a colorful storybook fairytale house interior tailored to the resident's species.
 * Preserves the 8x8 playable floor footprint so user furniture & room editor still align cleanly.
 */
export function buildFairytaleHouseInterior(
  species: SpeciesId,
  textures: TextureRegistry
): FairytaleHouseInteriorHandle {
  const palette = SPECIES_HOUSE_PALETTES[species] ?? SPECIES_HOUSE_PALETTES.lumi;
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

  const wallTex = trackTex(
    makeStripedWallpaperTexture(
      palette.wallBase,
      palette.wallStripe,
      palette.wainscot,
      palette.trim
    )
  );
  const floorTex = trackTex(makeHoneyFloorTexture());
  const rugTex = trackTex(makeBraidedRugTexture(palette));

  const floorMat = trackMat(
    new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.78, metalness: 0.02 })
  );
  const wallMat = trackMat(
    new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.82 })
  );
  const trimMat = trackMat(
    new THREE.MeshStandardMaterial({ color: palette.trim, roughness: 0.62 })
  );
  const shutterMat = trackMat(
    new THREE.MeshStandardMaterial({ color: palette.shutter, roughness: 0.65 })
  );
  const doorMat = trackMat(
    new THREE.MeshStandardMaterial({ color: palette.doorColor, roughness: 0.64 })
  );
  const woodMat = trackMat(
    new THREE.MeshStandardMaterial({ color: "#b9845a", roughness: 0.78 })
  );
  const goldMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: "#ffd766",
      roughness: 0.3,
      metalness: 0.32,
      emissive: new THREE.Color("#ffd766"),
      emissiveIntensity: 0.22,
    })
  );

  // 1. WARM HONEY-WOOD FLOOR + COLORFUL BASE PLINTH + BRAIDED PASTEL RUG
  addBox(group, [8.2, 0.18, 8.2], floorMat, [0, -0.09, 0]);
  addBox(
    group,
    [8.6, 0.36, 8.6],
    trackMat(new THREE.MeshStandardMaterial({ color: palette.wainscot, roughness: 0.85 })),
    [0, -0.36, 0]
  );

  const rugGeom = new THREE.PlaneGeometry(4.3, 4.3);
  disposables.push(rugGeom);
  const rugMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: rugTex,
      transparent: true,
      roughness: 0.92,
      depthWrite: false,
    })
  );
  const rugMesh = new THREE.Mesh(rugGeom, rugMat);
  rugMesh.rotation.x = -Math.PI / 2;
  rugMesh.position.set(0, 0.015, 0.15);
  rugMesh.receiveShadow = true;
  group.add(rugMesh);

  // 2. COLORFUL STRIPED DOLLHOUSE BACK WALL + LEFT COZY CORNER WALL + RIGHT LOW LEDGE
  addBox(group, [8.5, 4.1, 0.22], wallMat, [0, 1.98, -4.12]);
  addBox(group, [0.22, 4.1, 8.4], wallMat, [-4.12, 1.98, 0]);
  // Right entrance framing wall (partial depth so camera never clips)
  addBox(group, [0.22, 3.6, 2.5], wallMat, [4.12, 1.72, -2.9]);
  addBox(group, [0.22, 0.56, 5.9], trimMat, [4.12, 0.28, 1.25]);

  // Crisp cream crown molding, baseboards & rounded corner pillars
  addBox(group, [8.64, 0.16, 0.28], trimMat, [0, 4.02, -4.08]);
  addBox(group, [0.28, 0.16, 8.54], trimMat, [-4.08, 4.02, 0]);
  addBox(group, [8.1, 0.14, 0.1], trimMat, [0, 0.07, -3.97]);
  addBox(group, [0.1, 0.14, 8.1], trimMat, [-3.97, 0.07, 0]);
  addBox(group, [0.26, 4.05, 0.26], trimMat, [-4.02, 1.98, -4.02]);
  addBox(group, [0.26, 4.05, 0.26], trimMat, [4.02, 1.98, -4.02]);

  // 3. COLORFUL TRIANGLE PENNANT BUNTING GARLANDS (Back & Left walls!)
  const addBuntingStrand = (
    start: THREE.Vector3,
    end: THREE.Vector3,
    count: number,
    sag: number
  ) => {
    const flagGeom = new THREE.ConeGeometry(0.19, 0.34, 3);
    disposables.push(flagGeom);
    for (let i = 0; i < count; i++) {
      const t = (i + 0.5) / count;
      const p = new THREE.Vector3().lerpVectors(start, end, t);
      p.y -= Math.sin(t * Math.PI) * sag;
      const mat = trackMat(
        new THREE.MeshStandardMaterial({
          color: palette.bunting[i % palette.bunting.length],
          roughness: 0.65,
          emissive: new THREE.Color(palette.bunting[i % palette.bunting.length]),
          emissiveIntensity: 0.12,
        })
      );
      const flag = new THREE.Mesh(flagGeom, mat);
      flag.position.copy(p);
      flag.rotation.x = Math.PI;
      flag.scale.set(1, 1, 0.25);
      group.add(flag);
    }
  };
  addBuntingStrand(
    new THREE.Vector3(-3.8, 3.72, -3.92),
    new THREE.Vector3(3.8, 3.72, -3.92),
    15,
    0.42
  );
  addBuntingStrand(
    new THREE.Vector3(-3.92, 3.72, -3.7),
    new THREE.Vector3(-3.92, 3.72, 3.4),
    13,
    0.38
  );

  // 4. ARCHED FAIRYTALE WINDOW + COLORFUL SHUTTERS + FLOWER BOX + LIVE 24H SKY
  const skyWindowTexture = textures.getSkyWindowTexture();
  const skyWindowMaterial = trackMat(
    new THREE.MeshBasicMaterial({ map: skyWindowTexture })
  );
  const skyPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(2.45, 1.85),
    skyWindowMaterial
  );
  skyPlane.position.set(0, 2.25, -3.98);
  group.add(skyPlane);

  // Miniature coastal silhouette visible outside the arched window (connects interior room to harbor world)
  const winSeaMat = trackMat(
    new THREE.MeshBasicMaterial({ color: "#5ec2db", transparent: true, opacity: 0.72 })
  );
  const winHillMat = trackMat(
    new THREE.MeshBasicMaterial({ color: "#78b594", transparent: true, opacity: 0.82 })
  );
  const winSea = new THREE.Mesh(new THREE.PlaneGeometry(2.42, 0.42), winSeaMat);
  winSea.position.set(0, 1.54, -3.965);
  winSea.userData.noOutline = true;
  group.add(winSea);
  const winHillLeft = new THREE.Mesh(new THREE.CircleGeometry(0.68, 16, 0, Math.PI), winHillMat);
  winHillLeft.position.set(-0.62, 1.72, -3.96);
  winHillLeft.scale.set(1.2, 0.55, 1);
  winHillLeft.userData.noOutline = true;
  group.add(winHillLeft);
  const winHillRight = new THREE.Mesh(new THREE.CircleGeometry(0.56, 16, 0, Math.PI), winHillMat);
  winHillRight.position.set(0.68, 1.72, -3.96);
  winHillRight.scale.set(1.15, 0.48, 1);
  winHillRight.userData.noOutline = true;
  group.add(winHillRight);

  // Window frame + mullions + pastel shutters
  addBox(group, [2.62, 0.12, 0.14], trimMat, [0, 3.22, -3.95]);
  addBox(group, [2.78, 0.15, 0.26], trimMat, [0, 1.32, -3.9]);
  addBox(group, [0.12, 1.92, 0.14], trimMat, [-1.25, 2.27, -3.95]);
  addBox(group, [0.12, 1.92, 0.14], trimMat, [1.25, 2.27, -3.95]);
  addBox(group, [0.06, 1.88, 0.08], trimMat, [0, 2.27, -3.93]);
  addBox(group, [2.46, 0.06, 0.08], trimMat, [0, 2.32, -3.93]);

  // Decorative pastel shutters flanking the window
  addBox(group, [0.56, 1.92, 0.09], shutterMat, [-1.62, 2.27, -3.95]);
  addBox(group, [0.56, 1.92, 0.09], shutterMat, [1.62, 2.27, -3.95]);

  // Cute indoor window flower box with pastel blooms
  addBox(group, [1.45, 0.24, 0.26], woodMat, [0, 1.24, -3.76]);
  const bloomColors = ["#ff8fab", "#ffe066", "#9be8c8", "#ffafcc", "#a8d8ff"];
  for (let i = 0; i < 5; i++) {
    const bx = -0.52 + i * 0.26;
    const leaf = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 10, 8),
      trackMat(new THREE.MeshStandardMaterial({ color: "#7cc98a", roughness: 0.8 }))
    );
    leaf.position.set(bx, 1.4, -3.74);
    group.add(leaf);
    const petal = new THREE.Mesh(
      new THREE.SphereGeometry(0.085, 10, 8),
      trackMat(new THREE.MeshStandardMaterial({ color: bloomColors[i], roughness: 0.6 }))
    );
    petal.position.set(bx, 1.5, -3.71);
    group.add(petal);
  }

  // Sun/moon light shaft & floor glow pool
  const lightShaftMaterial = trackMat(
    new THREE.MeshBasicMaterial({
      map: textures.getLightShaftTexture(),
      color: "#fff6db",
      transparent: true,
      opacity: 0.24,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  const shaftMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(2.55, 3.05),
    lightShaftMaterial
  );
  shaftMesh.position.set(0, 1.15, -2.8);
  shaftMesh.rotation.x = -0.82;
  group.add(shaftMesh);

  const floorPoolMaterial = trackMat(
    new THREE.MeshBasicMaterial({
      map: textures.getLightPoolTexture(),
      color: "#fff6db",
      transparent: true,
      opacity: 0.14,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const poolMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(3.1, 2.2),
    floorPoolMaterial
  );
  poolMesh.rotation.x = -Math.PI / 2;
  poolMesh.position.set(0, 0.02, -1.7);
  group.add(poolMesh);

  // 5. COLORFUL ENTRANCE DOORWAY ON RIGHT BACK WALL + FLOWER WREATH + WELCOME MAT
  const doorGroup = new THREE.Group();
  doorGroup.position.set(3.96, 0, -2.8);
  doorGroup.rotation.y = -Math.PI / 2;
  addBox(doorGroup, [1.28, 2.38, 0.12], trimMat, [0, 1.19, 0]);
  addBox(doorGroup, [1.06, 2.2, 0.14], doorMat, [0, 1.12, 0.02]);
  // Cute circular door window + brass handle + flower wreath
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.065, 12, 10), goldMat);
  knob.position.set(0.36, 1.05, 0.12);
  doorGroup.add(knob);
  const wreath = new THREE.Mesh(
    new THREE.TorusGeometry(0.24, 0.065, 10, 18),
    trackMat(new THREE.MeshStandardMaterial({ color: "#7cc98a", roughness: 0.78 }))
  );
  wreath.position.set(0, 1.62, 0.12);
  doorGroup.add(wreath);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.4;
    const wb = new THREE.Mesh(
      new THREE.SphereGeometry(0.055, 10, 8),
      trackMat(new THREE.MeshStandardMaterial({ color: bloomColors[i], roughness: 0.55 }))
    );
    wb.position.set(Math.cos(a) * 0.24, 1.62 + Math.sin(a) * 0.24, 0.16);
    doorGroup.add(wb);
  }
  group.add(doorGroup);

  // Pastel welcome mat in front of entrance door
  const welcomeMat = addBox(
    group,
    [0.85, 0.03, 1.25],
    shutterMat,
    [3.3, 0.015, -2.8]
  );
  welcomeMat.castShadow = false;

  // 6. COZY STORYBOOK PERIMETER FURNITURE (Colorful Bookshelf, Cushion Nook, Tea Table, Lamps)
  // 6a. Back-left Rainbow Bookshelf
  const shelf = new THREE.Group();
  shelf.position.set(-3.1, 0, -3.55);
  addBox(shelf, [1.32, 2.15, 0.52], trimMat, [0, 1.08, 0]);
  addBox(shelf, [1.42, 0.12, 0.6], shutterMat, [0, 2.18, 0]);
  const bookPalette = ["#ff8fab", "#ffd966", "#8ce0c0", "#8ec5fc", "#c5a3ff", "#ffa97a"];
  for (let row = 0; row < 3; row++) {
    const sy = 0.48 + row * 0.56;
    addBox(shelf, [1.18, 0.06, 0.46], woodMat, [0, sy, 0.02]);
    for (let b = 0; b < 6; b++) {
      const bMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: bookPalette[(row * 2 + b) % bookPalette.length],
          roughness: 0.65,
        })
      );
      addBox(shelf, [0.14, 0.34 + (b % 2) * 0.06, 0.32], bMat, [-0.45 + b * 0.18, sy + 0.2, 0.04]);
    }
  }
  group.add(shelf);

  // 6b. Left-wall Cozy Pastel Cushion Sofa & Framed Wall Art
  const sofa = new THREE.Group();
  sofa.position.set(-3.42, 0, 0.35);
  sofa.rotation.y = Math.PI / 2;
  const sofaMat = trackMat(new THREE.MeshStandardMaterial({ color: palette.rugOuter, roughness: 0.78 }));
  const pillowMatA = trackMat(new THREE.MeshStandardMaterial({ color: palette.rugMid, roughness: 0.75 }));
  const pillowMatB = trackMat(new THREE.MeshStandardMaterial({ color: palette.rugInner, roughness: 0.75 }));
  addBox(sofa, [1.85, 0.36, 0.85], woodMat, [0, 0.22, 0]);
  addBox(sofa, [1.74, 0.28, 0.78], sofaMat, [0, 0.48, 0.02]);
  addBox(sofa, [1.82, 0.68, 0.22], sofaMat, [0, 0.78, -0.32]);
  const pil1 = new THREE.Mesh(new THREE.SphereGeometry(0.24, 14, 12), pillowMatA);
  pil1.position.set(-0.52, 0.74, -0.08);
  pil1.scale.set(1.15, 0.88, 0.65);
  sofa.add(pil1);
  const pil2 = new THREE.Mesh(new THREE.SphereGeometry(0.24, 14, 12), pillowMatB);
  pil2.position.set(0.52, 0.74, -0.08);
  pil2.scale.set(1.15, 0.88, 0.65);
  sofa.add(pil2);
  group.add(sofa);

  // Colorful framed pastel wall paintings above sofa on left wall
  const frameColors = ["#ff9ab5", "#ffe07d", "#9ad6ff"];
  frameColors.forEach((fc, idx) => {
    const fz = -0.75 + idx * 1.1;
    addBox(group, [0.06, 0.72, 0.62], trimMat, [-3.98, 2.22, fz]);
    addBox(
      group,
      [0.08, 0.56, 0.46],
      trackMat(new THREE.MeshStandardMaterial({ color: fc, roughness: 0.6 })),
      [-3.96, 2.22, fz]
    );
  });

  // 6c. Back-right Pastel Cafe Tea Table & Strawberry Cake
  const teaTable = new THREE.Group();
  teaTable.position.set(2.45, 0, -3.2);
  const tableTop = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.09, 20), trimMat);
  tableTop.position.y = 0.64;
  tableTop.castShadow = true;
  teaTable.add(tableTop);
  const tableLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.16, 0.62, 12), woodMat);
  tableLeg.position.y = 0.31;
  teaTable.add(tableLeg);
  // Cute pastel teapot & strawberry shortcake
  const cakeBase = new THREE.Mesh(
    new THREE.CylinderGeometry(0.2, 0.2, 0.14, 16),
    trackMat(new THREE.MeshStandardMaterial({ color: "#fff8eb", roughness: 0.65 }))
  );
  cakeBase.position.set(-0.14, 0.76, 0.05);
  teaTable.add(cakeBase);
  const berry = new THREE.Mesh(
    new THREE.SphereGeometry(0.065, 10, 8),
    trackMat(new THREE.MeshStandardMaterial({ color: "#ff6b8b", roughness: 0.45 }))
  );
  berry.position.set(-0.14, 0.87, 0.05);
  teaTable.add(berry);
  const teapot = new THREE.Mesh(
    new THREE.SphereGeometry(0.14, 14, 12),
    trackMat(new THREE.MeshStandardMaterial({ color: palette.shutter, roughness: 0.4 }))
  );
  teapot.position.set(0.2, 0.79, -0.08);
  teaTable.add(teapot);
  group.add(teaTable);

  // 6d. Glowing Fairytale Tulip Floor Lamp (Left-back corner) + Overhead Pendant Glow
  const lampBulbMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: "#fff7d6",
      emissive: new THREE.Color("#ffd678"),
      emissiveIntensity: 0.85,
      roughness: 0.3,
    })
  );
  const lampGroup = new THREE.Group();
  lampGroup.position.set(-3.45, 0, -2.05);
  const lampStem = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.06, 1.55, 10), goldMat);
  lampStem.position.y = 0.78;
  lampGroup.add(lampStem);
  const lampShade = new THREE.Mesh(new THREE.SphereGeometry(0.28, 16, 12), lampBulbMat);
  lampShade.position.y = 1.62;
  lampShade.scale.set(1.05, 0.88, 1.05);
  lampGroup.add(lampShade);
  const lampLight = new THREE.PointLight("#ffd882", 1.8, 9.5, 1.4);
  lampLight.position.set(0, 1.55, 0.2);
  lampGroup.add(lampLight);
  group.add(lampGroup);

  const windowFillLight = new THREE.PointLight(palette.accentGlow, 1.05, 12, 1.3);
  windowFillLight.position.set(0, 2.35, -2.6);
  group.add(windowFillLight);

  disposables.push(
    ...applyIllustratedLook(group, {
      outlineThickness: 0.022,
      keep: new Set<THREE.Material>([lampBulbMat]),
    })
  );

  const update = (elapsedSec: number, lighting: LightingState, lampMult: number) => {
    const nightBoost =
      lighting.period === "night"
        ? 1.35
        : lighting.period === "sunset"
          ? 0.95
          : 0.55;
    lampBulbMat.emissiveIntensity = (0.65 + Math.sin(elapsedSec * 2.2) * 0.08) * nightBoost * lampMult;
    lampLight.intensity = 1.45 * nightBoost * lampMult;
  };

  const dispose = () => {
    group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
      }
    });
    for (const d of disposables) {
      d.dispose();
    }
  };

  return {
    group,
    palette,
    skyWindowMaterial,
    skyWindowTexture,
    lightShaftMaterial,
    floorPoolMaterial,
    windowFillLight,
    entrySpawn: new THREE.Vector3(2.95, 0, -2.25),
    centerSpot: new THREE.Vector3(0, 0, 0.25),
    update,
    dispose,
  };
}
