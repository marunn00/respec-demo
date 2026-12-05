/**
 * Themed pet rooms (8×8 tiles) rendered by the village engine.
 * saju: constellation wallpaper, star projector, bookshelves, telescope by the window.
 * meal: small kitchen (counter, stove with steam, fridge, shelves), dining table, water dispenser.
 * Reuses furniture3d (catalog furniture), PetActor and MealSceneController (eat/drink paths).
 */
import * as THREE from "three";
import type { PetCategory, TimePeriod } from "../../lib/types";
import type { RoutineSlot, VillagePetInput } from "../../lib/contracts";
import type { LightingState } from "../clock";
import { applyFurnitureLighting, buildFurnitureMesh, type LampHandle } from "../furniture3d";
import { PetActor, type WanderBounds } from "../petBillboard";
import { MealSceneController } from "../mealScene";
import type { TextureRegistry } from "../textures";
import { Painter, PAL, pixelTexture, rng, paintIcon } from "./pixelArt";
import { MeshBatcher, worldBox, scaleUv, type Tint } from "./batch";
import { genomeFor } from "./villagePets";

export type RoomTheme = "saju" | "meal" | "cozy";

export function roomThemeFor(category: PetCategory | string): RoomTheme {
  if (category === "saju") return "saju";
  if (category === "meal") return "meal";
  return "cozy";
}

/** Grid (0..7) → world centre (−3.5..3.5). */
const g2w = (g: number) => g - 3.5;

interface FurnitureSpot {
  itemId: string;
  gx: number;
  gz: number;
  rot?: number;
}

const FURNITURE: Record<RoomTheme, FurnitureSpot[]> = {
  saju: [
    { itemId: "bed_cozy", gx: 0, gz: 1, rot: 0 },
    { itemId: "bookshelf_tall", gx: 2, gz: 0 },
    { itemId: "bookshelf_tall", gx: 3, gz: 0 },
    { itemId: "desk_oak", gx: 6, gz: 0 },
    { itemId: "lamp_desk", gx: 7, gz: 0 },
    { itemId: "globe_antique", gx: 5, gz: 0 },
    { itemId: "rug_woven", gx: 3, gz: 4 },
    { itemId: "rug_woven", gx: 4, gz: 4 },
    { itemId: "plant_monstera", gx: 0, gz: 6 },
    { itemId: "crystal_orb", gx: 7, gz: 3 },
    { itemId: "cushion_cat", gx: 1, gz: 4 },
  ],
  meal: [
    { itemId: "tea_table", gx: 3, gz: 4 },
    { itemId: "water_station", gx: 7, gz: 2, rot: 270 },
    { itemId: "plant_monstera", gx: 7, gz: 6 },
    { itemId: "rug_woven", gx: 2, gz: 5 },
    { itemId: "rug_woven", gx: 3, gz: 5 },
    { itemId: "rug_woven", gx: 4, gz: 5 },
    { itemId: "cushion_cat", gx: 0, gz: 6 },
    { itemId: "lantern_paper", gx: 0, gz: 3 },
  ],
  cozy: [
    { itemId: "bed_cozy", gx: 0, gz: 1 },
    { itemId: "bookshelf_tall", gx: 3, gz: 0 },
    { itemId: "desk_oak", gx: 5, gz: 0 },
    { itemId: "chair_wood", gx: 5, gz: 1 },
    { itemId: "lamp_desk", gx: 6, gz: 0 },
    { itemId: "rug_woven", gx: 3, gz: 4 },
    { itemId: "plant_monstera", gx: 7, gz: 6 },
    { itemId: "books_stack", gx: 1, gz: 5 },
  ],
};

/** Extra blocked tiles for custom (non-catalog) furniture per theme. */
const CUSTOM_BLOCKED: Record<RoomTheme, string[]> = {
  saju: ["7,5", "5,5", "6,6"],
  meal: ["0,0", "1,0", "2,0", "3,0", "4,0", "5,0"],
  cozy: [],
};

/** Where the pet goes for routine slots (grid). */
const ROUTINE_SPOT: Record<RoomTheme, Partial<Record<RoutineSlot, [number, number]>>> = {
  saju: { sleep: [1, 2], evening: [3, 1], morning: [4, 3], wake: [4, 3] },
  meal: { sleep: [1, 4], evening: [5, 5], morning: [4, 2], wake: [4, 2] },
  cozy: { sleep: [1, 2], evening: [4, 1], morning: [4, 3], wake: [4, 3] },
};

