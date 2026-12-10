/**
 * createVillageEngine — the 3D village + rooms engine used by the app shell.
 * Contract: VillageEngineApi in src/lib/contracts.ts.
 */
import * as THREE from "three";
import type { TimePeriod } from "../../lib/types";
import type {
  DecorDraftDto,
  DecorDragEvent,
  DecorRotation,
  DecorScope,
  Season,
  VillageEngineApi,
  VillagePetInput,
  WeatherCondition,
} from "../../lib/contracts";
import type { PetActor } from "../petBillboard";
import { surfaceY } from "./terrain";
import { resolveLightingState, type LightingState } from "../clock";
import { computeLocalSeason, estimateSunTimes, SOLAR_TERMS, sunStateAt, timeForPeriod, type SunState } from "./sunModel";
import { WeatherState } from "./weatherState";
import { ThunderFlash, windStrength } from "./weatherFx";
import { TextureRegistry } from "../textures";
import { VfxPool } from "../petBillboard";
import { buildVillageLayout, type VillageLayout } from "./layout";
import { isYardPlacementValid, YARD_COLS, YARD_ROWS } from "./houses";
import { VillageWorld } from "./VillageScene";
import { VillagePets } from "./villagePets";
import { RoomWorld, type DecorDraft, type DecorGhost } from "./rooms";
import { renderItemThumbnail as renderCatalogThumbnail } from "./itemThumbnailer";
import type { WaterGaugeInfo } from "../mealScene";
import { Bursts, type BurstKind } from "./effects";
import { WorldPickups } from "./collectibles";
import { clampBubblesToViewport, DialogueCoordinator, renderBubbleOverlay, safeRoofAnchor, setActivityLayout } from "./activities";
import { ensurePixelFontLoaded, resolvePixelFontFamily } from "./activityArt";
import { CozyAudio } from "../audio/CozyAudio";
import { insetShift, panTargetFor, PixelPipeline, quantizeZoom } from "./pixelPipeline";
import { setVillageTexScale } from "./pixelArt";
import { ROOM_DENSITY, VILLAGE_DENSITY } from "./density";
import { HouseSigns } from "./houseSigns";

export interface VillageEngineOptions {
  reducedMotion: boolean;
  /** debug: called ~once per second with the measured fps */
  onFps?: (fps: number) => void;
  /**
   * Draw the engine's own pet-colour circle wipe around village<->room swaps.
   * Default false: the app shell times its DOM wipe to enterRoom()/exitRoom() promises.
   */
  builtInWipe?: boolean;
  /** 8-facing prototype (panda, spirit only). Default false. */
  facings8?: boolean;
  /** lit pet sprites (W6 normal maps + hue-shift ramps, per-pixel banded light). Default true. */
  litSprites?: boolean;
  /** pet motion volume + presence (lean, whole-pixel squash/lean/wobble, pixel alignment). Default true. */
  petMotion?: boolean;
  /** village render density in RT px per tile (32 default; 24/16 kept for comparison) */
  villageDensity?: 16 | 24 | 32;
}

const FOV = 28;
const PITCH_WIDE = (48 * Math.PI) / 180;
/** portrait looks a bit more top-down so the island fills the tall screen */
const PITCH_TALL = (54 * Math.PI) / 180;
const PET_TAP_RADIUS_PX = 34;
/** Pet billboards lean back this much toward the camera (presence, less clipping). */
const PET_LEAN = (12 * Math.PI) / 180;
/** RT px per world unit: village texels are 16 px/tile; rooms are drawn at 32 px/unit */
const DEFAULT_DENSITY_VILLAGE = VILLAGE_DENSITY;
const DENSITY_ROOM = ROOM_DENSITY;
const MAX_YAW = (25 * Math.PI) / 180;
const TAP_SLOP = 7;
const CAMERA_MS = 600;
const WIPE_MS = 280;

const CATEGORY_COLOR: Record<string, string> = { saju: "#5b5fc7", meal: "#e2674f" };

interface CamState {
  x: number;
  y: number;
  z: number;
  dist: number;
  yaw: number;
}

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/** Inside the house only room activities play; outdoor ones (gardening, fishing…) are not mimed indoors. */
function roomActivityOf<T extends { spot: string }>(a: T | null | undefined): T | null {
  return a && a.spot.startsWith("room:") ? a : null;
}

function lotsSignature(layout: VillageLayout): string {
  return `L${layout.level}|` + layout.lots.map((l) => `${l.lotId}:${l.petId ?? "-"}:${l.houseKind}`).join("|");
}

/** Where a reaction plays: in the open room, on the village actor, or nowhere (unknown pet). */
export function routeReaction(mode: "village" | "room", roomPetId: number | null, petId: number, villagePetIds: readonly number[]): "room" | "village" | "noop" {
  if (mode === "room") return roomPetId === petId ? "room" : villagePetIds.includes(petId) ? "village" : "noop";
  return villagePetIds.includes(petId) ? "village" : "noop";
}

/** Burst particle per reaction kind (no particles under reduced motion is handled by Bursts). */
export function burstFor(kind: "happy" | "eat" | "drink" | "levelup"): BurstKind {
  return kind === "levelup" ? "star" : kind === "happy" ? "heart" : kind === "drink" ? "drop" : "food";
}

export { safeRoofAnchor };

export interface CamPhysicsState {
  x: number;
  z: number;
  vx: number;
  vz: number;
}

export interface CamBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

/** Step pan inertia and elastic edge-spring restoration back inside bounds. */
export function stepCameraPhysics(s: CamPhysicsState, b: CamBounds, rawDt: number, reducedMotion: boolean): void {
  const clampX = (v: number) => Math.max(b.minX, Math.min(b.maxX, Number.isFinite(v) ? v : 0));
  const clampZ = (v: number) => Math.max(b.minZ, Math.min(b.maxZ, Number.isFinite(v) ? v : 0));
  if (reducedMotion || rawDt <= 0) {
    s.x = clampX(s.x);
    s.z = clampZ(s.z);
    s.vx = 0;
    s.vz = 0;
    return;
  }
  const dt = Math.min(0.1, rawDt);
  s.x += (Number.isFinite(s.vx) ? s.vx : 0) * dt;
  s.z += (Number.isFinite(s.vz) ? s.vz : 0) * dt;

  const damp = Math.exp(-8.5 * dt);
  s.vx = Number.isFinite(s.vx) ? s.vx * damp : 0;
  s.vz = Number.isFinite(s.vz) ? s.vz * damp : 0;

  const spring = 120;
  const edgeDamp = Math.exp(-12 * dt);
  if (s.x < b.minX) {
    const err = b.minX - s.x;
    s.vx = (s.vx + err * spring * dt) * edgeDamp;
    if (err < 0.002 && Math.abs(s.vx) < 0.02) {
      s.x = b.minX;
      s.vx = 0;
    }
  } else if (s.x > b.maxX) {
    const err = b.maxX - s.x;
    s.vx = (s.vx + err * spring * dt) * edgeDamp;
    if (Math.abs(err) < 0.002 && Math.abs(s.vx) < 0.02) {
      s.x = b.maxX;
      s.vx = 0;
    }
  }
  if (s.z < b.minZ) {
    const err = b.minZ - s.z;
    s.vz = (s.vz + err * spring * dt) * edgeDamp;
    if (err < 0.002 && Math.abs(s.vz) < 0.02) {
      s.z = b.minZ;
      s.vz = 0;
    }
  } else if (s.z > b.maxZ) {
    const err = b.maxZ - s.z;
    s.vz = (s.vz + err * spring * dt) * edgeDamp;
    if (Math.abs(err) < 0.002 && Math.abs(s.vz) < 0.02) {
      s.z = b.maxZ;
      s.vz = 0;
    }
  }

  if (Math.abs(s.vx) < 0.01 && s.x >= b.minX && s.x <= b.maxX) s.vx = 0;
  if (Math.abs(s.vz) < 0.01 && s.z >= b.minZ && s.z <= b.maxZ) s.vz = 0;
}

export function isDoubleTap(
  prev: { x: number; y: number; atMs: number } | null,
  next: { x: number; y: number; atMs: number }
): boolean {
  if (!prev) return false;
  const dt = next.atMs - prev.atMs;
  if (dt < 0 || dt > 320) return false;
  return Math.hypot(next.x - prev.x, next.y - prev.y) <= 36;
}

export function formatPostcardCaption(date: Date, solarTermName: string): string {
  const k = new Date(date.getTime() + 9 * 3_600_000);
  const y = k.getUTCFullYear();
  const m = String(k.getUTCMonth() + 1).padStart(2, "0");
  const d = String(k.getUTCDate()).padStart(2, "0");
  return `별숲 섬 · ${y}.${m}.${d} · ${solarTermName}`;
}

/** Curved standing spots in front of the plaza notice board (clear of fountain at 0,0). */
export function plazaBoardGatherSpots(
  boardPos: { x: number; y: number; z: number },
  count: number
): { x: number; y: number; z: number }[] {
  const spots: { x: number; y: number; z: number }[] = [];
  for (let i = 0; i < count; i++) {
    const offset = (i - (count - 1) / 2) * 0.72;
    const arch = Math.abs(offset) * 0.14;
    spots.push({ x: boardPos.x + offset, y: boardPos.y, z: boardPos.z + 1.05 + arch });
  }
  return spots;
}

/** Route RoomWorld / studio sound tags into CozyAudio effects. */
export function routeDecorSound(
  audio: Pick<CozyAudio, "playPickup" | "playPlace" | "playRotate" | "playInvalid" | "playPop">,
  kind: string,
  fallbackItemId?: string
): void {
  const raw = kind.trim();
  const k = raw.toLowerCase();
  if (k === "pickup" || k === "pick_up" || k === "lift") {
    audio.playPickup();
    return;
  }
  if (k === "rotate" || k === "turn") {
    audio.playRotate();
    return;
  }
  if (k === "invalid" || k === "error" || k === "thud" || k === "reject") {
    audio.playInvalid();
    return;
  }
  if (k.startsWith("place:")) {
    audio.playPlace(raw.slice("place:".length) || fallbackItemId || "wood");
    return;
  }
  if (k === "place" || k === "drop" || k === "land") {
    audio.playPlace(fallbackItemId || "wood");
    return;
  }
  if (k === "wood" || k === "stone" || k === "ceramic" || k === "metal" || k === "fabric" || k === "water" || k === "grass") {
    audio.playPlace(k);
    return;
  }
  audio.playPop(0);
}

/** Smooth edge auto-pan velocity (world units/s) when dragging near visible canvas inset edges. */
export function computeEdgeAutoPan(
  cssX: number,
  cssY: number,
  width: number,
  height: number,
  insets: { top: number; right: number; bottom: number; left: number },
  maxSpeed: number,
  reducedMotion: boolean
): { vx: number; vz: number } {
  if (reducedMotion || maxSpeed <= 0 || width <= 1 || height <= 1) return { vx: 0, vz: 0 };
  if (cssX < 0 || cssY < 0 || cssX > width || cssY > height) return { vx: 0, vz: 0 };
  const left = insets.left;
  const right = width - insets.right;
  const top = insets.top;
  const bottom = height - insets.bottom;
  const visW = Math.max(1, right - left);
  const visH = Math.max(1, bottom - top);
  const margin = Math.min(56, Math.min(visW, visH) * 0.14);
  if (margin <= 1) return { vx: 0, vz: 0 };

  let sx = 0;
  if (cssX < left + margin) {
    const t = Math.max(0, Math.min(1, (left + margin - cssX) / margin));
    sx = -t * t;
  } else if (cssX > right - margin) {
    const t = Math.max(0, Math.min(1, (cssX - (right - margin)) / margin));
    sx = t * t;
  }

  let sz = 0;
  if (cssY < top + margin) {
    const t = Math.max(0, Math.min(1, (top + margin - cssY) / margin));
    sz = -t * t;
  } else if (cssY > bottom - margin) {
    const t = Math.max(0, Math.min(1, (cssY - (bottom - margin)) / margin));
    sz = t * t;
  }

  return { vx: sx * maxSpeed, vz: sz * maxSpeed };
}

/** Ground-plane world delta for two-finger pan inside decor studio (no pinch zoom / twist). */
export function computeTwoFingerPanWorld(
  dxMid: number,
  dyMid: number,
  camDist: number,
  camYaw: number,
  pitch: number,
  viewportHeight: number
): { dx: number; dz: number } {
  const t = Math.tan((FOV * Math.PI) / 360);
  const unitsPerPx = (2 * camDist * t) / Math.max(1, viewportHeight);
  const cy = Math.cos(camYaw);
  const sy = Math.sin(camYaw);
  const mx = -dxMid * unitsPerPx;
  const mz = (-dyMid * unitsPerPx) / Math.sin(pitch);
  return {
    dx: mx * cy + mz * sy,
    dz: -mx * sy + mz * cy,
  };
}

interface RoomDecorEngine {
  setDecorMode(on: boolean): void;
  setDecorDraft?(draft: DecorDraftDto): void;
  setDecorSelection?(key: string | null): void;
  setDecorCallbacks?(
    cbs: {
      onDragMove(e: DecorDragEvent | null): void;
      onDrop(e: DecorDragEvent): void;
      onPickUp(e: { scope: DecorScope; key: string; itemId: string; dragging: boolean }): void;
      onSound(kind: string, itemId?: string): void;
    } | null
  ): void;
  beginDecorDrag?(
    itemId: string,
    ray: THREE.Ray,
    pointer: { clientX: number; clientY: number; pointerId: number },
    rotation?: DecorRotation
  ): void;
  handleDecorPointerDown?(ray: THREE.Ray, pointer: { clientX: number; clientY: number; pointerId: number }): void;
  handleDecorPointerMove?(ray: THREE.Ray, pointer: { clientX: number; clientY: number; pointerId: number }): void;
  handleDecorPointerUp?(ray: THREE.Ray, pointer: { clientX: number; clientY: number; pointerId: number }): void;
  rotateDecorDrag?(): void;
  cancelDecorDrag?(): void;
  isDecorDragging?(): boolean;
  getDecorItemScreenAnchor?(
    key: string,
    camera: THREE.Camera,
    pipe: PixelPipeline,
    dpr: number
  ): { x: number; y: number; visible: boolean } | null;
}

export function createVillageEngine(canvas: HTMLCanvasElement, opts: VillageEngineOptions): VillageEngineApi {
  return new VillageEngine(canvas, opts);
}

class VillageEngine implements VillageEngineApi {
  private renderer: THREE.WebGLRenderer;
  /** pixel-art pipeline: low-res RT (1 RT px = 1 world texel), snapped ortho camera, outline blit */
  private pipe = new PixelPipeline();
  private camera = this.pipe.camera;
  private textures = new TextureRegistry();
  private world: VillageWorld;
  private densityVillage: number;
  private pets: VillagePets;
  private layout: VillageLayout | null = null;
  private lotsSig = "";
  private petInputs: VillagePetInput[] = [];
  private room: RoomWorld | null = null;
  private mode: "village" | "room" = "village";
  private villageVfx = new VfxPool();
  private roomVfx: VfxPool | null = null;
  private villageBursts: Bursts;
  private roomBursts: Bursts | null = null;
  private pickups = new WorldPickups();
  private dialogue: DialogueCoordinator;
  private audio = new CozyAudio();

  private override: TimePeriod | null = null;
  private lighting: LightingState;
  /** real sun: today's sunrise/sunset (from setSunTimes, else estimated for Seoul) */
  private sunTimes: { sunrise: Date; sunset: Date } | null = null;
  /** dev-clock aware time: { at: clock time when set, setAt: performance.now() then } */
  private clock: { at: number; setAt: number } | null = null;
  private sun: SunState | null = null;
  private weather = new WeatherState();
  private weatherInstant = true;
  /** the first real weather snaps in (no 3 s fade from "clear" on page load) */
  private weatherSet = false;
  private flash = new ThunderFlash();
  private lastLightingEval = 0;

