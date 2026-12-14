/**
 * Themed pet rooms rendered by the village engine.
 *
 * Layout: the user's 8×8 furniture grid (x,y = 0..7, world −4..4) plus a fixed back
 * alcove (world z −5.3..−4) holding the category built-ins, so decorating never collides
 * with them. saju: constellation wallpaper, star projector, telescope at a round window,
 * built-in bookshelves. meal: kitchen counter, stove with steam, fridge, jar shelves.
 * other: hearth + shelves. Furniture on the grid comes from setDecorPreview (server state
 * or the client draft); until then a cosy default set is shown.
 */
import * as THREE from "three";
import type { PetCategory, TimePeriod } from "../../lib/types";
import type { DecorDraftDto, DecorDragEvent, DecorRotation, RoutineSlot, VillagePetInput } from "../../lib/contracts";
import {
  ROOM_DOOR_TILE,
  footprintWorldCenter,
  getFurnitureFootprint,
  getOccupiedTiles,
  isWalkableFurniture,
  isWallSnapItem,
  normalizeDecorRotation,
  snapWallPlacement,
  validateRoomPlacement,
  type PlacementInvalidReason,
} from "../../lib/decor/footprint";
import type { LightingState } from "../clock";
import {
  applyFurnitureLighting,
  buildContextPropMesh,
  buildFurnitureMesh,
  furnitureLandingScaleAt,
  resolveContextProps,
  seatSpecForItem,
  type LampHandle,
  type SeatKind,
} from "../furniture3d";
import { MAX_PET_LAMPS, PetActor, type WanderBounds } from "../petBillboard";
import { MealSceneController, type WaterGaugeInfo } from "../mealScene";
import type { TextureRegistry } from "../textures";
import { getBuildTexture, paintIcon, pixelTexture, rng } from "./pixelArt";
import { MeshBatcher, worldBox, scaleUv, type Tint } from "./batch";
import { genomeFromInput, wearablesFromInput } from "./villagePets";
import { ActivityPlayer, DEFAULT_EMOTE, EmoteBubble, toEmoteId } from "./activities";
import { ensurePixelFontLoaded } from "./activityArt";
import type { Bursts } from "./effects";
import type { PixelPipeline } from "./pixelPipeline";
import { createWorldUniforms, patchRoomMaterial } from "./worldShader";
import {
  paintChecker,
  paintConstellationWall,
  paintCreamWall,
  paintDrawers,
  paintGreenhouseFloor,
  paintGreenhouseWall,
  paintKitchenWall,
  paintPlanksTinted,
  paintRainGlass,
  paintSkyWall,
  paintSnowGlass,
  paintTileWall,
} from "./roomArt";
import type { WeatherMix } from "./weatherState";

export type RoomTheme = "saju" | "meal" | "weather" | "cozy";
export type Rot = 0 | 90 | 180 | 270;

export const ROOM_SELECTION_RING_COLOR = "#ffe07a";
export const ROOM_SELECTION_BOX_COLOR = "#ffd24a";
export const ROOM_SELECTION_TILE_COLOR = "#ffd85a";

export const SAJU_ELEMENT_COLORS: Record<string, string> = {
  목: "#5ec47a",
  wood: "#5ec47a",
  화: "#f07654",
  fire: "#f07654",
  토: "#e8be5a",
  earth: "#e8be5a",
  금: "#dae6f7",
  metal: "#dae6f7",
  수: "#5ca4f0",
  water: "#5ca4f0",
};

export function resolveSajuElementColor(element: string | null | undefined): string {
  if (!element) return "#7b9be6";
  const key = element.trim().toLowerCase();
  return SAJU_ELEMENT_COLORS[key] ?? SAJU_ELEMENT_COLORS[element.trim()] ?? "#7b9be6";
}

const BACKDROP_BY_PERIOD: Record<TimePeriod, string> = {
  morning: "#dceaf5",
  day: "#cce3f2",
  sunset: "#644b66",
  night: "#11182c",
};

const _bgTmpA = new THREE.Color();
const _bgTmpB = new THREE.Color();
const _overcastDay = new THREE.Color("#9fb2c4");
const _overcastNight = new THREE.Color("#141a2b");
const STAR_UP_AXIS = new THREE.Vector3(0, 1, 0);

/**
 * Resolves the room scene background color so daytime rooms match the sky instead of
 * showing a dark void behind the diorama.
 */
export function roomBackdropColor(
  period: TimePeriod,
  opts: { skyHex?: string | null; cloud?: number; rain?: number } = {}
): string {
  _bgTmpA.set(BACKDROP_BY_PERIOD[period] ?? BACKDROP_BY_PERIOD.day);
  if (opts.skyHex) {
    _bgTmpB.set(opts.skyHex);
    const skyMix = period === "night" ? 0.3 : 0.55;
    _bgTmpA.lerp(_bgTmpB, skyMix);
  }
  const overcast = Math.max(opts.cloud ?? 0, opts.rain ?? 0);
  if (overcast > 0.05) {
    const oc = period === "night" ? _overcastNight : _overcastDay;
    _bgTmpA.lerp(oc, Math.min(0.65, overcast * 0.55));
  }
  return `#${_bgTmpA.getHexString()}`;
}

export interface DecorItemInput {
  bookColors?: string[];
  key: string;
  itemId: string;
  x: number;
  y: number;
  rotation: Rot;
}
export interface DecorDraft {
  themeId: string | null;
  items: DecorItemInput[];
}
export interface DecorGhost {
  itemId: string;
  x: number;
  y: number;
  rotation: Rot;
  valid: boolean;
}

export type DecorSoundKind =
  | "pickup"
  | "drop_valid"
  | "drop_invalid"
  | "rotate"
  | "hover_tile"
  | "cancel";

export interface RoomDecorCallbacks {
  onDragMove?: (ev: DecorDragEvent | null) => void;
  onDrop?: (ev: DecorDragEvent) => void;
  onPickUp?: (ev: { scope: "room"; key: string; itemId: string; dragging: boolean }) => void;
  onSound?: (kind: DecorSoundKind) => void;
}

export function roomThemeFor(category: PetCategory | string): RoomTheme {
  if (category === "saju") return "saju";
  if (category === "meal") return "meal";
  if (category === "weather") return "weather";
  return "cozy";
}

/** Grid (0..7) → world centre (−3.5..3.5). */
const g2w = (g: number) => g - 3.5;
const ALCOVE_Z = -4.65;
const BACK_Z = -5.3;

/** Starter themes that keep the category's hand-made shell. */
const NATIVE_THEME: Record<RoomTheme, string[]> = {
  saju: ["theme_observatory"],
  meal: ["theme_cozy_loft", "theme_kitchen"],
  weather: ["theme_observatory", "theme_rooftop", "theme_greenhouse"],
  cozy: [],
};

export const DEFAULT_FURNITURE: Record<RoomTheme, Omit<DecorItemInput, "key">[]> = {
  saju: [
    { itemId: "bed_cozy", x: 0, y: 1, rotation: 0 },
    { itemId: "desk_oak", x: 6, y: 0, rotation: 0 },
    { itemId: "lamp_desk", x: 7, y: 0, rotation: 0 },
    { itemId: "rug_woven", x: 3, y: 4, rotation: 0 },
    { itemId: "rug_woven", x: 4, y: 4, rotation: 0 },
    { itemId: "plant_monstera", x: 0, y: 6, rotation: 0 },
    { itemId: "crystal_orb", x: 7, y: 3, rotation: 0 },
    { itemId: "cushion_cat", x: 1, y: 4, rotation: 0 },
    { itemId: "lantern_paper", x: 7, y: 6, rotation: 0 },
  ],
  meal: [
    { itemId: "tea_table", x: 2, y: 2, rotation: 0 }, // (3..4,3..4) stays free for room:center
    { itemId: "water_station", x: 6, y: 1, rotation: 0 },
    { itemId: "plant_monstera", x: 7, y: 6, rotation: 0 },
    { itemId: "rug_woven", x: 2, y: 4, rotation: 0 },
    { itemId: "rug_woven", x: 3, y: 4, rotation: 0 },
    { itemId: "rug_woven", x: 4, y: 4, rotation: 0 },
    { itemId: "bed_cozy", x: 0, y: 6, rotation: 0 },
    { itemId: "lantern_paper", x: 0, y: 3, rotation: 0 },
  ],
  weather: [
    { itemId: "bed_cozy", x: 0, y: 1, rotation: 0 },
    { itemId: "desk_oak", x: 6, y: 0, rotation: 0 },
    { itemId: "lamp_desk", x: 7, y: 0, rotation: 0 },
    { itemId: "rug_woven", x: 2, y: 5, rotation: 0 },
    { itemId: "rug_woven", x: 5, y: 5, rotation: 0 },
    { itemId: "plant_monstera", x: 7, y: 6, rotation: 0 },
    { itemId: "books_stack", x: 0, y: 6, rotation: 0 },
    { itemId: "cushion_cat", x: 6, y: 3, rotation: 0 },
  ],
  cozy: [
    { itemId: "bed_cozy", x: 0, y: 1, rotation: 0 },
    { itemId: "desk_oak", x: 5, y: 0, rotation: 0 },
    { itemId: "chair_wood", x: 5, y: 1, rotation: 0 },
    { itemId: "lamp_desk", x: 6, y: 0, rotation: 0 },
    { itemId: "rug_woven", x: 3, y: 4, rotation: 0 },
    { itemId: "plant_monstera", x: 7, y: 6, rotation: 0 },
    { itemId: "books_stack", x: 1, y: 5, rotation: 0 },
  ],
};

/** Where the pet goes for routine slots: furniture to look for, else a fallback tile. */
const ROUTINE_TARGET: Partial<Record<RoutineSlot, { items: string[]; fallback: [number, number] }>> = {
  sleep: { items: ["bed_cozy", "cushion_cat"], fallback: [1, 2] },
  evening: { items: ["bookshelf_tall", "books_stack", "desk_oak"], fallback: [3, 1] },
  morning: { items: ["rug_woven"], fallback: [4, 3] },
  wake: { items: ["rug_woven"], fallback: [4, 3] },
  meal: { items: ["tea_table", "dining_table_wood"], fallback: [3, 5] },
};
const DECOR_WAIT_TILE: [number, number] = [7, 7];
const ROOM_PET_SCALE = 2 / 1.66;
const CORNER_WAIT_CANDIDATES: readonly [number, number][] = [
  [7, 7],
  [0, 7],
  [7, 0],
  [0, 0],
];

/** Picks an unblocked corner (or perimeter) tile for the pet to wait on while decorating. */
export function findDecorWaitTile(
  blocked: ReadonlySet<string>,
  avoid?: readonly [number, number] | null
): [number, number] {
  const isFree = (gx: number, gz: number) =>
    !blocked.has(`${gx},${gz}`) && (!avoid || avoid[0] !== gx || avoid[1] !== gz);

  for (const [cx, cz] of CORNER_WAIT_CANDIDATES) {
    if (isFree(cx, cz)) return [cx, cz];
  }

  const perim: [number, number][] = [];
  for (let gx = 0; gx < 8; gx++) {
    for (let gz = 0; gz < 8; gz++) {
      if ((gx === 0 || gx === 7 || gz === 0 || gz === 7) && isFree(gx, gz)) {
        perim.push([gx, gz]);
      }
    }
  }
  perim.sort((a, b) => Math.hypot(a[0] - 7, a[1] - 7) - Math.hypot(b[0] - 7, b[1] - 7));
  if (perim.length > 0) return perim[0];

  for (let gz = 7; gz >= 0; gz--) {
    for (let gx = 7; gx >= 0; gx--) {
      if (isFree(gx, gz)) return [gx, gz];
    }
  }
  return [7, 7];
}

/** room:* spot → furniture to stand next to (first found) and a fallback tile; centre stays free. */
const ROOM_SPOTS: Record<string, { items: string[]; fallback: [number, number]; alcove?: Partial<Record<RoomTheme, [number, number]>> }> = {
  "room:bed": { items: ["bed_cozy", "cushion_cat"], fallback: [1, 2] },
  "room:table": { items: ["tea_table", "dining_table_wood", "desk_oak"], fallback: [3, 5] },
  "room:stove": { items: [], fallback: [1, 0], alcove: { meal: [1, 0], cozy: [2, 0], saju: [2, 0] } },
  "room:desk": { items: ["desk_oak", "bookshelf_tall", "books_stack"], fallback: [5, 1] },
  "room:center": { items: [], fallback: [3, 3] },
};

export type RoomActivity = {
  kind: import("../../lib/contracts").PetActivityKind;
  spot: string;
  emote?: string | null;
  thought?: string | null;
};

export interface RoomWorldOptions {
  textures: TextureRegistry;
  reducedMotion: boolean;
}

interface PlacedItem {
  key: string;
  itemId: string;
  gx: number;
  gz: number;
  rotation: Rot;
  contextSig: string;
  baseX: number;
  baseY: number;
  baseZ: number;
  group: THREE.Group;
  lamps: LampHandle[];
  landingT: number | null;
  rotFromYaw: number;
  rotToYaw: number;
  rotT: number | null;
  returnAnim: {
    fromX: number;
    fromZ: number;
    fromYaw: number;
    toX: number;
    toZ: number;
    toYaw: number;
    t: number;
  } | null;
}

interface ActiveDecorDrag {
  active: boolean;
  sourceKey: string | null;
  pendingPickKey: string | null;
  itemId: string;
  originX: number;
  originY: number;
  originRot: DecorRotation;
  targetX: number;
  targetY: number;
  rotation: DecorRotation;
  valid: boolean;
  reason?: PlacementInvalidReason;
  overBoard: boolean;
  pointerDownX: number;
  pointerDownY: number;
  clientX: number;
  clientY: number;
  targetWX: number;
  targetWZ: number;
  targetYaw: number;
  visualWX: number;
  visualWZ: number;
  visualYaw: number;
}

const MAX_FOOTPRINT_CELLS = 4;
const DRAG_SLOP_PX = 6;