/* ───────────────────────── textures ───────────────────────── */

function paintConstellationWall(): HTMLCanvasElement {
  const p = new Painter(32, 32);
  const r = rng(77);
  p.rect(0, 0, 32, 32, "#27305f");
  for (let i = 0; i < 40; i++) p.px(Math.floor(r() * 32), Math.floor(r() * 32), r() < 0.5 ? "#2f3a70" : "#222a55");
  // faint stars
  for (let i = 0; i < 10; i++) p.px(Math.floor(r() * 32), Math.floor(r() * 32), "#6f7fc0");
  // a little constellation (dipper-like, original arrangement)
  const pts: [number, number][] = [
    [4, 6],
    [10, 4],
    [15, 8],
    [21, 7],
    [24, 13],
    [19, 17],
  ];
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, y0] = pts[i];
    const [x1, y1] = pts[i + 1];
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
    for (let k = 1; k < n; k += 2) p.px(x0 + ((x1 - x0) * k) / n, y0 + ((y1 - y0) * k) / n, "#4d5aa0");
  }
  for (const [x, y] of pts) {
    p.px(x, y, "#ffe9a0");
    p.px(x - 1, y, "#8e9be0");
    p.px(x + 1, y, "#8e9be0");
    p.px(x, y - 1, "#8e9be0");
    p.px(x, y + 1, "#8e9be0");
  }
  // crescent
  p.disc(8, 24, 3, "#f4e7b0");
  p.disc(9.5, 23, 2.6, "#27305f");
  return p.toCanvas();
}

function paintTileWall(): HTMLCanvasElement {
  const p = new Painter(16, 16);
  p.rect(0, 0, 16, 16, "#d9d2c2");
  for (let ty = 0; ty < 4; ty++)
    for (let tx = 0; tx < 4; tx++) {
      const c = (tx + ty) % 3 === 0 ? "#bfe0d2" : "#f3efe6";
      p.rect(tx * 4, ty * 4, 3, 3, c);
      p.px(tx * 4, ty * 4, "#ffffff");
    }
  return p.toCanvas();
}

function paintCreamWall(): HTMLCanvasElement {
  const p = new Painter(16, 16);
  const r = rng(9);
  p.rect(0, 0, 16, 16, "#f3e4c4");
  for (let i = 0; i < 14; i++) p.px(Math.floor(r() * 16), Math.floor(r() * 16), r() < 0.5 ? "#ead6b0" : "#f8ecd2");
  // little lemon pattern
  p.rect(4, 4, 2, 2, "#f2c94c");
  p.px(6, 4, "#7fb36a");
  p.rect(12, 12, 2, 2, "#f2c94c");
  p.px(14, 12, "#7fb36a");
  return p.toCanvas();
}

function paintChecker(a: string, b: string): HTMLCanvasElement {
  const p = new Painter(16, 16);
  for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) p.rect(x * 8, y * 8, 8, 8, (x + y) % 2 ? a : b);
  for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) p.rect(x * 8, y * 8, 8, 1, "#ffffff", 60);
  return p.toCanvas();
}

function paintPlanksTinted(base: string[]): HTMLCanvasElement {
  const p = new Painter(16, 16);
  const r = rng(3);
  for (let row = 0; row < 4; row++) {
    const y = row * 4;
    p.rect(0, y, 16, 4, base[2]);
    p.rect(0, y, 16, 1, base[3]);
    p.rect(0, y + 3, 16, 1, base[0]);
    const seam = (row * 7 + 3) % 16;
    p.rect(seam, y, 1, 4, base[0]);
    p.px(Math.floor(r() * 16), y + 2, base[1]);
  }
  return p.toCanvas();
}

function paintDrawers(): HTMLCanvasElement {
  const p = new Painter(16, 16);
  p.rect(0, 0, 16, 16, "#8fbfa8");
  p.rect(1, 1, 14, 6, "#a6d1bc");
  p.rect(1, 9, 14, 6, "#a6d1bc");
  p.rect(6, 3, 4, 1, PAL.brass[2]);
  p.rect(6, 11, 4, 1, PAL.brass[2]);
  p.rect(0, 8, 16, 1, "#6f9c86");
  return p.toCanvas();
}