  private cam: CamState = { x: 0, y: 0, z: 1, dist: 30, yaw: 0 };
  private camAnim: { from: CamState; to: CamState; t0: number; ms: number; done?: () => void } | null = null;
  private zoomStop: 0 | 1 = 0;
  /** Multi-step zoom (2026-12-10): integer pixel scales from one step wider than "far" to four steps closer. */
  private zoomLevel = 0;
  private savedVillageCam: CamState | null = null;

  private wipe: { mesh: THREE.Mesh; scene: THREE.Scene; cam: THREE.OrthographicCamera; mat: THREE.ShaderMaterial };
  private wipeAnim: { from: number; to: number; t0: number; ms: number; done: () => void } | null = null;

  private petTapCbs = new Set<(id: number) => void>();
  private houseTapCbs = new Set<(id: number) => void>();
  private emptyTapCbs = new Set<() => void>();
  private giftTapCbs = new Set<(giftId: number) => void>();
  private collectibleTapCbs = new Set<(id: number) => void>();
  private boardTapCbs = new Set<() => void>();
  private decorTileCbs = new Set<(x: number, y: number) => void>();
  private decorItemCbs = new Set<(key: string) => void>();
  private yardTileTapCbs = new Set<(x: number, z: number) => void>();
  private yardEditPetId: number | null = null;

  // ── v4.1 Decor Studio state ────────────────────────────────────────────────
  private decorDragMoveCbs = new Set<(e: DecorDragEvent | null) => void>();
  private decorDropCbs = new Set<(e: DecorDragEvent) => void>();
  private decorPickUpCbs = new Set<(e: { scope: DecorScope; key: string; itemId: string; dragging: boolean }) => void>();
  private decorScope: { scope: DecorScope; petId: number } | null = null;
  private preStudioState:
    | { mode: "village"; cam: CamState; zoomStop: 0 | 1 }
    | { mode: "room"; petId: number; cam: CamState }
    | null = null;
  private roomDrafts = new Map<number, DecorDraftDto>();
  private yardDrafts = new Map<number, DecorDraftDto>();
  private committedHouseDecor = new Map<
    number,
    { skinId: string; yard?: { itemId: string; x: number; z: number; rotation: number }[] }
  >();
  private roomSelectedKey: string | null = null;
  private yardSelectedKey: string | null = null;
  private yardDimCurrent = 0;
  private yardDimTarget = 0;
  private studioPanMid: { x: number; y: number } | null = null;
  private decorLastClient: { x: number; y: number } | null = null;
  private activeDecorPointerId: number | null = null;
  private globalMoveAttached = false;
  private roomDragPointerId: number | null = null;
  private roomPointerDownId: number | null = null;
  private roomLastDragItemId: string | null = null;
  private yardHiddenTimer: number | null = null;
  private yardPress: {
    pointerId: number;
    key: string;
    itemId: string;
    x: number;
    z: number;
    rotation: DecorRotation;
    sx: number;
    sy: number;
  } | null = null;
  private yardEmptyPress: { pointerId: number } | null = null;
  private yardDrag: {
    pointerId: number;
    itemId: string;
    sourceKey: string | null;
    originX: number;
    originZ: number;
    origRotation: DecorRotation;
    rotation: DecorRotation;
    lastX: number;
    lastZ: number;
    lastValid: boolean;
    overGrid: boolean;
    hasWorld: boolean;
    lastWorld: THREE.Vector3;
    startWorld: THREE.Vector3 | null;
  } | null = null;
  private plazaAnim: {
    t: number;
    walkDur: number;
    cheerDur: number;
    retDur: number;
    cheered: boolean;
    boardLook: { x: number; z: number };
    jarPos: THREE.Vector3;
    items: { actor: PetActor; from: THREE.Vector3; to: THREE.Vector3 }[];
    done: () => void;
  } | null = null;
  /** latest decor draft; owner = pet whose room it belongs to ("next" = the next room entered) */
  private draft: { owner: number | "next"; value: DecorDraft } | null = null;
  private decorMode = false;
  private anchorV = new THREE.Vector3();
  /** where a tall (phone) screen first looks: centroid of the pets' houses, else the plaza */
  private homeFocus = { x: 0, z: 1 };
  private userMovedCamera = false;
  private hoverPetId: number | null = null;
  private seasonInfo: { season: Season; solarTermKey: string; festivalId: string | null };
  private defaultMealCtx: { foods?: string[]; water?: WaterGaugeInfo | null } | null = null;
  private roomMealCtx = new Map<number, { foods?: string[]; water?: WaterGaugeInfo | null }>();
  private defaultSajuEl: string | null | undefined = undefined;
  private roomSajuEl = new Map<number, string | null>();
  private lastRoomSunKey = "";

  private pointers = new Map<number, { x: number; y: number; sx: number; sy: number; button: number; shift: boolean }>();
  private gesture: { dist: number; angle: number; zoomed: boolean } | null = null;
  private moved = false;
  private wheelAcc = 0;
  private camVel = { x: 0, z: 0 };
  private lastDragMs = 0;
  private lastNeutralTap: { x: number; y: number; atMs: number } | null = null;
  private raycaster = new THREE.Raycaster();
  private groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private ndc = new THREE.Vector2();

  private raf = 0;
  private lastMs = performance.now();
  private elapsed = 0;
  private disposed = false;
  private ro: ResizeObserver | null = null;
  private width = 1;
  private height = 1;
  private dprCap = 2;
  private dpr = 1;
  private fpsFrames = 0;
  private fpsAcc = 0;
  private slowSeconds = 0;
  private transitionToken = 0;