export class RoomWorld {
  readonly scene = new THREE.Scene();
  readonly theme: RoomTheme;
  readonly petId: number;
  actor: PetActor | null = null;
  private furnitureGroup = new THREE.Group();
  private shell = new THREE.Group();
  private env = new THREE.Group();
  private decorGroup = new THREE.Group();
  private blocked = new Set<string>();
  private bounds: WanderBounds;
  private lamps: LampHandle[] = [];
  private placed = new Map<string, PlacedItem>();
  private meal: MealSceneController | null = null;
  private sun: THREE.DirectionalLight;
  private hemi: THREE.HemisphereLight;
  private lampLight: THREE.PointLight;
  private fireLight: THREE.PointLight | null = null;
  private skyTex: THREE.CanvasTexture;
  private readonly worldUniforms = createWorldUniforms();
  private disposables: { dispose(): void }[] = [];
  private shellDisposables: { dispose(): void }[] = [];
  private stars: THREE.InstancedMesh | null = null;
  private starData: { a: number; e: number; sp: number }[] = [];
  private projectorPos = new THREE.Vector3();
  private sajuDomeMat: THREE.MeshBasicMaterial | null = null;
  private sajuElementColor = new THREE.Color("#7b9be6");
  private sajuElementActive = false;
  private steam: { sprite: THREE.Sprite; age: number }[] = [];
  private steamOrigin = new THREE.Vector3();
  private lastPeriod: TimePeriod | null = null;
  private sunSkyHex: string | null = null;
  private zzz: THREE.Sprite;
  private time = 0;
  private themeId: string | null = null;
  private shellKey = "";
  private furnitureSig = "";
  private decorMode = false;
  private grid: THREE.LineSegments;
  private tileHighlight: THREE.Mesh;
  private footprintCells: THREE.Mesh[] = [];
  private doorMarker: THREE.Group;
  private selectionRing: THREE.Mesh;
  private ghost: THREE.Group | null = null;
  private ghostSig = "";
  private ghostTile: [number, number] | null = null;
  private ghostSnapTimer = 0;
  private ghostShake = 0;
  private ghostTargetX = 0;
  private ghostTargetZ = 0;
  private ghostTargetYaw = 0;
  private dragState: ActiveDecorDrag | null = null;
  private decorCallbacks: RoomDecorCallbacks = {};
  private hasTicked = false;
  private decorWaitTile: [number, number] | null = null;
  private readonly _floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly _rayHit = new THREE.Vector3();
  private readonly _anchorBox = new THREE.Box3();
  private readonly _anchorWorld = new THREE.Vector3();
  private readonly _tempOccupied = new Set<string>();
  private seatState: {
    key: string;
    kind: SeatKind;
    seatY: number;
    timer: number;
    disembarkX: number;
    disembarkZ: number;
  } | null = null;
  private seatCooldown = 0;
  private lastSeatKey: string | null = null;
  private readonly _dustPos = new THREE.Vector3();
  private readonly _walkTarget = new THREE.Vector3();
  private readonly _faceTarget = new THREE.Vector3();
  private selection: THREE.LineSegments | null = null;
  private selectedKey: string | null = null;
  private routine: RoutineSlot;
  private winMat: THREE.MeshBasicMaterial | null = null;
  private glassOverlay: THREE.Mesh | null = null;
  private rainTex = pixelTexture(paintRainGlass(), true);
  private snowTex = pixelTexture(paintSnowGlass(), true);
  private glassFx = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, map: null as THREE.Texture | null });
  private wx: WeatherMix | null = null;
  private wxNight = 0;
  private baseSun = 1.6;
  private baseHemi = 1.5;
  private activity: RoomActivity | null = null;
  private activityKey = "";
  private player: ActivityPlayer | null = null;
  private bubble: EmoteBubble | null = null;
  private bursts: Bursts | null = null;
  private accent: THREE.Color;
  private genome: ReturnType<typeof genomeFromInput>;
  private wearables: ReturnType<typeof wearablesFromInput>;
  private bondLevel: number;
  private recentFoods: string[] = [];
  private savedWaterGauge: WaterGaugeInfo | null = null;
  private readonly _starMat4 = new THREE.Matrix4();
  private readonly _starPos = new THREE.Vector3();
  private readonly _starQuat = new THREE.Quaternion();
  private readonly _starScale = new THREE.Vector3(1, 1, 1);
  private readonly _starCol = new THREE.Color();
  private readonly _lampPos = new THREE.Vector3();
  private readonly _lampBestIdx = new Int32Array(MAX_PET_LAMPS);
  private readonly _lampBestDist = new Float32Array(MAX_PET_LAMPS);
  private readonly _fireColor = new THREE.Color("#ff9a4a");
  private readonly _alcoveLampColor = new THREE.Color("#ffc77a");
  private readonly _hitFeet = new THREE.Vector3();
  private readonly _hitHead = new THREE.Vector3();
  private readonly _pickA = new THREE.Vector3();
  private readonly _pickB = new THREE.Vector3();
  /** set by the engine each frame */
  stretch = 1;
  lift = 1;
  lean = 0;
  motion = true;
  lit = true;
  aligner: ((p: THREE.Vector3, out: THREE.Vector3) => THREE.Vector3) | null = null;
  facings8 = true;

  constructor(private readonly input: VillagePetInput, private readonly opts: RoomWorldOptions, accent: string) {
    this.petId = input.id;
    void ensurePixelFontLoaded();
    this.routine = input.routineSlot;
    this.accent = new THREE.Color(accent);
    this.theme = roomThemeFor(input.category);
    this.genome = genomeFromInput(input);
    this.wearables = wearablesFromInput(input);
    this.bondLevel = input.bondLevel ?? 1;
    this.worldUniforms.uCloud.value = 0;
    this.worldUniforms.uBands.value = 1;
    this.scene.add(this.shell, this.env, this.furnitureGroup, this.decorGroup);
    this.scene.background = new THREE.Color(roomBackdropColor(input.routineSlot === "sleep" ? "night" : "day"));

    this.hemi = new THREE.HemisphereLight("#fff4e4", "#3a3040", 1.5);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight("#fff1dc", 1.6);
    this.sun.position.set(3, 9, 6);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    const sc = this.sun.shadow.camera;
    sc.left = sc.bottom = -7;
    sc.right = sc.top = 7;
    sc.near = 1;
    sc.far = 30;
    this.sun.shadow.bias = -0.0008;
    this.sun.shadow.normalBias = 0.02;
    this.scene.add(this.sun, this.sun.target);
    this.lampLight = new THREE.PointLight("#ffc77a", 0, 9, 1.4);
    this.scene.add(this.lampLight);

    this.skyTex = opts.textures.getSkyWindowTexture();
    this.bounds = {
      mode: "room",
      minX: -3.35,
      maxX: 3.35,
      minZ: -3.35,
      maxZ: 3.35,
      blockedTiles: this.blocked,
      canStand: (wx, wz) => {
        if (Math.abs(wx) > 3.9 || Math.abs(wz) > 3.9) return false;
        const gx = Math.max(0, Math.min(7, Math.floor(wx + 4)));
        const gz = Math.max(0, Math.min(7, Math.floor(wz + 4)));
        return !this.blocked.has(`${gx},${gz}`);
      },
    };
    this.meal = new MealSceneController(this.scene, this.furnitureGroup, this.blocked);

    this.buildShell(null);
    this.buildBuiltIns();
    this.setFurniture(DEFAULT_FURNITURE[this.theme].map((f, i) => ({ ...f, key: `default-${i}` })));

    // decor helpers
    const gv: number[] = [];
    for (let i = -4; i <= 4; i++) gv.push(i, 0.02, -4, i, 0.02, 4, -4, 0.02, i, 4, 0.02, i);
    const gg = new THREE.BufferGeometry();
    gg.setAttribute("position", new THREE.Float32BufferAttribute(gv, 3));
    const gm = new THREE.LineBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.55, depthWrite: false });
    this.grid = new THREE.LineSegments(gg, gm);
    this.grid.visible = false;
    this.decorGroup.add(this.grid);
    const hg = new THREE.PlaneGeometry(0.96, 0.96).rotateX(-Math.PI / 2);
    const hm = new THREE.MeshBasicMaterial({ color: "#4f8a6b", transparent: true, opacity: 0.4, depthWrite: false });
    this.tileHighlight = new THREE.Mesh(hg, hm);
    this.tileHighlight.position.y = 0.025;
    this.tileHighlight.visible = false;
    this.tileHighlight.renderOrder = 3;
    this.decorGroup.add(this.tileHighlight);
    this.disposables.push(gg, gm, hg, hm);

    const fpGeo = new THREE.PlaneGeometry(0.92, 0.92).rotateX(-Math.PI / 2);
    this.disposables.push(fpGeo);
    for (let i = 0; i < MAX_FOOTPRINT_CELLS; i++) {
      const fm = new THREE.MeshBasicMaterial({ color: "#52c98a", transparent: true, opacity: 0.45, depthWrite: false });
      const cell = new THREE.Mesh(fpGeo, fm);
      cell.position.y = 0.026;
      cell.visible = false;
      cell.renderOrder = 3;
      this.decorGroup.add(cell);
      this.footprintCells.push(cell);
      this.disposables.push(fm);
    }

    this.doorMarker = new THREE.Group();
    const doorGeo = new THREE.PlaneGeometry(0.84, 0.84).rotateX(-Math.PI / 2);
    const doorMat = new THREE.MeshBasicMaterial({ color: "#f0dfbf", transparent: true, opacity: 0.36, depthWrite: false });
    const doorPad = new THREE.Mesh(doorGeo, doorMat);
    const lipGeo = new THREE.PlaneGeometry(0.7, 0.14).rotateX(-Math.PI / 2);
    const lipMat = new THREE.MeshBasicMaterial({ color: "#d99d55", transparent: true, opacity: 0.72, depthWrite: false });
    const doorLip = new THREE.Mesh(lipGeo, lipMat);
    doorLip.position.set(0, 0.002, 0.34);
    this.doorMarker.add(doorPad, doorLip);
    this.doorMarker.position.set(g2w(ROOM_DOOR_TILE.x), 0.021, g2w(ROOM_DOOR_TILE.y));
    this.doorMarker.visible = false;
    this.doorMarker.renderOrder = 2;
    this.decorGroup.add(this.doorMarker);
    this.disposables.push(doorGeo, doorMat, lipGeo, lipMat);

    const ringGeo = new THREE.RingGeometry(0.41, 0.49, 28).rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: ROOM_SELECTION_RING_COLOR,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.selectionRing = new THREE.Mesh(ringGeo, ringMat);
    this.selectionRing.position.y = 0.03;
    this.selectionRing.visible = false;
    this.selectionRing.renderOrder = 5;
    this.decorGroup.add(this.selectionRing);
    this.disposables.push(ringGeo, ringMat);

    this.actor = new PetActor(
      {
        id: input.id,
        name: input.name,
        genome: this.genome,
        wearables: this.wearables,
        bondLevel: this.bondLevel,
      },
      opts.textures,
      0,
      1,
      this.bounds
    );
    this.actor.hitMesh.userData.petId = input.id;
    // rooms render at 32 RT px per unit: a 2-unit sprite keeps 1 sprite px = 1 RT px
    this.actor.group.scale.setScalar(ROOM_PET_SCALE);
    this.scene.add(this.actor.group);
    const zt = pixelTexture(paintIcon("zzz"));
    this.zzz = new THREE.Sprite(new THREE.SpriteMaterial({ map: zt, transparent: true }));
    this.zzz.scale.set(0.625, 0.625, 1); // 20 icon px at 32 px/unit
    this.zzz.visible = false;
    this.scene.add(this.zzz);
    this.disposables.push(zt, this.zzz.material);
    this.setRoutine(input.routineSlot, false);
  }

  /* ───────── shell: floor, walls, alcove, window ───────── */

  private buildShell(themeId: string | null): void {
    const native = themeId === null || NATIVE_THEME[this.theme].includes(themeId);
    const key = native ? `native:${this.theme}:${themeId ?? "default"}` : `theme:${themeId}`;
    if (key === this.shellKey) return;
    this.shellKey = key;
    for (const d of this.shellDisposables) d.dispose();
    this.shellDisposables = [];
    this.shell.clear();
    const t = this.theme;
    const sd = this.shellDisposables;

    let wallTex: THREE.Texture;
    let floorTex: THREE.Texture;
    let lowerTex: THREE.Texture;
    let wallScale = 1;
    if (themeId === "theme_kitchen") {
      wallTex = pixelTexture(paintKitchenWall(), true);
      floorTex = pixelTexture(paintChecker("#efe2c8", "#dca487"), true);
      lowerTex = pixelTexture(paintTileWall(), true);
      wallScale = 1;
      sd.push(wallTex, floorTex, lowerTex);
    } else if (themeId === "theme_greenhouse") {
      wallTex = pixelTexture(paintGreenhouseWall(), true);
      floorTex = pixelTexture(paintGreenhouseFloor(), true);
      lowerTex = pixelTexture(paintPlanksTinted(["#c8d6e0", "#d8e4ec", "#e8f0f5", "#f6fafc"]), true);
      wallScale = 1;
      sd.push(wallTex, floorTex, lowerTex);
    } else if (native) {
      const wallCanvas = t === "saju" ? paintConstellationWall() : t === "weather" ? paintSkyWall() : paintCreamWall();
      wallScale = t === "saju" || t === "weather" ? 1 : 2; // rooms draw at 32 RT px per unit
      const floorCanvas =
        t === "saju"
          ? paintPlanksTinted(["#3e3560", "#4f4578", "#625892", "#7a70ad"])
          : t === "meal"
            ? paintChecker("#efe2c8", "#dca487")
            : t === "weather"
              ? paintPlanksTinted(["#9a8670", "#b3a084", "#cbb89a", "#e0d0b4"])
              : paintPlanksTinted(["#6e4a2e", "#8a5f3c", "#a87a4e", "#c4986a"]);
      wallTex = pixelTexture(wallCanvas, true);
      floorTex = pixelTexture(floorCanvas, true);
      lowerTex = pixelTexture(
        t === "meal"
          ? paintTileWall()
          : paintPlanksTinted(
              t === "saju" ? ["#2a2244", "#3a3058", "#4a3f6e", "#5d5288"] : t === "weather" ? ["#c8d6e0", "#d8e4ec", "#e8f0f5", "#f6fafc"] : ["#6e4a2e", "#8a5f3c", "#a87a4e", "#c4986a"]
            ),
        true
      );
      sd.push(wallTex, floorTex, lowerTex);
    } else {
      // catalog theme: reuse the registry's pixel patterns at 16 px / unit
      const rep = (src: THREE.Texture) => {
        const c = src.clone();
        c.wrapS = c.wrapT = THREE.RepeatWrapping;
        c.repeat.set(1, 1);
        c.needsUpdate = true;
        sd.push(c);
        return c;
      };
      floorTex = rep(this.opts.textures.getFloorTexture(themeId!));
      wallTex = rep(this.opts.textures.getWallTexture(themeId!));
      lowerTex = rep(this.opts.textures.getFloorTexture(themeId!));
      wallScale = 1;
    }
    const trimColor =
      themeId === "theme_kitchen"
        ? "#7fb39a"
        : themeId === "theme_greenhouse"
          ? "#5c8c7c"
          : t === "saju"
            ? "#b8934a"
            : t === "meal"
              ? "#7fb39a"
              : t === "weather"
                ? "#6f8fa8"
                : "#8d6a4a";
    const mats = {
      wall: patchRoomMaterial(new THREE.MeshLambertMaterial({ map: wallTex }), this.worldUniforms),
      floor: patchRoomMaterial(new THREE.MeshLambertMaterial({ map: floorTex }), this.worldUniforms),
      lower: patchRoomMaterial(new THREE.MeshLambertMaterial({ map: lowerTex, color: native ? "#ffffff" : "#c8c0b8" }), this.worldUniforms),
      trim: patchRoomMaterial(new THREE.MeshLambertMaterial({ color: trimColor }), this.worldUniforms),
      base: patchRoomMaterial(new THREE.MeshLambertMaterial({ color: t === "saju" ? "#141a30" : "#2b2320" }), this.worldUniforms),
    };
    Object.values(mats).forEach((m) => sd.push(m));
    const add = (geom: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, cast = true) => {
      const m = new THREE.Mesh(geom, mat);
      m.position.set(x, y, z);
      m.receiveShadow = true;
      m.castShadow = cast;
      this.shell.add(m);
      sd.push(geom);
      return m;
    };
    const depth = 4 - BACK_Z; // floor from BACK_Z to +4
    const midZ = (4 + BACK_Z) / 2;
    add(worldBox(8, 0.2, depth, 2), mats.floor, 0, -0.1, midZ, false);
    add(new THREE.BoxGeometry(8.6, 0.5, depth + 0.6), mats.base, 0, -0.45, midZ, false);
    // back wall
    add(worldBox(8.4, 2.3, 0.2, wallScale), mats.wall, 0, 2.15, BACK_Z - 0.1);
    add(worldBox(8.4, 1.0, 0.24, 2), mats.lower, 0, 0.5, BACK_Z - 0.08);
    add(worldBox(8.4, 0.08, 0.3), mats.trim, 0, 1.02, BACK_Z - 0.04);
    // left wall
    add(worldBox(0.2, 2.3, depth + 0.4, wallScale), mats.wall, -4.1, 2.15, midZ);
    add(worldBox(0.24, 1.0, depth + 0.4, 2), mats.lower, -4.08, 0.5, midZ);
    add(worldBox(0.3, 0.08, depth + 0.4), mats.trim, -4.04, 1.02, midZ);
    // right: low ledge so the camera can look in
    add(worldBox(0.2, 0.6, depth + 0.4, 2), mats.lower, 4.1, 0.3, midZ);
    add(worldBox(0.3, 0.08, depth + 0.5), mats.trim, 4.1, 0.62, midZ);
    // crown + alcove arch posts
    add(worldBox(8.5, 0.14, 0.3), mats.trim, 0, 3.32, BACK_Z - 0.05);
    add(worldBox(0.3, 0.14, depth + 0.5), mats.trim, -4.05, 3.32, midZ);
    // floor edge strip marking the alcove (not part of the grid)
    add(worldBox(8, 0.03, 0.06), mats.trim, 0, 0.015, -4.0, false);

    // window: round porthole for saju, square on the left wall for meal, back wall otherwise
    const winMat = new THREE.MeshBasicMaterial({ map: this.skyTex });
    sd.push(winMat);
    const win = new THREE.Group();
    if (t === "saju") {
      const glass = new THREE.Mesh(new THREE.CircleGeometry(0.85, 12), winMat);
      glass.position.z = 0.005;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.9, 0.09, 4, 12), mats.trim);
      ring.position.z = 0.05;
      const cross1 = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.05, 0.05), mats.trim);
      const cross2 = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.7, 0.05), mats.trim);
      cross1.position.z = cross2.position.z = 0.04;
      win.add(glass, ring, cross1, cross2);
      sd.push(glass.geometry, ring.geometry, cross1.geometry, cross2.geometry);
      win.position.set(1.4, 2.15, BACK_Z + 0.01);
    } else {
      const glass = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.2), winMat);
      glass.position.z = 0.005;
      win.add(glass);
      sd.push(glass.geometry);
      for (const [w, h, x, y] of [
        [1.8, 0.12, 0, 0.66],
        [1.8, 0.16, 0, -0.66],
        [0.12, 1.4, -0.85, 0],
        [0.12, 1.4, 0.85, 0],
        [0.06, 1.2, 0, 0],
        [1.6, 0.06, 0, 0],
      ]) {
        const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.1), mats.trim);
        m.position.set(x, y, 0.04);
        win.add(m);
        sd.push(m.geometry);
      }
      if (t === "meal") {
        win.position.set(-3.99, 2.05, -1.6);
        win.rotation.y = Math.PI / 2;
      } else {
        win.position.set(1.6, 2.15, BACK_Z + 0.01);
      }
    }
    this.shell.add(win);
    this.winMat = winMat;
    // weather on the glass: rain streaks / snow, scrolled in update()
    const ov = new THREE.Mesh(t === "saju" ? new THREE.CircleGeometry(0.85, 12) : new THREE.PlaneGeometry(1.6, 1.2), this.glassFx);
    ov.position.z = 0.012;
    ov.visible = false;
    win.add(ov);
    sd.push(ov.geometry);
    this.glassOverlay = ov;
    const shaftMat = new THREE.MeshBasicMaterial({ color: "#fff2c8", transparent: true, opacity: 0.08, depthWrite: false, blending: THREE.AdditiveBlending });
    const shaft = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 3.4), shaftMat);
    shaft.name = "shaft";
    if (t === "meal") {
      shaft.position.set(-2.6, 0.9, -1.6);
      shaft.rotation.set(-Math.PI / 2.6, Math.PI / 2, 0, "YXZ");
    } else {
      shaft.position.set(win.position.x, 0.9, BACK_Z + 1.5);
      shaft.rotation.x = -Math.PI / 2.6;
    }
    this.shell.add(shaft);
    sd.push(shaftMat, shaft.geometry);
    this.lastPeriod = null; // re-apply time look to the new shell
  }

  /* ───────── built-ins in the alcove ───────── */

  private buildBuiltIns(): void {
    const mats = new Map<string, THREE.Material>();
    const batch = new MeshBatcher((key) => {
      let m = mats.get(key);
      if (m) return m;
      if (key === "drawers") m = patchRoomMaterial(new THREE.MeshLambertMaterial({ map: pixelTexture(paintDrawers(), true), vertexColors: true }), this.worldUniforms);
      else if (key === "emissive") m = new THREE.MeshBasicMaterial({ vertexColors: true });
      else if (key === "stone") m = patchRoomMaterial(new THREE.MeshLambertMaterial({ map: getBuildTexture("stoneWall"), vertexColors: true }), this.worldUniforms);
      else m = patchRoomMaterial(new THREE.MeshLambertMaterial({ vertexColors: true }), this.worldUniforms);
      mats.set(key, m);
      return m;
    });
    const box = (key: string, w: number, h: number, d: number, x: number, y: number, z: number, tint?: Tint, rot?: [number, number, number]) =>
      batch.add(worldBox(w, h, d), key, { position: [x, y, z], tint, rotation: rot });
    const cyl = (key: string, rt: number, rb: number, h: number, seg: number, x: number, y: number, z: number, tint?: Tint, rot?: [number, number, number]) => {
      const g = new THREE.CylinderGeometry(rt, rb, h, seg);
      scaleUv(g, 1, 1);
      batch.add(g, key, { position: [x, y, z], tint, rotation: rot });
    };
    const Z = ALCOVE_Z;
    const shelf = (x: number) => {
      const b = buildFurnitureMesh("bookshelf_tall", 0, this.opts.textures, this.worldUniforms);
      b.group.position.set(x, 0, Z - 0.1);
      b.group.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.castShadow = o.receiveShadow = true;
        }
      });
      this.env.add(b.group);
    };

    if (this.theme === "saju") {
      shelf(-3.4);
      shelf(-2.5);
      // window bench + telescope aimed through the porthole
      box("flat", 2.2, 0.45, 0.8, 1.4, 0.225, Z, "#5d4a8a");
      box("flat", 2.2, 0.1, 0.8, 1.4, 0.5, Z, "#8292d8");
      for (let k = 0; k < 3; k++) {
        const a = (k / 3) * Math.PI * 2;
        box("flat", 0.05, 0.9, 0.05, 0.6 + Math.sin(a) * 0.16, 0.95, Z + Math.cos(a) * 0.16, "#6a4a32", [Math.cos(a) * 0.22, 0, -Math.sin(a) * 0.22]);
      }
      cyl("flat", 0.09, 0.13, 1.0, 8, 0.75, 1.55, Z - 0.05, "#d1a645", [-1.15, 0, -0.5]);
      cyl("flat", 0.14, 0.14, 0.06, 8, 0.97, 1.75, Z - 0.42, "#2a2230", [-1.15, 0, -0.5]);
      // star projector on a pedestal
      const px = -1.2;
      cyl("flat", 0.3, 0.34, 0.7, 8, px, 0.35, Z, "#3e3560");
      cyl("flat", 0.24, 0.26, 0.08, 8, px, 0.74, Z, "#d1a645");
      const domeGeo = new THREE.SphereGeometry(0.22, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2);
      const domeMat = new THREE.MeshBasicMaterial({ color: "#9fb0ff" });
      const domeMesh = new THREE.Mesh(domeGeo, domeMat);
      domeMesh.position.set(px, 0.78, Z);
      this.env.add(domeMesh);
      this.sajuDomeMat = domeMat;
      this.projectorPos.set(px, 1.0, Z);
      // brass globe + star mobile
      cyl("flat", 0.06, 0.08, 0.4, 6, 3.3, 0.2, Z, "#6a4a32");
      batch.add(new THREE.SphereGeometry(0.28, 8, 6), "flat", { position: [3.3, 0.7, Z], tint: "#4b5bb0" });
      for (let i = 0; i < 5; i++) {
        box("emissive", 0.08, 0.08, 0.02, 2.6 + (i - 2) * 0.18, 2.7 - (i % 2) * 0.2, Z + 0.3, "#ffe08a", [0, 0, Math.PI / 4]);
        box("flat", 0.01, 0.4, 0.01, 2.6 + (i - 2) * 0.18, 2.95 - (i % 2) * 0.1, Z + 0.3, "#c8c0d8");
      }
      this.buildStarField();
    } else if (this.theme === "weather") {
      // window seat under the big window, with cushions
      box("flat", 2.4, 0.45, 0.8, 1.6, 0.225, Z, "#8fb0c8");
      box("flat", 2.4, 0.1, 0.8, 1.6, 0.5, Z, "#dce9f3");
      box("flat", 0.5, 0.25, 0.18, 1.1, 0.67, Z - 0.22, "#f2c94c");
      box("flat", 0.5, 0.25, 0.18, 2.1, 0.67, Z - 0.22, "#e2674f");
      // brass barometer on the back wall
      cyl("flat", 0.32, 0.32, 0.06, 12, -1.6, 2.1, BACK_Z + 0.06, "#d1a645", [Math.PI / 2, 0, 0]);
      cyl("flat", 0.26, 0.26, 0.07, 12, -1.6, 2.1, BACK_Z + 0.07, "#fbf6ec", [Math.PI / 2, 0, 0]);
      box("flat", 0.03, 0.2, 0.02, -1.55, 2.14, BACK_Z + 0.12, "#2a2230", [0, 0, -0.6]);
      box("flat", 0.06, 0.06, 0.02, -1.6, 2.1, BACK_Z + 0.12, "#2a2230");
      // umbrella stand with three umbrellas
      cyl("flat", 0.2, 0.2, 0.55, 10, -3.2, 0.28, Z, "#4a6a88");
      for (const [dx, col] of [
        [-0.07, "#e2674f"],
        [0.06, "#f2c94c"],
        [0.0, "#4fa8a8"],
      ] as const) {
        box("flat", 0.03, 0.9, 0.03, -3.2 + dx, 0.75, Z + dx, "#5a3a24");
        batch.add(new THREE.ConeGeometry(0.11, 0.42, 6), "flat", { position: [-3.2 + dx, 0.95, Z + dx], tint: col });
      }
      // globe on a stand
      cyl("flat", 0.06, 0.08, 0.5, 6, -2.3, 0.25, Z, "#6a4a32");
      batch.add(new THREE.SphereGeometry(0.26, 8, 6), "flat", { position: [-2.3, 0.72, Z], tint: "#5d9bd0" });
      box("flat", 0.3, 0.06, 0.06, -2.3, 0.82, Z + 0.05, "#7fbf5a");
      shelf(3.4);
    } else if (this.theme === "meal") {
      for (let i = 0; i < 5; i++) {
        const x = -3.5 + i;
        box("drawers", 0.98, 0.86, 0.8, x, 0.43, Z);
        box("flat", 1.0, 0.07, 0.86, x, 0.9, Z, i === 1 ? "#4a4a52" : "#efe6d6");
      }
      // stove + pot with steam
      const sx = -2.5;
      box("flat", 0.7, 0.03, 0.55, sx, 0.95, Z, "#2a2a30");
      box("emissive", 0.2, 0.01, 0.2, sx - 0.18, 0.965, Z, "#ff7a3c");
      cyl("flat", 0.2, 0.18, 0.22, 10, sx + 0.12, 1.08, Z, "#d8553f");
      cyl("flat", 0.21, 0.21, 0.03, 10, sx + 0.12, 1.2, Z, "#b9473a");
      this.steamOrigin.set(sx + 0.12, 1.3, Z);
      // sink
      const kx = -1.5;
      box("flat", 0.6, 0.04, 0.48, kx, 0.94, Z, "#b9c6cf");
      box("flat", 0.5, 0.02, 0.38, kx, 0.955, Z, "#7fa9c4");
      box("flat", 0.05, 0.3, 0.05, kx, 1.08, Z - 0.28, "#c7ccd2");
      box("flat", 0.05, 0.05, 0.2, kx, 1.22, Z - 0.2, "#c7ccd2");
      // cutting board with veggies, rice cooker
      box("flat", 0.55, 0.04, 0.35, -0.5, 0.95, Z + 0.05, "#d8b07a");
      box("flat", 0.12, 0.08, 0.12, -0.62, 1.0, Z + 0.05, "#f08a3c");
      cyl("flat", 0.08, 0.08, 0.1, 8, -0.38, 1.0, Z + 0.05, "#7fbf5a");
      cyl("flat", 0.2, 0.2, 0.28, 10, 0.5, 1.07, Z, "#f6efe0");
      cyl("flat", 0.18, 0.2, 0.06, 10, 0.5, 1.24, Z, "#e2674f");
      // fridge
      box("flat", 1.0, 2.0, 0.85, 1.65, 1.0, Z, "#bfe6d6");
      box("flat", 1.02, 0.03, 0.87, 1.65, 1.32, Z, "#8fbfa8");
      box("flat", 0.05, 0.4, 0.05, 1.25, 1.65, Z + 0.45, "#c7ccd2");
      box("flat", 0.05, 0.5, 0.05, 1.25, 0.85, Z + 0.45, "#c7ccd2");
      box("flat", 0.16, 0.16, 0.02, 1.85, 1.7, Z + 0.43, "#ffd34d");
      // open shelf + crates
      box("flat", 1.6, 0.06, 0.6, 3.1, 0.6, Z, "#a87a4e");
      box("flat", 1.6, 0.06, 0.6, 3.1, 1.2, Z, "#a87a4e");
      box("flat", 0.06, 1.25, 0.6, 2.33, 0.62, Z, "#8a5f3c");
      box("flat", 0.06, 1.25, 0.6, 3.87, 0.62, Z, "#8a5f3c");
      box("flat", 0.5, 0.3, 0.45, 2.75, 0.8, Z, "#e8c89a");
      box("flat", 0.4, 0.06, 0.38, 2.75, 0.97, Z, "#e1483a");
      box("flat", 0.5, 0.3, 0.45, 3.4, 0.8, Z, "#e8c89a");
      box("flat", 0.4, 0.06, 0.38, 3.4, 0.97, Z, "#7fbf5a");
      // wall shelf with jars over the counter
      box("flat", 3.6, 0.07, 0.36, -1.7, 2.05, BACK_Z + 0.2, "#a87a4e");
      ["#f2c94c", "#e2674f", "#7fbf5a", "#f6efe0", "#c97c5d", "#9bb6ff"].forEach((c, i) => {
        const x = -3.3 + i * 0.6;
        cyl("flat", 0.11, 0.11, 0.26, 8, x, 2.22, BACK_Z + 0.2, "#eef6fa");
        cyl("flat", 0.09, 0.09, 0.16, 8, x, 2.19, BACK_Z + 0.2, c);
        cyl("flat", 0.115, 0.115, 0.05, 8, x, 2.37, BACK_Z + 0.2, "#a87a4e");
      });
      box("flat", 2.0, 0.04, 0.04, -2.2, 2.85, BACK_Z + 0.12, "#5a5a60");
      for (let i = 0; i < 3; i++) {
        box("flat", 0.02, 0.25, 0.02, -2.9 + i * 0.6, 2.7, BACK_Z + 0.14, "#5a5a60");
        cyl("flat", 0.17, 0.15, 0.04, 10, -2.9 + i * 0.6, 2.52, BACK_Z + 0.16, i === 1 ? "#d1a645" : "#3a3a44", [Math.PI / 2, 0, 0]);
      }
    } else {
      // hearth with fire + shelves
      box("stone", 1.8, 1.4, 0.7, -1.6, 0.7, Z, "#e8e0d6");
      box("flat", 1.0, 0.7, 0.2, -1.6, 0.45, Z + 0.28, "#2a2020");
      box("emissive", 0.6, 0.18, 0.1, -1.6, 0.2, Z + 0.3, "#ff9a3c");
      box("flat", 2.0, 0.1, 0.8, -1.6, 1.45, Z, "#8a5f3c");
      this.fireLight = new THREE.PointLight("#ff9a4a", 2, 6, 1.6);
      this.fireLight.position.set(-1.6, 0.6, Z + 0.8);
      this.scene.add(this.fireLight);
      shelf(1.0);
      shelf(2.0);
      for (let i = 0; i < 10; i++) box("emissive", 0.07, 0.07, 0.07, -3.6 + i * 0.8, 2.9 - Math.sin((i / 9) * Math.PI) * 0.25, BACK_Z + 0.08, i % 2 ? "#ffd98a" : "#ffb3c1");
    }
    batch.build(this.env);
    mats.forEach((m) => this.disposables.push(m));
    this.env.traverse((o) => {
      if (o instanceof THREE.Mesh && o.name.startsWith("batch:")) this.disposables.push(o.geometry);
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
    this.starData = [];
    for (let i = 0; i < n; i++) this.starData.push({ a: r() * Math.PI * 2, e: 0.15 + r() * 0.9, sp: 0.8 + r() * 0.4 });
    // Crisp 1-2 RT px star quads (~0.045 world units at 32 px/unit) replacing oversized PointsMaterial
    const g = new THREE.PlaneGeometry(0.045, 0.045);
    const m = new THREE.MeshBasicMaterial({
      color: "#ffffff",
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    const inst = new THREE.InstancedMesh(g, m, n);
    inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const c = new THREE.Color("#d9e5ff");
    for (let i = 0; i < n; i++) inst.setColorAt(i, c);
    inst.frustumCulled = false;
    inst.visible = false;
    this.stars = inst;
    this.scene.add(inst);
    this.disposables.push(g, m);
  }

  /* ───────── furniture on the grid ───────── */

  private disposeGroup(g: THREE.Object3D): void {
    g.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
        const m = o.material as THREE.Material | THREE.Material[];
        (Array.isArray(m) ? m : [m]).forEach((mm) => mm.dispose());
      }
    });
  }

  private computeVisualPlacement(
    itemId: string,
    gx: number,
    gz: number,
    rotation: number
  ): { wx: number; wz: number; visualRot: Rot; yaw: number } {
    const normRot = normalizeDecorRotation(rotation);
    const fp = getFurnitureFootprint(itemId, normRot);
    const center = footprintWorldCenter(gx, gz, fp.w, fp.h);
    let wx = center.wx;
    let wz = center.wz;
    let visualRot: Rot = normRot;

    if (isWallSnapItem(itemId)) {
      const onLeft = gx === 0 && (gz > 0 || normRot === 90 || normRot === 270);
      if (onLeft) {
        visualRot = 90;
        wx -= 0.34;
      } else {
        visualRot = 0;
        if (gz === 0) wz -= 0.34;
      }
    }
    return { wx, wz, visualRot, yaw: (visualRot * Math.PI) / 180 };
  }

  private rebuildBlockedFromPlaced(): void {
    this.blocked.clear();
    for (const p of this.placed.values()) {
      if (isWalkableFurniture(p.itemId)) continue;
      for (const t of getOccupiedTiles(p.itemId, p.gx, p.gz, p.rotation)) {
        this.blocked.add(`${t.x},${t.y}`);
      }
    }
  }

  setFurniture(items: DecorItemInput[]): void {
    const sig = items.map((i) => `${i.key}:${i.itemId}:${i.x},${i.y}:${i.rotation}:${i.bookColors?.join(",") ?? "-"}`).join("|");
    if (sig === this.furnitureSig) return;
    this.furnitureSig = sig;

    const prevMap = new Map<string, PlacedItem>();
    for (const [k, p] of this.placed) prevMap.set(k, p);
    const canAnimatePlace = (this.hasTicked || this.decorMode) && prevMap.size > 0;

    const normalized = items.map((it) => {
      const gx = Math.max(0, Math.min(7, Math.round(it.x)));
      const gz = Math.max(0, Math.min(7, Math.round(it.y)));
      const normRot = normalizeDecorRotation(it.rotation);
      const vis = this.computeVisualPlacement(it.itemId, gx, gz, normRot);
      return {
        ...it,
        gx,
        gz,
        rotation: vis.visualRot,
        wx: vis.wx,
        wz: vis.wz,
        yaw: vis.yaw,
      };
    });
    const contextProps = resolveContextProps(normalized);
    const propsByTarget = new Map<string, typeof contextProps>();
    for (const cp of contextProps) {
      let arr = propsByTarget.get(cp.targetKey);
      if (!arr) {
        arr = [];
        propsByTarget.set(cp.targetKey, arr);
      }
      arr.push(cp);
    }

    const nextKeys = new Set<string>(normalized.map((it) => it.key));
    for (const [key, prev] of prevMap) {
      if (!nextKeys.has(key)) {
        this.furnitureGroup.remove(prev.group);
        this.disposeGroup(prev.group);
      }
    }

    this.placed.clear();
    this.lamps = [];

    for (const it of normalized) {
      const { gx, gz, wx, wz, yaw, rotation } = it;
      const attachedProps = propsByTarget.get(it.key);
      const propSig = attachedProps?.map((cp) => `${cp.kind}:${cp.surfaceY}`).sort().join(",") ?? "";
      const contextSig = it.bookColors ? `${propSig}|books:${it.bookColors.join(",")}` : propSig;
      const prev = prevMap.get(it.key);
      const canReuseGroup =
        prev !== undefined && prev.itemId === it.itemId && prev.contextSig === contextSig;

      let group: THREE.Group;
      let itemLamps: LampHandle[];

      if (canReuseGroup) {
        group = prev.group;
        itemLamps = prev.lamps;
      } else {
        if (prev) {
          this.furnitureGroup.remove(prev.group);
          this.disposeGroup(prev.group);
        }
        const built = buildFurnitureMesh(it.itemId, rotation, this.opts.textures, this.worldUniforms, it.bookColors);
        if (attachedProps) {
          for (const cp of attachedProps) {
            built.group.add(buildContextPropMesh(cp.kind, cp.surfaceY, this.opts.textures, this.worldUniforms));
          }
        }
        group = built.group;
        itemLamps = built.lamps;
        group.userData.furnitureItemId = it.itemId;
        group.userData.furniturePlacementId = null;
        group.userData.decorKey = it.key;
        group.traverse((o) => {
          if (o instanceof THREE.Mesh) {
            o.castShadow = true;
            o.receiveShadow = true;
            o.userData.decorKey = it.key;
          }
        });
        this.furnitureGroup.add(group);
      }

      const prevPosChanged =
        !prev || prev.gx !== gx || prev.gz !== gz || prev.itemId !== it.itemId;
      const isPlacedNow = canAnimatePlace && prevPosChanged;
      const rotChanged = prev !== undefined && prev.rotation !== rotation && canReuseGroup;

      group.visible =
        this.dragState?.active && this.dragState.sourceKey === it.key ? false : true;
      group.position.set(wx, 0, wz);

      let rotFromYaw = yaw;
      let rotToYaw = yaw;
      let rotT: number | null = null;
      if (rotChanged && !this.opts.reducedMotion) {
        const curYaw = prev.group.rotation.y;
        const delta = Math.atan2(Math.sin(yaw - curYaw), Math.cos(yaw - curYaw));
        if (Math.abs(delta) > 1e-3) {
          rotFromYaw = curYaw;
          rotToYaw = curYaw + delta;
          rotT = 0;
          group.rotation.y = rotFromYaw;
        } else {
          group.rotation.y = yaw;
        }
      } else {
        group.rotation.y = yaw;
      }

      let landingT: number | null = canReuseGroup ? prev.landingT : null;
      if (isPlacedNow && !this.opts.reducedMotion) {
        landingT = 0;
      } else if (this.opts.reducedMotion) {
        landingT = null;
      }
      if (landingT !== null) {
        const ls = furnitureLandingScaleAt(landingT);
        group.scale.set(ls.sx, ls.sy, ls.sz);
        group.position.y = ls.yOffset;
      } else {
        group.scale.set(1, 1, 1);
      }

      if (isPlacedNow) {
        this._dustPos.set(wx, 0.08, wz);
        this.bursts?.spawn(this._dustPos, "dust", this.opts.reducedMotion);
        if (this.decorMode) this.decorCallbacks.onSound?.("drop_valid");
      }

      this.lamps.push(...itemLamps);
      this.placed.set(it.key, {
        key: it.key,
        itemId: it.itemId,
        gx,
        gz,
        rotation,
        contextSig,
        baseX: wx,
        baseY: 0,
        baseZ: wz,
        group,
        lamps: itemLamps,
        landingT,
        rotFromYaw,
        rotToYaw,
        rotT,
        returnAnim: canReuseGroup && !isPlacedNow && !rotChanged ? prev.returnAnim : null,
      });
    }
    this.rebuildBlockedFromPlaced();
    this.meal?.onFurnitureRebuilt();
    if (this.savedWaterGauge) this.meal?.setWaterGauge(this.savedWaterGauge);
    if (this.recentFoods.length > 0) this.meal?.showStaticFoods(this.recentFoods);
    if (this.sajuElementActive) this.applySajuCrystalTint();
    this.refreshSelection();

    if (this.seatState) {
      const seatedItem = this.placed.get(this.seatState.key);
      const prevSeated = prevMap.get(this.seatState.key);
      if (
        !seatedItem ||
        !prevSeated ||
        seatedItem.gx !== prevSeated.gx ||
        seatedItem.gz !== prevSeated.gz ||
        seatedItem.itemId !== prevSeated.itemId
      ) {
        this.disembarkSeat(false);
      }
    }
    if (this.decorMode && this.actor) {
      const curWait = this.decorWaitTile;
      const doorBlocked =
        curWait && curWait[0] === ROOM_DOOR_TILE.x && curWait[1] === ROOM_DOOR_TILE.y;
      if (!curWait || doorBlocked || this.blocked.has(`${curWait[0]},${curWait[1]}`)) {
        this.sendPetToDecorCorner(false);
      }
    }
    // if the pet now stands inside furniture, its own escape logic walks it out
  }

  /** App-level accessibility toggle for prefers-reduced-motion. */
  setReducedMotion(on: boolean): void {
    this.opts.reducedMotion = on;
    this.actor?.setReducedMotion(on);
    if (on) {
      this.ghostShake = 0;
      this.ghostSnapTimer = 0;
      if (this.ghost) {
        this.ghost.scale.set(1, 1, 1);
        this.ghost.position.set(this.ghostTargetX, 0.02, this.ghostTargetZ);
        this.ghost.rotation.y = this.ghostTargetYaw;
      }
      if (this.dragState) {
        this.dragState.visualWX = this.dragState.targetWX;
        this.dragState.visualWZ = this.dragState.targetWZ;
        this.dragState.visualYaw = this.dragState.targetYaw;
      }
      for (const p of this.placed.values()) {
        if (p.landingT !== null) {
          p.landingT = null;
          p.group.scale.set(1, 1, 1);
          p.group.position.set(p.baseX, p.baseY, p.baseZ);
        }
        if (p.rotT !== null) {
          p.rotT = null;
          p.group.rotation.y = p.rotToYaw;
        }
        if (p.returnAnim) {
          p.group.position.set(p.returnAnim.toX, p.baseY, p.returnAnim.toZ);
          p.group.rotation.y = p.returnAnim.toYaw;
          p.returnAnim = null;
        }
      }
    }
  }

  /** Plays curious head tilt + happy reaction when tapping the pet inside its room. */
  tapPet(): boolean {
    if (!this.actor) return false;
    this.actor.triggerTap();
    this.actor.triggerHappy(1.2);
    return true;
  }

  private sendPetToDecorCorner(animate = true): void {
    const a = this.actor;
    if (!a) return;
    const blockedWithDoor = new Set(this.blocked);
    blockedWithDoor.add(`${ROOM_DOOR_TILE.x},${ROOM_DOOR_TILE.y}`);
    const wait = findDecorWaitTile(blockedWithDoor, this.ghostTile);
    this.decorWaitTile = wait;
    this._walkTarget.set(g2w(wait[0]), 0, g2w(wait[1]));
    if (animate) {
      a.runScript({
        kind: "walk",
        waypoints: [this._walkTarget.clone()],
        faceTo: new THREE.Vector3(0, 0, 0),
        actSec: 0,
        speed: 2.6,
      });
    } else {
      a.cancelScript();
      a.group.position.copy(this._walkTarget);
    }
  }

  /** Render a client draft (or server state). themeId null keeps the category look. */
  setDraft(draft: DecorDraft): void {
    this.themeId = draft.themeId;
    this.buildShell(draft.themeId);
    this.setFurniture(draft.items);
  }

  /** v4.1 Studio draft setter (supports DecorDraftDto). */
  setDecorDraft(draft: DecorDraftDto): void {
    this.themeId = draft.themeId ?? null;
    this.buildShell(this.themeId);
    this.setFurniture(draft.items);
  }

  /* ───────── decorating ───────── */

  setDecorMode(on: boolean): void {
    this.decorMode = on;
    this.grid.visible = on;
    this.doorMarker.visible = on;
    if (!on) {
      this.cancelDecorDrag();
      this.decorWaitTile = null;
      this.setGhost(null);
      this.setDecorSelection(null);
      this.tileHighlight.visible = false;
      this.clearFootprintCells();
      this.actor?.setPose(null);
    } else {
      this.disembarkSeat(false);
    }
    const a = this.actor;
    if (!a) return;
    a.wander = !on;
    if (on) {
      this.sendPetToDecorCorner(true);
    } else {
      this.setRoutine(this.routine, true);
    }
  }

  setDecorCallbacks(callbacks: RoomDecorCallbacks | null): void {
    this.decorCallbacks = callbacks ?? {};
  }

  /** VillageApi may hand over a bare THREE.Ray; room picking needs a Raycaster. */
  private readonly decorRaycaster = new THREE.Raycaster();
  private asRaycaster(r: THREE.Raycaster | THREE.Ray | null): THREE.Raycaster | null {
    if (!r) return null;
    if (r instanceof THREE.Raycaster) return r;
    this.decorRaycaster.ray.copy(r);
    return this.decorRaycaster;
  }

  setDecorSelection(key: string | null): void {
    this.select(key);
  }

  isDecorDragging(): boolean {
    return Boolean(this.dragState?.active);
  }

  get inDecorMode(): boolean {
    return this.decorMode;
  }

  private clearFootprintCells(): void {
    for (const cell of this.footprintCells) cell.visible = false;
  }

  private updateFootprintCells(
    tiles: readonly { x: number; y: number }[],
    valid: boolean,
    occupiedSet?: ReadonlySet<string>
  ): void {
    this.tileHighlight.visible = false;
    for (let i = 0; i < MAX_FOOTPRINT_CELLS; i++) {
      const cell = this.footprintCells[i];
      if (!cell) continue;
      if (i < tiles.length) {
        const t = tiles[i];
        cell.visible = true;
        cell.position.set(g2w(t.x), 0.026, g2w(t.y));
        const mat = cell.material as THREE.MeshBasicMaterial;
        const outOfBounds = t.x < 0 || t.y < 0 || t.x >= 8 || t.y >= 8;
        const isDoor = t.x === ROOM_DOOR_TILE.x && t.y === ROOM_DOOR_TILE.y;
        const isWait =
          this.decorWaitTile !== null &&
          t.x === this.decorWaitTile[0] &&
          t.y === this.decorWaitTile[1];
        const isHit = outOfBounds || isDoor || isWait || Boolean(occupiedSet?.has(`${t.x},${t.y}`));
        if (valid) {
          mat.color.set("#52c98a");
          mat.opacity = 0.44;
        } else if (isHit) {
          mat.color.set("#ff4e42");
          mat.opacity = 0.62;
        } else {
          mat.color.set("#e2674f");
          mat.opacity = 0.36;
        }
      } else {
        cell.visible = false;
      }
    }
  }

  private ensureDragGhostMesh(itemId: string, valid: boolean): void {
    const sig = `drag:${itemId}:${valid}`;
    if (sig === this.ghostSig && this.ghost) return;
    if (this.ghost) {
      this.decorGroup.remove(this.ghost);
      this.disposeGroup(this.ghost);
    }
    const built = buildFurnitureMesh(itemId, 0, this.opts.textures);
    const validCol = new THREE.Color("#6de0a8");
    built.group.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        const src = o.material as THREE.MeshStandardMaterial;
        const m = src.clone();
        m.transparent = true;
        m.depthWrite = false;
        if (valid) {
          m.opacity = 0.74;
          m.color.lerp(validCol, 0.35);
          m.emissive.set("#2b7a58");
          m.emissiveIntensity = 0.35;
        } else {
          m.opacity = 0.68;
          m.color.set("#e2674f");
          m.map = null;
          m.emissive.set("#8a2018");
          m.emissiveIntensity = 0.55;
        }
        o.material = m;
        o.castShadow = false;
        o.raycast = () => {};
      }
    });
    for (const l of built.lamps) l.light.intensity = 0;
    this.ghost = built.group;
    this.ghost.renderOrder = 6;
    this.decorGroup.add(this.ghost);
    this.ghostSig = sig;
  }

  private collectPlacedInputs(): { key: string; itemId: string; x: number; y: number; rotation: number }[] {
    const list: { key: string; itemId: string; x: number; y: number; rotation: number }[] = [];
    for (const p of this.placed.values()) {
      list.push({ key: p.key, itemId: p.itemId, x: p.gx, y: p.gz, rotation: p.rotation });
    }
    return list;
  }

  private validateDragCandidate(
    itemId: string,
    x: number,
    y: number,
    rotation: number,
    ignoreKey: string | null
  ) {
    const existing = this.collectPlacedInputs();
    this._tempOccupied.clear();
    for (const it of existing) {
      if (ignoreKey && it.key === ignoreKey) continue;
      for (const t of getOccupiedTiles(it.itemId, it.x, it.y, it.rotation)) {
        this._tempOccupied.add(`${t.x},${t.y}`);
      }
    }
    return validateRoomPlacement(
      { itemId, x, y, rotation },
      { existingItems: existing, ignoreKey, petWaitTile: this.decorWaitTile }
    );
  }

  private rayToAnchor(
    ray: THREE.Raycaster,
    itemId: string,
    rotation: number
  ): { x: number; y: number } | null {
    const hit = ray.ray.intersectPlane(this._floorPlane, this._rayHit);
    if (!hit) return null;
    if (Math.abs(hit.x) > 5.2 || hit.z > 5.2 || hit.z < -6.2) return null;
    const fp = getFurnitureFootprint(itemId, rotation);
    const gx = Math.max(-1, Math.min(8, Math.floor(hit.x + 4 - (fp.w - 1) * 0.5)));
    const gz = Math.max(-1, Math.min(8, Math.floor(hit.z + 4 - (fp.h - 1) * 0.5)));
    return { x: gx, y: gz };
  }

  private findFreeStartTile(itemId: string, rotation: DecorRotation): { x: number; y: number; rotation: DecorRotation } {
    const existing = this.collectPlacedInputs();
    const candidates: [number, number][] = [];
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 8; x++) candidates.push([x, y]);
    }
    candidates.sort((a, b) => Math.hypot(a[0] - 3, a[1] - 3) - Math.hypot(b[0] - 3, b[1] - 3));
    for (const [cx, cy] of candidates) {
      const snapped = isWallSnapItem(itemId)
        ? snapWallPlacement(itemId, cx, cy, rotation)
        : { x: cx, y: cy, rotation };
      const res = validateRoomPlacement(
        { itemId, x: snapped.x, y: snapped.y, rotation: snapped.rotation },
        { existingItems: existing, petWaitTile: this.decorWaitTile }
      );
      if (res.valid) return snapped;
    }
    return isWallSnapItem(itemId) ? snapWallPlacement(itemId, 3, 0, rotation) : { x: 3, y: 3, rotation };
  }

  private syncDragGhostVisual(d: ActiveDecorDrag, forceSnapPos: boolean): DecorDragEvent | null {
    if (!d.overBoard) {
      if (this.ghost) this.ghost.visible = false;
      this.clearFootprintCells();
      return null;
    }
    const res = this.validateDragCandidate(d.itemId, d.targetX, d.targetY, d.rotation, d.sourceKey);
    d.valid = res.valid;
    d.reason = res.reason;

    const vis = this.computeVisualPlacement(d.itemId, d.targetX, d.targetY, d.rotation);
    d.targetWX = vis.wx;
    d.targetWZ = vis.wz;
    d.targetYaw = vis.yaw;
    if (forceSnapPos || this.opts.reducedMotion) {
      d.visualWX = vis.wx;
      d.visualWZ = vis.wz;
      d.visualYaw = vis.yaw;
    }

    this.ensureDragGhostMesh(d.itemId, res.valid);
    if (this.ghost) {
      this.ghost.visible = true;
      this.ghost.position.set(d.visualWX, 0.02, d.visualWZ);
      this.ghost.rotation.y = d.visualYaw;
      this.ghost.userData.baseX = d.visualWX;
      this.ghostTargetX = d.targetWX;
      this.ghostTargetZ = d.targetWZ;
      this.ghostTargetYaw = d.targetYaw;
    }
    this.ghostTile = [d.targetX, d.targetY];
    this.updateFootprintCells(res.tiles, res.valid, this._tempOccupied);

    return {
      scope: "room",
      itemId: d.itemId,
      sourceKey: d.sourceKey,
      x: d.targetX,
      y: d.targetY,
      rotation: d.rotation,
      valid: res.valid,
      clientX: d.clientX,
      clientY: d.clientY,
    };
  }

  beginDecorDrag(
    itemId: string,
    rayIn: THREE.Raycaster | THREE.Ray | null,
    pointer: { clientX: number; clientY: number },
    rotation: DecorRotation = 0
  ): void {
    const ray = this.asRaycaster(rayIn);
    this.cancelDecorDrag();
    this.setDecorSelection(null);
    const rot = normalizeDecorRotation(rotation);
    const hit = ray ? this.rayToAnchor(ray, itemId, rot) : null;
    let initX: number;
    let initY: number;
    let initRot: DecorRotation;
    let overBoard = false;

    if (hit) {
      overBoard = true;
      if (isWallSnapItem(itemId)) {
        const s = snapWallPlacement(itemId, hit.x, hit.y, rot);
        initX = s.x;
        initY = s.y;
        initRot = s.rotation;
      } else {
        initX = hit.x;
        initY = hit.y;
        initRot = rot;
      }
    } else {
      const free = this.findFreeStartTile(itemId, rot);
      initX = free.x;
      initY = free.y;
      initRot = free.rotation;
    }

    const vis = this.computeVisualPlacement(itemId, initX, initY, initRot);
    const drag: ActiveDecorDrag = {
      active: true,
      sourceKey: null,
      pendingPickKey: null,
      itemId,
      originX: initX,
      originY: initY,
      originRot: initRot,
      targetX: initX,
      targetY: initY,
      rotation: initRot,
      valid: false,
      overBoard,
      pointerDownX: pointer.clientX,
      pointerDownY: pointer.clientY,
      clientX: pointer.clientX,
      clientY: pointer.clientY,
      targetWX: vis.wx,
      targetWZ: vis.wz,
      targetYaw: vis.yaw,
      visualWX: vis.wx,
      visualWZ: vis.wz,
      visualYaw: vis.yaw,
    };
    this.dragState = drag;
    const ev = this.syncDragGhostVisual(drag, true);
    if (!this.opts.reducedMotion && overBoard) {
      this.ghostSnapTimer = 0.14;
      if (!drag.valid) this.ghostShake = 0.24;
    }
    this.decorCallbacks.onSound?.("pickup");
    this.decorCallbacks.onDragMove?.(ev);
  }

  private pickPlacedKey(ray: THREE.Raycaster): string | null {
    this.furnitureGroup.updateMatrixWorld(true);
    const hits = ray.intersectObject(this.furnitureGroup, true);
    for (const h of hits) {
      const key = h.object.userData.decorKey as string | undefined;
      if (key && this.placed.has(key)) return key;
    }
    return null;
  }

  handleDecorPointerDown(
    rayIn: THREE.Raycaster | THREE.Ray,
    pointer: { clientX: number; clientY: number }
  ): string | null {
    const ray = this.asRaycaster(rayIn) as THREE.Raycaster;
    if (!this.decorMode) return null;
    if (this.dragState?.active) return this.dragState.sourceKey;
    const key = this.pickPlacedKey(ray);
    if (!key) {
      this.dragState = {
        active: false,
        sourceKey: null,
        pendingPickKey: null,
        itemId: "",
        originX: 0,
        originY: 0,
        originRot: 0,
        targetX: 0,
        targetY: 0,
        rotation: 0,
        valid: false,
        overBoard: false,
        pointerDownX: pointer.clientX,
        pointerDownY: pointer.clientY,
        clientX: pointer.clientX,
        clientY: pointer.clientY,
        targetWX: 0,
        targetWZ: 0,
        targetYaw: 0,
        visualWX: 0,
        visualWZ: 0,
        visualYaw: 0,
      };
      return null;
    }
    const p = this.placed.get(key)!;
    const vis = this.computeVisualPlacement(p.itemId, p.gx, p.gz, p.rotation);
    this.dragState = {
      active: false,
      sourceKey: key,
      pendingPickKey: key,
      itemId: p.itemId,
      originX: p.gx,
      originY: p.gz,
      originRot: p.rotation,
      targetX: p.gx,
      targetY: p.gz,
      rotation: p.rotation,
      valid: true,
      overBoard: true,
      pointerDownX: pointer.clientX,
      pointerDownY: pointer.clientY,
      clientX: pointer.clientX,
      clientY: pointer.clientY,
      targetWX: vis.wx,
      targetWZ: vis.wz,
      targetYaw: vis.yaw,
      visualWX: vis.wx,
      visualWZ: vis.wz,
      visualYaw: vis.yaw,
    };
    return key;
  }

  handleDecorPointerMove(
    rayIn: THREE.Raycaster | THREE.Ray,
    pointer: { clientX: number; clientY: number }
  ): DecorDragEvent | null {
    const ray = this.asRaycaster(rayIn) as THREE.Raycaster;
    const d = this.dragState;
    if (!this.decorMode || !d) return null;
    d.clientX = pointer.clientX;
    d.clientY = pointer.clientY;

    let justActivated = false;
    if (!d.active) {
      if (!d.pendingPickKey) return null;
      const dist = Math.hypot(pointer.clientX - d.pointerDownX, pointer.clientY - d.pointerDownY);
      if (dist < DRAG_SLOP_PX) return null;
      d.active = true;
      justActivated = true;
      const orig = this.placed.get(d.pendingPickKey);
      if (orig) orig.group.visible = false;
      this.setDecorSelection(null);
      this.decorCallbacks.onPickUp?.({
        scope: "room",
        key: d.pendingPickKey,
        itemId: d.itemId,
        dragging: true,
      });
      this.decorCallbacks.onSound?.("pickup");
    }

    const wasOverBoard = d.overBoard;
    const prevX = d.targetX;
    const prevY = d.targetY;
    const prevValid = d.valid;

    const hit = this.rayToAnchor(ray, d.itemId, d.rotation);
    if (!hit) {
      d.overBoard = false;
      const ev = this.syncDragGhostVisual(d, false);
      this.decorCallbacks.onDragMove?.(ev);
      return ev;
    }

    d.overBoard = true;
    if (isWallSnapItem(d.itemId)) {
      const snapped = snapWallPlacement(d.itemId, hit.x, hit.y, d.rotation);
      d.targetX = snapped.x;
      d.targetY = snapped.y;
      d.rotation = snapped.rotation;
    } else {
      d.targetX = hit.x;
      d.targetY = hit.y;
    }

    const forceSnap = justActivated || !wasOverBoard;
    const ev = this.syncDragGhostVisual(d, forceSnap);
    if (d.targetX !== prevX || d.targetY !== prevY || !wasOverBoard) {
      if (!this.opts.reducedMotion) this.ghostSnapTimer = 0.14;
      if (!d.valid && (prevValid || d.targetX !== prevX || d.targetY !== prevY)) {
        if (!this.opts.reducedMotion) this.ghostShake = 0.24;
      }
      if (!justActivated) this.decorCallbacks.onSound?.("hover_tile");
    }
    this.decorCallbacks.onDragMove?.(ev);
    return ev;
  }

  handleDecorPointerUp(
    rayIn: THREE.Raycaster | THREE.Ray | null,
    pointer: { clientX: number; clientY: number }
  ): DecorDragEvent | null {
    const ray = this.asRaycaster(rayIn);
    const d = this.dragState;
    if (!d) return null;
    d.clientX = pointer.clientX;
    d.clientY = pointer.clientY;

    if (!d.active) {
      this.dragState = null;
      if (d.pendingPickKey && this.placed.has(d.pendingPickKey)) {
        this.setDecorSelection(d.pendingPickKey);
        this.decorCallbacks.onPickUp?.({
          scope: "room",
          key: d.pendingPickKey,
          itemId: d.itemId,
          dragging: false,
        });
      } else {
        this.setDecorSelection(null);
      }
      return null;
    }

    if (ray) {
      this.handleDecorPointerMove(ray, pointer);
    }

    const dropValid = d.overBoard && d.valid;
    const ev: DecorDragEvent = {
      scope: "room",
      itemId: d.itemId,
      sourceKey: d.sourceKey,
      x: dropValid ? d.targetX : d.sourceKey ? d.originX : d.targetX,
      y: dropValid ? d.targetY : d.sourceKey ? d.originY : d.targetY,
      rotation: dropValid ? d.rotation : d.sourceKey ? d.originRot : d.rotation,
      valid: dropValid,
      clientX: pointer.clientX,
      clientY: pointer.clientY,
    };

    const dropGhostX = d.visualWX;
    const dropGhostZ = d.visualWZ;
    const dropGhostYaw = d.visualYaw;
    const wasOverBoard = d.overBoard;
    this.dragState = null;
    this.setGhost(null);
    this.clearFootprintCells();

    if (d.sourceKey) {
      const orig = this.placed.get(d.sourceKey);
      if (orig) {
        orig.group.visible = true;
        if (dropValid) {
          const vis = this.computeVisualPlacement(orig.itemId, ev.x, ev.y, ev.rotation);
          orig.gx = ev.x;
          orig.gz = ev.y;
          orig.rotation = vis.visualRot;
          orig.baseX = vis.wx;
          orig.baseZ = vis.wz;
          orig.returnAnim = null;
          orig.rotT = null;
          orig.rotToYaw = vis.yaw;
          orig.group.rotation.y = vis.yaw;
          orig.group.position.set(vis.wx, 0, vis.wz);
          orig.landingT = this.opts.reducedMotion ? null : 0;
          if (orig.landingT !== null) {
            const ls = furnitureLandingScaleAt(0);
            orig.group.scale.set(ls.sx, ls.sy, ls.sz);
            orig.group.position.y = ls.yOffset;
          } else {
            orig.group.scale.set(1, 1, 1);
          }
          this._dustPos.set(vis.wx, 0.08, vis.wz);
          this.bursts?.spawn(this._dustPos, "dust", this.opts.reducedMotion);
          this.rebuildBlockedFromPlaced();
          this.furnitureSig = "";
          this.setDecorSelection(d.sourceKey);
        } else {
          const origVis = this.computeVisualPlacement(
            orig.itemId,
            d.originX,
            d.originY,
            d.originRot
          );
          if (!this.opts.reducedMotion && wasOverBoard) {
            orig.returnAnim = {
              fromX: dropGhostX,
              fromZ: dropGhostZ,
              fromYaw: dropGhostYaw,
              toX: origVis.wx,
              toZ: origVis.wz,
              toYaw: origVis.yaw,
              t: 0,
            };
            orig.group.position.set(dropGhostX, 0.04, dropGhostZ);
            orig.group.rotation.y = dropGhostYaw;
          } else {
            orig.returnAnim = null;
            orig.group.position.set(origVis.wx, 0, origVis.wz);
            orig.group.rotation.y = origVis.yaw;
          }
          this.setDecorSelection(null);
        }
      }
    }

    if (dropValid) {
      this.decorCallbacks.onSound?.("drop_valid");
      this.actor?.triggerHappy(0.8);
    } else {
      this.decorCallbacks.onSound?.("drop_invalid");
    }

    this.decorCallbacks.onDrop?.(ev);
    return ev;
  }

  rotateDecorDrag(): boolean {
    const d = this.dragState;
    if (d && d.active) {
      if (isWallSnapItem(d.itemId)) {
        if (d.targetX === 0 && d.targetY === 0) {
          d.rotation = d.rotation === 90 ? 0 : 90;
        }
      } else {
        d.rotation = normalizeDecorRotation(d.rotation + 90);
      }
      const ev = this.syncDragGhostVisual(d, false);
      if (!this.opts.reducedMotion) {
        this.ghostSnapTimer = 0.14;
        if (!d.valid) this.ghostShake = 0.24;
      }
      this.decorCallbacks.onSound?.("rotate");
      this.decorCallbacks.onDragMove?.(ev);
      return true;
    }

    if (!this.decorMode || !this.selectedKey) return false;
    const p = this.placed.get(this.selectedKey);
    if (!p) return false;

    const reqRot = normalizeDecorRotation(p.rotation + 90);
    let nextX = p.gx;
    let nextY = p.gz;
    let nextRot: DecorRotation = reqRot;
    if (isWallSnapItem(p.itemId)) {
      const snapped = snapWallPlacement(p.itemId, p.gx, p.gz, reqRot);
      nextX = snapped.x;
      nextY = snapped.y;
      nextRot = snapped.rotation;
    }
    const res = this.validateDragCandidate(p.itemId, nextX, nextY, nextRot, p.key);
    if (!res.valid) {
      this.decorCallbacks.onSound?.("drop_invalid");
      return false;
    }

    const vis = this.computeVisualPlacement(p.itemId, nextX, nextY, nextRot);
    p.gx = nextX;
    p.gz = nextY;
    p.rotation = vis.visualRot;
    p.baseX = vis.wx;
    p.baseZ = vis.wz;
    p.group.position.set(vis.wx, 0, vis.wz);
    if (!this.opts.reducedMotion) {
      const curYaw = p.group.rotation.y;
      const delta = Math.atan2(Math.sin(vis.yaw - curYaw), Math.cos(vis.yaw - curYaw));
      p.rotFromYaw = curYaw;
      p.rotToYaw = curYaw + delta;
      p.rotT = 0;
    } else {
      p.rotT = null;
      p.rotToYaw = vis.yaw;
      p.group.rotation.y = vis.yaw;
    }
    this.rebuildBlockedFromPlaced();
    this.furnitureSig = "";
    this.refreshSelection();
    this.decorCallbacks.onSound?.("rotate");
    this.decorCallbacks.onDrop?.({
      scope: "room",
      itemId: p.itemId,
      sourceKey: p.key,
      x: p.gx,
      y: p.gz,
      rotation: p.rotation,
      valid: true,
      clientX: 0,
      clientY: 0,
    });
    return true;
  }

  cancelDecorDrag(): void {
    const d = this.dragState;
    this.dragState = null;
    if (d?.active && d.sourceKey) {
      const orig = this.placed.get(d.sourceKey);
      if (orig) {
        const vis = this.computeVisualPlacement(
          orig.itemId,
          d.originX,
          d.originY,
          d.originRot
        );
        orig.returnAnim = null;
        orig.group.visible = true;
        orig.group.position.set(vis.wx, 0, vis.wz);
        orig.group.rotation.y = vis.yaw;
      }
    }
    this.setGhost(null);
    this.clearFootprintCells();
    if (d?.active) this.decorCallbacks.onSound?.("cancel");
  }

  getDecorItemScreenAnchor(
    key: string,
    camera: THREE.Camera,
    pipe: PixelPipeline,
    dpr: number
  ): { x: number; y: number; visible: boolean } | null {
    const p = this.placed.get(key);
    if (!p) return null;
    p.group.updateMatrixWorld(true);
    this._anchorBox.setFromObject(p.group);
    if (this._anchorBox.isEmpty()) {
      this._anchorWorld.set(p.group.position.x, p.group.position.y + 0.65, p.group.position.z);
    } else {
      this._anchorWorld.set(
        (this._anchorBox.min.x + this._anchorBox.max.x) * 0.5,
        this._anchorBox.max.y + 0.14,
        (this._anchorBox.min.z + this._anchorBox.max.z) * 0.5
      );
    }
    this._anchorWorld.project(camera);
    const { x, y } = pipe.ndcToCss(this._anchorWorld.x, this._anchorWorld.y, dpr);
    const cssW = pipe.deviceW / Math.max(0.5, dpr);
    const cssH = pipe.deviceH / Math.max(0.5, dpr);
    const visible =
      Number.isFinite(x) &&
      Number.isFinite(y) &&
      this._anchorWorld.z >= -1 &&
      this._anchorWorld.z <= 1 &&
      x >= -32 &&
      x <= cssW + 32 &&
      y >= -32 &&
      y <= cssH + 32;
    return { x, y, visible };
  }

  setGhost(g: DecorGhost | null): void {
    if (!g) {
      if (this.ghost) {
        this.decorGroup.remove(this.ghost);
        this.disposeGroup(this.ghost);
        this.ghost = null;
      }
      this.ghostSig = "";
      this.ghostTile = null;
      this.ghostSnapTimer = 0;
      this.clearFootprintCells();
      if (!this.selectedKey) this.tileHighlight.visible = false;
      return;
    }
    const gx = Math.max(0, Math.min(7, Math.round(g.x)));
    const gz = Math.max(0, Math.min(7, Math.round(g.y)));
    const tileChanged = !this.ghostTile || this.ghostTile[0] !== gx || this.ghostTile[1] !== gz;
    this.ensureDragGhostMesh(g.itemId, g.valid);

    const vis = this.computeVisualPlacement(g.itemId, gx, gz, g.rotation);
    this.ghostTile = [gx, gz];
    this.ghostTargetX = vis.wx;
    this.ghostTargetZ = vis.wz;
    this.ghostTargetYaw = vis.yaw;
    if (tileChanged && !this.opts.reducedMotion) {
      this.ghostSnapTimer = 0.14;
      if (!g.valid) this.ghostShake = 0.24;
    }
    this.ghost!.visible = true;
    this.ghost!.position.set(vis.wx, 0.02, vis.wz);
    this.ghost!.rotation.y = vis.yaw;
    this.ghost!.userData.baseX = vis.wx;
    const tiles = getOccupiedTiles(g.itemId, gx, gz, g.rotation);
    this.updateFootprintCells(tiles, g.valid);

    if (this.decorMode && this.actor) {
      const ax = Math.floor(this.actor.group.position.x + 4);
      const az = Math.floor(this.actor.group.position.z + 4);
      const touchesActor = tiles.some((t) => t.x === ax && t.y === az);
      const touchesWait =
        this.decorWaitTile !== null &&
        tiles.some((t) => t.x === this.decorWaitTile![0] && t.y === this.decorWaitTile![1]);
      if (touchesActor || touchesWait) {
        this.sendPetToDecorCorner(true);
      }
    }
  }

  /** Shake the ghost (invalid placement attempt). */
  shakeGhost(): void {
    if (!this.opts.reducedMotion) this.ghostShake = 0.24;
  }

  select(key: string | null): void {
    this.selectedKey = key;
    this.refreshSelection();
  }

  private refreshSelection(): void {
    if (!this.tileHighlight) return; // called from the constructor before helpers exist
    if (this.selection) {
      this.decorGroup.remove(this.selection);
      this.selection.geometry.dispose();
      (this.selection.material as THREE.Material).dispose();
      this.selection = null;
    }
    const p = this.selectedKey ? this.placed.get(this.selectedKey) : null;
    if (!p) {
      if (this.selectionRing) this.selectionRing.visible = false;
      if (!this.ghost) this.tileHighlight.visible = false;
      return;
    }
    const box = new THREE.Box3().setFromObject(p.group);
    box.expandByScalar(0.04);
    const helper = new THREE.Box3Helper(box, new THREE.Color(ROOM_SELECTION_BOX_COLOR));
    (helper.material as THREE.LineBasicMaterial).depthTest = false;
    helper.renderOrder = 10;
    this.selection = helper;
    this.decorGroup.add(helper);

    const fp = getFurnitureFootprint(p.itemId, p.rotation);
    const center = footprintWorldCenter(p.gx, p.gz, fp.w, fp.h);
    this.selectionRing.visible = true;
    this.selectionRing.position.set(center.wx, 0.03, center.wz);
    this.selectionRing.scale.set(fp.w, 1, fp.h);

    if (!this.ghost && !this.dragState?.active) {
      const tiles = getOccupiedTiles(p.itemId, p.gx, p.gz, p.rotation);
      this.updateFootprintCells(tiles, true);
      for (let i = 0; i < tiles.length; i++) {
        const cell = this.footprintCells[i];
        if (cell) {
          const fm = cell.material as THREE.MeshBasicMaterial;
          fm.color.set(ROOM_SELECTION_TILE_COLOR);
          fm.opacity = 0.28;
        }
      }
    }
  }

  /** Raycast helper: returns a decor key under the ray, or the grid tile hit. */
  pick(ray: THREE.Raycaster): { key: string } | { tile: [number, number] } | null {
    const hits = ray.intersectObject(this.furnitureGroup, true);
    for (const h of hits) {
      const key = h.object.userData.decorKey as string | undefined;
      if (key) return { key };
    }
    const t = ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), new THREE.Vector3());
    if (!t) return null;
    const gx = Math.floor(t.x + 4);
    const gz = Math.floor(t.z + 4);
    if (gx < 0 || gz < 0 || gx > 7 || gz > 7) return null;
    return { tile: [gx, gz] };
  }

  /** Pet walks next to a furniture item and uses it (chair/bed/rug → sit, table → eat, dispenser → drink). */
  useFurniture(key: string): void {
    const p = this.placed.get(key);
    const a = this.actor;
    if (!p || !a || this.decorMode) return;
    if (p.itemId === "water_station" && this.meal?.playDrink(a)) return;
    if ((p.itemId === "tea_table" || p.itemId === "dining_table_wood") && this.meal?.playEat(a, this.mealFoodsForReaction(), undefined, { x: 0, z: 8 })) return;
    const seatSpec = seatSpecForItem(p.itemId);
    if (seatSpec) {
      this.disembarkSeat(false);
      const approach = seatSpec.kind === "rug" ? [p.gx, p.gz] : this.nearestFree(p.gx, p.gz);
      a.runScript({
        kind: "walk",
        waypoints: [new THREE.Vector3(g2w(approach[0]), 0, g2w(approach[1]))],
        faceTo: p.group.position.clone(),
        actSec: 0,
        onDone: () => {
          const cur = this.placed.get(key);
          if (cur && !this.decorMode) this.sitOnItem(cur, seatSpec);
        },
      });
      return;
    }
    const spot = this.nearestFree(p.gx, p.gz);
    a.runScript({
      kind: "walk",
      waypoints: [new THREE.Vector3(g2w(spot[0]), 0, g2w(spot[1]))],
      faceTo: p.group.position.clone(),
      actSec: 0,
      onDone: () => {
        a.triggerHappy(1.2);
      },
    });
  }

  private disembarkSeat(bounce: boolean): void {
    const ss = this.seatState;
    if (!ss || !this.actor) {
      this.seatState = null;
      return;
    }
    this.actor.setSeated(null);
    this.actor.group.position.set(ss.disembarkX, 0, ss.disembarkZ);
    if (bounce && ss.kind !== "rug") this.actor.triggerLandingBounce();
    this.actor.wander = !this.decorMode && !this.activity;
    this.lastSeatKey = ss.key;
    this.seatCooldown = 5.0;
    this.seatState = null;
  }

  private sitOnItem(p: PlacedItem, spec: NonNullable<ReturnType<typeof seatSpecForItem>>): void {
    const a = this.actor;
    if (!a || this.decorMode) return;
    const free = this.nearestFree(p.gx, p.gz);
    const disembarkX = spec.kind === "rug" ? p.baseX : g2w(free[0]);
    const disembarkZ = spec.kind === "rug" ? p.baseZ : g2w(free[1]);
    a.wander = false;
    a.group.position.set(p.baseX, spec.seatY, p.baseZ);
    const faceYaw = (p.rotation * Math.PI) / 180;
    a.setSeated({ y: spec.seatY, pose: spec.pose, faceYaw });
    this.seatState = {
      key: p.key,
      kind: spec.kind,
      seatY: spec.seatY,
      timer: 4.5,
      disembarkX,
      disembarkZ,
    };
  }

  /** Returns active room seat key if pet is currently perched on furniture (for tests & UI inspection). */
  get seatedItemKey(): string | null {
    return this.seatState?.key ?? null;
  }

  /** Sets continuous sun sky color & weather from VillageApi (falls back to period when unset). */
  setSun(sun: { sky?: string | THREE.Color | null }, weather?: WeatherMix | null): void {
    if (sun?.sky != null) {
      this.sunSkyHex = typeof sun.sky === "string" ? sun.sky : `#${sun.sky.getHexString()}`;
    }
    if (weather) this.wx = weather;
    this.lastPeriod = null; // force backdrop refresh on next update
  }

  /** Pushes real logged foods & today's water gauge into a meal room (auto-persists across furniture edits). */
  setMealContext(ctx: { foods?: string[]; water?: WaterGaugeInfo | null }): void {
    if (ctx.foods !== undefined) {
      this.recentFoods = [...ctx.foods];
      if (this.recentFoods.length > 0) this.meal?.showStaticFoods(this.recentFoods);
    }
    if (ctx.water !== undefined) {
      this.setWaterGauge(ctx.water);
    }
  }

  setWaterGauge(info: WaterGaugeInfo | null): void {
    this.savedWaterGauge = info;
    this.meal?.setWaterGauge(info);
  }

  /** Applies dominant 오행 (Five-Element) tint to saju room crystals & star projector. */
  setSajuElement(element: string | null): void {
    this.sajuElementActive = element !== null;
    this.sajuElementColor.set(resolveSajuElementColor(element));
    this.applySajuCrystalTint();
  }

  private applySajuCrystalTint(): void {
    const colHex = `#${this.sajuElementColor.getHexString()}`;
    this.furnitureGroup.traverse((o) => {
      if (o instanceof THREE.Mesh && o.userData.sajuCrystal) {
        const mat = o.material as THREE.MeshStandardMaterial;
        mat.color.copy(this.sajuElementColor);
        mat.emissive.copy(this.sajuElementColor);
      }
    });
    for (const l of this.lamps) {
      if (l.emissiveMaterial && l.colorHex && (l.colorHex === "#7b9be6" || l.colorHex === "#738ce8" || this.sajuElementActive)) {
        // Only retint lamps tied to a crystal orb / star globe
        let isCrystal = false;
        l.light.parent?.traverse((child) => {
          if (child.userData.sajuCrystal) isCrystal = true;
        });
        if (isCrystal) {
          l.colorHex = colHex;
          l.light.color.copy(this.sajuElementColor);
          l.emissiveMaterial.color.copy(this.sajuElementColor);
          l.emissiveMaterial.emissive.copy(this.sajuElementColor);
        }
      }
    }
    if (this.sajuDomeMat) {
      this.sajuDomeMat.color.copy(this.sajuElementColor);
    }
  }

  /** Updates room pet genome, wearables & bondLevel to stay in parity with the village. */
  setPetAppearance(next: Pick<VillagePetInput, "species" | "formStage" | "category" | "genome" | "wearables" | "bondLevel">): void {
    this.genome = genomeFromInput(next);
    this.wearables = wearablesFromInput(next);
    this.bondLevel = next.bondLevel ?? 1;
    this.actor?.updateData({
      id: this.input.id,
      name: this.input.name,
      genome: this.genome,
      wearables: this.wearables,
      bondLevel: this.bondLevel,
      animState: this.routine === "sleep" && !this.activity ? "rest" : undefined,
    });
  }

  /** World positions of feet & top for the room pet (for screen-space segment hit-testing). */
  getPetHitPoints(): { id: number; feet: THREE.Vector3; head: THREE.Vector3 } | null {
    const a = this.actor;
    if (!a) return null;
    this._hitFeet.copy(a.group.position);
    const top = a.getBodyWorld().top;
    this._hitHead.copy(top);
    return { id: a.id, feet: this._hitFeet, head: this._hitHead };
  }

  /** Screen-space capsule tap test (34 px min radius, identical to village tap targeting). */
  pickPetScreen(
    px: number,
    py: number,
    camera: THREE.Camera,
    pipe: PixelPipeline,
    dpr: number,
    radiusPx = 34
  ): number | null {
    const pts = this.getPetHitPoints();
    if (!pts) return null;
    this._pickA.copy(pts.feet).project(camera);
    this._pickB.copy(pts.head).project(camera);
    if (this._pickA.z > 1 || this._pickB.z > 1) return null;
    const A = pipe.ndcToCss(this._pickA.x, this._pickA.y, dpr);
    const B = pipe.ndcToCss(this._pickB.x, this._pickB.y, dpr);
    const len = Math.hypot(B.x - A.x, B.y - A.y);
    const t =
      len > 0
        ? Math.max(0, Math.min(1, ((px - A.x) * (B.x - A.x) + (py - A.y) * (B.y - A.y)) / (len * len)))
        : 0;
    const d = Math.hypot(px - (A.x + (B.x - A.x) * t), py - (A.y + (B.y - A.y) * t));
    const radius = Math.max(radiusPx, len * 0.42);
    return d <= radius ? pts.id : null;
  }

  private mealFoodsForReaction(foods?: string[]): string[] {
    if (foods && foods.length > 0) return foods;
    if (this.recentFoods.length > 0) return this.recentFoods;
    return ["밥", "국", "반찬"];
  }

  private restTimer = 0;
  private restFor(sec: number): void {
    this.restTimer = sec;
  }

  private nearestFree(gx: number, gz: number): [number, number] {
    const order: [number, number][] = [
      [0, 1],
      [1, 0],
      [-1, 0],
      [0, -1],
      [1, 1],
      [-1, 1],
    ];
    for (const [dx, dz] of order) {
      const x = gx + dx;
      const z = gz + dz;
      if (x >= 0 && z >= 0 && x < 8 && z < 8 && !this.blocked.has(`${x},${z}`)) return [x, z];
    }
    return [gx, Math.min(7, gz + 1)];
  }

  private findItemTile(itemIds: string[]): [number, number] | null {
    for (const id of itemIds) for (const p of this.placed.values()) if (p.itemId === id) return this.nearestFree(p.gx, p.gz);
    return null;
  }

  /* ───────── weather ───────── */

  /** Same weather outside the window; rain makes the room cosier (lamp on, softer daylight). */
  setWeather(mix: WeatherMix, night: number): void {
    this.wx = mix;
    this.wxNight = night;
    if (this.lastPeriod) {
      (this.scene.background as THREE.Color).set(
        roomBackdropColor(this.lastPeriod, {
          skyHex: this.sunSkyHex,
          cloud: mix.cloud,
          rain: mix.rain,
        })
      );
    }
  }

  private updateWeather(dt: number, rm: boolean): void {
    const w = this.wx;
    if (!w || !this.glassOverlay) return;
    const rain = w.rain;
    const snow = w.snow;
    const show = rain > 0.08 || snow > 0.08;
    this.glassOverlay.visible = show;
    if (show) {
      const tex = snow > rain ? this.snowTex : this.rainTex;
      if (this.glassFx.map !== tex) {
        this.glassFx.map = tex;
        this.glassFx.needsUpdate = true;
        tex.repeat.set(3, snow > rain ? 2 : 1.2);
      }
      this.glassFx.opacity = Math.min(1, 0.35 + Math.max(rain, snow) * 0.65);
      if (!rm) tex.offset.y += dt * (snow > rain ? 0.12 : 0.9);
    }
    // overcast / stormy daylight through the glass
    if (this.winMat) {
      const g = 1 - 0.45 * w.cloud - 0.2 * w.thunder;
      this.winMat.color.setRGB(g, g, g * 1.03);
    }
    // cosy: the lamp comes on in the rain, daylight softens
    const cosy = Math.max(rain, snow * 0.6, w.thunder);
    this.lampLight.intensity = Math.max(this.lampLight.intensity, cosy * 4 * (1 - this.wxNight * 0.3));
    this.sun.intensity = this.baseSun * (1 - 0.45 * w.cloud);
    this.hemi.intensity = this.baseHemi * (1 - 0.15 * cosy);
  }

  /* ───────── life-sim activity ───────── */

  setBursts(b: Bursts): void {
    this.bursts = b;
  }

  /** Where a room spot is: stand tile + the world point it faces. */
  roomSpotTile(spot: string): { stand: [number, number]; face: THREE.Vector3 } {
    const def = ROOM_SPOTS[spot] ?? ROOM_SPOTS["room:center"];
    for (const id of def.items)
      for (const p of this.placed.values())
        if (p.itemId === id) return { stand: this.nearestFree(p.gx, p.gz), face: p.group.position.clone() };
    const alc = def.alcove?.[this.theme];
    if (alc) return { stand: alc, face: new THREE.Vector3(g2w(alc[0]), 0, ALCOVE_Z) };
    const [x, z] = def.fallback;
    return { stand: [x, z], face: new THREE.Vector3(g2w(x), 0, g2w(z) + 3) };
  }

  /** Play (or clear) a life-sim activity in the room. Village spots play in place. */
  setActivity(a: RoomActivity | null): void {
    void ensurePixelFontLoaded();
    const key = a ? `${a.kind}|${a.spot}` : "";
    if (!this.bubble) this.bubble = new EmoteBubble(this.scene, 1 / 32);
    this.bubble.set(a ? toEmoteId(a.emote) ?? DEFAULT_EMOTE[a.kind] : null, a?.thought ?? null);
    this.activity = a;
    if (key === this.activityKey) return;
    this.activityKey = key;
    this.player?.dispose();
    this.player = null;
    const actor = this.actor;
    if (!actor) return;
    if (!a) {
      actor.wander = !this.decorMode;
      actor.setPose(null);
      this.setRoutine(this.routine, true);
      return;
    }
    actor.wander = false;
    this.zzz.visible = false;
    const inRoom = a.spot.startsWith("room:");
    const spot = inRoom ? this.roomSpotTile(a.spot) : null;
    const start = () => {
      if (!this.bursts || this.activityKey !== key) return;
      const face = spot ? spot.face : actor.group.position.clone().add(new THREE.Vector3(0, 0, 3));
      this.player = new ActivityPlayer(
        { kind: a.kind, emote: a.emote, thought: a.thought },
        { actor, parent: this.scene, face, unit: 1 / 32, reducedMotion: this.opts.reducedMotion, bursts: this.bursts }
      );
    };
    if (spot) {
      const target = new THREE.Vector3(g2w(spot.stand[0]), 0, g2w(spot.stand[1]));
      actor.setPose(null);
      actor.runScript({ kind: "walk", waypoints: [target], faceTo: spot.face, actSec: 0, onDone: start });
    } else start();
  }

  /* ───────── routine & reactions ───────── */

  setRoutine(slot: RoutineSlot, animate = true): void {
    this.routine = slot;
    const a = this.actor;
    if (!a || this.decorMode || this.activity) return;
    a.updateData({
      id: this.input.id,
      name: this.input.name,
      genome: this.genome,
      wearables: this.wearables,
      bondLevel: this.bondLevel,
      animState: slot === "sleep" ? "rest" : undefined,
    });
    this.zzz.visible = slot === "sleep";
    const target = ROUTINE_TARGET[slot];
    if (target) {
      const tile = this.findItemTile(target.items) ?? target.fallback;
      const v = new THREE.Vector3(g2w(tile[0]), 0, g2w(tile[1]));
      if (animate) a.runScript({ kind: "walk", waypoints: [v], faceTo: new THREE.Vector3(v.x, 0, v.z + 4), actSec: 0 });
      else a.group.position.copy(v);
    }
    if (slot === "wake") a.triggerHappy(2.2);
    if (slot === "meal" && this.meal && animate) {
      this.meal.playEat(a, this.mealFoodsForReaction(), undefined, { x: 0, z: 8 });
    }
  }

  playReaction(kind: "happy" | "eat" | "drink" | "levelup", foods?: string[]): boolean {
    const a = this.actor;
    if (!a) return false;
    if (kind === "drink" && this.meal?.playDrink(a)) return true;
    if (kind === "eat" && this.meal?.playEat(a, this.mealFoodsForReaction(foods), undefined, { x: 0, z: 8 })) return true;
    a.triggerHappy(kind === "levelup" ? 2.6 : 1.6);
    return true;
  }

  getActorTop(): THREE.Vector3 | null {
    return this.actor ? this.actor.getTopWorldPosition() : null;
  }

  /* ───────── per-frame ───────── */

  update(dt: number, cameraYaw: number, lighting: LightingState): void {
    this.time += dt;
    this.hasTicked = true;
    const rm = this.opts.reducedMotion;

    for (const p of this.placed.values()) {
      if (p.returnAnim) {
        if (rm) {
          p.group.position.set(p.returnAnim.toX, p.baseY, p.returnAnim.toZ);
          p.group.rotation.y = p.returnAnim.toYaw;
          p.returnAnim = null;
        } else {
          p.returnAnim.t += dt;
          const k = Math.min(1, p.returnAnim.t / 0.18);
          const ease = 1 - (1 - k) * (1 - k);
          p.group.position.set(
            p.returnAnim.fromX + (p.returnAnim.toX - p.returnAnim.fromX) * ease,
            p.baseY + Math.sin(k * Math.PI) * 0.12,
            p.returnAnim.fromZ + (p.returnAnim.toZ - p.returnAnim.fromZ) * ease
          );
          p.group.rotation.y =
            p.returnAnim.fromYaw + (p.returnAnim.toYaw - p.returnAnim.fromYaw) * ease;
          if (k >= 1) {
            p.group.position.set(p.returnAnim.toX, p.baseY, p.returnAnim.toZ);
            p.group.rotation.y = p.returnAnim.toYaw;
            p.returnAnim = null;
          }
        }
      }
      if (p.rotT !== null) {
        if (rm) {
          p.group.rotation.y = p.rotToYaw;
          p.rotT = null;
        } else {
          p.rotT += dt;
          const k = Math.min(1, p.rotT / 0.14);
          const ease = 1 - Math.pow(1 - k, 3);
          p.group.rotation.y = p.rotFromYaw + (p.rotToYaw - p.rotFromYaw) * ease;
          if (k >= 1) {
            p.group.rotation.y = p.rotToYaw;
            p.rotT = null;
          }
        }
      }
      if (p.landingT === null) continue;
      p.landingT += dt;
      const ls = furnitureLandingScaleAt(p.landingT);
      p.group.scale.set(ls.sx, ls.sy, ls.sz);
      p.group.position.y = p.baseY + ls.yOffset;
      if (ls.done) p.landingT = null;
    }

    const period = lighting.period;
    if (period !== this.lastPeriod) {
      this.lastPeriod = period;
      const winTheme =
        this.themeId ??
        (this.theme === "saju" ? "theme_observatory" : this.theme === "weather" ? "theme_rooftop" : "theme_cozy_loft");
      this.opts.textures.updateSkyWindowTexture(this.skyTex, period, winTheme);
      const night = period === "night";
      const sunset = period === "sunset";
      const bgHex = roomBackdropColor(period, {
        skyHex: this.sunSkyHex,
        cloud: this.wx?.cloud ?? 0,
        rain: this.wx?.rain ?? 0,
      });
      (this.scene.background as THREE.Color).set(bgHex);
      this.hemi.color.set(night ? "#8090d0" : sunset ? "#ffc8a8" : "#fff4e4");
      this.hemi.groundColor.set(night ? "#1a1830" : "#3a3040");
      this.hemi.intensity = night ? 0.85 : sunset ? 1.25 : 1.55;
      this.baseHemi = this.hemi.intensity;
      this.sun.color.set(night ? "#7f95e0" : sunset ? "#ffb27a" : "#fff1dc");
      this.sun.intensity = night ? 0.35 : sunset ? 1.2 : 1.7;
      this.baseSun = this.sun.intensity;
      const shaft = this.shell.getObjectByName("shaft") as THREE.Mesh | undefined;
      if (shaft) (shaft.material as THREE.MeshBasicMaterial).opacity = night ? 0.0 : sunset ? 0.1 : 0.08;
    }
    this.worldUniforms.uSunLum.value = Math.max(0.5, this.sun.intensity);
    applyFurnitureLighting(this.lamps, lighting);
    const night = period === "night" ? 1 : period === "sunset" ? 0.5 : 0;
    this.lampLight.intensity = night * 6;
    this.lampLight.position.set(0, 2.4, 0.5);
    if (this.fireLight) this.fireLight.intensity = (1.2 + night * 2) * (rm ? 1 : 0.85 + Math.sin(this.time * 9) * 0.08 + Math.sin(this.time * 23) * 0.07);

    if (this.actor) {
      const a = this.actor;
      if (this.restTimer > 0) {
        this.restTimer -= dt;
        a.updateData({
          id: this.input.id,
          name: this.input.name,
          genome: this.genome,
          wearables: this.wearables,
          bondLevel: this.bondLevel,
          animState: this.restTimer > 0 || this.routine === "sleep" ? "rest" : undefined,
        });
      }
      a.stretchY = this.stretch;
      a.liftStretch = this.lift;
      a.lean = this.lean;
      a.motionVolume = this.motion;
      a.setLit(this.lit);
      a.lightWorld.copy(this.sun.position).normalize();

      // Wire up to 4 active placed lamps (+ hearth fire / alcove ceiling lamp fallback) into pet shader
      const px = a.group.position.x;
      const pz = a.group.position.z;
      const bIdx = this._lampBestIdx;
      const bDist = this._lampBestDist;
      bIdx[0] = bIdx[1] = bIdx[2] = bIdx[3] = -1;
      bDist[0] = bDist[1] = bDist[2] = bDist[3] = 8.5;
      for (let li = 0; li < this.lamps.length; li++) {
        const l = this.lamps[li];
        if (l.light.intensity <= 0.02) continue;
        l.light.getWorldPosition(this._lampPos);
        const d = Math.hypot(this._lampPos.x - px, this._lampPos.z - pz);
        if (d >= bDist[3]) continue;
        let slot = 3;
        while (slot > 0 && d < bDist[slot - 1]) {
          bDist[slot] = bDist[slot - 1];
          bIdx[slot] = bIdx[slot - 1];
          slot--;
        }
        bDist[slot] = d;
        bIdx[slot] = li;
      }
      let lampCount = 0;
      for (let k = 0; k < MAX_PET_LAMPS; k++) {
        const idx = bIdx[k];
        if (idx < 0) break;
        const l = this.lamps[idx];
        l.light.getWorldPosition(this._lampPos);
        const inp = a.lampInputs[lampCount];
        inp.pos.copy(this._lampPos);
        inp.strength = Math.min(1.2, Math.max(0.2, (l.light.intensity / Math.max(0.5, l.baseIntensity)) * (1 - bDist[k] / 8.5) * 1.1));
        inp.color.set(l.colorHex ?? "#ffd29a");
        lampCount++;
      }
      if (this.fireLight && this.fireLight.intensity > 0.05 && lampCount < MAX_PET_LAMPS) {
        const inp = a.lampInputs[lampCount];
        inp.pos.copy(this.fireLight.position);
        inp.strength = Math.min(0.95, 0.35 + night * 0.45);
        inp.color.copy(this._fireColor);
        lampCount++;
      }
      if (lampCount === 0 && night > 0.01) {
        const inp = a.lampInputs[0];
        inp.pos.copy(this.lampLight.position);
        inp.strength = period === "night" ? 0.8 : 0.35;
        inp.color.copy(this._alcoveLampColor);
        lampCount = 1;
      }
      a.lampCount = lampCount;

      if (!this.aligner) a.renderOffset.set(0, 0, 0);
      if (this.aligner) this.aligner(a.group.position, a.renderOffset);
      a.facings8 = this.facings8;
      a.setReducedMotion(rm);
      a.rim = period === "night" ? 0.6 : period === "sunset" ? 0.25 : 0;

      if (this.seatCooldown > 0) this.seatCooldown = Math.max(0, this.seatCooldown - dt);
      if (this.seatState) {
        if (this.decorMode || this.activity || this.routine === "sleep" || !a.isSeated) {
          this.disembarkSeat(false);
        } else {
          this.seatState.timer -= dt;
          if (this.seatState.timer <= 0) this.disembarkSeat(true);
        }
      } else if (!this.decorMode && !this.activity && this.routine !== "sleep" && !a.isScripted && a.isWalking && this.seatCooldown <= 0) {
        let seatCount = 0;
        for (const p of this.placed.values()) {
          if (seatSpecForItem(p.itemId)) seatCount++;
        }
        const ax = a.group.position.x;
        const az = a.group.position.z;
        for (const p of this.placed.values()) {
          const spec = seatSpecForItem(p.itemId);
          if (!spec) continue;
          if (seatCount > 1 && p.key === this.lastSeatKey) continue;
          const dist = Math.hypot(ax - p.baseX, az - p.baseZ);
          if (dist <= (spec.kind === "rug" ? 0.5 : 1.2)) {
            this.sitOnItem(p, spec);
            break;
          }
        }
      }

      a.update(dt, this.decorMode ? 0 : cameraYaw, this.bounds, period, [a]);
      if (this.decorMode && this.dragState?.active && this.dragState.overBoard && !a.isWalking) {
        a.faceToward(this.dragState.targetWX, this.dragState.targetWZ);
      }
      const top = a.getTopWorldPosition();
      const headY = a.group.position.y + (top.y - a.group.position.y) * ROOM_PET_SCALE * this.stretch;
      this.zzz.position.set(top.x + 0.45, headY + ((this.time * 0.4) % 1) * 0.35, top.z);
      (this.zzz.material as THREE.SpriteMaterial).opacity = rm ? 1 : 1 - ((this.time * 0.4) % 1);
    }
    this.meal?.update(dt);
    this.updateWeather(dt, rm);
    this.player?.update(dt);
    if (this.bubble && this.actor) this.bubble.update(dt, this.actor.getBodyWorld().top, rm);

    if (this.ghost) {
      if (this.dragState?.active && this.dragState.overBoard) {
        const d = this.dragState;
        if (rm) {
          d.visualWX = d.targetWX;
          d.visualWZ = d.targetWZ;
          d.visualYaw = d.targetYaw;
        } else {
          const lerpK = 1 - Math.exp(-26 * dt);
          d.visualWX += (d.targetWX - d.visualWX) * lerpK;
          d.visualWZ += (d.targetWZ - d.visualWZ) * lerpK;
          const dy = Math.atan2(
            Math.sin(d.targetYaw - d.visualYaw),
            Math.cos(d.targetYaw - d.visualYaw)
          );
          d.visualYaw += dy * lerpK;
        }
        this.ghost.userData.baseX = d.visualWX;
        this.ghost.position.z = d.visualWZ;
        this.ghost.rotation.y = d.visualYaw;
      }
      if (this.ghostSnapTimer > 0 && !rm) {
        this.ghostSnapTimer = Math.max(0, this.ghostSnapTimer - dt);
        const k = this.ghostSnapTimer / 0.14;
        const s = 1 + 0.07 * k;
        this.ghost.scale.set(s, 1 + 0.1 * k, s);
        this.ghost.position.y = 0.02 + 0.08 * k;
      } else {
        this.ghost.scale.set(1, 1, 1);
        this.ghost.position.y = 0.02;
      }
      if (this.ghostShake > 0 && !rm) {
        this.ghostShake = Math.max(0, this.ghostShake - dt);
        this.ghost.position.x =
          (this.ghost.userData.baseX as number) +
          Math.sin(this.ghostShake * 52) * 0.06 * (this.ghostShake / 0.24);
      } else {
        this.ghost.position.x = this.ghost.userData.baseX as number;
      }
    }

    if (this.selectionRing.visible && this.selectedKey) {
      const sel = this.placed.get(this.selectedKey);
      if (sel) {
        const fp = getFurnitureFootprint(sel.itemId, sel.rotation);
        const pulse = rm ? 1 : 1 + Math.sin(this.time * 4.2) * 0.035;
        this.selectionRing.scale.set(fp.w * pulse, 1, fp.h * pulse);
        (this.selectionRing.material as THREE.MeshBasicMaterial).opacity = rm
          ? 0.88
          : 0.72 + 0.2 * Math.sin(this.time * 4.2);
      }
    }

    // Crisp 1-2px projector stars on back & left walls (dimmed/hidden in daytime)
    if (this.stars) {
      const starStrength = period === "night" ? 1.0 : period === "sunset" ? 0.42 : 0.0;
      this.stars.visible = starStrength > 0.04;
      if (this.stars.visible) {
        const o = this.projectorPos;
        const baseR = this.sajuElementActive ? this.sajuElementColor.r : 0.85;
        const baseG = this.sajuElementActive ? this.sajuElementColor.g : 0.9;
        const baseB = this.sajuElementActive ? this.sajuElementColor.b : 1.0;
        for (let i = 0; i < this.starData.length; i++) {
          const s = this.starData[i];
          const ang = s.a + (rm ? 0 : this.time * 0.12);
          const dx = Math.cos(ang);
          const dz = Math.sin(ang);
          let tHit = Infinity;
          let hitLeft = false;
          if (dz < -0.05) {
            tHit = (BACK_Z + 0.03 - o.z) / dz;
          }
          if (dx < -0.05) {
            const tl = (-3.97 - o.x) / dx;
            if (tl < tHit) {
              tHit = tl;
              hitLeft = true;
            }
          }
          const y = o.y + s.e * tHit;
          const visible = Number.isFinite(tHit) && tHit > 0 && y > 1.15 && y < 3.2;
          if (visible) {
            this._starPos.set(o.x + dx * tHit, y, o.z + dz * tHit);
            this._starQuat.setFromAxisAngle(STAR_UP_AXIS, hitLeft ? Math.PI / 2 : 0);
            this._starScale.set(1, 1, 1);
          } else {
            this._starPos.set(o.x, -10, o.z);
            this._starScale.set(0, 0, 0);
          }
          this._starMat4.compose(this._starPos, this._starQuat, this._starScale);
          this.stars.setMatrixAt(i, this._starMat4);
          const tw = rm ? 1 : 0.65 + 0.35 * Math.sin(this.time * 3 * s.sp + i);
          const k = visible ? starStrength * tw : 0;
          this._starCol.setRGB(baseR * k, baseG * k, baseB * k);
          this.stars.setColorAt(i, this._starCol);
        }
        this.stars.instanceMatrix.needsUpdate = true;
        if (this.stars.instanceColor) this.stars.instanceColor.needsUpdate = true;
      }
    }
    for (const s of this.steam) {
      s.age = (s.age + (rm ? 0 : dt)) % 2;
      const k = s.age / 2;
      s.sprite.position.set(this.steamOrigin.x + Math.sin(k * 6 + s.age) * 0.06, this.steamOrigin.y + k * 0.9, this.steamOrigin.z);
      s.sprite.scale.setScalar(0.12 + k * 0.25);
      (s.sprite.material as THREE.SpriteMaterial).opacity = (1 - k) * 0.6;
    }
  }

  dispose(): void {
    this.rainTex.dispose();
    this.snowTex.dispose();
    this.glassFx.dispose();
    this.player?.dispose();
    this.bubble?.dispose();
    this.meal?.dispose();
    this.actor?.dispose();
    for (const p of this.placed.values()) this.disposeGroup(p.group);
    if (this.ghost) this.disposeGroup(this.ghost);
    if (this.selection) {
      this.selection.geometry.dispose();
      (this.selection.material as THREE.Material).dispose();
    }
    this.env.traverse((o) => {
      if (o instanceof THREE.Mesh && !o.name.startsWith("batch:")) {
        o.geometry.dispose();
        const m = o.material as THREE.Material | THREE.Material[];
        (Array.isArray(m) ? m : [m]).forEach((mm) => mm.dispose());
      }
    });
    for (const d of this.shellDisposables) d.dispose();
    for (const d of this.disposables) d.dispose();
    this.sun.shadow.map?.dispose();
  }
}