/* ───────────────────────── room world ───────────────────────── */

export interface RoomWorldOptions {
  textures: TextureRegistry;
  reducedMotion: boolean;
}

export class RoomWorld {
  readonly scene = new THREE.Scene();
  readonly theme: RoomTheme;
  readonly petId: number;
  actor: PetActor | null = null;
  private furnitureGroup = new THREE.Group();
  private env = new THREE.Group();
  private blocked = new Set<string>();
  private bounds: WanderBounds;
  private lamps: LampHandle[] = [];
  private meal: MealSceneController | null = null;
  private sun: THREE.DirectionalLight;
  private hemi: THREE.HemisphereLight;
  private lampLight: THREE.PointLight;
  private skyTex: THREE.CanvasTexture;
  private disposables: { dispose(): void }[] = [];
  private stars: THREE.Points | null = null;
  private starData: { a: number; e: number; sp: number }[] = [];
  private projectorPos = new THREE.Vector3();
  private steam: { sprite: THREE.Sprite; age: number }[] = [];
  private steamOrigin = new THREE.Vector3();
  private routine: RoutineSlot = "rest";
  private lastPeriod: TimePeriod | null = null;
  private zzz: THREE.Sprite;
  private time = 0;

  constructor(private readonly input: VillagePetInput, private readonly opts: RoomWorldOptions) {
    this.petId = input.id;
    this.theme = roomThemeFor(input.category);
    this.scene.add(this.env, this.furnitureGroup);
    this.scene.background = new THREE.Color("#141826");

    this.hemi = new THREE.HemisphereLight("#fff4e4", "#3a3040", 1.5);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight("#fff1dc", 1.6);
    this.sun.position.set(3, 9, 6);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    const sc = this.sun.shadow.camera;
    sc.left = sc.bottom = -6;
    sc.right = sc.top = 6;
    sc.near = 1;
    sc.far = 30;
    this.sun.shadow.bias = -0.0008;
    this.sun.shadow.normalBias = 0.02;
    this.scene.add(this.sun, this.sun.target);
    this.lampLight = new THREE.PointLight("#ffc77a", 0, 9, 1.4);
    this.scene.add(this.lampLight);

    this.skyTex = opts.textures.getSkyWindowTexture();

    this.buildShell();
    this.buildFurniture();
    this.buildCustom();

    this.bounds = { mode: "room", minX: -3.35, maxX: 3.35, minZ: -3.15, maxZ: 3.35, blockedTiles: this.blocked };
    if (this.theme === "meal") this.meal = new MealSceneController(this.scene, this.furnitureGroup, this.blocked);

    const genome = genomeFor(input.species, input.formStage, input.category);
    this.actor = new PetActor(
      { id: input.id, name: input.name, genome, wearables: { head: null, face: null, back: null } },
      opts.textures,
      0,
      1,
      this.bounds
    );
    this.actor.hitMesh.userData.petId = input.id;
    this.scene.add(this.actor.group);
    const zt = pixelTexture(paintIcon("zzz"));
    this.zzz = new THREE.Sprite(new THREE.SpriteMaterial({ map: zt, transparent: true }));
    this.zzz.scale.set(0.5, 0.5, 1);
    this.zzz.visible = false;
    this.scene.add(this.zzz);
    this.disposables.push(zt, this.zzz.material);
    this.setRoutine(input.routineSlot, false);
  }

  /* ───────── shell: floor, walls, window ───────── */