  constructor(private readonly canvas: HTMLCanvasElement, private readonly opts: VillageEngineOptions) {
    this.densityVillage = opts.villageDensity ?? DEFAULT_DENSITY_VILLAGE;
    setVillageTexScale(this.densityVillage === 32 ? 2 : 1);
    this.world = new VillageWorld();
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: "high-performance" });
    this.dpr = Math.min(window.devicePixelRatio || 1, this.dprCap);
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.autoClear = false;
    canvas.style.touchAction = "none";

    this.pets = new VillagePets(
      this.textures,
      {
      doorOf: (petId) => this.layout?.lots.find((l) => l.petId === petId)?.door ?? null,
      kindOf: (petId) => this.layout?.lots.find((l) => l.petId === petId)?.houseKind ?? null,
      roofOf: (petId) => {
        const lot = this.layout?.lots.find((l) => l.petId === petId);
        const h = lot ? this.world.props?.houses.get(lot.lotId) : null;
        return h ? safeRoofAnchor(h.center, h.kind) : null;
      },
      frontOf: (petId) => {
        const lot = this.layout?.lots.find((l) => l.petId === petId);
        const h = lot ? this.world.props?.houses.get(lot.lotId) : null;
        return h ? new THREE.Vector3(h.center.x, h.center.y + 1.0, h.center.z + 1.15) : null;
      },
    },
      this.densityVillage
    );
    this.world.scene.add(this.pets.group, this.villageVfx.root, this.pickups.group, this.houseSigns.group);
    this.villageBursts = new Bursts(this.world.scene);
    this.pets.setBursts(this.villageBursts);
    this.pets.setReducedMotion(!!opts.reducedMotion);
    this.dialogue = new DialogueCoordinator(this.pets.group, 1 / this.densityVillage, (_petId, species) => {
      this.audio.playPetVoice(species);
    });
    void ensurePixelFontLoaded();

    this.lighting = resolveLightingState(new Date(), "realtime");
    this.world.setLighting(this.lighting, true);
    const localSeason = computeLocalSeason(this.nowDate());
    this.seasonInfo = { season: localSeason.season, solarTermKey: localSeason.solarTerm.key, festivalId: localSeason.festivalId };
    this.world.setSeason(this.seasonInfo);
    this.updateSun(0, true);

    // circle wipe overlay
    const wipeMat = new THREE.ShaderMaterial({
      transparent: true,
      depthTest: false,
      depthWrite: false,
      uniforms: { uR: { value: 2 }, uColor: { value: new THREE.Color("#4f8a6b") }, uAspect: { value: 1 } },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      fragmentShader: `
        uniform float uR; uniform vec3 uColor; uniform float uAspect; varying vec2 vUv;
        void main(){
          vec2 p = (vUv - 0.5) * vec2(uAspect, 1.0);
          float d = length(p);
          // pixel-stepped edge
          float a = step(uR, d);
          if (a < 0.5) discard;
          gl_FragColor = vec4(uColor, 1.0);
          #include <colorspace_fragment>
        }`,
    });
    const wipeScene = new THREE.Scene();
    const wipeMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), wipeMat);
    wipeMesh.frustumCulled = false;
    wipeScene.add(wipeMesh);
    this.wipe = { mesh: wipeMesh, scene: wipeScene, cam: new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), mat: wipeMat };

    this.setVillagePets([]);
    this.resize();
    this.cam = this.homeCam();

    canvas.addEventListener("pointerdown", this.onDown);
    canvas.addEventListener("pointermove", this.onMove);
    window.addEventListener("pointerup", this.onUp);
    window.addEventListener("pointercancel", this.onUp);
    canvas.addEventListener("wheel", this.onWheel, { passive: false });
    canvas.addEventListener("contextmenu", this.onContext);
    if (typeof ResizeObserver !== "undefined") {
      this.ro = new ResizeObserver(() => this.resize());
      this.ro.observe(canvas);
    }
    window.addEventListener("resize", this.resize);
    this.raf = requestAnimationFrame(this.tick);
  }

  /* ───────────────────────── public API ───────────────────────── */

  setVillagePets(pets: VillagePetInput[]): void {
    if (this.disposed) return;
    const first = this.layout === null;
    this.petInputs = pets.map((p) => ({ ...p }));
    const layout = buildVillageLayout(this.petInputs, this.villageLevel);
    const sig = lotsSignature(layout);
    if (sig !== this.lotsSig) {
      this.lotsSig = sig;
      this.layout = layout;
      setActivityLayout(layout);
      this.world.build(layout);
      this.pets.setLayout(layout);
      this.pets.relayout();
      const doors = new Map<number, THREE.Vector3>();
      this.world.props?.houses.forEach((h) => {
        if (h.petId !== null) doors.set(h.petId, h.door);
      });
      this.pickups.setLayout(layout, doors);
    }
    this.pets.setPets(this.petInputs, !first);
    if (this.world.props) this.houseSigns.update(this.world.props.houses.values(), this.petInputs);
    this.dialogue.setPets(this.petInputs);
    this.updateHomeFocus();
    if (this.room) {
      const me = this.petInputs.find((p) => p.id === this.room!.petId);
      if (me) {
        this.room.setPetAppearance(me);
        this.room.setRoutine(me.routineSlot, true);
        this.room.setActivity(roomActivityOf(me.activity));
      }
    }
  }

  private updateHomeFocus(): void {
    const houses = this.layout?.lots.filter((l) => l.petId !== null).map((l) => this.world.props?.houses.get(l.lotId)?.center) ?? [];
    const pts = houses.filter((h): h is THREE.Vector3 => !!h);
    const next = pts.length ? { x: pts.reduce((a, p) => a + p.x, 0) / pts.length, z: pts.reduce((a, p) => a + p.z, 0) / pts.length + 4.2 } : { x: 0, z: 1 };
    const changed = Math.abs(next.x - this.homeFocus.x) + Math.abs(next.z - this.homeFocus.z) > 0.01;
    this.homeFocus = next;
    if (changed && !this.userMovedCamera && this.mode === "village" && !this.camAnim) this.cam = this.homeCam();
  }

  focusHouse(petId: number): Promise<void> {
    if (this.mode !== "village") return Promise.resolve();
    const lot = this.layout?.lots.find((l) => l.petId === petId);
    const house = lot ? this.world.props?.houses.get(lot.lotId) : null;
    const target = house ? house.center : this.pets.get(petId)?.group.position;
    if (!target) return Promise.resolve();
    this.zoomStop = 1;
    this.zoomLevel = this.zoomStop;
    this.pets.showTag(petId);
    return this.animateCam({ x: target.x, y: target.y, z: target.z + 0.9, dist: this.nearDist(), yaw: 0 }, CAMERA_MS);
  }

  /**
   * Camera glides to the pet's door (600 ms), then the room replaces the village and the
   * promise resolves — the app shell finishes its circular wipe at that moment.
   */
  async enterRoom(petId: number): Promise<void> {
    return this.enterRoomInternal(petId, this.decorMode);
  }

  private async enterRoomInternal(
    petId: number,
    withDecor: boolean,
    restoreCam?: CamState
  ): Promise<void> {
    if (this.disposed) return;
    this.cancelPlazaCelebration();
    if (this.yardEditPetId !== null) {
      this.world.props?.setYardEditMode(null);
      this.yardEditPetId = null;
    }
    const input = this.petInputs.find((p) => p.id === petId);
    if (!input) return;
    if (this.mode === "room" && this.room?.petId === petId) return;
    const token = ++this.transitionToken;
    this.props()?.skipBuild();
    if (this.mode === "village" && !restoreCam) {
      this.savedVillageCam = { ...this.cam };
      const lot = this.layout?.lots.find((l) => l.petId === petId);
      const house = lot ? this.world.props?.houses.get(lot.lotId) : null;
      const door = house?.door ?? this.pets.get(petId)?.group.position;
      if (door) {
        // dive right up to the door: the swap to the room reads as walking in, not as a cut
        const to = { x: door.x, y: door.y + 0.4, z: door.z - 0.2, dist: this.nearDist() * 0.28, yaw: 0 };
        if (this.opts.builtInWipe) {
          await Promise.all([this.animateCam(to, CAMERA_MS), this.delay(400).then(() => this.wipeIfBuiltIn(true, input.category))]);
        } else await this.animateCam(to, CAMERA_MS);
      }
    }
    if (token !== this.transitionToken || this.disposed) return;
    this.disposeRoom();
    this.lastRoomSunKey = "";
    this.room = new RoomWorld(input, { textures: this.textures, reducedMotion: this.opts.reducedMotion }, CATEGORY_COLOR[input.category] ?? "#4f8a6b");
    this.room.setReducedMotion(this.opts.reducedMotion);
    if (this.world.skyColor) {
      this.room.setSun({ sky: this.world.skyColor }, this.weather.mix);
    }
    const cachedMeal = this.roomMealCtx.get(petId) ?? this.defaultMealCtx;
    if (cachedMeal) this.room.setMealContext(cachedMeal);
    const cachedSaju = this.roomSajuEl.has(petId) ? this.roomSajuEl.get(petId)! : this.defaultSajuEl;
    if (cachedSaju !== undefined) this.room.setSajuElement(cachedSaju);

    const studioActiveHere = this.decorScope?.scope === "room" && this.decorScope.petId === petId;
    const queuedStudioDraft = this.roomDrafts.get(petId);
    if (queuedStudioDraft) {
      const legacyDraft: DecorDraft = {
        themeId: queuedStudioDraft.themeId ?? null,
        items: queuedStudioDraft.items.map((i) => ({ ...i })),
      };
      this.draft = { owner: petId, value: legacyDraft };
      const rExt = this.room as unknown as RoomDecorEngine;
      if (rExt.setDecorDraft) rExt.setDecorDraft(queuedStudioDraft);
      else this.room.setDraft(legacyDraft);
    } else if (this.draft && (this.draft.owner === "next" || this.draft.owner === petId)) {
      this.draft.owner = petId;
      this.room.setDraft(this.draft.value);
    }

    const enableDecor = studioActiveHere || (withDecor && this.decorScope === null);
    if (enableDecor) {
      this.decorMode = true;
      this.bindRoomDecorCallbacks(this.room);
      this.room.setDecorMode(true);
      if (this.roomSelectedKey) {
        const rExt = this.room as unknown as RoomDecorEngine;
        if (rExt.setDecorSelection) rExt.setDecorSelection(this.roomSelectedKey);
        else this.room.select(this.roomSelectedKey);
      }
    }
    this.roomVfx = new VfxPool();
    this.room.scene.add(this.roomVfx.root);
    this.roomBursts = new Bursts(this.room.scene);
    this.room.setBursts(this.roomBursts);
    this.room.setActivity(roomActivityOf(input.activity));
    this.mode = "room";
    this.camAnim = null;
    this.cam = restoreCam ? { ...restoreCam } : this.roomCam(enableDecor);
    if (this.opts.builtInWipe) await this.wipeIfBuiltIn(false, input.category);
  }

  /** Room → village: the door view returns instantly, then the camera glides back (600 ms). */
  async exitRoom(): Promise<void> {
    if (this.mode !== "room" || this.disposed) return;
    const token = ++this.transitionToken;
    const petId = this.room?.petId;
    const input = this.petInputs.find((p) => p.id === petId);
    if (this.opts.builtInWipe) await this.wipeIfBuiltIn(true, input?.category ?? "");
    if (token !== this.transitionToken || this.disposed) return;
    this.disposeRoom();
    this.decorMode = false;
    this.mode = "village";
    const lot = this.layout?.lots.find((l) => l.petId === petId);
    const house = lot ? this.world.props?.houses.get(lot.lotId) : null;
    const back = this.savedVillageCam ?? this.homeCam();
    if (house && !this.opts.reducedMotion) {
      this.cam = { x: house.door.x, y: house.door.y + 0.4, z: house.door.z - 0.2, dist: this.nearDist() * 0.28, yaw: 0 };
      if (this.opts.builtInWipe) void this.wipeIfBuiltIn(false, input?.category ?? "");
      await this.animateCam(back, CAMERA_MS);
    } else {
      this.cam = { ...back };
      if (this.opts.builtInWipe) await this.wipeIfBuiltIn(false, input?.category ?? "");
    }
  }

  private delay(ms: number): Promise<void> {
    return new Promise((r) => setTimeout(r, this.opts.reducedMotion ? 0 : ms));
  }

  private async wipeIfBuiltIn(close: boolean, category: string): Promise<void> {
    if (!this.opts.builtInWipe) return;
    this.wipe.mat.uniforms.uColor.value.set(CATEGORY_COLOR[category] ?? "#4f8a6b");
    await this.runWipe(close);
  }

  private props() {
    return this.world.props;
  }

  /* ───────── anchors, pan, house build ───────── */

  /** Pet foot position in canvas CSS pixels (cheap; call every rAF). */
  getPetScreenAnchor(petId: number): { x: number; y: number; visible: boolean; radius: number } | null {
    const actor = this.mode === "room" ? (this.room?.petId === petId ? this.room.actor : null) : this.pets.get(petId);
    if (!actor) return null;
    if (this.mode === "village" && this.pets.isInside(petId)) return { x: 0, y: 0, visible: false, radius: 0 };
    const body = actor.getBodyWorld();
    const c = this.anchorV.copy(body.center).project(this.camera);
    const { x, y } = this.pipe.ndcToCss(c.x, c.y, this.dpr);
    const t = body.top.project(this.camera);
    const b = body.bottom.project(this.camera);
    const ty = this.pipe.ndcToCss(t.x, t.y, this.dpr).y;
    const by = this.pipe.ndcToCss(b.x, b.y, this.dpr).y;
    const radius = Math.abs(by - ty) / 2;
    const visible = c.z < 1 && x >= 0 && y >= 0 && x <= this.width && y <= this.height;
    return { x, y, visible, radius };
  }

  /** Pan so the pet's body centre sits at (centre, screenYRatio × height). Ortho → exact linear solve. */
  panToPet(petId: number, screenYRatio = 0.45): Promise<void> {
    if (this.mode !== "village") return Promise.resolve();
    const actor = this.pets.get(petId);
    if (!actor) return Promise.resolve();
    const to = this.clampCam(this.camForBodyAt(actor.getBodyWorld().center, screenYRatio), true);
    this.pets.showTag(petId);
    return this.animateCam(to, 300);
  }

  /**
   * Camera state (same dist/yaw) that puts world point `p` at screen (W/2, ratio·H).
   * In an orthographic view a ground move of the target shifts every point linearly:
   * Δscreen-x = Δright/unitsPerPx, Δscreen-y = Δforward·sin(pitch)/unitsPerPx.
   */
  private camForBodyAt(p: THREE.Vector3, ratio: number): CamState {
    // keep the zoom an in-flight animation is heading to (a pan must never strand the camera
    // between zoom stops — that would leave a non-integer pixel scale)
    const base = this.camAnim ? { ...this.cam, dist: this.camAnim.to.dist, yaw: this.camAnim.to.yaw } : this.cam;
    const t = Math.tan((FOV * Math.PI) / 360);
    const upp = (2 * base.dist * t) / Math.max(1, this.height); // world units per CSS px
    // ratio is measured inside the visible area; the camera already centres the target there
    const tgt = panTargetFor(base, p, ratio, this.pitch, this.visH * upp);
    return { ...base, x: tgt.x, z: tgt.z };
  }

  private focusPetId: number | null = null;

  /** Current pixel density (RT px per world unit) of the active scene, for voxel pets. */
  get pixelDensity(): number {
    return this.mode === "room" ? DENSITY_ROOM : this.densityVillage;
  }

  setPetFocus(petId: number | null): void {
    this.focusPetId = petId;
    this.pets.setFocus(petId);
    this.pipe.setFocusDim(petId !== null ? 0.12 : 0);
  }

  /** Adoption: the pet's house pops up floor → walls → roof (1.6 s, tap to skip). */
  async playHouseBuild(petId: number): Promise<void> {
    if (this.disposed || this.mode !== "village") return;
    const lot = this.layout?.lots.find((l) => l.petId === petId);
    const props = this.props();
    if (!lot || !props) return;
    const house = props.houses.get(lot.lotId);
    const p = props.playBuild(lot.lotId, this.opts.reducedMotion);
    if (house && !this.opts.reducedMotion) {
      const c = house.center;
      for (const k of [0.3, 0.8, 1.3])
        setTimeout(() => {
          if (!this.disposed && props.building) this.villageBursts.spawn(new THREE.Vector3(c.x, c.y + 0.3, c.z + 1.2), "dust", false);
        }, k * 1000);
    }
    await p;
  }

  /* ───────── decorating ───────── */

  setDecorMode(on: boolean): void {
    this.decorMode = on;
    if (this.room) {
      this.room.setDecorMode(on);
      void this.animateCam(this.roomCam(on), 250);
    }
  }

  setDecorGhost(g: DecorGhost | null): void {
    this.room?.setGhost(g);
  }

  setDecorPreview(draft: DecorDraft): void {
    const prev = this.draft?.value.items ?? [];
    const value: DecorDraft = { themeId: draft.themeId, items: draft.items.map((i) => ({ ...i })) };
    this.draft = { owner: this.room ? this.room.petId : "next", value };
    this.room?.setDraft(value);
    if (this.room && this.decorMode) {
      const changed = value.items.find((it) => {
        const old = prev.find((p) => p.key === it.key);
        return !old || old.x !== it.x || old.y !== it.y || old.rotation !== it.rotation;
      });
      if (changed) {
        this.audio.playPop(value.items.length);
        this.audio.playFoley(changed.itemId);
      }
    }
  }

  selectDecorItem(key: string | null): void {
    this.room?.select(key);
    if (key) this.audio.playPop(0);
  }

  /* ───────── 꾸미기 스튜디오 v4.1 ───────── */

  private roomDecor(): (RoomWorld & RoomDecorEngine) | null {
    return this.room as unknown as (RoomWorld & RoomDecorEngine) | null;
  }

  private bindRoomDecorCallbacks(room: RoomWorld): void {
    const ext = room as unknown as RoomDecorEngine;
    ext.setDecorCallbacks?.({
      onDragMove: (e) => {
        if (!e && this.roomDragPointerId === null) return this.emitDecorDragMove(null);
        this.emitDecorDragMove(e);
      },
      onDrop: (e) => {
        this.detachGlobalDecorMove();
        this.releasePointerSafe(this.roomDragPointerId ?? this.roomPointerDownId ?? this.activeDecorPointerId);
        this.roomDragPointerId = null;
        this.roomPointerDownId = null;
        this.activeDecorPointerId = null;
        this.roomLastDragItemId = null;
        this.decorDropCbs.forEach((cb) => cb(e));
      },
      onPickUp: (e) => {
        if (e.dragging) {
          this.roomDragPointerId = this.roomPointerDownId;
          this.roomLastDragItemId = e.itemId;
        }
        this.decorPickUpCbs.forEach((cb) => cb(e));
      },
      onSound: (kind, itemId) => {
        routeDecorSound(this.audio, kind, itemId ?? this.roomLastDragItemId ?? undefined);
      },
    });
  }

  private emitDecorDragMove(e: DecorDragEvent | null): void {
    this.decorDragMoveCbs.forEach((cb) => cb(e));
  }

  private attachGlobalDecorMove(): void {
    if (this.globalMoveAttached) return;
    window.addEventListener("pointermove", this.onGlobalDecorMove);
    this.globalMoveAttached = true;
  }

  private detachGlobalDecorMove(): void {
    if (!this.globalMoveAttached) return;
    window.removeEventListener("pointermove", this.onGlobalDecorMove);
    this.globalMoveAttached = false;
  }

  private releasePointerSafe(pointerId: number | null): void {
    if (pointerId === null) return;
    try {
      if (this.canvas.hasPointerCapture?.(pointerId)) {
        this.canvas.releasePointerCapture(pointerId);
      }
    } catch {
      /* ignore */
    }
  }

  private rayFromClient(clientX: number, clientY: number): THREE.Ray {
    const rect = this.canvas.getBoundingClientRect();
    const cssX = clientX - rect.left;
    const cssY = clientY - rect.top;
    const n = this.pipe.cssToNdc(cssX, cssY, this.dpr);
    this.ndc.set(n.x, n.y);
    this.raycaster.setFromCamera(this.ndc, this.camera);
    return this.raycaster.ray;
  }

  private isAnyDecorDragging(): boolean {
    if (this.yardDrag !== null) return true;
    if (this.roomDragPointerId !== null) return true;
    return this.roomDecor()?.isDecorDragging?.() ?? false;
  }

  private clearActiveDecorGestures(): void {
    this.detachGlobalDecorMove();
    this.releasePointerSafe(this.activeDecorPointerId ?? this.yardDrag?.pointerId ?? this.roomDragPointerId ?? this.roomPointerDownId);
    this.activeDecorPointerId = null;
    this.roomDragPointerId = null;
    this.roomPointerDownId = null;
    this.roomLastDragItemId = null;
    this.studioPanMid = null;
    this.decorLastClient = null;
    this.yardPress = null;
    this.yardEmptyPress = null;
    if (this.yardHiddenTimer !== null) {
      window.clearTimeout(this.yardHiddenTimer);
      this.yardHiddenTimer = null;
    }
    this.yardDrag = null;
    this.world.props?.setYardGhost(null);
    this.world.props?.setYardHiddenKey(null);
  }

  setDecorScope(s: { scope: DecorScope; petId: number } | null): void {
    if (this.disposed) return;
    const prevScope = this.decorScope;
    if (prevScope === null && s === null) return;
    if (prevScope && s && prevScope.scope === s.scope && prevScope.petId === s.petId) return;

    this.cancelDecorDrag();
    this.clearActiveDecorGestures();
    this.roomSelectedKey = null;
    this.yardSelectedKey = null;

    if (s !== null && prevScope === null) {
      this.preStudioState =
        this.mode === "room" && this.room
          ? { mode: "room", petId: this.room.petId, cam: { ...this.cam } }
          : { mode: "village", cam: { ...this.cam }, zoomStop: this.zoomStop };
    }

    if (s === null) {
      const pre = this.preStudioState;
      this.preStudioState = null;
      this.decorScope = null;
      this.decorMode = false;
      this.yardDimTarget = 0;
      if (this.opts.reducedMotion) {
        this.yardDimCurrent = 0;
        if (this.focusPetId === null) this.pipe.setFocusDim(0);
      }
      if (this.yardEditPetId !== null) {
        this.world.props?.setYardEditMode(null);
        this.yardEditPetId = null;
      }
      this.world.props?.setYardSelection(null);
      this.yardDrafts.clear();
      this.roomDrafts.clear();
      this.transitionToken++;

      if (pre?.mode === "room") {
        if (this.mode === "room" && this.room?.petId === pre.petId) {
          this.room.setDecorMode(false);
          this.roomDecor()?.setDecorCallbacks?.(null);
          void this.animateCam(pre.cam, 280);
        } else {
          void this.enterRoomInternal(pre.petId, false, pre.cam);
        }
        return;
      }

      if (pre?.mode === "village") {
        if (this.mode === "room") {
          this.savedVillageCam = { ...pre.cam };
          this.zoomStop = pre.zoomStop;
          this.zoomLevel = this.zoomStop;
          void this.exitRoom();
        } else {
          this.zoomStop = pre.zoomStop;
          this.zoomLevel = this.zoomStop;
          void this.animateCam(pre.cam, 380);
        }
        return;
      }

      if (this.room) {
        this.room.setDecorMode(false);
        this.roomDecor()?.setDecorCallbacks?.(null);
      }
      return;
    }

    this.decorScope = { scope: s.scope, petId: s.petId };
    this.decorMode = true;

    if (s.scope === "room") {
      this.yardDimTarget = 0;
      if (this.opts.reducedMotion) {
        this.yardDimCurrent = 0;
        if (this.focusPetId === null) this.pipe.setFocusDim(0);
      }
      if (this.yardEditPetId !== null) {
        this.world.props?.setYardEditMode(null);
        this.yardEditPetId = null;
      }
      this.world.props?.setYardSelection(null);
      if (this.mode === "room" && this.room?.petId === s.petId) {
        const queued = this.roomDrafts.get(s.petId);
        if (queued) this.setDecorDraft(queued);
        this.bindRoomDecorCallbacks(this.room);
        this.room.setDecorMode(true);
        void this.animateCam(this.roomCam(true), 250);
      } else {
        void this.enterRoomInternal(s.petId, true);
      }
      return;
    }

    // s.scope === "yard"
    this.transitionToken++;
    if (this.mode === "room") {
      this.roomDecor()?.setDecorCallbacks?.(null);
      this.disposeRoom();
      this.mode = "village";
    }
    this.yardEditPetId = s.petId;
    this.world.props?.setYardEditMode(s.petId);
    const cachedDraft = this.yardDrafts.get(s.petId);
    if (cachedDraft) {
      const fallbackSkin = this.world.getHouseSkinId(s.petId);
      this.world.setHouseDecor(
        s.petId,
        {
          skinId: cachedDraft.skinId ?? fallbackSkin,
          yard: cachedDraft.items.map((it) => ({
            key: it.key,
            itemId: it.itemId,
            x: it.x,
            z: it.y,
            rotation: it.rotation,
          })),
        },
        { animate: false, crossFade: false, reducedMotion: this.opts.reducedMotion }
      );
    }
    this.yardDimTarget = 0.15;
    if (this.opts.reducedMotion) this.yardDimCurrent = 0.15;
    const focusCam = this.yardStudioCam(s.petId);
    if (focusCam) void this.animateCam(focusCam, 420);
  }

  setDecorDraft(draft: DecorDraftDto): void {
    if (this.disposed) return;
    const clone: DecorDraftDto = {
      scope: draft.scope,
      petId: draft.petId,
      items: draft.items.map((i) => ({ ...i })),
      themeId: draft.themeId,
      skinId: draft.skinId,
    };

    if (clone.scope === "room") {
      this.roomDrafts.set(clone.petId, clone);
      const legacyDraft: DecorDraft = {
        themeId: clone.themeId ?? null,
        items: clone.items.map((i) => ({ ...i })),
      };
      this.draft = { owner: clone.petId, value: legacyDraft };
      if (this.room && this.room.petId === clone.petId) {
        const rExt = this.roomDecor();
        if (rExt?.setDecorDraft) rExt.setDecorDraft(clone);
        else this.room.setDraft(legacyDraft);
      }
      return;
    }

    const prevSkin = this.world.getHouseSkinId(clone.petId);
    const nextSkin = clone.skinId ?? prevSkin;
    this.yardDrafts.set(clone.petId, clone);
    if (this.yardHiddenTimer !== null) {
      window.clearTimeout(this.yardHiddenTimer);
      this.yardHiddenTimer = null;
    }
    this.world.props?.setYardHiddenKey(null);
    const rm = this.opts.reducedMotion;
    this.world.setHouseDecor(
      clone.petId,
      {
        skinId: nextSkin,
        yard: clone.items.map((it) => ({
          key: it.key,
          itemId: it.itemId,
          x: it.x,
          z: it.y,
          rotation: it.rotation,
        })),
      },
      {
        animate: !rm,
        crossFade: !rm,
        reducedMotion: rm,
        onLand: (worldPos, itemId) => {
          this.villageBursts.spawn(worldPos.clone().add(new THREE.Vector3(0, 0.14, 0)), "dust", rm);
          this.audio.playPlace(itemId);
        },
      }
    );
    if (nextSkin !== prevSkin) {
      this.audio.playPop(3);
    }
    if (this.yardSelectedKey) {
      if (clone.items.some((it) => it.key === this.yardSelectedKey)) {
        this.world.props?.setYardSelection(this.yardSelectedKey);
      } else {
        this.yardSelectedKey = null;
        this.world.props?.setYardSelection(null);
      }
    }
  }

  beginDecorDrag(
    itemId: string,
    pointer: { clientX: number; clientY: number; pointerId: number },
    rotation: DecorRotation = 0
  ): void {
    if (this.disposed || !this.decorScope) return;
    this.audio.unlock();
    this.cancelDecorDrag();
    this.activeDecorPointerId = pointer.pointerId;
    this.decorLastClient = { x: pointer.clientX, y: pointer.clientY };
    try {
      this.canvas.setPointerCapture?.(pointer.pointerId);
    } catch {
      /* ignore when initiated on DOM element */
    }
    this.attachGlobalDecorMove();

    const ray = this.rayFromClient(pointer.clientX, pointer.clientY);
    if (this.decorScope.scope === "room") {
      const rExt = this.roomDecor();
      if (rExt?.beginDecorDrag) {
        this.roomDragPointerId = pointer.pointerId;
        this.roomLastDragItemId = itemId;
        this.bindRoomDecorCallbacks(rExt);
        rExt.beginDecorDrag(itemId, ray, pointer, rotation);
      }
      return;
    }

    this.setDecorSelection(null);
    this.audio.playPickup();
    this.yardDrag = {
      pointerId: pointer.pointerId,
      itemId,
      sourceKey: null,
      originX: 0,
      originZ: 0,
      origRotation: rotation,
      rotation,
      lastX: 1,
      lastZ: 0,
      lastValid: false,
      overGrid: false,
      hasWorld: false,
      lastWorld: new THREE.Vector3(),
      startWorld: null,
    };
    this.updateYardDragAt(pointer.clientX, pointer.clientY);
  }

  rotateDecorDrag(): void {
    if (this.disposed || !this.decorScope) return;
    if (this.decorScope.scope === "room") {
      this.roomDecor()?.rotateDecorDrag?.();
      return;
    }
    if (this.yardDrag) {
      this.yardDrag.rotation = (((this.yardDrag.rotation + 90) % 360) as DecorRotation);
      this.audio.playRotate();
      if (this.decorLastClient) {
        this.updateYardDragAt(this.decorLastClient.x, this.decorLastClient.y);
      } else if (this.yardDrag.overGrid) {
        const items = this.currentYardDraftItems(this.decorScope.petId);
        const valid = isYardPlacementValid(items, {
          itemId: this.yardDrag.itemId,
          x: this.yardDrag.lastX,
          y: this.yardDrag.lastZ,
          rotation: this.yardDrag.rotation,
          ignoreKey: this.yardDrag.sourceKey,
        });
        this.yardDrag.lastValid = valid;
        this.world.props?.setYardGhost(
          {
            itemId: this.yardDrag.itemId,
            x: this.yardDrag.lastX,
            z: this.yardDrag.lastZ,
            rotation: this.yardDrag.rotation,
            valid,
          },
          this.opts.reducedMotion
        );
      }
      return;
    }
    if (this.yardSelectedKey) {
      const items = this.currentYardDraftItems(this.decorScope.petId);
      const sel = items.find((it) => it.key === this.yardSelectedKey);
      if (sel) {
        const nextRot = (((sel.rotation + 90) % 360) as DecorRotation);
        this.world.props?.rotateYardItemPreview(sel.key, nextRot);
        this.audio.playRotate();
      }
    }
  }

  cancelDecorDrag(): void {
    if (this.disposed) return;
    this.detachGlobalDecorMove();
    this.releasePointerSafe(this.activeDecorPointerId ?? this.yardDrag?.pointerId ?? this.roomDragPointerId);
    this.activeDecorPointerId = null;
    this.decorLastClient = null;
    this.yardPress = null;

    if (this.decorScope?.scope === "room") {
      this.roomDragPointerId = null;
      this.roomLastDragItemId = null;
      this.roomDecor()?.cancelDecorDrag?.();
      this.emitDecorDragMove(null);
      return;
    }

    if (this.yardDrag) {
      this.yardDrag = null;
      this.world.props?.setYardGhost(null);
      this.world.props?.setYardHiddenKey(null);
      this.emitDecorDragMove(null);
    }
  }

  onDecorDragMove(cb: (e: DecorDragEvent | null) => void): () => void {
    this.decorDragMoveCbs.add(cb);
    return () => this.decorDragMoveCbs.delete(cb);
  }

  onDecorDrop(cb: (e: DecorDragEvent) => void): () => void {
    this.decorDropCbs.add(cb);
    return () => this.decorDropCbs.delete(cb);
  }

  onDecorPickUp(cb: (e: { scope: DecorScope; key: string; itemId: string; dragging: boolean }) => void): () => void {
    this.decorPickUpCbs.add(cb);
    return () => this.decorPickUpCbs.delete(cb);
  }

  setDecorSelection(key: string | null): void {
    if (this.disposed) return;
    if (this.decorScope?.scope === "yard") {
      this.yardSelectedKey = key;
      this.world.props?.setYardSelection(key);
      return;
    }
    this.roomSelectedKey = key;
    const rExt = this.roomDecor();
    if (rExt?.setDecorSelection) rExt.setDecorSelection(key);
    else this.room?.select(key);
  }

  getDecorItemScreenAnchor(key: string): { x: number; y: number; visible: boolean } | null {
    if (this.disposed) return null;
    if (this.mode === "room" && this.room) {
      return this.roomDecor()?.getDecorItemScreenAnchor?.(key, this.camera, this.pipe, this.dpr) ?? null;
    }
    const worldPt = this.world.props?.getYardItemAnchorWorld(key);
    if (!worldPt) return null;
    const proj = this.anchorV.copy(worldPt).project(this.camera);
    if (proj.z > 1) return { x: 0, y: 0, visible: false };
    const { x, y } = this.pipe.ndcToCss(proj.x, proj.y, this.dpr);
    const visible = x >= 0 && y >= 0 && x <= this.width && y <= this.height;
    return { x, y, visible };
  }

  private currentYardDraftItems(petId: number) {
    const cached = this.yardDrafts.get(petId);
    if (cached) return cached.items;
    const committed = this.committedHouseDecor.get(petId);
    return (committed?.yard ?? []).map((it, idx) => ({
      key: `committed:${idx}`,
      itemId: it.itemId,
      x: Math.max(0, Math.min(YARD_COLS - 1, Math.round(it.x))),
      y: Math.max(0, Math.min(YARD_ROWS - 1, Math.round(it.z))),
      rotation: ((((Number(it.rotation) || 0) % 360) + 360) % 360) as DecorRotation,
    }));
  }

  private updateYardDragAt(clientX: number, clientY: number): void {
    const d = this.yardDrag;
    const scope = this.decorScope;
    if (!d || !scope || scope.scope !== "yard") return;
    this.decorLastClient = { x: clientX, y: clientY };
    const ray = this.rayFromClient(clientX, clientY);
    const tileHit = this.world.props?.pickYardTile(ray) ?? null;
    if (!tileHit) {
      d.overGrid = false;
      d.lastValid = false;
      this.world.props?.setYardGhost(null);
      this.emitDecorDragMove(null);
      return;
    }
    d.overGrid = true;
    d.hasWorld = true;
    d.lastWorld.copy(tileHit.world);
    const items = this.currentYardDraftItems(scope.petId);
    const valid = isYardPlacementValid(items, {
      itemId: d.itemId,
      x: tileHit.x,
      y: tileHit.z,
      rotation: d.rotation,
      ignoreKey: d.sourceKey,
    });
    d.lastX = tileHit.x;
    d.lastZ = tileHit.z;
    d.lastValid = valid;
    this.world.props?.setYardGhost(
      {
        itemId: d.itemId,
        x: tileHit.x,
        z: tileHit.z,
        rotation: d.rotation,
        valid,
      },
      this.opts.reducedMotion
    );
    this.emitDecorDragMove({
      scope: "yard",
      itemId: d.itemId,
      sourceKey: d.sourceKey,
      x: tileHit.x,
      y: tileHit.z,
      rotation: d.rotation,
      valid,
      clientX,
      clientY,
    });
  }

  private onGlobalDecorMove = (e: PointerEvent) => {
    if (this.disposed || !this.decorScope) return;
    if (this.activeDecorPointerId !== null && e.pointerId !== this.activeDecorPointerId) return;
    this.decorLastClient = { x: e.clientX, y: e.clientY };
    if (this.decorScope.scope === "room") {
      const ray = this.rayFromClient(e.clientX, e.clientY);
      this.roomDecor()?.handleDecorPointerMove?.(ray, {
        clientX: e.clientX,
        clientY: e.clientY,
        pointerId: e.pointerId,
      });
      return;
    }
    this.updateYardDragAt(e.clientX, e.clientY);
  };

  onDecorTileTap(cb: (x: number, y: number) => void): () => void {
    this.decorTileCbs.add(cb);
    return () => this.decorTileCbs.delete(cb);
  }

  onDecorItemTap(cb: (key: string) => void): () => void {
    this.decorItemCbs.add(cb);
    return () => this.decorItemCbs.delete(cb);
  }

  onPetTap(cb: (petId: number) => void): () => void {
    this.petTapCbs.add(cb);
    return () => this.petTapCbs.delete(cb);
  }
  onHouseTap(cb: (petId: number) => void): () => void {
    this.houseTapCbs.add(cb);
    return () => this.houseTapCbs.delete(cb);
  }
  onEmptyLotTap(cb: () => void): () => void {
    this.emptyTapCbs.add(cb);
    return () => this.emptyTapCbs.delete(cb);
  }

  setTimeOverride(period: TimePeriod | null): void {
    this.override = period;
    this.updateSun(0, this.opts.reducedMotion);
  }

  setSeason(s: { season: Season; solarTermKey: string; festivalId: string | null }): void {
    if (this.disposed) return;
    this.seasonInfo = { ...s };
    this.world.setSeason(this.seasonInfo);
  }

  setGifts(gifts: { id: number; petId: number; itemKey: string }[]): void {
    if (!this.disposed) this.pickups.setGifts(gifts);
  }

  onGiftTap(cb: (giftId: number) => void): () => void {
    this.giftTapCbs.add(cb);
    return () => this.giftTapCbs.delete(cb);
  }

  setCollectibles(items: { id: number; itemKey: string; tileX: number; tileZ: number }[]): void {
    if (!this.disposed) this.pickups.setCollectibles(items);
  }

  onCollectibleTap(cb: (id: number) => void): () => void {
    this.collectibleTapCbs.add(cb);
    return () => this.collectibleTapCbs.delete(cb);
  }

  onBoardTap(cb: () => void): () => void {
    this.boardTapCbs.add(cb);
    return () => this.boardTapCbs.delete(cb);
  }

  setAudioEnabled(on: boolean): void {
    if (!this.disposed) this.audio.setEnabled(on);
  }

  setReducedMotion(on: boolean): void {
    if (this.disposed) return;
    this.opts.reducedMotion = on;
    this.pets.setReducedMotion(on);
    this.room?.setReducedMotion(on);
    if (on) {
      this.yardDimCurrent = this.yardDimTarget;
      if (this.focusPetId === null && this.decorScope?.scope !== "yard") {
        this.pipe.setFocusDim(0);
      }
    }
  }

  setHouseDecor(
    petId: number,
    decor: { skinId: string; yard?: { itemId: string; x: number; z: number; rotation: number }[] }
  ): void {
    if (this.disposed) return;
    this.committedHouseDecor.set(petId, {
      skinId: decor.skinId,
      yard: decor.yard?.map((y) => ({ ...y })),
    });
    // Do not overwrite an active yard studio draft with background SSE refreshes
    if (this.decorScope?.scope === "yard" && this.decorScope.petId === petId && this.yardDrafts.has(petId)) {
      return;
    }
    this.world.setHouseDecor(petId, decor, {
      animate: !this.opts.reducedMotion,
      onLand: (worldPos, itemId) => {
        this.villageBursts.spawn(worldPos.clone().add(new THREE.Vector3(0, 0.14, 0)), "dust", this.opts.reducedMotion);
        this.audio.playPop(2);
        this.audio.playFoley(itemId);
      },
    });
  }

  setYardEditMode(petId: number | null): void {
    if (this.disposed) return;
    this.yardEditPetId = petId;
    const focus = this.world.props?.setYardEditMode(petId) ?? null;
    if (petId !== null && focus && this.mode === "village") {
      this.zoomStop = 1;
      this.zoomLevel = this.zoomStop;
      void this.animateCam(this.clampCam({ x: focus.center.x, y: focus.center.y, z: focus.center.z - 0.5, dist: this.nearDist(), yaw: 0 }), 360);
    }
  }

  setYardGhost(g: { itemId: string; x: number; z: number; rotation: 0 | 90 | 180 | 270; valid: boolean } | null): void {
    if (!this.disposed) this.world.props?.setYardGhost(g);
  }

  onYardTileTap(cb: (x: number, z: number) => void): () => void {
    this.yardTileTapCbs.add(cb);
    return () => this.yardTileTapCbs.delete(cb);
  }

  setPlazaClashState(result: { ownerTotal: number; outcome: "ahead" | "tied" | "behind" } | null): void {
    if (this.disposed) return;
    this.world.setPlazaClash(result ? { ownerTotal: result.ownerTotal, outcome: result.outcome } : null);
  }

  private cancelPlazaCelebration(): void {
    const a = this.plazaAnim;
    if (!a) return;
    this.plazaAnim = null;
    for (const it of a.items) it.actor.setPose(null);
    a.done();
  }

  playPlazaCelebration(result: { ownerTotal: number; outcome: "ahead" | "tied" | "behind" }): Promise<void> {
    if (this.disposed) return Promise.resolve();
    this.setPlazaClashState(result);
    this.cancelPlazaCelebration();
    const props = this.world.props;
    if (this.mode !== "village" || !props?.boardPos) return Promise.resolve();
    const actors: PetActor[] = [];
    for (const p of this.petInputs) {
      if (this.pets.isInside(p.id)) continue;
      const a = this.pets.get(p.id);
      if (a) actors.push(a);
    }
    if (actors.length === 0) return Promise.resolve();
    const spots = plazaBoardGatherSpots(props.boardPos, actors.length);
    const jarPos = props.boardJarPos?.clone() ?? props.boardPos.clone().add(new THREE.Vector3(0.84, 0.56, 0.24));
    this.zoomStop = 1;
    this.zoomLevel = this.zoomStop;
    void this.animateCam(
      this.clampCam({ x: props.boardPos.x + 0.3, y: props.boardPos.y, z: props.boardPos.z + 0.85, dist: this.nearDist(), yaw: 0 }),
      480
    );
    const rm = this.opts.reducedMotion;
    return new Promise((resolve) => {
      this.plazaAnim = {
        t: 0,
        walkDur: rm ? 0.05 : 1.0,
        cheerDur: rm ? 0.45 : 1.3,
        retDur: rm ? 0.05 : 1.0,
        cheered: false,
        boardLook: { x: props.boardPos!.x + 0.65, z: props.boardPos!.z + 3.0 },
        jarPos,
        items: actors.map((actor, idx) => ({
          actor,
          from: actor.group.position.clone(),
          to: new THREE.Vector3(spots[idx].x, spots[idx].y, spots[idx].z),
        })),
        done: resolve,
      };
    });
  }

  renderItemThumbnail(itemId: string, size = 64): Promise<string | null> {
    if (this.disposed) return Promise.resolve(null);
    return renderCatalogThumbnail(itemId, size, { renderer: this.renderer, textures: this.textures });
  }

  setMealContext(
    petIdOrCtx: number | { foods?: string[]; water?: WaterGaugeInfo | null },
    maybeCtx?: { foods?: string[]; water?: WaterGaugeInfo | null }
  ): void {
    if (this.disposed) return;
    if (typeof petIdOrCtx === "number") {
      if (!maybeCtx) return;
      this.roomMealCtx.set(petIdOrCtx, maybeCtx);
      if (this.room?.petId === petIdOrCtx) this.room.setMealContext(maybeCtx);
    } else {
      this.defaultMealCtx = petIdOrCtx;
      this.room?.setMealContext(petIdOrCtx);
    }
  }

  setSajuElement(petIdOrEl: number | string | null, maybeEl?: string | null): void {
    if (this.disposed) return;
    if (typeof petIdOrEl === "number") {
      const el = maybeEl ?? null;
      this.roomSajuEl.set(petIdOrEl, el);
      if (this.room?.petId === petIdOrEl) this.room.setSajuElement(el);
    } else {
      this.defaultSajuEl = petIdOrEl;
      this.room?.setSajuElement(petIdOrEl);
    }
  }

  async capturePostcard(): Promise<string | null> {
    if (this.disposed || typeof document === "undefined") return null;
    const activeScene = this.mode === "room" && this.room ? this.room.scene : this.world.scene;
    this.applyCamera();
    this.renderActiveFrame(activeScene);

    const srcW = Math.max(1, this.canvas.width);
    const srcH = Math.max(1, this.canvas.height);
    const innerW = Math.min(1080, Math.max(600, srcW));
    const innerH = Math.max(320, Math.round((innerW * srcH) / srcW));
    const pad = 22;
    const footer = 56;
    const totalW = innerW + pad * 2;
    const totalH = innerH + pad * 2 + footer;

    const cv = document.createElement("canvas");
    cv.width = totalW;
    cv.height = totalH;
    const ctx = cv.getContext("2d");
    if (!ctx) return null;
    ctx.imageSmoothingEnabled = false;

    // Outer cream postcard mat + crisp pixel outline
    ctx.fillStyle = "#fbf6ec";
    ctx.fillRect(0, 0, totalW, totalH);
    ctx.fillStyle = "#2a2230";
    ctx.fillRect(0, 0, totalW, 4);
    ctx.fillRect(0, totalH - 4, totalW, 4);
    ctx.fillRect(0, 0, 4, totalH);
    ctx.fillRect(totalW - 4, 0, 4, totalH);

    // Subtle warm paper trim around viewport
    ctx.fillStyle = "#e6d8be";
    ctx.fillRect(pad - 6, pad - 6, innerW + 12, innerH + 12);
    ctx.fillStyle = "#2a2230";
    ctx.fillRect(pad - 3, pad - 3, innerW + 6, innerH + 6);

    // Captured WebGL village scene
    ctx.drawImage(this.canvas, pad, pad, innerW, innerH);

    // Corner gold pixel stars
    const drawStar = (sx: number, sy: number) => {
      ctx.fillStyle = "#ffd85a";
      ctx.fillRect(sx - 1, sy - 4, 2, 8);
      ctx.fillRect(sx - 4, sy - 1, 8, 2);
      ctx.fillStyle = "#fff6d0";
      ctx.fillRect(sx - 1, sy - 1, 2, 2);
    };
    drawStar(14, 14);
    drawStar(totalW - 14, 14);
    drawStar(14, totalH - 14);

    // Bottom KST date & solar term caption
    const termName =
      SOLAR_TERMS.find((t) => t.key === this.seasonInfo.solarTermKey)?.name ??
      computeLocalSeason(this.nowDate()).solarTerm.name;
    const caption = formatPostcardCaption(this.nowDate(), termName);
    ctx.font = `400 24px ${resolvePixelFontFamily()}`;
    ctx.fillStyle = "#2a2230";
    ctx.textBaseline = "alphabetic";
    ctx.textAlign = "left";
    ctx.fillText(caption, pad, Math.round(pad + innerH + footer / 2 + 11));

    // Tiny seasonal pixel stamp on bottom-right
    const stX = totalW - pad - 38;
    const stY = pad + innerH + 14;
    ctx.fillStyle = "#2a2230";
    ctx.fillRect(stX, stY, 36, 36);
    ctx.fillStyle = "#fffaf0";
    ctx.fillRect(stX + 2, stY + 2, 32, 32);
    const stampFill: Record<Season, string> = {
      spring: "#f6bed0",
      summer: "#78a2ff",
      autumn: "#e8782c",
      winter: "#8fd0e8",
    };
    ctx.fillStyle = stampFill[this.seasonInfo.season];
    ctx.fillRect(stX + 6, stY + 6, 24, 24);
    ctx.fillStyle = "#fffaf0";
    ctx.fillRect(stX + 16, stY + 11, 4, 14);
    ctx.fillRect(stX + 11, stY + 16, 14, 4);

    return cv.toDataURL("image/png");
  }

  /* ───────── real time · real sun · real weather ───────── */

  /** Real-world weather at the user's location; the scene eases into it over ~3 s. */
  setWeather(w: { condition: WeatherCondition; intensity: number; windKmh?: number } | null): void {
    this.weather.setTarget(w);
    if (!this.weatherSet || this.opts.reducedMotion) this.weatherInstant = true;
    this.weatherSet = true;
  }

  /** Today's real sunrise/sunset (ISO) — lighting follows the actual sun continuously. */
  setSunTimes(sunrise: string, sunset: string): void {
    const sr = new Date(sunrise);
    const ss = new Date(sunset);
    if (Number.isFinite(sr.getTime()) && Number.isFinite(ss.getTime()) && ss > sr) this.sunTimes = { sunrise: sr, sunset: ss };
  }

  /** Dev clock: the scene's "now" (ISO), running forward from there; null = real time. */
  setClockTime(iso: string | null): void {
    const at = iso ? new Date(iso).getTime() : NaN;
    this.clock = Number.isFinite(at) ? { at, setAt: performance.now() } : null;
    this.updateSun(0, true);
  }

  private nowDate(): Date {
    return this.clock ? new Date(this.clock.at + (performance.now() - this.clock.setAt)) : new Date();
  }

  private sunTimesFor(now: Date): { sunrise: Date; sunset: Date } {
    const st = this.sunTimes;
    // real times are for "today": move them onto the clock's calendar day
    if (st) {
      const shift = Math.round((now.getTime() - (st.sunrise.getTime() + st.sunset.getTime()) / 2) / 86_400_000) * 86_400_000;
      return { sunrise: new Date(st.sunrise.getTime() + shift), sunset: new Date(st.sunset.getTime() + shift) };
    }
    return estimateSunTimes(now);
  }

  /** Recompute the sun (cheap) and feed lighting + weather into the scene. */
  private updateSun(dt: number, instant: boolean): void {
    const real = this.nowDate();
    const { sunrise, sunset } = this.sunTimesFor(real);
    const now = this.override ? timeForPeriod(this.override, sunrise, sunset) : real;
    const sun = sunStateAt(now, sunrise, sunset);
    this.sun = sun;
    // legacy LightingState for rooms/furniture: period + glow from the real sun
    const l = resolveLightingState(new Date(), sun.period);
    l.windowGlow = sun.glow;
    l.lightsOn = sun.glow > 0.55;
    this.lighting = l;
    // `instant` snaps the sun only; weather keeps its ~3 s transitions
    const mix = this.weather.update(dt, this.weatherInstant);
    this.weatherInstant = false;
    this.world.setSun(sun, mix, instant);
    const sky = this.world.skyColor;
    const roomSunKey = sky ? `${sky.getHexString()}|${mix.cloud.toFixed(2)}|${mix.rain.toFixed(2)}|${mix.snow.toFixed(2)}` : "";
    if (this.room && sky && (instant || roomSunKey !== this.lastRoomSunKey)) {
      this.lastRoomSunKey = roomSunKey;
      this.room.setSun({ sky }, mix);
    }
    this.room?.setWeather(mix, sun.night);
  }

  playReaction(petId: number, kind: "happy" | "eat" | "drink" | "levelup"): void {
    if (this.disposed) return;
    const burst = burstFor(kind);
    const route = routeReaction(this.mode, this.room?.petId ?? null, petId, this.petInputs.map((p) => p.id));
    if (route === "noop") return;
    const sp = this.petInputs.find((p) => p.id === petId)?.species ?? "panda";
    if (kind === "levelup") this.audio.playCelebrate();
    else if (kind === "drink") this.audio.playFoley("water");
    else if (kind === "eat") this.audio.playPop(2);
    else this.audio.playPetVoice(sp);
    if (route === "room" && this.room) {
      if (!this.room.playReaction(kind)) return;
      const top = this.room.getActorTop();
      if (top) {
        this.roomBursts?.spawn(top, burst, this.opts.reducedMotion);
        if (kind === "levelup") this.roomVfx?.spawn(top.clone().setY(0), "levelup");
      }
      return;
    }
    const actor = this.pets.get(petId);
    if (!actor) return; // unknown pet → no-op
    actor.triggerHappy(kind === "levelup" ? 2.6 : 1.6);
    const p = actor.group.position;
    const top = new THREE.Vector3(p.x, p.y + 1.25, p.z);
    this.villageBursts.spawn(top, burst, this.opts.reducedMotion);
    if (kind === "levelup") this.villageVfx.spawn(p.clone(), "levelup");
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.clearActiveDecorGestures();
    this.cancelPlazaCelebration();
    this.houseSigns.dispose();
    this.yardEditPetId = null;
    this.decorScope = null;
    this.preStudioState = null;
    this.roomDrafts.clear();
    this.yardDrafts.clear();
    this.committedHouseDecor.clear();
    this.transitionToken++;
    cancelAnimationFrame(this.raf);
    this.canvas.removeEventListener("pointerdown", this.onDown);
    this.canvas.removeEventListener("pointermove", this.onMove);
    window.removeEventListener("pointerup", this.onUp);
    window.removeEventListener("pointercancel", this.onUp);
    this.canvas.removeEventListener("wheel", this.onWheel);
    this.canvas.removeEventListener("contextmenu", this.onContext);
    window.removeEventListener("resize", this.resize);
    this.ro?.disconnect();
    this.disposeRoom();
    this.pets.dispose();
    this.dialogue.dispose();
    setActivityLayout(null);
    this.pickups.dispose();
    this.audio.dispose();
    this.villageVfx.dispose();
    this.villageBursts.dispose();
    this.world.dispose();
    this.pipe.dispose();
    this.textures.dispose();
    this.wipe.mesh.geometry.dispose();
    this.wipe.mat.dispose();
    this.renderer.dispose();
    this.petTapCbs.clear();
    this.houseTapCbs.clear();
    this.emptyTapCbs.clear();
    this.giftTapCbs.clear();
    this.collectibleTapCbs.clear();
    this.boardTapCbs.clear();
    this.decorTileCbs.clear();
    this.decorItemCbs.clear();
    this.yardTileTapCbs.clear();
    this.decorDragMoveCbs.clear();
    this.decorDropCbs.clear();
    this.decorPickUpCbs.clear();
  }

  /* ───────────────────────── camera ───────────────────────── */

  private get pitch(): number {
    return this.aspect >= 1 ? PITCH_WIDE : PITCH_TALL;
  }

  /** CSS-px insets of floating UI over a full-bleed canvas (see setViewportInsets). */
  private insets = { top: 0, right: 0, bottom: 0, left: 0 };

  setViewportInsets(insets: { top: number; right: number; bottom: number; left: number }): void {
    const c = (v: number) => (Number.isFinite(v) ? Math.max(0, v) : 0);
    const next = { top: c(insets.top), right: c(insets.right), bottom: c(insets.bottom), left: c(insets.left) };
    const same = (Object.keys(next) as (keyof typeof next)[]).every((k) => next[k] === this.insets[k]);
    if (same) return;
    this.insets = next;
    // re-frame the current view for the new visible area (keeps the user's zoom stop)
    if (this.decorScope?.scope === "yard") {
      const yCam = this.yardStudioCam(this.decorScope.petId);
      if (yCam) this.cam = yCam;
    } else if (this.mode === "room") this.cam = this.roomCam();
    else if (!this.userMovedCamera) this.cam = this.homeCam();
    else this.cam = this.clampCam({ ...this.cam, dist: this.currentDist() });
  }

  /** Visible (un-covered) area in CSS px. */
  private get visW(): number {
    return Math.max(1, this.width - this.insets.left - this.insets.right);
  }
  private get visH(): number {
    return Math.max(1, this.height - this.insets.top - this.insets.bottom);
  }

  /** Aspect of the visible area (framing decisions use what the user can actually see). */
  private get aspect(): number {
    return this.visW / this.visH;
  }

  /** Camera dist so that `w` world units fit the visible width and `minH` its height. */
  private distForWidth(w: number, minH: number): number {
    const t = Math.tan((FOV * Math.PI) / 360);
    const H = Math.max(1, this.height);
    // ortho: full canvas height H css px spans 2·dist·t world units
    return Math.max((w * H) / (2 * t * this.visW), (minH * H) / (2 * t * this.visH));
  }

  private get deviceH(): number {
    return Math.max(1, Math.round(this.height * this.dpr));
  }

  /** Snap a camera distance so the visible half height is an exact integer upscale of the RT. */
  private quantDist(d: number, density = this.mode === "room" ? DENSITY_ROOM : this.densityVillage, prefer: "nearest" | "out" = "nearest"): number {
    const t = Math.tan((FOV * Math.PI) / 360);
    return quantizeZoom(d * t, this.deviceH, density, prefer).halfH / t;
  }

  private farDist(): number {
    // nearest integer scale: at 32 px/tile k is small (≈2 on phones), so "out" would halve the zoom
    return this.quantDist(this.rawFarDist(), this.densityVillage, "nearest");
  }
  private nearDist(): number {
    const far = this.farDist();
    const near = this.quantDist(this.rawNearDist(), this.densityVillage);
    if (near < far - 1e-6) return near;
    // same integer scale as far → step one scale closer so the two zoom stops differ
    const t = Math.tan((FOV * Math.PI) / 360);
    const kFar = Math.round(this.deviceH / (2 * far * t * this.densityVillage));
    return this.deviceH / (kFar + 1) / this.densityVillage / 2 / t;
  }

  private rawFarDist(): number {
    return this.aspect >= 1 ? this.distForWidth(24, 21.5) : this.distForWidth(13.5, 0);
  }
  private rawNearDist(): number {
    return this.aspect >= 1 ? this.distForWidth(14, 8.5) : this.distForWidth(9, 0);
  }

  private homeCam(): CamState {
    // wide screens show the whole island; tall screens start between the user's pet houses
    const f = this.aspect >= 1 ? { x: 0, z: -3.4 } : this.homeFocus;
    return this.clampCam({ x: f.x, y: 0, z: f.z, dist: this.currentDist(), yaw: 0 });
  }

  private roomCam(decor = this.decorMode): CamState {
    const t = Math.tan((FOV * Math.PI) / 360);
    // portrait: leave room for the header and the dock (spec 6.2/6.7)
    // 2026-12-10: frame the room tighter (it read as a small box in a big empty screen)
    // (decorating keeps the wider view so every wall and corner is reachable)
    const dist = decor
      ? this.aspect >= 1 ? this.distForWidth(10.4, 9.8) : this.distForWidth(9, 0)
      : this.aspect >= 1 ? this.distForWidth(10, 9.6) : this.distForWidth(7.4, 0);
    // ~18° yaw: the ortho camera then sees the left wall instead of meeting it edge-on
    return { x: 0.2, y: 0.7, z: -0.75, dist: this.quantDist(dist, DENSITY_ROOM, "nearest"), yaw: decor ? 0 : 0.32 };
  }

  private yardStudioCam(petId: number): CamState | null {
    const focus = this.world.props?.getYardFocusFrame(petId);
    if (!focus) return null;
    const rawDist = this.aspect >= 1 ? this.distForWidth(7.6, 6.8) : this.distForWidth(5.8, 6.4);
    const dist = this.quantDist(rawDist, this.densityVillage, "nearest");
    const targetX = focus.yardCenter.x;
    const targetZ = focus.yardCenter.z - 0.9;
    const b = this.studioCamBounds();
    return {
      x: Math.max(b.minX, Math.min(b.maxX, targetX)),
      y: focus.yardCenter.y + 0.55,
      z: Math.max(b.minZ, Math.min(b.maxZ, targetZ)),
      dist,
      yaw: 0,
    };
  }

  private studioCamBounds(): CamBounds {
    if (this.mode === "room") return { minX: -2.2, maxX: 2.2, minZ: -2.2, maxZ: 2.2 };
    return { minX: -12, maxX: 12, minZ: -12, maxZ: 12 };
  }

  private camBounds(dist = this.cam.dist): CamBounds {
    if (this.decorScope !== null) return this.studioCamBounds();
    if (this.mode === "room") return { minX: -1.5, maxX: 1.5, minZ: -1.5, maxZ: 1.5 };
    const t = Math.tan((FOV * Math.PI) / 360);
    const halfW = dist * t * this.aspect;
    // keep the screen over the island: a drag may not reveal more than a sliver of open sea (audit P2)
    const limX = Math.max(0, 10.5 - halfW);
    const limZ = this.aspect >= 1 ? Math.max(1.5, 9 - dist * t * 0.6) : Math.max(1.5, 8.5 - dist * t * 0.35);
    return { minX: -limX, maxX: limX, minZ: -limZ, maxZ: limZ + 1 };
  }

  private clampCam(c: CamState, loose = false): CamState {
    if (loose && this.mode === "village") {
      // panToPet: the pet's body must reach the requested screen point even at the island edge
      return { ...c, x: Math.max(-11, Math.min(11, c.x)), z: Math.max(-11, Math.min(11, c.z)), yaw: Math.max(-MAX_YAW, Math.min(MAX_YAW, c.yaw)) };
    }
    const b = this.camBounds(c.dist);
    return {
      ...c,
      x: Math.max(b.minX, Math.min(b.maxX, c.x)),
      z: Math.max(b.minZ, Math.min(b.maxZ, c.z)),
      yaw: Math.max(-MAX_YAW, Math.min(MAX_YAW, c.yaw)),
    };
  }

  private animateCam(to: CamState, ms: number): Promise<void> {
    return new Promise((resolve) => {
      this.camVel.x = 0;
      this.camVel.z = 0;
      this.camAnim?.done?.();
      if (this.opts.reducedMotion || ms <= 0) {
        this.cam = { ...to };
        this.camAnim = null;
        resolve();
        return;
      }
      this.camAnim = { from: { ...this.cam }, to: { ...to }, t0: performance.now(), ms, done: resolve };
    });
  }

  private runWipe(close: boolean): Promise<void> {
    return new Promise((resolve) => {
      const full = Math.hypot(this.aspect, 1) / 2 + 0.05;
      const from = close ? full : 0;
      const to = close ? 0 : full;
      this.wipeAnim?.done();
      if (this.opts.reducedMotion) {
        this.wipe.mat.uniforms.uR.value = to;
        this.wipeAnim = null;
        resolve();
        return;
      }
      this.wipeAnim = { from, to, t0: performance.now(), ms: WIPE_MS, done: resolve };
    });
  }

  private camTarget = new THREE.Vector3();
  private alignFn = (p: THREE.Vector3, out: THREE.Vector3) => this.pipe.alignOffset(p, out);

  private applyCamera(): void {
    const c = this.cam;
    const t = Math.tan((FOV * Math.PI) / 360);
    const density = this.mode === "room" ? DENSITY_ROOM : this.densityVillage;
    const k = this.deviceH / (2 * c.dist * t * density);
    this.pipe.configure(Math.max(1, Math.round(this.width * this.dpr)), this.deviceH, k);
    // floating panels: put the target at the centre of the visible area, not of the canvas
    const upp = (2 * c.dist * t) / Math.max(1, this.height);
    const shift = insetShift(this.insets, upp);
    this.pipe.placeCamera(this.camTarget.set(c.x, c.y, c.z), c.yaw, this.pitch, c.dist, c.dist * t, shift);
    this.world.uniforms.uYaw.value = c.yaw;
    const wm = this.world.terrain?.waterMaterial;
    if (wm) wm.uniforms.uDensity.value = this.densityVillage;
    // vertical billboards are foreshortened by cos(pitch): stretch them so sprite texels stay square
    this.world.uniforms.uStretch.value = 1 / Math.cos(this.pitch);
    const fog = this.world.scene.fog as THREE.Fog;
    fog.near = c.dist * 1.05;
    fog.far = c.dist * 2.4;
  }

  /* ───────────────────────── input ───────────────────────── */

  private onContext = (e: Event) => e.preventDefault();

  private onDown = (e: PointerEvent) => {
    if (this.wipeAnim) return;
    this.audio.unlock();
    this.camVel.x = 0;
    this.camVel.z = 0;
    this.lastDragMs = performance.now();
    try {
      this.canvas.setPointerCapture?.(e.pointerId);
    } catch {
      /* ignore synthetic events */
    }
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, button: e.button, shift: e.shiftKey });
    if (this.pointers.size === 1) this.moved = false;
    // a walking pet may have stepped out from under the finger by pointerup: remember who was under it
    if (this.pointers.size === 1 && this.mode === "village") {
      const r = this.canvas.getBoundingClientRect();
      const hit = this.pickPetHit(e.clientX - r.left, e.clientY - r.top);
      this.downPet = hit ? { id: hit.id, at: performance.now() } : null;
    }
    if (this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()];
      this.gesture = { dist: Math.hypot(a.x - b.x, a.y - b.y), angle: Math.atan2(b.y - a.y, b.x - a.x), zoomed: false };
      this.moved = true;
      if (this.decorScope !== null) {
        this.studioPanMid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        this.yardPress = null;
        this.yardEmptyPress = null;
        if (this.isAnyDecorDragging()) this.cancelDecorDrag();
      }
      return;
    }

    if (this.decorScope !== null && this.pointers.size === 1 && e.button === 0) {
      this.decorLastClient = { x: e.clientX, y: e.clientY };
      const ray = this.rayFromClient(e.clientX, e.clientY);
      if (this.decorScope.scope === "room") {
        const rExt = this.roomDecor();
        if (rExt?.handleDecorPointerDown) {
          this.roomPointerDownId = e.pointerId;
          this.bindRoomDecorCallbacks(rExt);
          rExt.handleDecorPointerDown(ray, { clientX: e.clientX, clientY: e.clientY, pointerId: e.pointerId });
        }
        return;
      }

      const pick = this.world.props?.pickYard(ray) ?? null;
      if (pick?.kind === "item") {
        this.yardPress = {
          pointerId: e.pointerId,
          key: pick.key,
          itemId: pick.itemId,
          x: pick.x,
          z: pick.z,
          rotation: pick.rotation,
          sx: e.clientX,
          sy: e.clientY,
        };
      } else {
        this.yardEmptyPress = { pointerId: e.pointerId };
      }
    }
  };

  private onMove = (e: PointerEvent) => {
    // Avoid double-handling a pointer already driven by global window pointermove during drawer drag
    if (this.globalMoveAttached && this.activeDecorPointerId === e.pointerId) return;

    const p = this.pointers.get(e.pointerId);
    if (!p) {
      if (e.pointerType === "mouse" && this.mode === "village" && this.decorScope === null) this.updateHover(e.clientX, e.clientY);
      return;
    }

    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    p.x = e.clientX;
    p.y = e.clientY;
    if (Math.hypot(p.x - p.sx, p.y - p.sy) > TAP_SLOP) this.moved = true;

    if (this.decorScope !== null) {
      this.decorLastClient = { x: e.clientX, y: e.clientY };
      if (this.pointers.size >= 2) {
        this.camAnim = null;
        const [a, b] = [...this.pointers.values()];
        const midX = (a.x + b.x) / 2;
        const midY = (a.y + b.y) / 2;
        const prev = this.studioPanMid ?? { x: midX, y: midY };
        const dxMid = midX - prev.x;
        const dyMid = midY - prev.y;
        this.studioPanMid = { x: midX, y: midY };
        // In decor studio: allow ONLY two-finger pan; disable pinch zoom and twist yaw
        const pan = computeTwoFingerPanWorld(dxMid, dyMid, this.cam.dist, this.cam.yaw, this.pitch, this.height);
        const sb = this.studioCamBounds();
        this.cam = {
          ...this.cam,
          x: Math.max(sb.minX, Math.min(sb.maxX, this.cam.x + pan.dx)),
          z: Math.max(sb.minZ, Math.min(sb.maxZ, this.cam.z + pan.dz)),
        };
        return;
      }

      if (this.decorScope.scope === "room") {
        const rExt = this.roomDecor();
        if (rExt?.handleDecorPointerMove) {
          const ray = this.rayFromClient(e.clientX, e.clientY);
          rExt.handleDecorPointerMove(ray, { clientX: e.clientX, clientY: e.clientY, pointerId: e.pointerId });
        }
        return;
      }

      if (this.yardPress && this.yardPress.pointerId === e.pointerId && Math.hypot(p.x - this.yardPress.sx, p.y - this.yardPress.sy) > TAP_SLOP) {
        const pr = this.yardPress;
        this.yardPress = null;
        const startWorld = this.world.props?.getYardTileWorld(this.decorScope.petId, pr.x, pr.z) ?? null;
        this.world.props?.setYardHiddenKey(pr.key);
        this.setDecorSelection(null);
        this.audio.playPickup();
        this.yardDrag = {
          pointerId: e.pointerId,
          itemId: pr.itemId,
          sourceKey: pr.key,
          originX: pr.x,
          originZ: pr.z,
          origRotation: pr.rotation,
          rotation: pr.rotation,
          lastX: pr.x,
          lastZ: pr.z,
          lastValid: true,
          overGrid: true,
          hasWorld: startWorld !== null,
          lastWorld: startWorld ? startWorld.clone() : new THREE.Vector3(),
          startWorld,
        };
        this.decorPickUpCbs.forEach((cb) =>
          cb({ scope: "yard", key: pr.key, itemId: pr.itemId, dragging: true })
        );
      }

      if (this.yardDrag && this.yardDrag.pointerId === e.pointerId) {
        this.updateYardDragAt(e.clientX, e.clientY);
      }
      return; // Single-finger pan/rotate disabled in studio
    }

    if (!this.moved) return;
    this.camAnim = null;
    this.userMovedCamera = true;
    if (this.pointers.size >= 2 && this.gesture) {
      const [a, b] = [...this.pointers.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      const angle = Math.atan2(b.y - a.y, b.x - a.x);
      const ratio = dist / Math.max(1, this.gesture.dist);
      if (this.mode === "room" && this.decorMode) return;
      // every ~20% of pinch is one zoom step, so a long pinch keeps zooming
      if (ratio > 1.2 || ratio < 0.83) {
        this.gesture.zoomed = true;
        this.zoomBy(ratio > 1 ? 1 : -1);
        this.gesture.dist = dist;
      }
      let da = angle - this.gesture.angle;
      if (da > Math.PI) da -= Math.PI * 2;
      if (da < -Math.PI) da += Math.PI * 2;
      this.cam = this.clampCam({ ...this.cam, yaw: this.cam.yaw - da });
      this.gesture.angle = angle;
      return;
    }
    if (this.mode === "room" && this.decorMode) return; // camera locked while decorating
    const rotate = this.mode === "room" || p.button === 2 || p.shift;
    if (rotate) {
      this.cam = this.clampCam({ ...this.cam, yaw: this.cam.yaw - dx * 0.006 });
      return;
    }
    // pan on the ground plane with delta-based rubber-band edge resistance + flick velocity
    const t = Math.tan((FOV * Math.PI) / 360);
    const unitsPerPx = (2 * this.cam.dist * t) / Math.max(1, this.height);
    const cy = Math.cos(this.cam.yaw);
    const sy = Math.sin(this.cam.yaw);
    const mx = -dx * unitsPerPx;
    const mz = (-dy * unitsPerPx) / Math.sin(this.pitch);
    const b = this.camBounds();
    const dxWorld = mx * cy + mz * sy;
    const dzWorld = -mx * sy + mz * cy;
    const applyPanRubber = (cur: number, delta: number, min: number, max: number) => {
      const raw = cur + delta;
      if (raw < min) {
        const step = cur < min ? delta * (delta < 0 ? 0.35 : 1) : (min - cur) + (raw - min) * 0.35;
        return Math.max(min - 2.0, cur + step);
      }
      if (raw > max) {
        const step = cur > max ? delta * (delta > 0 ? 0.35 : 1) : (max - cur) + (raw - max) * 0.35;
        return Math.min(max + 2.0, cur + step);
      }
      return raw;
    };
    const nextX = applyPanRubber(this.cam.x, dxWorld, b.minX, b.maxX);
    const nextZ = applyPanRubber(this.cam.z, dzWorld, b.minZ, b.maxZ);
    const nowMs = performance.now();
    const dtMove = Math.max(0.008, (nowMs - this.lastDragMs) / 1000);
    const ivx = Math.max(-20, Math.min(20, (nextX - this.cam.x) / dtMove));
    const ivz = Math.max(-20, Math.min(20, (nextZ - this.cam.z) / dtMove));
    this.camVel.x = this.camVel.x * 0.4 + ivx * 0.6;
    this.camVel.z = this.camVel.z * 0.4 + ivz * 0.6;
    this.lastDragMs = nowMs;
    this.cam = { ...this.cam, x: nextX, z: nextZ };
  };

  private onUp = (e: PointerEvent) => {
    const isCancel = e.type === "pointercancel";

    if (this.decorScope !== null) {
      if (this.activeDecorPointerId === e.pointerId || this.roomDragPointerId === e.pointerId || this.roomPointerDownId === e.pointerId) {
        this.pointers.delete(e.pointerId);
        if (this.pointers.size < 2) {
          this.gesture = null;
          this.studioPanMid = null;
        }
        if (isCancel) {
          this.cancelDecorDrag();
          this.releasePointerSafe(e.pointerId);
          return;
        }
        if (this.decorScope.scope === "room") {
          const rExt = this.roomDecor();
          this.detachGlobalDecorMove();
          this.activeDecorPointerId = null;
          this.roomDragPointerId = null;
          this.roomPointerDownId = null;
          this.decorLastClient = null;
          if (rExt?.handleDecorPointerUp) {
            const ray = this.rayFromClient(e.clientX, e.clientY);
            rExt.handleDecorPointerUp(ray, { clientX: e.clientX, clientY: e.clientY, pointerId: e.pointerId });
          }
          this.releasePointerSafe(e.pointerId);
          return;
        }
      }

      if (this.yardPress && this.yardPress.pointerId === e.pointerId) {
        const pr = this.yardPress;
        this.yardPress = null;
        this.pointers.delete(e.pointerId);
        this.releasePointerSafe(e.pointerId);
        if (!isCancel && e.button === 0) {
          this.setDecorSelection(pr.key);
          this.audio.playPop(0);
          this.decorPickUpCbs.forEach((cb) =>
            cb({ scope: "yard", key: pr.key, itemId: pr.itemId, dragging: false })
          );
        }
        return;
      }

      if (this.yardDrag && this.yardDrag.pointerId === e.pointerId) {
        this.pointers.delete(e.pointerId);
        if (this.pointers.size < 2) {
          this.gesture = null;
          this.studioPanMid = null;
        }
        if (isCancel) {
          this.cancelDecorDrag();
          this.releasePointerSafe(e.pointerId);
          return;
        }
        this.finishYardDrop(e.clientX, e.clientY, e.pointerId);
        return;
      }

      if (this.yardEmptyPress && this.yardEmptyPress.pointerId === e.pointerId) {
        this.yardEmptyPress = null;
        if (!this.moved && !isCancel && e.button === 0 && this.pointers.size === 1) {
          this.setDecorSelection(null);
        }
      }
    }

    const p = this.pointers.get(e.pointerId);
    if (!p) return;
    this.pointers.delete(e.pointerId);
    if (this.pointers.size < 2) {
      this.gesture = null;
      this.studioPanMid = null;
    }
    if (this.decorScope !== null) return;
    if (this.moved && this.pointers.size === 0 && performance.now() - this.lastDragMs > 90) {
      this.camVel.x = 0;
      this.camVel.z = 0;
    }
    if (!this.moved && this.pointers.size === 0 && p.button === 0) this.handleTap(e.clientX, e.clientY);
  };

  private finishYardDrop(clientX: number, clientY: number, pointerId: number): void {
    const drag = this.yardDrag;
    const scope = this.decorScope;
    if (!drag || !scope || scope.scope !== "yard") return;

    this.detachGlobalDecorMove();
    this.releasePointerSafe(pointerId);
    this.activeDecorPointerId = null;
    this.decorLastClient = null;
    this.yardDrag = null;

    // Re-evaluate final drop coordinates at release position
    const ray = this.rayFromClient(clientX, clientY);
    const tileHit = this.world.props?.pickYardTile(ray) ?? null;
    let x = drag.lastX;
    let z = drag.lastZ;
    let overGrid = drag.overGrid;
    let valid = false;
    const dropWorld = tileHit ? tileHit.world.clone() : drag.hasWorld ? drag.lastWorld.clone() : null;

    if (tileHit) {
      overGrid = true;
      x = tileHit.x;
      z = tileHit.z;
      const items = this.currentYardDraftItems(scope.petId);
      valid = isYardPlacementValid(items, {
        itemId: drag.itemId,
        x,
        y: z,
        rotation: drag.rotation,
        ignoreKey: drag.sourceKey,
      });
    } else {
      overGrid = false;
      valid = false;
    }

    this.world.props?.setYardGhost(null);
    this.emitDecorDragMove(null);

    const evt: DecorDragEvent = {
      scope: "yard",
      itemId: drag.itemId,
      sourceKey: drag.sourceKey,
      x,
      y: z,
      rotation: drag.rotation,
      valid,
      clientX,
      clientY,
    };
    this.decorDropCbs.forEach((cb) => cb(evt));

    if (valid) {
      if (drag.sourceKey) {
        // Fallback restore if the host doesn't replace draft synchronously in onDecorDrop
        if (this.yardHiddenTimer !== null) window.clearTimeout(this.yardHiddenTimer);
        this.yardHiddenTimer = window.setTimeout(() => {
          this.yardHiddenTimer = null;
          if (!this.disposed) this.world.props?.setYardHiddenKey(null);
        }, 150);
      }
      return;
    }

    if (drag.sourceKey) {
      const stillInDraft = this.currentYardDraftItems(scope.petId).some((it) => it.key === drag.sourceKey);
      if (!stillInDraft) {
        // Stored back into drawer via app drop handler
        this.world.props?.setYardHiddenKey(null);
        this.setDecorSelection(null);
        this.audio.playPickup();
        return;
      }
      const originWorld = drag.startWorld ?? this.world.props?.getYardTileWorld(scope.petId, drag.originX, drag.originZ);
      this.audio.playInvalid();
      if (dropWorld && originWorld && !this.opts.reducedMotion) {
        this.world.props?.playYardInvalidReturn({
          itemId: drag.itemId,
          fromWorld: dropWorld,
          toWorld: originWorld,
          rotation: drag.origRotation,
          restoreKey: drag.sourceKey,
          reducedMotion: this.opts.reducedMotion,
        });
      } else {
        this.world.props?.setYardHiddenKey(null);
      }
      return;
    }

    if (overGrid && dropWorld) {
      this.audio.playInvalid();
      this.world.props?.playYardInvalidReturn({
        itemId: drag.itemId,
        fromWorld: dropWorld,
        toWorld: null,
        rotation: drag.rotation,
        reducedMotion: this.opts.reducedMotion,
      });
    }
  }

  private onWheel = (e: WheelEvent) => {
    e.preventDefault();
    if (this.decorScope !== null) return;
    this.wheelAcc += e.deltaY;
    if (Math.abs(this.wheelAcc) > 50) {
      this.zoomBy(this.wheelAcc < 0 ? 1 : -1);
      this.wheelAcc = 0;
    }
  };

  private setZoom(stop: 0 | 1): void {
    if (this.mode !== "village") return;
    this.userMovedCamera = true;
    if (stop === this.zoomStop && this.zoomLevel === stop) return;
    this.zoomStop = stop;
    this.zoomLevel = stop;
    void this.animateCam(this.clampCam({ ...this.cam, dist: this.currentDist() }), 380);
  }

  private kFar(): number {
    const t = Math.tan((FOV * Math.PI) / 360);
    return Math.max(1, Math.round(this.deviceH / (2 * this.farDist() * t * this.densityVillage)));
  }
  private zoomRange(): { min: number; max: number } {
    return { min: this.kFar() > 1 ? -1 : 0, max: 3 };
  }
  /** Camera distance for the current zoom step (level 0 = the classic far view, 1 = near). */
  private currentDist(level = this.zoomLevel): number {
    if (level === 0) return this.farDist();
    if (level === 1) return this.nearDist();
    const t = Math.tan((FOV * Math.PI) / 360);
    const kNear = Math.round(this.deviceH / (2 * this.nearDist() * t * this.densityVillage));
    const k = level < 0 ? Math.max(1, this.kFar() + level) : kNear + (level - 1);
    return this.deviceH / k / this.densityVillage / 2 / t;
  }

  private villageLevel = 4;
  /** Village growth 0–4 (sparse → full). Rebuilds the island when it changes. */
  setVillageLevel(level: number): void {
    const lv = Math.max(0, Math.min(4, Math.floor(level)));
    if (lv === this.villageLevel) return;
    this.villageLevel = lv;
    if (this.petInputs.length || this.layout) this.setVillagePets(this.petInputs);
  }

  /** Back to the classic home view of the village (the 마을 tab). */
  resetView(): void {
    if (this.mode !== "village" || this.decorScope !== null) return;
    this.userMovedCamera = false;
    this.zoomLevel = 0;
    this.zoomStop = 0;
    void this.animateCam(this.homeCam(), 420);
  }

  /** One zoom step in (+1) or out (-1); wheel, pinch and the on-screen ± buttons all use this. */
  zoomBy(dir: 1 | -1): void {
    if (this.mode !== "village" || this.decorScope !== null) return;
    const { min, max } = this.zoomRange();
    const next = Math.max(min, Math.min(max, this.zoomLevel + dir));
    if (next === this.zoomLevel) return;
    this.userMovedCamera = true;
    this.zoomLevel = next;
    this.zoomStop = next > 0 ? 1 : 0;
    void this.animateCam(this.clampCam({ ...this.cam, dist: this.currentDist() }), 260);
  }

  private handleTap(clientX: number, clientY: number): void {
    if (this.wipeAnim) return;
    if (this.camAnim && !this.props()?.building) return;
    const rect = this.canvas.getBoundingClientRect();
    const cssX = clientX - rect.left;
    const cssY = clientY - rect.top;
    const n = this.pipe.cssToNdc(cssX, cssY, this.dpr);
    this.ndc.set(n.x, n.y);
    this.raycaster.setFromCamera(this.ndc, this.camera);
    if (this.mode === "room" && this.room) {
      const room = this.room;
      if (this.decorMode) {
        const hit = room.pick(this.raycaster);
        if (hit && "key" in hit) this.decorItemCbs.forEach((cb) => cb(hit.key));
        else if (hit) this.decorTileCbs.forEach((cb) => cb(hit.tile[0], hit.tile[1]));
        return;
      }
      const pickedRoomPet = room.pickPetScreen(cssX, cssY, this.camera, this.pipe, this.dpr);
      if (pickedRoomPet !== null) {
        room.tapPet();
        const sp = this.petInputs.find((p) => p.id === pickedRoomPet)?.species ?? "panda";
        this.audio.playPetVoice(sp);
        this.petTapCbs.forEach((cb) => cb(pickedRoomPet));
        return;
      }
      const hit = room.pick(this.raycaster);
      if (hit && "key" in hit) {
        this.audio.playPop(1);
        room.useFurniture(hit.key);
      }
      return;
    }
    if (this.props()?.building) {
      this.props()?.skipBuild();
      return;
    }
    if (this.yardEditPetId !== null) {
      const yardHit = this.raycaster.intersectObjects(this.world.props?.yardHitTargets ?? [], false)[0];
      if (yardHit) {
        const [yx, yz] = yardHit.object.userData.yardTile as [number, number];
        this.audio.playPop(yx + yz);
        this.yardTileTapCbs.forEach((cb) => cb(yx, yz));
        return;
      }
    }
    const pickupHit = this.pickPickup(cssX, cssY);
    const downPet = this.downPet && performance.now() - this.downPet.at < 700 ? this.downPet : null;
    this.downPet = null;
    const petHit = this.pickPetHit(cssX, cssY) ?? (downPet ? { id: downPet.id, dist: PET_TAP_RADIUS_PX } : null);
    if (pickupHit && (!petHit || pickupHit.dist - 4 <= petHit.dist)) {
      if (pickupHit.kind === "gift") {
        this.audio.playCelebrate();
        this.villageBursts.spawn(pickupHit.world.clone().add(new THREE.Vector3(0, 0.25, 0)), "heart", this.opts.reducedMotion);
        this.villageBursts.spawn(pickupHit.world.clone().add(new THREE.Vector3(0, 0.35, 0)), "star", this.opts.reducedMotion);
        this.giftTapCbs.forEach((cb) => cb(pickupHit.id));
      } else {
        this.audio.playCollect();
        this.villageBursts.spawn(pickupHit.world.clone().add(new THREE.Vector3(0, 0.25, 0)), "star", this.opts.reducedMotion);
        this.collectibleTapCbs.forEach((cb) => cb(pickupHit.id));
      }
      return;
    }
    // Pets win over houses: generous screen-space target around the whole sprite.
    if (petHit !== null) {
      const sp = this.petInputs.find((p) => p.id === petHit.id)?.species ?? "panda";
      this.audio.playPetVoice(sp);
      this.pets.tapPet(petHit.id);
      this.petTapCbs.forEach((cb) => cb(petHit.id));
      return;
    }
    const board = this.world.props?.boardTarget;
    if (board && this.raycaster.intersectObject(board, false).length > 0) {
      this.audio.playPop(3);
      this.boardTapCbs.forEach((cb) => cb());
      return;
    }
    const houseHit = this.raycaster.intersectObjects(this.world.props?.hitTargets ?? [], false)[0];
    if (houseHit) {
      this.audio.playFoley("wood");
      const { petId } = houseHit.object.userData as { petId: number | null };
      if (petId == null) this.emptyTapCbs.forEach((cb) => cb());
      else this.houseTapCbs.forEach((cb) => cb(petId));
      return;
    }
    // Neutral village tap: double-tap toggles zoom cleanly toward tapped ground
    const tap = { x: cssX, y: cssY, atMs: performance.now() };
    if (isDoubleTap(this.lastNeutralTap, tap)) {
      this.lastNeutralTap = null;
      const nextStop: 0 | 1 = this.zoomStop === 0 ? 1 : 0;
      this.userMovedCamera = true;
      this.zoomStop = nextStop;
      this.zoomLevel = this.zoomStop;
      if (nextStop === 1) {
        const hit = new THREE.Vector3();
        const hasHit = this.raycaster.ray.intersectPlane(this.groundPlane, hit) !== null;
        const target = hasHit
          ? { ...this.cam, x: this.cam.x + (hit.x - this.cam.x) * 0.7, z: this.cam.z + (hit.z - this.cam.z) * 0.7, dist: this.nearDist() }
          : { ...this.cam, dist: this.nearDist() };
        void this.animateCam(this.clampCam(target), 360);
      } else {
        void this.animateCam(this.clampCam({ ...this.cam, dist: this.farDist() }), 360);
      }
    } else {
      this.lastNeutralTap = tap;
    }
  }

  private segmentDistCss(px: number, py: number, p0: THREE.Vector3, p1: THREE.Vector3): number {
    const a = this.tmpA.copy(p0).project(this.camera);
    const b = this.tmpB.copy(p1).project(this.camera);
    if (a.z > 1 || b.z > 1) return Infinity;
    const A = this.pipe.ndcToCss(a.x, a.y, this.dpr);
    const B = this.pipe.ndcToCss(b.x, b.y, this.dpr);
    const len = Math.hypot(B.x - A.x, B.y - A.y);
    const t = len > 0 ? Math.max(0, Math.min(1, ((px - A.x) * (B.x - A.x) + (py - A.y) * (B.y - A.y)) / (len * len))) : 0;
    return Math.hypot(px - (A.x + (B.x - A.x) * t), py - (A.y + (B.y - A.y) * t));
  }

  private tmpA = new THREE.Vector3();
  private tmpB = new THREE.Vector3();

  private pickPickup(px: number, py: number): { kind: "gift" | "collectible"; id: number; world: THREE.Vector3; dist: number } | null {
    let best: { kind: "gift" | "collectible"; id: number; world: THREE.Vector3; dist: number } | null = null;
    for (const h of this.pickups.getHitPoints()) {
      const p = this.tmpA.copy(h.world).project(this.camera);
      if (p.z > 1) continue;
      const css = this.pipe.ndcToCss(p.x, p.y, this.dpr);
      const d = Math.hypot(px - css.x, py - css.y);
      if (d <= 30 && (!best || d < best.dist)) {
        best = { kind: h.kind, id: h.id, world: h.world, dist: d };
      }
    }
    return best;
  }

  /** Nearest pet whose feet→head segment lies within the tap radius (CSS px, canvas-relative). */
  private downPet: { id: number; at: number } | null = null;
  /** owner signs in front of each house (pet face on a wooden board) */
  private readonly houseSigns = new HouseSigns(VILLAGE_DENSITY);

  private pickPetHit(px: number, py: number): { id: number; dist: number } | null {
    let best: { id: number; dist: number } | null = null;
    for (const h of this.pets.hitPoints()) {
      const a = this.tmpA.copy(h.feet).project(this.camera);
      const b = this.tmpB.copy(h.head).project(this.camera);
      if (a.z > 1 || b.z > 1) continue;
      const A = this.pipe.ndcToCss(a.x, a.y, this.dpr);
      const B = this.pipe.ndcToCss(b.x, b.y, this.dpr);
      const len = Math.hypot(B.x - A.x, B.y - A.y);
      const t = len > 0 ? Math.max(0, Math.min(1, ((px - A.x) * (B.x - A.x) + (py - A.y) * (B.y - A.y)) / (len * len))) : 0;
      const d = Math.hypot(px - (A.x + (B.x - A.x) * t), py - (A.y + (B.y - A.y) * t));
      const radius = Math.max(PET_TAP_RADIUS_PX, len * 0.42);
      if (d <= radius && (!best || d < best.dist)) {
        best = { id: h.id, dist: d };
      }
    }
    return best;
  }

  private pickPet(px: number, py: number): number | null {
    return this.pickPetHit(px, py)?.id ?? null;
  }

  private updateHover(clientX: number, clientY: number): void {
    const rect = this.canvas.getBoundingClientRect();
    const cssX = clientX - rect.left;
    const cssY = clientY - rect.top;
    const pickup = this.pickPickup(cssX, cssY);
    const id = this.pickPet(cssX, cssY);
    let onBoard = false;
    let onYard = false;
    const board = this.world.props?.boardTarget;
    if (!pickup && id === null) {
      const n = this.pipe.cssToNdc(cssX, cssY, this.dpr);
      this.ndc.set(n.x, n.y);
      this.raycaster.setFromCamera(this.ndc, this.camera);
      if (this.yardEditPetId !== null && (this.world.props?.yardHitTargets.length ?? 0) > 0) {
        onYard = this.raycaster.intersectObjects(this.world.props!.yardHitTargets, false).length > 0;
      }
      if (!onYard && board) {
        onBoard = this.raycaster.intersectObject(board, false).length > 0;
      }
    }
    const hoverId = pickup ? null : id;
    if (hoverId !== this.hoverPetId) {
      this.hoverPetId = hoverId;
      this.pets.hoverTag(hoverId);
    }
    this.canvas.style.cursor = pickup || id !== null || onBoard || onYard ? "pointer" : "";
  }

  /* ───────────────────────── frame ───────────────────────── */

  private resize = () => {
    const w = Math.max(1, Math.floor(this.canvas.clientWidth || this.canvas.parentElement?.clientWidth || 1));
    const h = Math.max(1, Math.floor(this.canvas.clientHeight || this.canvas.parentElement?.clientHeight || 1));
    if (w === this.width && h === this.height) return;
    const wasFar = this.mode === "village" && Math.abs(this.cam.dist - this.farDist()) < 0.5;
    this.width = w;
    this.height = h;
    this.renderer.setSize(w, h, false);
    this.wipe.mat.uniforms.uAspect.value = w / h;
    if (this.decorScope?.scope === "yard") {
      const yCam = this.yardStudioCam(this.decorScope.petId);
      if (yCam) this.cam = yCam;
    } else if (this.mode === "room") this.cam = this.roomCam();
    else if (wasFar || this.zoomStop === 0) this.cam = this.clampCam({ ...this.cam, dist: this.farDist() });
    else this.cam = this.clampCam({ ...this.cam, dist: this.nearDist() });
  };

  private tick = (now: number) => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.tick);
    const dt = Math.min(0.1, (now - this.lastMs) / 1000);
    this.lastMs = now;
    this.elapsed += dt;

    // real sun + weather every frame (pure math, cheap)
    this.updateSun(dt, false);
    void this.lastLightingEval;

    if (this.camAnim) {
      const k = Math.min(1, (now - this.camAnim.t0) / this.camAnim.ms);
      const e = ease(k);
      const f = this.camAnim.from;
      const t = this.camAnim.to;
      this.cam = { x: f.x + (t.x - f.x) * e, y: f.y + (t.y - f.y) * e, z: f.z + (t.z - f.z) * e, dist: f.dist + (t.dist - f.dist) * e, yaw: f.yaw + (t.yaw - f.yaw) * e };
      if (k >= 1) {
        const done = this.camAnim.done;
        this.camAnim = null;
        done?.();
      }
    } else if (this.decorScope !== null && this.isAnyDecorDragging() && this.decorLastClient) {
      const rect = this.canvas.getBoundingClientRect();
      const cssX = this.decorLastClient.x - rect.left;
      const cssY = this.decorLastClient.y - rect.top;
      const vel = computeEdgeAutoPan(cssX, cssY, this.width, this.height, this.insets, 4.2, this.opts.reducedMotion);
      if (vel.vx !== 0 || vel.vz !== 0) {
        const sb = this.studioCamBounds();
        const cy = Math.cos(this.cam.yaw);
        const sy = Math.sin(this.cam.yaw);
        const dx = (vel.vx * cy + vel.vz * sy) * dt;
        const dz = (-vel.vx * sy + vel.vz * cy) * dt;
        const nx = Math.max(sb.minX, Math.min(sb.maxX, this.cam.x + dx));
        const nz = Math.max(sb.minZ, Math.min(sb.maxZ, this.cam.z + dz));
        if (nx !== this.cam.x || nz !== this.cam.z) {
          this.cam = { ...this.cam, x: nx, z: nz };
          this.applyCamera();
          const ray = this.rayFromClient(this.decorLastClient.x, this.decorLastClient.y);
          if (this.decorScope.scope === "room") {
            const pid = this.roomDragPointerId ?? this.activeDecorPointerId ?? 1;
            this.roomDecor()?.handleDecorPointerMove?.(ray, {
              clientX: this.decorLastClient.x,
              clientY: this.decorLastClient.y,
              pointerId: pid,
            });
          } else {
            this.updateYardDragAt(this.decorLastClient.x, this.decorLastClient.y);
          }
        }
      }
    } else if (this.pointers.size === 0 && this.mode === "village" && this.decorScope === null) {
      const phys: CamPhysicsState = { x: this.cam.x, z: this.cam.z, vx: this.camVel.x, vz: this.camVel.z };
      stepCameraPhysics(phys, this.camBounds(), dt, this.opts.reducedMotion);
      this.cam = { ...this.cam, x: phys.x, z: phys.z };
      this.camVel.x = phys.vx;
      this.camVel.z = phys.vz;
    }
    if (this.wipeAnim) {
      const k = Math.min(1, (now - this.wipeAnim.t0) / this.wipeAnim.ms);
      const r = this.wipeAnim.from + (this.wipeAnim.to - this.wipeAnim.from) * ease(k);
      this.wipe.mat.uniforms.uR.value = Math.round(r * 48) / 48; // stepped, pixel-ish
      if (k >= 1) {
        const done = this.wipeAnim.done;
        this.wipeAnim = null;
        done();
      }
    }
    this.applyCamera();

    const rm = this.opts.reducedMotion;
    const wx = this.weather.mix;
    this.audio.setAmbience({ rain: wx.rain, wind: wx.wind, inRoom: this.mode === "room" });
    this.world.uniforms.uWind.value = windStrength(wx.wind, rm);
    let scene: THREE.Scene;
    if (this.mode === "room" && this.room) {
      const lean = this.opts.petMotion === false ? 0 : PET_LEAN;
      this.room.stretch = 1 / Math.cos(this.pitch - lean);
      this.room.lift = this.opts.petMotion === false ? 1 : 1 / Math.cos(this.pitch);
      this.room.lean = lean;
      this.room.aligner = this.opts.petMotion === false ? null : this.alignFn;
      this.room.motion = this.opts.petMotion !== false;
      this.room.lit = this.opts.litSprites !== false;
      this.room.facings8 = this.opts.facings8 !== false;
      this.room.update(dt, this.cam.yaw, this.lighting);
      this.roomVfx?.update(dt);
      this.roomBursts?.update(dt);
      clampBubblesToViewport(this.camera, this.pipe, this.width, this.height, this.insets, this.dpr, [], this.room.scene);
      scene = this.room.scene;
    } else {
      const px = 1 / this.densityVillage;
      const pal = this.world.update(dt, rm ? 0 : this.elapsed, rm, px);
      const lean = this.opts.petMotion === false ? 0 : PET_LEAN;
      this.pets.stretch = 1 / Math.cos(this.pitch - lean);
      this.pets.lift = this.opts.petMotion === false ? 1 : 1 / Math.cos(this.pitch);
      this.pets.lean = lean;
      this.pets.aligner = this.opts.petMotion === false ? null : this.alignFn;
      this.pets.motion = this.opts.petMotion !== false;
      this.pets.lit = this.opts.litSprites !== false;
      this.pets.lightDir.copy(this.world.sun.position).normalize();
      this.pets.lamps = this.world.props?.lights ?? [];
      // Storm overcast raises pal.glow even during the day, so lamp rim lights up properly
      this.pets.lampLevel = Math.min(1, (pal ? pal.glow : this.sun?.glow ?? 0) * 1.2);
      this.pets.rain = wx.rain + wx.snow * 0.6;
      // weather particles around the camera target, sized in RT pixels
      this.camTarget.set(this.cam.x, 0, this.cam.z);
      this.world.rain.update(this.elapsed, wx.rain, this.camTarget, wx.wind, px, rm);
      this.world.snow.update(this.elapsed, wx.snow, this.camTarget, wx.wind, px, rm);
      this.world.splash.update(this.elapsed, wx.rain * 0.9, this.camTarget, wx.wind, px, rm);
      this.world.props?.setWind(wx.wind);
      this.pets.facings8 = this.opts.facings8 !== false;
      this.pets.update(dt, this.cam.yaw, this.lighting.period, rm);
      if (this.plazaAnim) {
        const pa = this.plazaAnim;
        pa.t += dt;
        const { walkDur, cheerDur, retDur } = pa;
        if (pa.t < walkDur) {
          const k = ease(pa.t / walkDur);
          for (const it of pa.items) {
            it.actor.group.position.lerpVectors(it.from, it.to, k);
            if (this.layout) it.actor.group.position.y = surfaceY(this.layout, it.actor.group.position.x, it.actor.group.position.z);
            it.actor.faceToward(it.to.x, it.to.z);
            it.actor.setPose("walk");
          }
        } else if (pa.t < walkDur + cheerDur) {
          for (const it of pa.items) {
            it.actor.group.position.copy(it.to);
            if (this.layout) it.actor.group.position.y = surfaceY(this.layout, it.to.x, it.to.z);
            it.actor.faceToward(pa.boardLook.x, pa.boardLook.z);
            it.actor.setPose("happy");
          }
          if (!pa.cheered) {
            pa.cheered = true;
            this.audio.playCelebrate();
            this.villageBursts.spawn(pa.jarPos.clone(), "star", rm);
            this.villageBursts.spawn(pa.jarPos.clone().add(new THREE.Vector3(0, 0.16, 0)), "heart", rm);
            for (const it of pa.items) {
              it.actor.triggerHappy(cheerDur);
              this.villageBursts.spawn(it.actor.getBodyWorld().top.clone(), "star", rm);
            }
          }
        } else if (pa.t < walkDur + cheerDur + retDur) {
          const k = ease((pa.t - walkDur - cheerDur) / retDur);
          for (const it of pa.items) {
            it.actor.group.position.lerpVectors(it.to, it.from, k);
            if (this.layout) it.actor.group.position.y = surfaceY(this.layout, it.actor.group.position.x, it.actor.group.position.z);
            it.actor.faceToward(it.from.x, it.from.z);
            it.actor.setPose("walk");
          }
        } else {
          for (const it of pa.items) {
            it.actor.group.position.copy(it.from);
            if (this.layout) it.actor.group.position.y = surfaceY(this.layout, it.from.x, it.from.z);
            it.actor.setPose(null);
          }
          this.plazaAnim = null;
          pa.done();
        }
      }
      this.dialogue.update(
        dt,
        (id) => this.pets.get(id),
        (id) => this.pets.isInside(id),
        rm
      );
      clampBubblesToViewport(
        this.camera,
        this.pipe,
        this.width,
        this.height,
        this.insets,
        this.dpr,
        this.world.props?.chimneys ?? [],
        this.world.scene
      );
      this.pickups.update(rm ? 0 : this.elapsed, rm, px);
      this.villageVfx.update(dt);
      this.villageBursts.update(dt);
      scene = this.world.scene;
    }
    // thunder: an occasional screen flash; fog pulls the distance in
    this.pipe.setFlash(this.flash.update(dt, this.weather.mix.thunder, rm));
    if (this.mode === "village") {
      const fog = this.world.scene.fog as THREE.Fog;
      const f = this.world.fogAmount;
      fog.near = this.cam.dist * (1.05 - 0.32 * f);
      fog.far = this.cam.dist * (2.4 - 0.75 * f);
    }
    if (this.focusPetId !== null) {
      const a = this.getPetScreenAnchor(this.focusPetId);
      if (a) this.pipe.setFocusCircle(a.x, a.y, a.radius * 1.5 + 8, this.dpr);
    } else if (this.mode === "village") {
      if (this.yardDimCurrent !== this.yardDimTarget) {
        if (rm) {
          this.yardDimCurrent = this.yardDimTarget;
        } else {
          const step = dt * 0.65;
          if (this.yardDimCurrent < this.yardDimTarget) this.yardDimCurrent = Math.min(this.yardDimTarget, this.yardDimCurrent + step);
          else this.yardDimCurrent = Math.max(this.yardDimTarget, this.yardDimCurrent - step);
        }
      }
      if (this.yardDimCurrent > 0.001 && this.decorScope?.scope === "yard") {
        const frame = this.world.props?.getYardFocusFrame(this.decorScope.petId) ?? null;
        if (frame) {
          const cNdc = this.anchorV.copy(frame.center).project(this.camera);
          const centerCss = this.pipe.ndcToCss(cNdc.x, cNdc.y, this.dpr);
          const edgeWorld = this.tmpA.copy(frame.center).add(new THREE.Vector3(frame.radiusWorld, 0, 0)).project(this.camera);
          const edgeCss = this.pipe.ndcToCss(edgeWorld.x, edgeWorld.y, this.dpr);
          const radiusCss = Math.max(96, Math.hypot(edgeCss.x - centerCss.x, edgeCss.y - centerCss.y));
          this.pipe.setFocusCircle(centerCss.x, centerCss.y, radiusCss, this.dpr);
          this.pipe.setFocusDim(this.yardDimCurrent);
        }
      } else {
        this.pipe.setFocusDim(this.yardDimCurrent);
      }
    } else {
      this.pipe.setFocusDim(0);
    }
    this.renderActiveFrame(scene);
    this.trackFps(dt);
  };

  private renderActiveFrame(scene: THREE.Scene): void {
    this.pipe.render(this.renderer, scene);
    renderBubbleOverlay(this.renderer, this.width, this.height);
    const r = this.wipe.mat.uniforms.uR.value as number;
    if (this.wipeAnim || r < Math.hypot(this.aspect, 1) / 2) {
      this.renderer.clearDepth();
      this.renderer.render(this.wipe.scene, this.wipe.cam);
    }
  }

  /** fps reporting + adaptive pixel ratio when the device struggles */
  private trackFps(dt: number): void {
    this.fpsFrames++;
    this.fpsAcc += dt;
    if (this.fpsAcc < 1) return;
    const fps = this.fpsFrames / this.fpsAcc;
    this.fpsFrames = 0;
    this.fpsAcc = 0;
    this.opts.onFps?.(fps);
    if (typeof document !== "undefined" && document.hidden) return;
    this.slowSeconds = fps < 45 ? this.slowSeconds + 1 : 0;
    if (this.slowSeconds >= 3 && this.dpr > 1) {
      this.dpr = Math.max(1, this.dpr - 0.5);
      this.renderer.setPixelRatio(this.dpr);
      this.renderer.setSize(this.width, this.height, false);
      this.slowSeconds = 0;
    }
  }

  private disposeRoom(): void {
    if (!this.room) return;
    this.room.dispose();
    this.roomVfx?.dispose();
    this.roomBursts?.dispose();
    this.room = null;
    this.roomVfx = null;
    this.roomBursts = null;
    if (this.mode === "room") this.mode = "village";
  }
}