  private buildShell(): void {
    const t = this.theme;
    const wallCanvas = t === "saju" ? paintConstellationWall() : t === "meal" ? paintCreamWall() : paintCreamWall();
    const floorCanvas =
      t === "saju"
        ? paintPlanksTinted(["#3e3560", "#4f4578", "#625892", "#7a70ad"])
        : t === "meal"
          ? paintChecker("#e7d6b8", "#c97c5d")
          : paintPlanksTinted(["#6e4a2e", "#8a5f3c", "#a87a4e", "#c4986a"]);
    const wallTex = pixelTexture(wallCanvas, true);
    const floorTex = pixelTexture(floorCanvas, true);
    const lowerTex = pixelTexture(t === "meal" ? paintTileWall() : paintPlanksTinted(t === "saju" ? ["#2a2244", "#3a3058", "#4a3f6e", "#5d5288"] : ["#6e4a2e", "#8a5f3c", "#a87a4e", "#c4986a"]), true);
    this.disposables.push(wallTex, floorTex, lowerTex);
    const wallScale = t === "saju" ? 0.5 : 1; // 32 px wallpaper → still 16 px / unit
    const mats: Record<string, THREE.Material> = {
      wall: new THREE.MeshLambertMaterial({ map: wallTex }),
      floor: new THREE.MeshLambertMaterial({ map: floorTex }),
      lower: new THREE.MeshLambertMaterial({ map: lowerTex }),
      trim: new THREE.MeshLambertMaterial({ color: t === "saju" ? "#b8934a" : t === "meal" ? "#7fb39a" : "#8d6a4a" }),
      base: new THREE.MeshLambertMaterial({ color: t === "saju" ? "#141a30" : "#2b2320" }),
    };
    Object.values(mats).forEach((m) => this.disposables.push(m));
    const add = (geom: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, cast = true) => {
      const m = new THREE.Mesh(geom, mat);
      m.position.set(x, y, z);
      m.receiveShadow = true;
      m.castShadow = cast;
      this.env.add(m);
      this.disposables.push(geom);
      return m;
    };
    add(worldBox(8, 0.2, 8), mats.floor, 0, -0.1, 0, false);
    add(new THREE.BoxGeometry(8.6, 0.5, 8.6), mats.base, 0, -0.45, 0, false);
    // back wall (upper wallpaper + lower wainscot)
    add(worldBox(8.4, 2.3, 0.2, wallScale), mats.wall, 0, 1.15 + 1.0, -4.1);
    add(worldBox(8.4, 1.0, 0.24), mats.lower, 0, 0.5, -4.08);
    add(worldBox(8.4, 0.08, 0.3), mats.trim, 0, 1.02, -4.04);
    // left wall
    add(worldBox(0.2, 2.3, 8.4, wallScale), mats.wall, -4.1, 2.15, 0);
    add(worldBox(0.24, 1.0, 8.4), mats.lower, -4.08, 0.5, 0);
    add(worldBox(0.3, 0.08, 8.4), mats.trim, -4.04, 1.02, 0);
    // right: low ledge so the camera can look in
    add(worldBox(0.2, 0.6, 8.4), mats.lower, 4.1, 0.3, 0);
    add(worldBox(0.3, 0.08, 8.5), mats.trim, 4.1, 0.62, 0);
    // crown
    add(worldBox(8.5, 0.14, 0.3), mats.trim, 0, 3.32, -4.05);
    add(worldBox(0.3, 0.14, 8.5), mats.trim, -4.05, 3.32, 0);

    // window on the back wall (or left wall for the kitchen, whose back wall has shelves)
    const winMat = new THREE.MeshBasicMaterial({ map: this.skyTex });
    this.disposables.push(winMat);
    const frameMat = mats.trim;
    const win = new THREE.Group();
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.2), winMat);
    glass.position.z = 0.005;
    win.add(glass);
    for (const [w, h, x, y] of [
      [1.8, 0.12, 0, 0.66],
      [1.8, 0.16, 0, -0.66],
      [0.12, 1.4, -0.85, 0],
      [0.12, 1.4, 0.85, 0],
      [0.06, 1.2, 0, 0],
      [1.6, 0.06, 0, 0],
    ]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.1), frameMat);
      m.position.set(x, y, 0.04);
      win.add(m);
      this.disposables.push(m.geometry);
    }
    this.disposables.push(glass.geometry);
    if (t === "meal") {
      win.position.set(-3.99, 2.05, -1.2);
      win.rotation.y = Math.PI / 2;
    } else {
      win.position.set(t === "saju" ? 0.5 : -0.2, 2.15, -3.99);
    }
    this.env.add(win);
    // light shaft from the window
    const shaftMat = new THREE.MeshBasicMaterial({ color: "#fff2c8", transparent: true, opacity: 0.08, depthWrite: false, blending: THREE.AdditiveBlending });
    const shaft = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 3.2), shaftMat);
    shaft.rotation.x = -Math.PI / 2.8;
    shaft.position.copy(win.position).add(new THREE.Vector3(t === "meal" ? 1.2 : 0, -1.4, t === "meal" ? 0 : 1.3));
    if (t === "meal") shaft.rotation.set(-Math.PI / 2.8, Math.PI / 2, 0, "YXZ");
    this.env.add(shaft);
    this.disposables.push(shaftMat, shaft.geometry);
    shaft.name = "shaft";
  }

  private buildFurniture(): void {
    for (const f of FURNITURE[this.theme]) {
      const built = buildFurnitureMesh(f.itemId, f.rot ?? 0, this.opts.textures);
      built.group.position.set(g2w(f.gx), 0, g2w(f.gz));
      built.group.userData.furnitureItemId = f.itemId;
      built.group.userData.furniturePlacementId = null;
      built.group.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.castShadow = true;
          o.receiveShadow = true;
        }
      });
      this.furnitureGroup.add(built.group);
      if (!built.isWalkableSurface) this.blocked.add(`${f.gx},${f.gz}`);
      this.lamps.push(...built.lamps);
    }
    for (const k of CUSTOM_BLOCKED[this.theme]) this.blocked.add(k);
  }

  /* ───────── custom themed pieces ───────── */

  private buildCustom(): void {
    const batch = new MeshBatcher((key) => {
      if (key === "drawers") return new THREE.MeshLambertMaterial({ map: pixelTexture(paintDrawers(), true), vertexColors: true });
      if (key === "emissive") return new THREE.MeshBasicMaterial({ vertexColors: true });
      return new THREE.MeshLambertMaterial({ vertexColors: true });
    });
    const box = (key: string, w: number, h: number, d: number, x: number, y: number, z: number, tint?: Tint, rot?: [number, number, number]) =>
      batch.add(worldBox(w, h, d), key, { position: [x, y, z], tint, rotation: rot });
    const cyl = (key: string, rt: number, rb: number, h: number, seg: number, x: number, y: number, z: number, tint?: Tint, rot?: [number, number, number]) => {
      const g = new THREE.CylinderGeometry(rt, rb, h, seg);
      scaleUv(g, 1, 1);
      batch.add(g, key, { position: [x, y, z], tint, rotation: rot });
    };

    if (this.theme === "saju") {
      // telescope on a tripod by the right side, aimed at the window
      const tx = g2w(6);
      const tz = g2w(6);
      for (let k = 0; k < 3; k++) {
        const a = (k / 3) * Math.PI * 2;
        box("flat", 0.05, 1.0, 0.05, tx + Math.sin(a) * 0.18, 0.48, tz + Math.cos(a) * 0.18, "#6a4a32", [Math.cos(a) * 0.22, 0, -Math.sin(a) * 0.22]);
      }
      cyl("flat", 0.09, 0.13, 1.0, 8, tx - 0.1, 1.2, tz - 0.25, "#d1a645", [-1.0, 0.4, 0]);
      cyl("flat", 0.14, 0.14, 0.06, 8, tx - 0.25, 1.6, tz - 0.62, "#2a2230", [-1.0, 0.4, 0]);
      // star projector on a round side table
      const px = g2w(5);
      const pz = g2w(5);
      cyl("flat", 0.32, 0.32, 0.06, 10, px, 0.55, pz, "#8a6a4a");
      cyl("flat", 0.06, 0.08, 0.52, 6, px, 0.27, pz, "#6a4a32");
      cyl("flat", 0.2, 0.24, 0.08, 8, px, 0.62, pz, "#d1a645");
      const dome = new THREE.SphereGeometry(0.2, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2);
      batch.add(dome, "emissive", { position: [px, 0.66, pz], tint: "#9fb0ff" });
      this.projectorPos.set(px, 0.85, pz);
      // floor cushion pile + tiny moon lamp on the shelf side
      box("flat", 0.5, 0.12, 0.5, g2w(7), 0.06, g2w(5), "#5d6cbb");
      box("flat", 0.4, 0.1, 0.4, g2w(7), 0.17, g2w(5), "#8292d8");
      // hanging star mobile above the bed
      for (let i = 0; i < 5; i++) {
        box("emissive", 0.08, 0.08, 0.02, g2w(0) + (i - 2) * 0.18, 2.4 - (i % 2) * 0.2, g2w(1), "#ffe08a", [0, 0, Math.PI / 4]);
        box("flat", 0.01, 0.4, 0.01, g2w(0) + (i - 2) * 0.18, 2.65 - (i % 2) * 0.1, g2w(1), "#c8c0d8");
      }
      this.buildStarField();
    } else if (this.theme === "meal") {
      // counter run along the back wall (tiles 0..3), fridge at 4..5
      for (let i = 0; i < 4; i++) {
        const x = g2w(i);
        box("drawers", 0.98, 0.86, 0.8, x, 0.43, g2w(0) - 0.05);
        box("flat", 1.0, 0.07, 0.86, x, 0.9, g2w(0) - 0.05, i === 1 ? "#4a4a52" : "#efe6d6");
      }
      // stove top + pot with steam
      const sx = g2w(1);
      const sz = g2w(0);
      box("flat", 0.7, 0.03, 0.55, sx, 0.95, sz, "#2a2a30");
      box("emissive", 0.2, 0.01, 0.2, sx - 0.18, 0.965, sz, "#ff7a3c");
      cyl("flat", 0.2, 0.18, 0.22, 10, sx + 0.12, 1.08, sz, "#d8553f");
      cyl("flat", 0.21, 0.21, 0.03, 10, sx + 0.12, 1.2, sz, "#b9473a");
      box("flat", 0.05, 0.05, 0.05, sx + 0.12, 1.24, sz, "#3a3a44");
      this.steamOrigin.set(sx + 0.12, 1.3, sz);
      // sink with tap
      const kx = g2w(2);
      box("flat", 0.6, 0.04, 0.48, kx, 0.94, sz, "#b9c6cf");
      box("flat", 0.5, 0.02, 0.38, kx, 0.955, sz, "#7fa9c4");
      box("flat", 0.05, 0.3, 0.05, kx, 1.08, sz - 0.28, "#c7ccd2");
      box("flat", 0.05, 0.05, 0.2, kx, 1.22, sz - 0.2, "#c7ccd2");
      // cutting board with veggies
      const bx = g2w(3);
      box("flat", 0.55, 0.04, 0.35, bx, 0.95, sz + 0.05, "#d8b07a");
      box("flat", 0.12, 0.08, 0.12, bx - 0.12, 1.0, sz + 0.05, "#f08a3c");
      cyl("flat", 0.08, 0.08, 0.1, 8, bx + 0.12, 1.0, sz + 0.05, "#7fbf5a");
      // fridge (tiles 4..5)
      box("flat", 1.0, 2.0, 0.85, g2w(4) + 0.3, 1.0, g2w(0) - 0.05, "#bfe6d6");
      box("flat", 1.02, 0.03, 0.87, g2w(4) + 0.3, 1.32, g2w(0) - 0.05, "#8fbfa8");
      box("flat", 0.05, 0.4, 0.05, g2w(4) - 0.08, 1.65, g2w(0) + 0.4, "#c7ccd2");
      box("flat", 0.05, 0.5, 0.05, g2w(4) - 0.08, 0.85, g2w(0) + 0.4, "#c7ccd2");
      box("flat", 0.16, 0.16, 0.02, g2w(4) + 0.5, 1.7, g2w(0) + 0.38, "#ffd34d"); // magnet note
      // wall shelf with jars over the counter
      box("flat", 3.6, 0.07, 0.36, g2w(1.5), 2.05, -3.82, "#a87a4e");
      const jars = ["#f2c94c", "#e2674f", "#7fbf5a", "#f6efe0", "#c97c5d", "#9bb6ff"];
      jars.forEach((c, i) => {
        cyl("flat", 0.11, 0.11, 0.26, 8, g2w(0) + 0.15 + i * 0.55, 2.22, -3.82, "#eef6fa");
        cyl("flat", 0.09, 0.09, 0.16, 8, g2w(0) + 0.15 + i * 0.55, 2.19, -3.82, c);
        cyl("flat", 0.115, 0.115, 0.05, 8, g2w(0) + 0.15 + i * 0.55, 2.37, -3.82, "#a87a4e");
      });
      // hanging pans
      box("flat", 2.0, 0.04, 0.04, g2w(1), 2.75, -3.9, "#5a5a60");
      for (let i = 0; i < 3; i++) {
        box("flat", 0.02, 0.25, 0.02, g2w(0.3) + i * 0.6, 2.6, -3.88, "#5a5a60");
        cyl("flat", 0.17, 0.15, 0.04, 10, g2w(0.3) + i * 0.6, 2.42, -3.86, i === 1 ? "#d1a645" : "#3a3a44", [Math.PI / 2, 0, 0]);
      }
      // cushions around the table
      for (const [x, z] of [
        [g2w(2), g2w(4)],
        [g2w(4), g2w(4)],
        [g2w(3), g2w(3)],
      ])
        box("flat", 0.45, 0.1, 0.45, x, 0.05, z, "#e2674f");
    } else {
      // cozy: string lights along the back wall
      for (let i = 0; i < 10; i++) box("emissive", 0.07, 0.07, 0.07, -3.6 + i * 0.8, 2.9 - Math.sin((i / 9) * Math.PI) * 0.25, -3.95, i % 2 ? "#ffd98a" : "#ffb3c1");
    }
    batch.build(this.env);
    this.env.traverse((o) => {
      if (o instanceof THREE.Mesh && o.name.startsWith("batch:")) this.disposables.push(o.geometry, o.material as THREE.Material);
    });

    if (this.theme === "meal") {
      const smokeTex = pixelTexture(paintIcon("smoke"));
      this.disposables.push(smokeTex);
      for (let i = 0; i < 6; i++) {
        const m = new THREE.SpriteMaterial({ map: smokeTex, transparent: true, depthWrite: false, opacity: 0 });
        const s = new THREE.Sprite(m);
        s.scale.set(0.2, 0.2, 1);
        this.scene.add(s);
        this.disposables.push(m);
        this.steam.push({ sprite: s, age: (i / 6) * 2 });
      }
    }
  }

  private buildStarField(): void {
    const n = 90;
    const r = rng(5);
    for (let i = 0; i < n; i++) this.starData.push({ a: r() * Math.PI * 2, e: 0.15 + r() * 0.9, sp: 0.8 + r() * 0.4 });
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    const cv = document.createElement("canvas");
    cv.width = cv.height = 8;
    const ctx = cv.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(3, 1, 2, 6);
    ctx.fillRect(1, 3, 6, 2);
    const tex = new THREE.CanvasTexture(cv);
    tex.magFilter = tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    const m = new THREE.PointsMaterial({ size: 7, sizeAttenuation: false, map: tex, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    this.stars = new THREE.Points(g, m);
    this.stars.frustumCulled = false;
    this.scene.add(this.stars);
    this.disposables.push(g, m, tex);
  }

  /* ───────── routine & reactions ───────── */

  setRoutine(slot: RoutineSlot, animate = true): void {
    this.routine = slot;
    const a = this.actor;
    if (!a) return;
    const spot = ROUTINE_SPOT[this.theme][slot];
    a.updateData({
      id: this.input.id,
      name: this.input.name,
      genome: genomeFor(this.input.species, this.input.formStage, this.input.category),
      wearables: { head: null, face: null, back: null },
      animState: slot === "sleep" ? "rest" : undefined,
    });
    this.zzz.visible = slot === "sleep";
    if (spot) {
      const target = new THREE.Vector3(g2w(spot[0]), 0, g2w(spot[1]));
      if (animate) a.runScript({ kind: "walk", waypoints: [target], faceTo: new THREE.Vector3(0, 0, 4), actSec: 0 });
      else a.group.position.copy(target);
    }
    if (slot === "wake") a.triggerHappy(2.2);
    if (slot === "meal" && this.meal && animate) this.meal.playEat(a, ["밥", "국", "나물"], undefined, { x: 0, z: 8 });
  }

  playReaction(kind: "happy" | "eat" | "drink" | "levelup"): boolean {
    const a = this.actor;
    if (!a) return false;
    if (kind === "drink" && this.meal) return this.meal.playDrink(a);
    if (kind === "eat" && this.meal) return this.meal.playEat(a, ["밥", "국", "반찬"], undefined, { x: 0, z: 8 });
    a.triggerHappy(kind === "levelup" ? 2.6 : 1.6);
    return true;
  }

  getActorTop(): THREE.Vector3 | null {
    return this.actor ? this.actor.getTopWorldPosition() : null;
  }

  /* ───────── per-frame ───────── */

  update(dt: number, cameraYaw: number, lighting: LightingState): void {
    this.time += dt;
    const rm = this.opts.reducedMotion;
    const period = lighting.period;
    if (period !== this.lastPeriod) {
      this.lastPeriod = period;
      this.opts.textures.updateSkyWindowTexture(this.skyTex, period, this.theme === "saju" ? "theme_observatory" : "theme_cozy_loft");
      const night = period === "night";
      const sunset = period === "sunset";
      this.scene.background = new THREE.Color(night ? "#0b0f1e" : sunset ? "#2a1e2e" : "#1a1f2e");
      this.hemi.color.set(night ? "#8090d0" : sunset ? "#ffc8a8" : "#fff4e4");
      this.hemi.groundColor.set(night ? "#1a1830" : "#3a3040");
      this.hemi.intensity = night ? 0.85 : sunset ? 1.25 : 1.55;
      this.sun.color.set(night ? "#7f95e0" : sunset ? "#ffb27a" : "#fff1dc");
      this.sun.intensity = night ? 0.35 : sunset ? 1.2 : 1.7;
      const shaft = this.env.getObjectByName("shaft") as THREE.Mesh | undefined;
      if (shaft) (shaft.material as THREE.MeshBasicMaterial).opacity = night ? 0.0 : sunset ? 0.1 : 0.08;
    }
    applyFurnitureLighting(this.lamps, lighting);
    const night = period === "night" ? 1 : period === "sunset" ? 0.5 : 0;
    this.lampLight.intensity = night * 6;
    this.lampLight.position.set(this.theme === "saju" ? g2w(5) : 0, 2.2, this.theme === "saju" ? g2w(5) : 0);

    if (this.actor) {
      this.actor.update(dt, cameraYaw, this.bounds, period, [this.actor]);
      const top = this.actor.getTopWorldPosition();
      this.zzz.position.set(top.x + 0.35, top.y + ((this.time * 0.4) % 1) * 0.35, top.z);
      (this.zzz.material as THREE.SpriteMaterial).opacity = rm ? 1 : 1 - ((this.time * 0.4) % 1);
    }
    this.meal?.update(dt);

    // projector stars on the back and left walls
    if (this.stars) {
      const pos = this.stars.geometry.attributes.position.array as Float32Array;
      const col = this.stars.geometry.attributes.color.array as Float32Array;
      const strength = 0.35 + night * 0.65;
      const o = this.projectorPos;
      for (let i = 0; i < this.starData.length; i++) {
        const s = this.starData[i];
        const a = s.a + (rm ? 0 : this.time * 0.12);
        const dx = Math.cos(a);
        const dz = Math.sin(a);
        const dy = s.e;
        // intersect with back wall z=-3.98 or left wall x=-3.98
        let tHit = Infinity;
        if (dz < -0.05) tHit = Math.min(tHit, (-3.98 - o.z) / dz);
        if (dx < -0.05) tHit = Math.min(tHit, (-3.98 - o.x) / dx);
        const y = o.y + dy * tHit;
        const visible = Number.isFinite(tHit) && y > 1.1 && y < 3.2;
        pos[i * 3] = o.x + dx * tHit;
        pos[i * 3 + 1] = visible ? y : -10;
        pos[i * 3 + 2] = o.z + dz * tHit;
        const tw = rm ? 1 : 0.65 + 0.35 * Math.sin(this.time * 3 * s.sp + i);
        const k = visible ? strength * tw : 0;
        col[i * 3] = 0.85 * k;
        col[i * 3 + 1] = 0.9 * k;
        col[i * 3 + 2] = 1.0 * k;
      }
      this.stars.geometry.attributes.position.needsUpdate = true;
      this.stars.geometry.attributes.color.needsUpdate = true;
    }
    for (const s of this.steam) {
      s.age = (s.age + (rm ? 0 : dt)) % 2;
      const k = s.age / 2;
      s.sprite.position.set(this.steamOrigin.x + Math.sin(k * 6 + s.age) * 0.06, this.steamOrigin.y + k * 0.9, this.steamOrigin.z);
      s.sprite.scale.setScalar(0.12 + k * 0.25);
      (s.sprite.material as THREE.SpriteMaterial).opacity = (1 - k) * 0.6;
    }
    void this.routine;
  }

  dispose(): void {
    this.meal?.dispose();
    this.actor?.dispose();
    this.furnitureGroup.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
        const m = o.material as THREE.Material | THREE.Material[];
        (Array.isArray(m) ? m : [m]).forEach((mm) => mm.dispose());
      }
    });
    for (const d of this.disposables) d.dispose();
    this.sun.shadow.map?.dispose();
  }
}
