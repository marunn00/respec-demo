import * as THREE from "three";
import {
  CAMERA_PRESET_SPECS,
  type CreatorStudioConfig,
} from "../lib/creatorStudio";
import { getIslandTierSpec, type IslandLevel } from "../lib/island";
import type { FormStage, SpeciesId, TimePeriod } from "../lib/types";
import { resolveLightingState, type LightingState } from "./clock";
import {
  buildFairytaleHarborScene,
  type FairytaleHarborHandle,
} from "./fairytaleHarbor";
import {
  buildFairytaleHouseInterior,
  SPECIES_HOUSE_PALETTES,
  type FairytaleHouseInteriorHandle,
} from "./fairytaleHouseInterior";
import {
  applyFurnitureLighting,
  buildFurnitureMesh,
  type LampHandle,
} from "./furniture3d";
import { createPaintedDistanceMaterial } from "./illustratedStyle";
import { resolveVisualReference } from "./renderReferences";
import {
  PetActor,
  VfxPool,
  type ScenePetInput,
  type VfxKind,
  type WanderBounds,
} from "./petBillboard";
import { resolveThemeSpec, TextureRegistry, type WindowStyle } from "./textures";

export interface ScenePet extends ScenePetInput {
  species?: SpeciesId;
  formStage?: FormStage;
  track?: string;
  category?: string;
}

export interface SceneFurniture {
  id?: number;
  itemId: string;
  x: number;
  y: number;
  rotation: number;
}

export interface DioramaSceneData {
  mode: "hub" | "room";
  themeId: string;
  pets: ScenePet[];
  furniture: SceneFurniture[];
  activePetId?: number;
  editMode?: boolean;
  islandLevel?: IslandLevel;
}

export interface HouseTransitionOverlayState {
  active: boolean;
  phase: "entering" | "arriving" | "exiting";
  petName: string;
  houseTitle: string;
  accentColor: string;
  opacity: number;
}

export interface DioramaCallbacks {
  onPetClick?: (petId: number) => void;
  onTileClick?: (x: number, y: number) => void;
  onBubbleAnchorChange?: (
    anchor: PetScreenAnchor | null,
    viewport: { width: number; height: number }
  ) => void;
  onHouseTransitionChange?: (state: HouseTransitionOverlayState | null) => void;
}

export interface PetScreenAnchor {
  x: number;
  y: number;
  visible: boolean;
}

const MAX_HUB_PETS = 16;
const DEFAULT_YAW_RAD = 0;
const MAX_YAW_RAD = (42 * Math.PI) / 180;
const DEFAULT_PITCH_RAD = (35 * Math.PI) / 180;
const MIN_PITCH_RAD = (8 * Math.PI) / 180;
const MAX_PITCH_RAD = (40 * Math.PI) / 180;
const DEFAULT_ROOM_DISTANCE = 12.2;
const DEFAULT_HUB_DISTANCE = 13.4;
const MIN_ZOOM_DISTANCE = 3.8;
const MAX_ZOOM_DISTANCE = 16.5;
const CLICK_MOVE_THRESHOLD_PX = 6;
const AMBIENT_PARTICLE_COUNT = 120;

interface PointerState {
  startX: number;
  startY: number;
  lastX: number;
  lastY: number;
  maxMovePx: number;
}

interface OrbitingOrb {
  mesh: THREE.Mesh;
  halo: THREE.Mesh;
  radius: number;
  speed: number;
  phase: number;
  baseY: number;
}

interface AtmosphereSpec {
  skyTop: string;
  skyMid: string;
  skyBot: string;
  starOpacity: number;
  shaftColor: string;
  shaftOpacity: number;
  winFillColor: string;
  winFillIntensity: number;
  particleColor: string;
  particleOpacity: number;
}

function disposeObjectSubtree(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if (
      obj instanceof THREE.Mesh ||
      obj instanceof THREE.LineSegments ||
      obj instanceof THREE.Points
    ) {
      obj.geometry.dispose();
      if (Array.isArray(obj.material)) {
        for (const m of obj.material) m.dispose();
      } else {
        obj.material.dispose();
      }
    }
  });
}

function worldToGridCoord(worldCoord: number): number {
  return Math.max(0, Math.min(7, Math.floor(worldCoord + 4)));
}

function clampGridCoord(val: number): number {
  return Math.max(0, Math.min(7, Math.round(val)));
}

function blendHexString(hexA: string, hexB: string, t: number): string {
  const c = new THREE.Color(hexA).lerp(
    new THREE.Color(hexB),
    Math.max(0, Math.min(1, t))
  );
  return `#${c.getHexString()}`;
}

function categoryOrbColor(category?: string, track?: string): string {
  switch (category) {
    case "study":
      return "#ffd266";
    case "cert":
      return "#6eb5ff";
    case "diet":
      return "#5ee0a4";
    case "travel":
      return "#52e0e8";
    case "saju":
    case "compat":
    case "love":
      return "#b88cff";
    case "bucket":
    case "custom":
      return "#ff9680";
    default:
      return track === "life" ? "#b88cff" : "#62d2c8";
  }
}

function resolveAtmosphereSpec(
  lighting: LightingState,
  mode: "hub" | "room",
  themeId: string,
  creatorConfig: CreatorStudioConfig | null = null
): AtmosphereSpec {
  const isPastel = Boolean(creatorConfig?.enabled && creatorConfig.pastelFairytaleBg);
  if (isPastel) {
    // Cozy Grove x Cats & Soup pastel fairytale sky & warm lamp atmosphere
    const weatherColor =
      creatorConfig?.weather === "petals"
        ? "#ffd2dc"
        : creatorConfig?.weather === "rain"
          ? "#c7e4f7"
          : creatorConfig?.weather === "snow"
            ? "#fffdf8"
            : creatorConfig?.weather === "fireflies"
              ? "#ffe68a"
              : "#fff4cf";
    const weatherOpacity =
      creatorConfig?.weather === "clear"
        ? 0.0
        : Math.max(0.15, Math.min(0.95, (creatorConfig?.particleDensity ?? 65) / 100));

    switch (lighting.period) {
      case "morning":
        return {
          skyTop: "#2c82db",
          skyMid: "#62bff0",
          skyBot: "#c7ecfa",
          starOpacity: 0.04,
          shaftColor: "#ffebc2",
          shaftOpacity: 0.36,
          winFillColor: "#ffe8c6",
          winFillIntensity: 0.85,
          particleColor: weatherColor,
          particleOpacity: weatherOpacity,
        };
      case "day":
        return {
          skyTop: "#1f73d4",
          skyMid: "#57bced",
          skyBot: "#b8e8fa",
          starOpacity: 0,
          shaftColor: "#fff8df",
          shaftOpacity: 0.32,
          winFillColor: "#f3f9ee",
          winFillIntensity: 0.72,
          particleColor: weatherColor,
          particleOpacity: weatherOpacity,
        };
      case "sunset":
        return {
          skyTop: "#544ea1",
          skyMid: "#f59678",
          skyBot: "#ffd594",
          starOpacity: 0.42,
          shaftColor: "#ffb88c",
          shaftOpacity: 0.42,
          winFillColor: "#ffbf8c",
          winFillIntensity: 1.0,
          particleColor: weatherColor,
          particleOpacity: weatherOpacity,
        };
      case "night":
      default:
        return {
          skyTop: "#121d47",
          skyMid: "#223873",
          skyBot: "#2c467a",
          starOpacity: 1.0,
          shaftColor: "#f7d688",
          shaftOpacity: 0.28,
          winFillColor: "#f3cf80",
          winFillIntensity: 0.95,
          particleColor: weatherColor,
          particleOpacity: weatherOpacity,
        };
    }
  }

  if (mode === "hub") {
    switch (lighting.period) {
      case "morning":
        return {
          skyTop: "#1a2b4f",
          skyMid: "#152340",
          skyBot: "#0b1224",
          starOpacity: 0.65,
          shaftColor: "#ffe0a8",
          shaftOpacity: 0,
          winFillColor: "#ffe0a8",
          winFillIntensity: 0,
          particleColor: "#85efe4",
          particleOpacity: 0.68,
        };
      case "day":
        return {
          skyTop: "#1e345c",
          skyMid: "#17294a",
          skyBot: "#0d1629",
          starOpacity: 0.45,
          shaftColor: "#fff4d6",
          shaftOpacity: 0,
          winFillColor: "#fff4d6",
          winFillIntensity: 0,
          particleColor: "#85efe4",
          particleOpacity: 0.6,
        };
      case "sunset":
        return {
          skyTop: "#271d4d",
          skyMid: "#2e2047",
          skyBot: "#121024",
          starOpacity: 0.75,
          shaftColor: "#ff9f6e",
          shaftOpacity: 0,
          winFillColor: "#ff9f6e",
          winFillIntensity: 0,
          particleColor: "#ffd27d",
          particleOpacity: 0.72,
        };
      case "night":
      default:
        return {
          skyTop: "#0a1126",
          skyMid: "#101b38",
          skyBot: "#070b18",
          starOpacity: 1.0,
          shaftColor: "#8fb4ff",
          shaftOpacity: 0,
          winFillColor: "#8fb4ff",
          winFillIntensity: 0,
          particleColor: "#7be8dc",
          particleOpacity: 0.82,
        };
    }
  }

  const themeTint = resolveThemeSpec(themeId).backdropTint;
  switch (lighting.period) {
    case "morning":
      return {
        skyTop: blendHexString("#4a7ab5", themeTint, 0.22),
        skyMid: blendHexString("#86acd6", themeTint, 0.22),
        skyBot: blendHexString("#282538", themeTint, 0.35),
        starOpacity: 0,
        shaftColor: "#ffdca3",
        shaftOpacity: 0.28,
        winFillColor: "#ffe2b8",
        winFillIntensity: 0.65,
        particleColor: "#fff2c2",
        particleOpacity: 0.52,
      };
    case "day":
      return {
        skyTop: blendHexString("#3875b5", themeTint, 0.22),
        skyMid: blendHexString("#66a6d9", themeTint, 0.22),
        skyBot: blendHexString("#1e2e42", themeTint, 0.35),
        starOpacity: 0,
        shaftColor: "#fff6db",
        shaftOpacity: 0.22,
        winFillColor: "#eaf4ff",
        winFillIntensity: 0.5,
        particleColor: "#fff8de",
        particleOpacity: 0.44,
      };
    case "sunset":
      return {
        skyTop: blendHexString("#2f2454", themeTint, 0.2),
        skyMid: blendHexString("#7d3f5e", themeTint, 0.22),
        skyBot: blendHexString("#241729", themeTint, 0.35),
        starOpacity: 0.28,
        shaftColor: "#ff9e6b",
        shaftOpacity: 0.3,
        winFillColor: "#ff9e6b",
        winFillIntensity: 0.9,
        particleColor: "#ffc07d",
        particleOpacity: 0.64,
      };
    case "night":
    default:
      return {
        skyTop: blendHexString("#0a1128", themeTint, 0.2),
        skyMid: blendHexString("#142147", themeTint, 0.22),
        skyBot: blendHexString("#080c1a", themeTint, 0.35),
        starOpacity: 0.95,
        shaftColor: "#8bb2ff",
        shaftOpacity: 0.21,
        winFillColor: "#7ca8ff",
        winFillIntensity: 1.05,
        particleColor: "#85ece0",
        particleOpacity: 0.72,
      };
  }
}

/**
 * Pure vanilla Three.js 2.5D HD-2D diorama engine supporting Mind Hub & 8x8 Pet Rooms,
 * atmospheric sky gradients, window light shafts, real-time day/night lighting, voxel furniture
 * with night PointLights, 4-directional pixel billboard pets, camera orbit/zoom, and 3D VFX.
 */
export class DioramaEngine {
  private container: HTMLElement;
  private callbacks: DioramaCallbacks;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private textures: TextureRegistry;
  private vfxPool: VfxPool;

  private paintTarget: THREE.WebGLRenderTarget;
  private paintMaterial: THREE.ShaderMaterial;
  private paintQuad: THREE.Mesh;
  private paintScene = new THREE.Scene();
  private paintCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  private sunLight: THREE.DirectionalLight;
  private ambientLight: THREE.AmbientLight;
  private hemiLight: THREE.HemisphereLight;
  private hubOrbLight: THREE.PointLight | null = null;
  private hubOrbMesh: THREE.Mesh | null = null;
  private windowFillLight: THREE.PointLight | null = null;

  private skyDomeMesh: THREE.Mesh;
  private skyDomeUniforms: {
    uTopColor: { value: THREE.Color };
    uMidColor: { value: THREE.Color };
    uBotColor: { value: THREE.Color };
    uStarOpacity: { value: number };
    uTime: { value: number };
    uSunDir: { value: THREE.Vector3 };
    uSunColor: { value: THREE.Color };
    uIsNight: { value: number };
    uCloudOpacity: { value: number };
  };

  private ambientPoints: THREE.Points;
  private ambientMaterial: THREE.PointsMaterial;
  private particleBaseX: Float32Array;
  private particleBaseZ: Float32Array;
  private particlePhases: Float32Array;
  private particleSpeeds: Float32Array;

  private environmentGroup = new THREE.Group();
  private harborHandle: FairytaleHarborHandle | null = null;
  private houseInteriorHandle: FairytaleHouseInteriorHandle | null = null;
  private hubOrbsGroup = new THREE.Group();
  private furnitureGroup = new THREE.Group();
  private petsGroup = new THREE.Group();
  private editOverlayGroup = new THREE.Group();

  private floorHitMesh: THREE.Mesh | null = null;
  private hoverHighlightMesh: THREE.Mesh | null = null;
  private skyWindowMaterial: THREE.MeshBasicMaterial | null = null;
  private skyWindowTexture: THREE.CanvasTexture | null = null;
  private lightShaftMaterial: THREE.MeshBasicMaterial | null = null;
  private floorPoolMaterial: THREE.MeshBasicMaterial | null = null;

  private hubOrbs: OrbitingOrb[] = [];
  private lastHubOrbsSig = "";

  private petActors = new Map<number, PetActor>();
  private furnitureLamps: LampHandle[] = [];
  private furnitureAnimTargets: {
    mesh: THREE.Object3D;
    baseY: number;
    speed: number;
    amp: number;
  }[] = [];
  private blockedTiles = new Set<string>();

  private mode: "hub" | "room" = "hub";
  private themeId = "theme_cozy_loft";
  private activePetId: number | undefined = undefined;
  private activePetSpecies: SpeciesId = "lumi";
  private islandLevel: IslandLevel = 1;
  private editMode = false;
  private lastRoomKey = "";
  private lastFurnitureSig = "";
  private lastSkyPeriod: TimePeriod | null = null;
  private lastSkyTheme = "";

  // Cinematic house-entry / exit transition state
  private houseTransition: {
    kind: "enter_from_island" | "hop_house" | "exit_to_island";
    elapsed: number;
    midpointSec: number;
    durationSec: number;
    midpointFired: boolean;
    petId: number | null;
    petName: string;
    houseTitle: string;
    accentColor: string;
    doorIndex: number;
    doorTarget: THREE.Vector3;
    onMidpoint: () => void;
    onComplete?: () => void;
  } | null = null;
  private pendingRoomArrivalPetId: number | null = null;
  private targetCameraTarget = new THREE.Vector3(0, 0.35, 0);

  private timeOverride: TimePeriod | "realtime" = "realtime";
  private creatorConfig: CreatorStudioConfig | null = null;
  private lastLighting: LightingState;
  private lastClockEvalMs = 0;

  // Smoothed lighting & atmosphere interpolation state
  private targetSunColor = new THREE.Color();
  private targetAmbientColor = new THREE.Color();
  private targetHemiColor = new THREE.Color();
  private targetSunPos = new THREE.Vector3();
  private targetSunIntensity = 1.2;
  private targetAmbientIntensity = 0.65;
  private targetHemiIntensity = 0.4;
  private targetSkyTop = new THREE.Color();
  private targetSkyMid = new THREE.Color();
  private targetSkyBot = new THREE.Color();
  private targetStarOpacity = 0.9;
  private targetShaftColor = new THREE.Color();
  private targetShaftOpacity = 0;
  private targetWinFillColor = new THREE.Color();
  private targetWinFillIntensity = 0;
  private targetParticleColor = new THREE.Color();
  private targetParticleOpacity = 0.6;

  private currSunColor = new THREE.Color();
  private currAmbientColor = new THREE.Color();
  private currHemiColor = new THREE.Color();
  private currSunPos = new THREE.Vector3(5, 16, 7);
  private currSunIntensity = 1.2;
  private currAmbientIntensity = 0.65;
  private currHemiIntensity = 0.4;
  private currSkyTop = new THREE.Color();
  private currSkyMid = new THREE.Color();
  private currSkyBot = new THREE.Color();
  private currStarOpacity = 0.9;
  private currShaftColor = new THREE.Color();
  private currShaftOpacity = 0;
  private currWinFillColor = new THREE.Color();
  private currWinFillIntensity = 0;
  private currParticleColor = new THREE.Color();
  private currParticleOpacity = 0.6;

  // Camera spherical orbit state
  private yaw = DEFAULT_YAW_RAD;
  private targetYaw = DEFAULT_YAW_RAD;
  private pitch = DEFAULT_PITCH_RAD;
  private targetPitch = DEFAULT_PITCH_RAD;
  private distance = DEFAULT_HUB_DISTANCE;
  private targetDistance = DEFAULT_HUB_DISTANCE;
  private cameraTarget = new THREE.Vector3(0, 0.35, 0);
  private viewportWidth = 1;
  private viewportHeight = 1;
  private aspectFitFactor = 1;

  // Bubble anchor tracking inside engine rAF loop
  private bubbleAnchorPetId: number | null = null;
  private lastAnchorX = -9999;
  private lastAnchorY = -9999;
  private lastAnchorVisible = false;
  private lastAnchorViewportW = 0;
  private lastAnchorViewportH = 0;

  // Pointer & pinch tracking
  private activePointers = new Map<number, PointerState>();
  private lastPinchDist: number | null = null;
  private wasMultiTouch = false;
  private raycaster = new THREE.Raycaster();
  private pointerNdc = new THREE.Vector2();

  private rafId = 0;
  private lastFrameMs = 0;
  private elapsedSec = 0;
  private disposed = false;
  private resizeObserver: ResizeObserver | null = null;

  // Bound listeners for deterministic cleanup
  private onPointerDownBound = (e: PointerEvent) => this.handlePointerDown(e);
  private onPointerMoveBound = (e: PointerEvent) => this.handlePointerMove(e);
  private onPointerUpBound = (e: PointerEvent) => this.handlePointerUp(e);
  private onPointerCancelBound = (e: PointerEvent) => this.handlePointerCancel(e);
  private onWheelBound = (e: WheelEvent) => this.handleWheel(e);
  private onWindowResizeBound = () => this.handleResize();
  private onContextLostBound = (e: Event) => {
    e.preventDefault();
  };
  private onContextRestoredBound = () => {
    if (!this.disposed) {
      this.handleResize();
      this.updateLightingTargets(this.lastLighting, true);
    }
  };

  constructor(container: HTMLElement, callbacks: DioramaCallbacks = {}) {
    this.container = container;
    this.callbacks = callbacks;

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: "high-performance",
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;

    this.paintTarget = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.HalfFloatType,
      samples: 4,
    });
    this.paintTarget.depthTexture = new THREE.DepthTexture(1, 1);
    this.paintMaterial = createPaintedDistanceMaterial();
    this.paintMaterial.uniforms.tColor.value = this.paintTarget.texture;
    this.paintMaterial.uniforms.tDepth.value = this.paintTarget.depthTexture;
    this.paintQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.paintMaterial);
    this.paintQuad.frustumCulled = false;
    this.paintScene.add(this.paintQuad);

    const canvas = this.renderer.domElement;
    canvas.style.width = "100%";
    canvas.style.height = "100%";
    canvas.style.display = "block";
    canvas.style.touchAction = "none";
    canvas.style.cursor = "grab";
    this.container.appendChild(canvas);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color("#0d111a");
    this.scene.fog = new THREE.FogExp2("#0d111a", 0.013);

    this.camera = new THREE.PerspectiveCamera(36, 1, 0.1, 100);
    this.textures = new TextureRegistry();
    this.vfxPool = new VfxPool();

    // Painterly anime sky dome with billowing cel clouds, glowing sun/moon & god-rays
    this.skyDomeUniforms = {
      uTopColor: { value: new THREE.Color("#257ad6") },
      uMidColor: { value: new THREE.Color("#6dcbf2") },
      uBotColor: { value: new THREE.Color("#e0f6f8") },
      uStarOpacity: { value: 0.0 },
      uTime: { value: 0 },
      uSunDir: { value: new THREE.Vector3(0.78, 0.05, -0.62).normalize() },
      uSunColor: { value: new THREE.Color("#fff4cc") },
      uIsNight: { value: 0 },
      uCloudOpacity: { value: 1.0 },
    };
    const skyDomeMat = new THREE.ShaderMaterial({
      uniforms: this.skyDomeUniforms,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      vertexShader: `
        varying vec3 vWorldDir;
        void main() {
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uTopColor;
        uniform vec3 uMidColor;
        uniform vec3 uBotColor;
        uniform float uStarOpacity;
        uniform float uTime;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform float uIsNight;
        uniform float uCloudOpacity;
        varying vec3 vWorldDir;

        float hash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }

        float valueNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          float a = hash21(i);
          float b = hash21(i + vec2(1.0, 0.0));
          float c = hash21(i + vec2(0.0, 1.0));
          float d = hash21(i + vec2(1.0, 1.0));
          return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
        }

        float fbm(vec2 p) {
          float v = 0.0;
          float amp = 0.5;
          for (int i = 0; i < 4; i++) {
            v += amp * valueNoise(p);
            p = p * 2.03 + vec2(17.1, 31.7);
            amp *= 0.5;
          }
          return v;
        }

        void main() {
          vec3 dir = normalize(vWorldDir);
          float elev = clamp(dir.y, -0.2, 1.0);

          // Rich painterly anime sky gradient starting low so horizon stays vibrant azure
          vec3 sky = mix(uBotColor, uMidColor, smoothstep(-0.03, 0.075, elev));
          sky = mix(sky, uTopColor, smoothstep(0.06, 0.28, elev));

          vec3 sDir = normalize(uSunDir);
          float sunDot = dot(dir, sDir);
          float sunAngle = acos(clamp(sunDot, -1.0, 1.0));
          vec3 upRef = vec3(0.0, 1.0, 0.0);
          vec3 sRight = normalize(cross(upRef, sDir));
          vec3 sUp = cross(sDir, sRight);

          // Twinkling night stars & 4-point sparkles
          if (uStarOpacity > 0.01 && dir.y > -0.01) {
            float azStar = atan(dir.x, -dir.z);
            vec2 starUv = vec2(azStar * 22.0, dir.y * 46.0);
            vec2 cell = floor(starUv);
            vec2 local = fract(starUv) - 0.5;
            float rnd = hash21(cell);
            if (rnd > 0.945) {
              float twinkle = 0.55 + 0.45 * sin(uTime * 2.4 + rnd * 62.83);
              float starShape = smoothstep(0.2, 0.02, length(local))
                              + smoothstep(0.07, 0.0, abs(local.x)) * smoothstep(0.42, 0.0, abs(local.y)) * 0.7
                              + smoothstep(0.07, 0.0, abs(local.y)) * smoothstep(0.42, 0.0, abs(local.x)) * 0.7;
              float mask = smoothstep(0.0, 0.06, dir.y);
              sky += vec3(0.96, 0.98, 1.0) * (uStarOpacity * twinkle * mask * starShape * 1.15);
            }
          }

          // Multi-layered painterly Ghibli cumulus clouds across the visible horizon & upper sky
          if (uCloudOpacity > 0.01 && dir.y > -0.04) {
            float az = atan(dir.x, -dir.z);
            vec2 cloudUv = vec2(az * 2.1 + uTime * 0.006, dir.y * 7.5);
            float n1 = fbm(cloudUv * 1.15);
            float n2 = fbm(cloudUv * 2.4 - vec2(uTime * 0.01, 0.0));
            float shape = n1 * 0.72 + n2 * 0.28;
            float cumulusBand = smoothstep(-0.01, 0.04, dir.y) * (1.0 - smoothstep(0.16, 0.34, dir.y));
            float cloudMask = smoothstep(0.48, 0.65, shape + cumulusBand * 0.16);
            // Part clouds gently around the sun/moon so the celestial body shines cleanly
            cloudMask *= smoothstep(0.045, 0.12, sunAngle);
            float cloudShade = smoothstep(0.45, 0.7, fbm(cloudUv * 1.15 - vec2(0.08, 0.14)));

            vec3 cloudLit = mix(vec3(1.0, 0.99, 0.96), uSunColor, 0.22);
            vec3 cloudShadow = mix(uMidColor * 0.88, vec3(0.62, 0.8, 0.96), 0.5);
            if (uIsNight > 0.4) {
              cloudLit = mix(cloudLit, vec3(0.34, 0.48, 0.78), smoothstep(0.4, 1.0, uIsNight));
              cloudShadow = mix(cloudShadow, vec3(0.15, 0.23, 0.46), smoothstep(0.4, 1.0, uIsNight));
            }
            float celLit = smoothstep(0.34, 0.56, cloudShade);
            vec3 cloudCol = mix(cloudShadow, cloudLit, celLit);
            cloudCol += uSunColor * exp(-sunAngle * 3.5) * 0.3 * (1.0 - uIsNight * 0.65);

            float fadeH = smoothstep(-0.02, 0.03, dir.y) * (1.0 - smoothstep(0.55, 0.88, dir.y));
            sky = mix(sky, cloudCol, cloudMask * fadeH * uCloudOpacity * 0.88);
          }

          // Glowing anime sun (day/morning/sunset) or pearl crescent moon (night)
          if (uIsNight < 0.75) {
            float dayVis = 1.0 - smoothstep(0.45, 0.75, uIsNight);
            float corona = exp(-sunAngle * 5.2) * 0.46 + exp(-sunAngle * 16.0) * 0.78;
            float disc = 1.0 - smoothstep(0.032, 0.042, sunAngle);
            float rayAng = atan(dot(dir - sDir, sUp), dot(dir - sDir, sRight));
            float rays = pow(0.5 + 0.5 * sin(rayAng * 10.0 + uTime * 0.15), 3.0)
                       * exp(-sunAngle * 3.6) * 0.26;
            sky += uSunColor * (corona + rays) * dayVis;
            sky = mix(sky, vec3(1.0, 0.99, 0.93), disc * 0.98 * dayVis);
          }

          if (uIsNight > 0.25) {
            float nightVis = smoothstep(0.25, 0.75, uIsNight);
            float moonGlow = exp(-sunAngle * 6.5) * 0.48 + exp(-sunAngle * 18.0) * 0.56;
            float moonDisc = 1.0 - smoothstep(0.03, 0.037, sunAngle);
            vec3 cutDir = normalize(sDir + sRight * 0.019 + sUp * 0.015);
            float cutAngle = acos(clamp(dot(dir, cutDir), -1.0, 1.0));
            float crescentCut = 1.0 - smoothstep(0.026, 0.032, cutAngle);
            float crescent = clamp(moonDisc - crescentCut * 0.95, 0.0, 1.0);
            sky += vec3(0.68, 0.86, 1.0) * moonGlow * nightVis;
            sky = mix(sky, vec3(1.0, 0.97, 0.84), crescent * nightVis);
          }

          gl_FragColor = vec4(sky, 1.0);
          #include <colorspace_fragment>
        }
      `,
    });
    this.skyDomeMesh = new THREE.Mesh(
      new THREE.SphereGeometry(56, 32, 20),
      skyDomeMat
    );
    this.skyDomeMesh.renderOrder = -10;
    this.scene.add(this.skyDomeMesh);

    this.ambientLight = new THREE.AmbientLight("#b8c8e0", 0.65);
    this.scene.add(this.ambientLight);

    this.hemiLight = new THREE.HemisphereLight("#c9dcf2", "#262b38", 0.35);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight("#fff4dc", 1.35);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.bias = -0.0004;
    this.sunLight.shadow.normalBias = 0.025;
    this.sunLight.shadow.camera.left = -14;
    this.sunLight.shadow.camera.right = 14;
    this.sunLight.shadow.camera.top = 14;
    this.sunLight.shadow.camera.bottom = -14;
    this.sunLight.shadow.camera.near = 1;
    this.sunLight.shadow.camera.far = 42;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Pooled floating ambient motes / petals / rain / snow across full harbor & room width
    this.particleBaseX = new Float32Array(AMBIENT_PARTICLE_COUNT);
    this.particleBaseZ = new Float32Array(AMBIENT_PARTICLE_COUNT);
    this.particlePhases = new Float32Array(AMBIENT_PARTICLE_COUNT);
    this.particleSpeeds = new Float32Array(AMBIENT_PARTICLE_COUNT);
    const positions = new Float32Array(AMBIENT_PARTICLE_COUNT * 3);
    for (let i = 0; i < AMBIENT_PARTICLE_COUNT; i++) {
      const bx = (((i * 73 + 17) % 100) / 100 - 0.5) * 22.0;
      const bz = (((i * 41 + 11) % 100) / 100 - 0.5) * 16.0;
      const by = 0.35 + (((i * 29 + 7) % 100) / 100) * 4.8;
      this.particleBaseX[i] = bx;
      this.particleBaseZ[i] = bz;
      this.particlePhases[i] = (i * 1.37) % (Math.PI * 2);
      this.particleSpeeds[i] = 0.16 + (i % 7) * 0.04;
      positions[i * 3] = bx;
      positions[i * 3 + 1] = by;
      positions[i * 3 + 2] = bz;
    }
    const particleGeom = new THREE.BufferGeometry();
    particleGeom.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    this.ambientMaterial = new THREE.PointsMaterial({
      map: this.textures.getAmbientParticleTexture(),
      color: "#85efe4",
      size: 0.13,
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    });
    this.ambientPoints = new THREE.Points(particleGeom, this.ambientMaterial);
    this.scene.add(this.ambientPoints);

    this.scene.add(this.environmentGroup);
    this.scene.add(this.hubOrbsGroup);
    this.scene.add(this.furnitureGroup);
    this.scene.add(this.petsGroup);
    this.scene.add(this.editOverlayGroup);
    this.scene.add(this.vfxPool.root);

    this.buildEditOverlay();

    this.lastLighting = resolveLightingState(new Date(), this.timeOverride);
    this.updateLightingTargets(this.lastLighting, true);

    this.handleResize();
    this.updateCameraTransform();

    canvas.addEventListener("pointerdown", this.onPointerDownBound);
    canvas.addEventListener("pointermove", this.onPointerMoveBound);
    window.addEventListener("pointerup", this.onPointerUpBound);
    window.addEventListener("pointercancel", this.onPointerCancelBound);
    canvas.addEventListener("wheel", this.onWheelBound, { passive: false });
    window.addEventListener("resize", this.onWindowResizeBound);
    canvas.addEventListener("webglcontextlost", this.onContextLostBound, false);
    canvas.addEventListener("webglcontextrestored", this.onContextRestoredBound, false);

    if (typeof ResizeObserver !== "undefined") {
      this.resizeObserver = new ResizeObserver(() => this.handleResize());
      this.resizeObserver.observe(this.container);
    }

    this.lastFrameMs = performance.now();
    this.rafId = requestAnimationFrame((now) => this.tick(now));
  }

  private buildEditOverlay(): void {
    const hitGeom = new THREE.PlaneGeometry(8, 8);
    hitGeom.rotateX(-Math.PI / 2);
    const hitMat = new THREE.MeshBasicMaterial({
      visible: false,
    });
    this.floorHitMesh = new THREE.Mesh(hitGeom, hitMat);
    this.floorHitMesh.position.y = 0.005;
    this.editOverlayGroup.add(this.floorHitMesh);

    const vertices: number[] = [];
    for (let i = -4; i <= 4; i++) {
      vertices.push(i, 0.015, -4, i, 0.015, 4);
      vertices.push(-4, 0.015, i, 4, 0.015, i);
    }
    const gridGeom = new THREE.BufferGeometry();
    gridGeom.setAttribute(
      "position",
      new THREE.Float32BufferAttribute(vertices, 3)
    );
    const gridMat = new THREE.LineBasicMaterial({
      color: "#62d2c8",
      transparent: true,
      opacity: 0.38,
    });
    const gridLines = new THREE.LineSegments(gridGeom, gridMat);
    this.editOverlayGroup.add(gridLines);

    const hlGeom = new THREE.PlaneGeometry(0.94, 0.94);
    hlGeom.rotateX(-Math.PI / 2);
    const hlMat = new THREE.MeshBasicMaterial({
      color: "#62d2c8",
      transparent: true,
      opacity: 0.35,
      depthWrite: false,
    });
    this.hoverHighlightMesh = new THREE.Mesh(hlGeom, hlMat);
    this.hoverHighlightMesh.position.y = 0.022;
    this.hoverHighlightMesh.visible = false;
    this.editOverlayGroup.add(this.hoverHighlightMesh);

    this.editOverlayGroup.visible = false;
  }

  private buildHubEnvironment(): void {
    this.clearEnvironment();

    const floorTex = this.textures.getHubFloorTexture();
    const floorMat = new THREE.MeshStandardMaterial({
      map: floorTex,
      roughness: 0.88,
      metalness: 0.06,
    });
    const topFloor = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.2, 9.6), floorMat);
    topFloor.position.y = -0.1;
    topFloor.receiveShadow = true;
    this.environmentGroup.add(topFloor);

    // Layered floating terrarium plinth
    const baseMat = new THREE.MeshStandardMaterial({
      color: "#151d30",
      roughness: 0.92,
    });
    const baseTier = new THREE.Mesh(new THREE.BoxGeometry(10.05, 0.28, 10.05), baseMat);
    baseTier.position.y = -0.34;
    baseTier.receiveShadow = true;
    this.environmentGroup.add(baseTier);

    const deepPlinthMat = new THREE.MeshStandardMaterial({
      color: "#0e1424",
      roughness: 0.96,
    });
    const deepPlinth = new THREE.Mesh(new THREE.BoxGeometry(8.5, 0.38, 8.5), deepPlinthMat);
    deepPlinth.position.y = -0.66;
    this.environmentGroup.add(deepPlinth);

    const trimMat = new THREE.MeshStandardMaterial({
      color: "#438a87",
      emissive: new THREE.Color("#4eb5ad"),
      emissiveIntensity: 0.42,
      roughness: 0.55,
    });
    const ringFloor = new THREE.Mesh(
      new THREE.RingGeometry(0.95, 1.14, 24),
      trimMat
    );
    ringFloor.rotation.x = -Math.PI / 2;
    ringFloor.position.y = 0.012;
    this.environmentGroup.add(ringFloor);

    // Outer floating rim glow border around terrarium slab
    const outerRimMat = new THREE.MeshBasicMaterial({
      color: "#4eb5ad",
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const outerRim = new THREE.Mesh(new THREE.RingGeometry(6.65, 6.82, 4), outerRimMat);
    outerRim.rotation.x = -Math.PI / 2;
    outerRim.rotation.z = Math.PI / 4;
    outerRim.position.y = 0.008;
    this.environmentGroup.add(outerRim);

    // 4 radial floor energy conduits linking central core to corner lanterns
    const conduitMat = new THREE.MeshBasicMaterial({
      color: "#62d2c8",
      transparent: true,
      opacity: 0.25,
      depthWrite: false,
    });
    for (const rotY of [Math.PI / 4, (3 * Math.PI) / 4]) {
      const bar = new THREE.Mesh(new THREE.PlaneGeometry(0.08, 10.2), conduitMat);
      bar.rotation.x = -Math.PI / 2;
      bar.rotation.z = rotY;
      bar.position.y = 0.01;
      this.environmentGroup.add(bar);
    }

    // Central ambient shrine pedestal & floating star crystal
    const shrineStoneMat = new THREE.MeshStandardMaterial({
      map: this.textures.getMaterialTexture("stone_slate"),
      roughness: 0.8,
    });
    const shrineGoldMat = new THREE.MeshStandardMaterial({
      map: this.textures.getMaterialTexture("brass"),
      roughness: 0.4,
      metalness: 0.45,
    });

    const step1 = new THREE.Mesh(
      new THREE.CylinderGeometry(0.8, 0.92, 0.14, 8),
      shrineStoneMat
    );
    step1.position.y = 0.07;
    step1.castShadow = true;
    step1.receiveShadow = true;
    this.environmentGroup.add(step1);

    const step2 = new THREE.Mesh(
      new THREE.CylinderGeometry(0.46, 0.56, 0.24, 8),
      shrineStoneMat
    );
    step2.position.y = 0.26;
    step2.castShadow = true;
    step2.receiveShadow = true;
    this.environmentGroup.add(step2);

    const cap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.52, 0.46, 0.06, 8),
      shrineGoldMat
    );
    cap.position.y = 0.41;
    cap.castShadow = true;
    this.environmentGroup.add(cap);

    const orbMat = new THREE.MeshStandardMaterial({
      color: "#80e8de",
      emissive: new THREE.Color("#62d2c8"),
      emissiveIntensity: 0.95,
      roughness: 0.22,
    });
    const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.3, 0), orbMat);
    orb.position.y = 0.95;
    orb.castShadow = true;
    this.environmentGroup.add(orb);
    this.hubOrbMesh = orb;

    const shrineLight = new THREE.PointLight("#74e0d4", 2.0, 9.2, 1.4);
    shrineLight.position.set(0, 1.2, 0);
    shrineLight.castShadow = false;
    this.environmentGroup.add(shrineLight);
    this.hubOrbLight = shrineLight;

    // 4 corner hub bollards with soft glow halos
    const bollardCapMat = new THREE.MeshStandardMaterial({
      color: "#f5d482",
      emissive: new THREE.Color("#f3c15a"),
      emissiveIntensity: 0.85,
      roughness: 0.4,
    });
    const haloMat = new THREE.MeshBasicMaterial({
      color: "#ffd97a",
      transparent: true,
      opacity: 0.18,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    for (const cx of [-4.25, 4.25]) {
      for (const cz of [-4.25, 4.25]) {
        const post = new THREE.Mesh(
          new THREE.BoxGeometry(0.32, 0.52, 0.32),
          shrineStoneMat
        );
        post.position.set(cx, 0.26, cz);
        post.castShadow = true;
        post.receiveShadow = true;
        this.environmentGroup.add(post);

        const glowCap = new THREE.Mesh(
          new THREE.BoxGeometry(0.22, 0.16, 0.22),
          bollardCapMat
        );
        glowCap.position.set(cx, 0.58, cz);
        this.environmentGroup.add(glowCap);

        const halo = new THREE.Mesh(new THREE.SphereGeometry(0.32, 8, 8), haloMat);
        halo.position.set(cx, 0.6, cz);
        this.environmentGroup.add(halo);
      }
    }
  }

  private syncHubMemoryOrbs(pets: readonly ScenePet[]): void {
    const specs =
      pets.length > 0
        ? pets.slice(0, MAX_HUB_PETS).map((p) => ({
            color: categoryOrbColor(p.category, p.track),
            key: `${p.id}:${p.category ?? ""}:${p.track ?? ""}`,
          }))
        : [
            { color: "#ffd266", key: "default:study" },
            { color: "#5ee0a4", key: "default:diet" },
            { color: "#52e0e8", key: "default:travel" },
            { color: "#b88cff", key: "default:life" },
          ];

    const sig = specs.map((s) => s.key).join("|");
    if (sig === this.lastHubOrbsSig) return;
    this.lastHubOrbsSig = sig;

    this.hubOrbs = [];
    disposeObjectSubtree(this.hubOrbsGroup);
    this.hubOrbsGroup.clear();

    const sphereGeom = new THREE.SphereGeometry(0.11, 12, 10);
    const haloGeom = new THREE.SphereGeometry(0.18, 10, 8);

    specs.forEach((spec, idx) => {
      const mat = new THREE.MeshStandardMaterial({
        color: spec.color,
        emissive: new THREE.Color(spec.color),
        emissiveIntensity: 0.9,
        roughness: 0.2,
        transparent: true,
        opacity: 0.92,
      });
      const mesh = new THREE.Mesh(sphereGeom.clone(), mat);

      const haloMat = new THREE.MeshBasicMaterial({
        color: spec.color,
        transparent: true,
        opacity: 0.24,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const halo = new THREE.Mesh(haloGeom.clone(), haloMat);

      this.hubOrbsGroup.add(mesh, halo);
      this.hubOrbs.push({
        mesh,
        halo,
        radius: 1.25 + (idx % 3) * 0.26,
        speed: 0.42 + (idx % 2) * 0.14,
        phase: (idx / specs.length) * Math.PI * 2,
        baseY: 0.85 + (idx % 3) * 0.22,
      });
    });

    sphereGeom.dispose();
    haloGeom.dispose();
  }

  private buildWindowFrame(
    style: WindowStyle,
    frameMat: THREE.Material
  ): THREE.Group {
    const winGroup = new THREE.Group();
    const w = 2.86;
    const h = 1.9;
    const t = 0.1;

    const top = new THREE.Mesh(new THREE.BoxGeometry(w, t, 0.12), frameMat);
    top.position.set(0, h / 2, 0);
    const bot = new THREE.Mesh(new THREE.BoxGeometry(w + 0.16, t * 1.2, 0.2), frameMat);
    bot.position.set(0, -h / 2, 0.04);
    const left = new THREE.Mesh(new THREE.BoxGeometry(t, h, 0.12), frameMat);
    left.position.set(-w / 2 + t / 2, 0, 0);
    const right = new THREE.Mesh(new THREE.BoxGeometry(t, h, 0.12), frameMat);
    right.position.set(w / 2 - t / 2, 0, 0);
    winGroup.add(top, bot, left, right);

    if (style === "teahouse_lattice") {
      for (const mx of [-0.68, 0, 0.68]) {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(0.05, h - t, 0.06), frameMat);
        bar.position.set(mx, 0, 0.02);
        winGroup.add(bar);
      }
      for (const my of [-0.35, 0.35]) {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(w - t, 0.05, 0.06), frameMat);
        bar.position.set(0, my, 0.02);
        winGroup.add(bar);
      }
    } else if (style === "observatory_brass") {
      const midV = new THREE.Mesh(new THREE.BoxGeometry(0.06, h - t, 0.07), frameMat);
      midV.position.set(0, 0, 0.02);
      const midH = new THREE.Mesh(new THREE.BoxGeometry(w - t, 0.06, 0.07), frameMat);
      midH.position.set(0, 0.1, 0.02);
      winGroup.add(midV, midH);
    } else if (style === "loft_iron" || style === "gym_steel") {
      for (const mx of [-0.46, 0.46]) {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(0.05, h - t, 0.06), frameMat);
        bar.position.set(mx, 0, 0.02);
        winGroup.add(bar);
      }
      const midH = new THREE.Mesh(new THREE.BoxGeometry(w - t, 0.05, 0.06), frameMat);
      midH.position.set(0, 0, 0.02);
      winGroup.add(midH);
    } else {
      const midV = new THREE.Mesh(new THREE.BoxGeometry(0.06, h - t, 0.06), frameMat);
      midV.position.set(0, 0, 0.02);
      winGroup.add(midV);
    }

    return winGroup;
  }

  private buildRoomEnvironment(themeId: string): void {
    this.clearEnvironment();

    const spec = resolveThemeSpec(themeId);
    const floorTex = this.textures.getFloorTexture(themeId);
    const wallTex = this.textures.getWallTexture(themeId);

    const floorMat = new THREE.MeshStandardMaterial({
      map: floorTex,
      roughness: 0.88,
      metalness: 0.04,
    });
    const floorMesh = new THREE.Mesh(new THREE.BoxGeometry(8, 0.16, 8), floorMat);
    floorMesh.position.y = -0.08;
    floorMesh.receiveShadow = true;
    this.environmentGroup.add(floorMesh);

    const slabMat = new THREE.MeshStandardMaterial({
      color: spec.baseSlabColor,
      roughness: 0.95,
    });
    const slabMesh = new THREE.Mesh(new THREE.BoxGeometry(8.4, 0.34, 8.4), slabMat);
    slabMesh.position.y = -0.33;
    slabMesh.receiveShadow = true;
    this.environmentGroup.add(slabMesh);

    // Back wall
    const wallMat = new THREE.MeshStandardMaterial({
      map: wallTex,
      roughness: 0.92,
    });
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(8.4, 3.65, 0.2), wallMat);
    backWall.position.set(0, 1.66, -4.1);
    backWall.receiveShadow = true;
    backWall.castShadow = true;
    this.environmentGroup.add(backWall);

    // Cutaway low side ledges
    const trimMat = new THREE.MeshStandardMaterial({
      color: spec.trimColor,
      roughness: 0.85,
    });
    const leftLedge = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.56, 8.2), trimMat);
    leftLedge.position.set(-4.1, 0.28, 0);
    leftLedge.receiveShadow = true;
    this.environmentGroup.add(leftLedge);

    const rightLedge = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.56, 8.2), trimMat);
    rightLedge.position.set(4.1, 0.28, 0);
    rightLedge.receiveShadow = true;
    this.environmentGroup.add(rightLedge);

    // Top crown molding & subtle architectural corner columns + baseboard
    const crown = new THREE.Mesh(new THREE.BoxGeometry(8.48, 0.14, 0.26), trimMat);
    crown.position.set(0, 3.52, -4.08);
    this.environmentGroup.add(crown);

    const baseboard = new THREE.Mesh(new THREE.BoxGeometry(8.0, 0.12, 0.08), trimMat);
    baseboard.position.set(0, 0.06, -3.98);
    baseboard.receiveShadow = true;
    this.environmentGroup.add(baseboard);

    for (const cx of [-4.04, 4.04]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.22, 3.5, 0.22), trimMat);
      col.position.set(cx, 1.72, -3.96);
      col.castShadow = true;
      col.receiveShadow = true;
      this.environmentGroup.add(col);
    }

    // Live Sky Window on back wall
    this.skyWindowTexture = this.textures.getSkyWindowTexture();
    this.lastSkyPeriod = null;
    this.lastSkyTheme = themeId;

    this.skyWindowMaterial = new THREE.MeshBasicMaterial({
      map: this.skyWindowTexture,
    });
    const skyPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(2.74, 1.78),
      this.skyWindowMaterial
    );
    skyPlane.position.set(0, 2.02, -3.985);
    this.environmentGroup.add(skyPlane);

    const frameMat = new THREE.MeshStandardMaterial({
      color: spec.windowColor,
      roughness: 0.72,
      metalness: spec.windowStyle === "observatory_brass" ? 0.45 : 0.1,
    });
    const winFrame = this.buildWindowFrame(spec.windowStyle, frameMat);
    winFrame.position.set(0, 2.02, -3.96);
    this.environmentGroup.add(winFrame);

    // Angled window sun/moon light shaft & floor light patch
    this.lightShaftMaterial = new THREE.MeshBasicMaterial({
      map: this.textures.getLightShaftTexture(),
      color: "#fff6db",
      transparent: true,
      opacity: 0.22,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const shaftMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(2.65, 3.05),
      this.lightShaftMaterial
    );
    shaftMesh.position.set(0, 1.1, -2.85);
    shaftMesh.rotation.x = -0.82;
    this.environmentGroup.add(shaftMesh);

    this.floorPoolMaterial = new THREE.MeshBasicMaterial({
      map: this.textures.getLightPoolTexture(),
      color: "#fff6db",
      transparent: true,
      opacity: 0.12,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const poolMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(3.2, 2.3),
      this.floorPoolMaterial
    );
    poolMesh.rotation.x = -Math.PI / 2;
    poolMesh.position.set(0, 0.019, -1.75);
    this.environmentGroup.add(poolMesh);

    // Gentle sky/moon bounce light near window so night rooms keep crisp furniture depth
    const fillLight = new THREE.PointLight("#8bb2ff", 0.6, 10.5, 1.4);
    fillLight.position.set(0, 2.0, -3.1);
    fillLight.castShadow = false;
    this.environmentGroup.add(fillLight);
    this.windowFillLight = fillLight;

    this.syncSkyWindow(this.lastLighting);
  }

  private isFairytaleBackdropEnabled(): boolean {
    return Boolean(
      this.creatorConfig?.enabled &&
        this.creatorConfig.backdropMode === "fairytale_harbor"
    );
  }

  private isHarborActive(): boolean {
    return this.isFairytaleBackdropEnabled() && this.mode === "hub";
  }

  private isFairytaleHouseInteriorActive(): boolean {
    return this.isFairytaleBackdropEnabled() && this.mode === "room";
  }

  private resolveEffectiveRoomSpecies(): SpeciesId {
    if (this.creatorConfig?.enabled && this.creatorConfig.overrideSpecies) {
      return this.creatorConfig.overrideSpecies;
    }
    return this.activePetSpecies;
  }

  private computeRoomKey(): string {
    if (this.isHarborActive()) {
      return `harbor:lv${this.islandLevel}`;
    }
    if (this.isFairytaleHouseInteriorActive()) {
      return `fairytale_house:${this.resolveEffectiveRoomSpecies()}`;
    }
    return `${this.mode}:${this.mode === "hub" ? "hub" : this.themeId}`;
  }

  private buildFairytaleHarborEnvironment(): void {
    this.clearEnvironment();
    this.harborHandle = buildFairytaleHarborScene(this.islandLevel);
    this.environmentGroup.add(this.harborHandle.group);
  }

  private buildFairytaleHouseInteriorEnvironment(): void {
    this.clearEnvironment();
    const sp = this.resolveEffectiveRoomSpecies();
    const handle = buildFairytaleHouseInterior(sp, this.textures);
    this.houseInteriorHandle = handle;
    this.skyWindowTexture = handle.skyWindowTexture;
    this.skyWindowMaterial = handle.skyWindowMaterial;
    this.lightShaftMaterial = handle.lightShaftMaterial;
    this.floorPoolMaterial = handle.floorPoolMaterial;
    this.windowFillLight = handle.windowFillLight;
    this.lastSkyPeriod = null;
    this.lastSkyTheme = `fairytale_house:${sp}`;
    this.environmentGroup.add(handle.group);
    this.syncSkyWindow(this.lastLighting);
  }

  private rebuildActiveEnvironment(): void {
    if (this.isHarborActive()) {
      this.buildFairytaleHarborEnvironment();
      this.hubOrbsGroup.visible = false;
      this.furnitureGroup.visible = false;
    } else if (this.isFairytaleHouseInteriorActive()) {
      this.buildFairytaleHouseInteriorEnvironment();
      this.hubOrbsGroup.visible = false;
      this.furnitureGroup.visible = true;
    } else {
      this.furnitureGroup.visible = true;
      if (this.mode === "hub") {
        this.buildHubEnvironment();
        this.hubOrbsGroup.visible = true;
      } else {
        this.buildRoomEnvironment(this.themeId);
        this.hubOrbsGroup.visible = false;
      }
    }
  }

  private clearEnvironment(): void {
    if (this.harborHandle) {
      this.environmentGroup.remove(this.harborHandle.group);
      this.harborHandle.dispose();
      this.harborHandle = null;
    }
    if (this.houseInteriorHandle) {
      this.environmentGroup.remove(this.houseInteriorHandle.group);
      this.houseInteriorHandle.dispose();
      this.houseInteriorHandle = null;
    }
    this.hubOrbLight = null;
    this.hubOrbMesh = null;
    this.windowFillLight = null;
    this.skyWindowMaterial = null;
    this.lightShaftMaterial = null;
    this.floorPoolMaterial = null;
    disposeObjectSubtree(this.environmentGroup);
    this.environmentGroup.clear();
  }

  private clearFurniture(): void {
    this.furnitureLamps = [];
    this.furnitureAnimTargets = [];
    this.blockedTiles.clear();
    disposeObjectSubtree(this.furnitureGroup);
    this.furnitureGroup.clear();
  }

  private rebuildFurniture(furniture: readonly SceneFurniture[]): void {
    this.clearFurniture();
    for (const item of furniture) {
      const gx = clampGridCoord(item.x);
      const gy = clampGridCoord(item.y);
      const built = buildFurnitureMesh(item.itemId, item.rotation, this.textures);
      built.group.position.set(gx - 3.5, 0, gy - 3.5);
      this.furnitureGroup.add(built.group);

      if (!built.isWalkableSurface) {
        this.blockedTiles.add(`${gx},${gy}`);
      }
      this.furnitureLamps.push(...built.lamps);
      this.furnitureAnimTargets.push(...built.animateTargets);
    }
    applyFurnitureLighting(this.furnitureLamps, this.lastLighting);
  }

  private syncSkyWindow(lighting: LightingState): void {
    if (
      this.mode !== "room" ||
      !this.skyWindowTexture ||
      (this.lastSkyPeriod === lighting.period && this.lastSkyTheme === this.themeId)
    ) {
      return;
    }
    this.lastSkyPeriod = lighting.period;
    this.lastSkyTheme = this.themeId;
    this.textures.updateSkyWindowTexture(
      this.skyWindowTexture,
      lighting.period,
      this.themeId
    );
  }

  private getWanderBounds(): WanderBounds {
    if (this.isHarborActive()) {
      const tier = getIslandTierSpec(this.islandLevel);
      return {
        mode: "hub",
        minX: -tier.wanderHalfX,
        maxX: tier.wanderHalfX,
        minZ: tier.wanderMinZ,
        maxZ: tier.wanderMaxZ,
        blockedTiles: new Set<string>(),
      };
    }
    if (this.mode === "hub") {
      return {
        mode: "hub",
        minX: -3.9,
        maxX: 3.9,
        minZ: -3.9,
        maxZ: 3.9,
        blockedTiles: new Set<string>(),
      };
    }
    return {
      mode: "room",
      minX: -2.65,
      maxX: 2.75,
      minZ: -2.45,
      maxZ: 2.85,
      blockedTiles: this.blockedTiles,
    };
  }

  private syncPets(pets: readonly ScenePet[], resetPositions: boolean): void {
    const cappedPets = this.mode === "hub" ? pets.slice(0, MAX_HUB_PETS) : pets;
    const incomingIds = new Set(cappedPets.map((p) => p.id));
    const bounds = this.getWanderBounds();

    for (const [id, actor] of this.petActors.entries()) {
      if (!incomingIds.has(id)) {
        this.petsGroup.remove(actor.group);
        actor.dispose();
        this.petActors.delete(id);
      }
    }

    cappedPets.forEach((pet, idx) => {
      const existing = this.petActors.get(pet.id);
      if (existing) {
        existing.updateData(pet);
        if (resetPositions) {
          existing.resetPosition(idx, cappedPets.length, bounds);
        }
      } else {
        const actor = new PetActor(
          pet,
          this.textures,
          idx,
          cappedPets.length,
          bounds
        );
        actor.setCreatorConfig(this.creatorConfig);
        this.petActors.set(pet.id, actor);
        this.petsGroup.add(actor.group);
      }
    });
  }

  /**
   * Updates the diorama mode, room theme, placed furniture, active pets, and edit-mode grid.
   */
  setSceneData(data: DioramaSceneData): void {
    if (this.disposed) return;

    const prevMode = this.mode;
    const prevActivePet = this.activePetId;
    const prevTheme = this.themeId;

    this.mode = data.mode;
    this.themeId = data.themeId || "theme_cozy_loft";
    this.activePetId = data.activePetId;
    this.editMode = Boolean(data.editMode);
    if (data.islandLevel) {
      this.islandLevel = data.islandLevel;
    }
    const activePetObj =
      data.pets.find((p) => p.id === data.activePetId) ?? data.pets[0];
    if (activePetObj) {
      this.activePetSpecies =
        activePetObj.species ?? activePetObj.genome.species ?? "lumi";
    }

    const modeChanged = prevMode !== this.mode;
    const roomKey = this.computeRoomKey();
    if (roomKey !== this.lastRoomKey) {
      this.lastRoomKey = roomKey;
      this.rebuildActiveEnvironment();
      this.updateCameraTarget();
    }

    if (this.mode === "hub") {
      if (this.furnitureGroup.children.length > 0) {
        this.clearFurniture();
      }
      this.lastFurnitureSig = "";
      this.hubOrbsGroup.visible = !this.isHarborActive();
      this.syncHubMemoryOrbs(data.pets);
    } else {
      this.hubOrbsGroup.visible = false;
      this.furnitureGroup.visible = true;
      const furnSig = JSON.stringify(
        data.furniture.map((f) => [f.itemId, f.x, f.y, f.rotation])
      );
      if (modeChanged || furnSig !== this.lastFurnitureSig) {
        this.lastFurnitureSig = furnSig;
        this.rebuildFurniture(data.furniture);
      }
    }

    const shouldResetPetPositions =
      modeChanged ||
      (this.mode === "room" && prevActivePet !== this.activePetId);
    this.syncPets(data.pets, shouldResetPetPositions);

    // If we just arrived inside a character's colorful house, animate them hopping in from the entrance door!
    if (
      this.mode === "room" &&
      this.pendingRoomArrivalPetId !== null &&
      this.activePetId === this.pendingRoomArrivalPetId
    ) {
      const arrivalActor = this.petActors.get(this.pendingRoomArrivalPetId);
      const entryPt =
        this.houseInteriorHandle?.entrySpawn ?? new THREE.Vector3(2.8, 0, -2.1);
      const centerPt =
        this.houseInteriorHandle?.centerSpot ?? new THREE.Vector3(0, 0, 0.25);
      if (arrivalActor) {
        arrivalActor.placeAt(entryPt.x, entryPt.z, -Math.PI * 0.65);
        arrivalActor.setScriptedWalk(centerPt.x, centerPt.z, 3.1, "enter_room");
        this.vfxPool.spawn(centerPt, "celebrate");
      }
      this.pendingRoomArrivalPetId = null;
    }

    this.editOverlayGroup.visible = this.mode === "room" && this.editMode;
    if (!this.editOverlayGroup.visible && this.hoverHighlightMesh) {
      this.hoverHighlightMesh.visible = false;
    }
    if (this.activePointers.size === 0) {
      this.renderer.domElement.style.cursor = this.editOverlayGroup.visible
        ? "crosshair"
        : "grab";
    }

    if (modeChanged || prevTheme !== this.themeId) {
      if (modeChanged) {
        if (this.isFairytaleHouseInteriorActive()) {
          // Cozy close-up eye-level framing inside the colorful fairytale house!
          this.targetYaw = 0.08;
          this.targetPitch = (19 * Math.PI) / 180;
          this.targetDistance = 8.4;
          if (this.houseTransition) {
            this.yaw = 0.32;
            this.pitch = (14 * Math.PI) / 180;
            this.distance = 6.2;
          }
        } else if (this.isHarborActive() && this.creatorConfig) {
          const spec = CAMERA_PRESET_SPECS[this.creatorConfig.cameraPreset];
          this.targetYaw = DEFAULT_YAW_RAD;
          this.targetPitch = ((spec?.pitchDeg ?? 17) * Math.PI) / 180;
          this.targetDistance = spec?.distance ?? 6.4;
        } else {
          this.targetDistance =
            this.mode === "hub" ? DEFAULT_HUB_DISTANCE : DEFAULT_ROOM_DISTANCE;
          if (this.mode === "room") {
            this.distance = Math.max(this.distance, DEFAULT_ROOM_DISTANCE + 2.2);
          } else {
            this.distance = Math.min(this.distance, DEFAULT_HUB_DISTANCE - 1.8);
          }
        }
        this.handleResize();
      }
      this.updateLightingTargets(this.lastLighting, modeChanged);
    }
  }

  /**
   * Sets which pet ID should emit screen anchor updates for floating speech bubbles.
   */
  setBubbleAnchorTarget(petId: number | null): void {
    this.bubbleAnchorPetId = petId;
    if (petId === null && this.lastAnchorVisible) {
      this.lastAnchorVisible = false;
      this.lastAnchorX = -9999;
      this.lastAnchorY = -9999;
      this.callbacks.onBubbleAnchorChange?.(null, {
        width: this.viewportWidth,
        height: this.viewportHeight,
      });
    }
  }

  /**
   * Sets time-of-day preview override ("morning" | "day" | "sunset" | "night") or "realtime".
   */
  setTimeOverride(override: TimePeriod | "realtime"): void {
    if (this.disposed) return;
    this.timeOverride = override;
    const minOverride =
      this.creatorConfig?.enabled ? this.creatorConfig.timeMinute : null;
    this.lastLighting = resolveLightingState(
      new Date(),
      this.timeOverride,
      minOverride
    );
    this.updateLightingTargets(this.lastLighting, false);
  }

  /**
   * Applies live Creator Studio overrides (3D distinct pets, Chiikawa sketch theme,
   * 24h continuous clock, pastel fairytale sky, and weather particles).
   */
  setCreatorConfig(config: CreatorStudioConfig | null): void {
    if (this.disposed) return;
    const prevKey = this.lastRoomKey;
    const prevDist = this.creatorConfig?.cameraDistance;
    const prevPitch = this.creatorConfig?.cameraPitchDeg;

    this.creatorConfig = config;
    for (const actor of this.petActors.values()) {
      actor.setCreatorConfig(config);
    }

    const nextKey = this.computeRoomKey();
    const envChanged = nextKey !== prevKey;
    if (envChanged) {
      this.lastRoomKey = nextKey;
      this.rebuildActiveEnvironment();
      this.updateCameraTarget();
    }

    if (config?.enabled && this.isHarborActive()) {
      const distChanged = prevDist !== config.cameraDistance || envChanged;
      const pitchChanged = prevPitch !== config.cameraPitchDeg || envChanged;
      if (distChanged) {
        this.targetDistance = Math.max(
          MIN_ZOOM_DISTANCE,
          Math.min(MAX_ZOOM_DISTANCE, config.cameraDistance)
        );
      }
      if (pitchChanged) {
        const rad = (config.cameraPitchDeg * Math.PI) / 180;
        this.targetPitch = Math.max(MIN_PITCH_RAD, Math.min(MAX_PITCH_RAD, rad));
      }
      if (this.elapsedSec < 0.25) {
        this.distance = this.targetDistance;
        this.pitch = this.targetPitch;
      }
      this.updateCameraTarget();
    } else if (config?.enabled && this.isFairytaleHouseInteriorActive()) {
      if (envChanged) {
        this.targetYaw = 0.08;
        this.targetPitch = (19 * Math.PI) / 180;
        this.targetDistance = 8.4;
      }
      this.updateCameraTarget();
    } else if (envChanged) {
      this.resetCamera();
      this.updateCameraTarget();
    }

    const minOverride = config?.enabled ? config.timeMinute : null;
    this.lastLighting = resolveLightingState(
      new Date(),
      this.timeOverride,
      minOverride
    );
    if (config?.enabled) {
      this.ambientMaterial.size =
        config.weather === "petals"
          ? 0.22
          : config.weather === "snow"
            ? 0.16
            : config.weather === "rain"
              ? 0.11
              : 0.15;
    } else {
      this.ambientMaterial.size = 0.13;
    }
    this.updateLightingTargets(this.lastLighting, false);
  }

  /**
   * Triggers a 3D particle burst & celebratory pet animation around the given pet ID.
   */
  triggerVfx(petId: number, kind: VfxKind): void {
    if (this.disposed) return;
    const actor = this.petActors.get(petId);
    if (!actor) return;
    actor.faceCamera(this.yaw);
    actor.triggerHappy(kind === "evolve" ? 2.1 : 1.5);
    this.vfxPool.spawn(actor.getWorldPosition(), kind);
  }

  /**
   * Projects a pet's top-of-sprite world position into CSS pixel coordinates relative
   * to the container element so floating speech bubbles stay anchored cleanly.
   */
  getPetScreenAnchor(petId: number): PetScreenAnchor | null {
    if (this.disposed) return null;
    const actor = this.petActors.get(petId);
    if (!actor || this.viewportWidth <= 0 || this.viewportHeight <= 0) {
      return null;
    }

    const worldPos = actor.getTopWorldPosition();
    const projected = worldPos.project(this.camera);

    const x = (projected.x * 0.5 + 0.5) * this.viewportWidth;
    const y = (-projected.y * 0.5 + 0.5) * this.viewportHeight;
    const inFront = projected.z >= -1 && projected.z <= 1;
    const insideBounds =
      x >= -40 &&
      x <= this.viewportWidth + 40 &&
      y >= -40 &&
      y <= this.viewportHeight + 40;

    return {
      x,
      y,
      visible: inFront && insideBounds,
    };
  }

  /**
   * Plays a storybook cinematic transition where the selected character walks excitedly
   * toward their colorful harbor house, the 3D wooden door swings open with warm interior
   * light, and the camera glides straight through the doorway into the colorful house interior!
   */
  startHouseEntryTransition(
    petId: number,
    petName: string,
    petSpecies: SpeciesId,
    onMidpoint: () => void,
    onComplete?: () => void
  ): void {
    if (this.disposed) {
      onMidpoint();
      onComplete?.();
      return;
    }
    const palette =
      SPECIES_HOUSE_PALETTES[petSpecies] ?? SPECIES_HOUSE_PALETTES.lumi;

    // If currently outside on the fairytale harbor island, play full walk + swinging door + camera swoop!
    if (this.harborHandle && this.harborHandle.houseDoors.length > 0 && this.mode === "hub") {
      const doors = this.harborHandle.houseDoors;
      const doorIndex = Math.abs(petId) % doors.length;
      const door = doors[doorIndex];
      const actor = this.petActors.get(petId);
      if (actor) {
        actor.triggerHappy(0.35);
        actor.setScriptedWalk(door.doorWorldPos.x, door.doorWorldPos.z + 0.55, 4.4, "enter_house");
        this.vfxPool.spawn(actor.getWorldPosition(), "celebrate");
      }
      this.pendingRoomArrivalPetId = petId;
      this.houseTransition = {
        kind: "enter_from_island",
        elapsed: 0,
        midpointSec: 0.96,
        durationSec: 1.56,
        midpointFired: false,
        petId,
        petName,
        houseTitle: palette.name,
        accentColor: palette.doorColor,
        doorIndex,
        doorTarget: door.doorWorldPos.clone(),
        onMidpoint,
        onComplete,
      };
      return;
    }

    // Switching from another house or classic mode -> smooth doorway hop transition
    this.pendingRoomArrivalPetId = petId;
    this.houseTransition = {
      kind: "hop_house",
      elapsed: 0,
      midpointSec: 0.36,
      durationSec: 0.84,
      midpointFired: false,
      petId,
      petName,
      houseTitle: palette.name,
      accentColor: palette.doorColor,
      doorIndex: 0,
      doorTarget: new THREE.Vector3(0, 1.0, -2.0),
      onMidpoint,
      onComplete,
    };
  }

  /** Smooth reverse doorway transition stepping back outside onto the sunny fairytale island. */
  startExitHouseTransition(onMidpoint: () => void): void {
    if (this.disposed || this.mode === "hub") {
      onMidpoint();
      return;
    }
    this.houseTransition = {
      kind: "exit_to_island",
      elapsed: 0,
      midpointSec: 0.28,
      durationSec: 0.68,
      midpointFired: false,
      petId: null,
      petName: "동화 항구 섬",
      houseTitle: "알록달록 마을로 나가는 중...",
      accentColor: "#8ce0c0",
      doorIndex: 0,
      doorTarget: new THREE.Vector3(0, 1.0, 0),
      onMidpoint,
    };
  }

  private stepHouseTransition(dt: number): void {
    const tr = this.houseTransition;
    if (!tr) return;

    tr.elapsed += dt;

    if (tr.kind === "enter_from_island") {
      const preRatio = Math.min(1, tr.elapsed / tr.midpointSec);
      const easeInOut = preRatio * preRatio * (3 - 2 * preRatio);

      if (!tr.midpointFired) {
        // Swing the colorful house's 3D wooden door wide open!
        const doorAmt = Math.min(1, Math.max(0, (preRatio - 0.1) / 0.55));
        this.harborHandle?.setDoorOpen(tr.doorIndex, doorAmt);

        // Glide camera smoothly toward & down to eye-level right in front of the glowing colorful door!
        this.targetCameraTarget.set(
          tr.doorTarget.x * easeInOut,
          0.95 + easeInOut * 0.28,
          -0.35 + (tr.doorTarget.z + 0.55) * easeInOut
        );
        this.targetYaw = Math.max(
          -0.38,
          Math.min(0.38, tr.doorTarget.x * 0.032)
        );
        this.targetPitch = ((17 - easeInOut * 8) * Math.PI) / 180;
        this.targetDistance = 6.4 - easeInOut * 3.85;

        const overlayOpacity =
          preRatio > 0.62 ? Math.min(1, (preRatio - 0.62) / 0.34) : 0;
        this.callbacks.onHouseTransitionChange?.({
          active: true,
          phase: "entering",
          petName: tr.petName,
          houseTitle: tr.houseTitle,
          accentColor: tr.accentColor,
          opacity: overlayOpacity,
        });
      }

      if (!tr.midpointFired && tr.elapsed >= tr.midpointSec) {
        tr.midpointFired = true;
        tr.onMidpoint();
      } else if (tr.midpointFired) {
        const postRatio = Math.min(
          1,
          (tr.elapsed - tr.midpointSec) / Math.max(0.01, tr.durationSec - tr.midpointSec)
        );
        this.callbacks.onHouseTransitionChange?.({
          active: true,
          phase: "arriving",
          petName: tr.petName,
          houseTitle: tr.houseTitle,
          accentColor: tr.accentColor,
          opacity: Math.max(0, 1 - postRatio),
        });
      }
    } else {
      const isExit = tr.kind === "exit_to_island";
      if (!tr.midpointFired) {
        const preRatio = Math.min(1, tr.elapsed / tr.midpointSec);
        if (!isExit) {
          this.targetDistance = Math.max(4.5, this.targetDistance - dt * 4.0);
        }
        this.callbacks.onHouseTransitionChange?.({
          active: true,
          phase: isExit ? "exiting" : "entering",
          petName: tr.petName,
          houseTitle: tr.houseTitle,
          accentColor: tr.accentColor,
          opacity: preRatio,
        });
        if (tr.elapsed >= tr.midpointSec) {
          tr.midpointFired = true;
          tr.onMidpoint();
        }
      } else {
        const postRatio = Math.min(
          1,
          (tr.elapsed - tr.midpointSec) / Math.max(0.01, tr.durationSec - tr.midpointSec)
        );
        this.callbacks.onHouseTransitionChange?.({
          active: true,
          phase: isExit ? "exiting" : "arriving",
          petName: tr.petName,
          houseTitle: tr.houseTitle,
          accentColor: tr.accentColor,
          opacity: Math.max(0, 1 - postRatio),
        });
      }
    }

    if (tr.elapsed >= tr.durationSec) {
      const doneCb = tr.onComplete;
      this.houseTransition = null;
      this.callbacks.onHouseTransitionChange?.(null);
      this.updateCameraTarget();
      doneCb?.();
    }
  }

  /**
   * Smoothly restores the diorama camera back to its default front angle & zoom distance.
   */
  resetCamera(): void {
    this.targetYaw = DEFAULT_YAW_RAD;
    if (this.isHarborActive() && this.creatorConfig) {
      const spec = CAMERA_PRESET_SPECS[this.creatorConfig.cameraPreset];
      this.targetPitch = ((spec?.pitchDeg ?? 17) * Math.PI) / 180;
      this.targetDistance = spec?.distance ?? 6.4;
      this.updateCameraTarget();
      return;
    }
    if (this.isFairytaleHouseInteriorActive()) {
      this.targetYaw = 0.08;
      this.targetPitch = (19 * Math.PI) / 180;
      this.targetDistance = 8.4;
      this.updateCameraTarget();
      return;
    }
    this.targetPitch = DEFAULT_PITCH_RAD;
    this.targetDistance =
      this.mode === "hub" ? DEFAULT_HUB_DISTANCE : DEFAULT_ROOM_DISTANCE;
  }

  private updateLightingTargets(lighting: LightingState, immediate: boolean): void {
    const cfg = this.creatorConfig?.enabled ? this.creatorConfig : null;
    const refProfile = resolveVisualReference(cfg?.renderReference);
    const weatherDim =
      cfg?.weather === "rain" ? 0.86 : cfg?.weather === "snow" ? 0.94 : 1.0;
    const sunMult = (cfg ? cfg.sunIntensity / 100 : 1) * refProfile.sunBoost * weatherDim;
    const lampMult = cfg ? cfg.lampGlow / 100 : 1;

    this.targetSunColor.set(lighting.sunColor);
    this.targetSunIntensity = lighting.sunIntensity * sunMult;
    this.targetSunPos.set(
      lighting.sunPosition[0],
      lighting.sunPosition[1],
      lighting.sunPosition[2]
    );
    this.targetAmbientColor.set(
      cfg?.pastelFairytaleBg ? "#e7dfd6" : lighting.ambientColor
    );
    this.targetAmbientIntensity =
      lighting.ambientIntensity *
      (cfg?.pastelFairytaleBg ? 1.18 : 1) *
      refProfile.ambientBoost;
    this.targetHemiColor.set(lighting.skyColor);
    this.targetHemiIntensity =
      (lighting.lightsOn ? 0.36 : 0.44) *
      (cfg?.pastelFairytaleBg ? 1.25 : 1) *
      refProfile.ambientBoost;

    const atmo = resolveAtmosphereSpec(lighting, this.mode, this.themeId, this.creatorConfig);
    this.targetSkyTop.set(atmo.skyTop);
    this.targetSkyMid.set(atmo.skyMid);
    this.targetSkyBot.set(atmo.skyBot);
    this.targetStarOpacity = atmo.starOpacity;
    this.targetShaftColor.set(atmo.shaftColor);
    this.targetShaftOpacity = atmo.shaftOpacity;
    this.targetWinFillColor.set(atmo.winFillColor);
    this.targetWinFillIntensity = atmo.winFillIntensity * lampMult;
    this.targetParticleColor.set(atmo.particleColor);
    this.targetParticleOpacity = atmo.particleOpacity;

    if (this.hubOrbLight) {
      this.hubOrbLight.intensity =
        (lighting.lightsOn
          ? 2.8
          : lighting.period === "sunset"
            ? 2.2
            : 1.5) * lampMult;
    }

    applyFurnitureLighting(this.furnitureLamps, lighting);
    this.syncSkyWindow(lighting);

    if (immediate) {
      this.currSunColor.copy(this.targetSunColor);
      this.currAmbientColor.copy(this.targetAmbientColor);
      this.currHemiColor.copy(this.targetHemiColor);
      this.currSunPos.copy(this.targetSunPos);
      this.currSunIntensity = this.targetSunIntensity;
      this.currAmbientIntensity = this.targetAmbientIntensity;
      this.currHemiIntensity = this.targetHemiIntensity;
      this.currSkyTop.copy(this.targetSkyTop);
      this.currSkyMid.copy(this.targetSkyMid);
      this.currSkyBot.copy(this.targetSkyBot);
      this.currStarOpacity = this.targetStarOpacity;
      this.currShaftColor.copy(this.targetShaftColor);
      this.currShaftOpacity = this.targetShaftOpacity;
      this.currWinFillColor.copy(this.targetWinFillColor);
      this.currWinFillIntensity = this.targetWinFillIntensity;
      this.currParticleColor.copy(this.targetParticleColor);
      this.currParticleOpacity = this.targetParticleOpacity;
      this.pushSmoothedLighting();
    }
  }

  private stepLightingLerp(dt: number): void {
    const damp = 1 - Math.exp(-5.5 * dt);
    this.currSunColor.lerp(this.targetSunColor, damp);
    this.currAmbientColor.lerp(this.targetAmbientColor, damp);
    this.currHemiColor.lerp(this.targetHemiColor, damp);
    this.currSunPos.lerp(this.targetSunPos, damp);
    this.currSunIntensity += (this.targetSunIntensity - this.currSunIntensity) * damp;
    this.currAmbientIntensity +=
      (this.targetAmbientIntensity - this.currAmbientIntensity) * damp;
    this.currHemiIntensity += (this.targetHemiIntensity - this.currHemiIntensity) * damp;

    this.currSkyTop.lerp(this.targetSkyTop, damp);
    this.currSkyMid.lerp(this.targetSkyMid, damp);
    this.currSkyBot.lerp(this.targetSkyBot, damp);
    this.currStarOpacity += (this.targetStarOpacity - this.currStarOpacity) * damp;
    this.currShaftColor.lerp(this.targetShaftColor, damp);
    this.currShaftOpacity += (this.targetShaftOpacity - this.currShaftOpacity) * damp;
    this.currWinFillColor.lerp(this.targetWinFillColor, damp);
    this.currWinFillIntensity +=
      (this.targetWinFillIntensity - this.currWinFillIntensity) * damp;
    this.currParticleColor.lerp(this.targetParticleColor, damp);
    this.currParticleOpacity +=
      (this.targetParticleOpacity - this.currParticleOpacity) * damp;

    this.pushSmoothedLighting();
  }

  private pushSmoothedLighting(): void {
    this.sunLight.color.copy(this.currSunColor);
    this.sunLight.intensity = this.currSunIntensity;
    this.sunLight.position.copy(this.currSunPos);

    this.ambientLight.color.copy(this.currAmbientColor);
    this.ambientLight.intensity = this.currAmbientIntensity;

    this.hemiLight.color.copy(this.currHemiColor);
    this.hemiLight.intensity = this.currHemiIntensity;

    const refProfile = resolveVisualReference(
      this.creatorConfig?.enabled ? this.creatorConfig.renderReference : null
    );
    const activeWeather = this.creatorConfig?.enabled ? this.creatorConfig.weather : "clear";
    const cloudBoost = activeWeather === "rain" ? 1.18 : activeWeather === "snow" ? 1.08 : 1.0;

    this.skyDomeUniforms.uTopColor.value.copy(this.currSkyTop);
    this.skyDomeUniforms.uMidColor.value.copy(this.currSkyMid);
    this.skyDomeUniforms.uBotColor.value.copy(this.currSkyBot);
    this.skyDomeUniforms.uStarOpacity.value =
      activeWeather === "rain" ? this.currStarOpacity * 0.4 : this.currStarOpacity;
    this.skyDomeUniforms.uTime.value = this.elapsedSec;
    this.skyDomeUniforms.uSunColor.value.copy(this.currSunColor);
    this.skyDomeUniforms.uCloudOpacity.value = (this.isHarborActive() ? 1.0 : 0.25) * cloudBoost;

    const targetIsNight =
      this.lastLighting.period === "night"
        ? 1.0
        : this.lastLighting.period === "sunset"
          ? 0.28
          : 0.0;
    this.skyDomeUniforms.uIsNight.value +=
      (targetIsNight - this.skyDomeUniforms.uIsNight.value) * 0.08;

    const targetCelestialDir =
      this.lastLighting.period === "sunset"
        ? new THREE.Vector3(0.79, 0.038, -0.61).normalize()
        : this.lastLighting.period === "night"
          ? new THREE.Vector3(0.78, 0.05, -0.62).normalize()
          : this.lastLighting.period === "day"
            ? new THREE.Vector3(0.78, 0.055, -0.62).normalize()
            : new THREE.Vector3(0.79, 0.046, -0.61).normalize();
    this.skyDomeUniforms.uSunDir.value.lerp(targetCelestialDir, 0.06).normalize();

    this.scene.background = this.currSkyMid;
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.copy(this.currSkyBot);
      const rainFogBonus = activeWeather === "rain" ? 0.0022 : activeWeather === "snow" ? 0.0014 : 0;
      this.scene.fog.density =
        (this.isHarborActive() ? refProfile.harborFogDensity : 0.012) + rainFogBonus;
    }

    if (this.lightShaftMaterial) {
      this.lightShaftMaterial.color.copy(this.currShaftColor);
      this.lightShaftMaterial.opacity = this.currShaftOpacity;
    }
    if (this.floorPoolMaterial) {
      this.floorPoolMaterial.color.copy(this.currShaftColor);
      this.floorPoolMaterial.opacity = this.currShaftOpacity * 0.55;
    }
    if (this.windowFillLight) {
      this.windowFillLight.color.copy(this.currWinFillColor);
      this.windowFillLight.intensity = this.currWinFillIntensity;
    }

    this.ambientMaterial.color.copy(this.currParticleColor);
    this.ambientMaterial.opacity = this.currParticleOpacity;
  }

  private updateCameraTarget(): void {
    const aspect =
      this.viewportHeight > 0 ? this.viewportWidth / this.viewportHeight : 1;
    const isPortrait = aspect < 0.85;
    if (this.isHarborActive() && this.creatorConfig) {
      const spec = CAMERA_PRESET_SPECS[this.creatorConfig.cameraPreset];
      this.targetCameraTarget.set(0, spec ? spec.targetY : 0.92, -0.35);
      if (this.elapsedSec < 0.25 && !this.houseTransition) {
        this.cameraTarget.copy(this.targetCameraTarget);
      }
      return;
    }
    if (this.isFairytaleHouseInteriorActive()) {
      this.targetCameraTarget.set(0, isPortrait ? 0.92 : 0.86, -0.35);
      if (!this.houseTransition) {
        this.cameraTarget.copy(this.targetCameraTarget);
      }
      return;
    }
    if (this.mode === "room") {
      this.targetCameraTarget.set(0, isPortrait ? 0.56 : 0.5, 0);
    } else {
      this.targetCameraTarget.set(0, isPortrait ? 0.36 : 0.32, 0);
    }
    if (!this.houseTransition) {
      this.cameraTarget.copy(this.targetCameraTarget);
    }
  }

  private handleResize(): void {
    if (this.disposed) return;
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.viewportWidth = width;
    this.viewportHeight = height;

    const aspect = width / height;
    this.camera.aspect = aspect;

    // Fit full 8x8 room / 9.6x9.6 hub inside narrow portrait screens without clipping corners
    if (aspect < 0.85) {
      const clampedAspect = Math.max(0.45, aspect);
      this.camera.fov = Math.min(49, 36 + (0.85 - clampedAspect) * 30);
      this.aspectFitFactor =
        this.mode === "hub"
          ? Math.min(1.56, 0.82 / clampedAspect)
          : Math.min(1.48, 0.78 / clampedAspect);
    } else {
      this.camera.fov = 36;
      this.aspectFitFactor = 1;
    }

    this.updateCameraTarget();
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
    const buffer = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    this.paintTarget.setSize(buffer.x, buffer.y);
    this.paintMaterial.uniforms.uTexel.value.set(1 / buffer.x, 1 / buffer.y);
  }

  private updateCameraTransform(): void {
    const effectiveDist = this.distance * this.aspectFitFactor;
    const cosPitch = Math.cos(this.pitch);
    const sinPitch = Math.sin(this.pitch);
    const sinYaw = Math.sin(this.yaw);
    const cosYaw = Math.cos(this.yaw);

    this.camera.position.set(
      this.cameraTarget.x + effectiveDist * cosPitch * sinYaw,
      this.cameraTarget.y + effectiveDist * sinPitch,
      this.cameraTarget.z + effectiveDist * cosPitch * cosYaw
    );
    this.camera.lookAt(this.cameraTarget);
  }

  private defaultCursor(): string {
    return this.editMode && this.mode === "room" ? "crosshair" : "grab";
  }

  private setRaycasterFromClient(clientX: number, clientY: number): boolean {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return false;

    this.pointerNdc.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    return true;
  }

  private updateHoverState(clientX: number, clientY: number): void {
    if (!this.setRaycasterFromClient(clientX, clientY)) return;

    if (this.editMode && this.mode === "room" && this.floorHitMesh && this.hoverHighlightMesh) {
      const hits = this.raycaster.intersectObject(this.floorHitMesh, false);
      if (hits.length > 0) {
        const pt = hits[0].point;
        const gx = worldToGridCoord(pt.x);
        const gy = worldToGridCoord(pt.z);
        this.hoverHighlightMesh.position.set(gx - 3.5, 0.022, gy - 3.5);
        this.hoverHighlightMesh.visible = true;
      } else {
        this.hoverHighlightMesh.visible = false;
      }
      this.renderer.domElement.style.cursor = "crosshair";
      return;
    }

    const petTargets = Array.from(this.petActors.values()).flatMap((a) =>
      a.getPickTargets()
    );
    if (petTargets.length > 0) {
      const petHits = this.raycaster.intersectObjects(petTargets, true);
      if (petHits.length > 0) {
        this.renderer.domElement.style.cursor = "pointer";
        return;
      }
    }
    this.renderer.domElement.style.cursor = "grab";
  }

  private handlePointerDown(e: PointerEvent): void {
    this.activePointers.set(e.pointerId, {
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      maxMovePx: 0,
    });
    try {
      this.renderer.domElement.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events lacking active pointer capture state
    }

    if (this.activePointers.size >= 2) {
      this.wasMultiTouch = true;
      const pts = Array.from(this.activePointers.values());
      this.lastPinchDist = Math.hypot(
        pts[0].lastX - pts[1].lastX,
        pts[0].lastY - pts[1].lastY
      );
    } else {
      this.wasMultiTouch = false;
      this.lastPinchDist = null;
      this.renderer.domElement.style.cursor = "grabbing";
    }
  }

  private handlePointerMove(e: PointerEvent): void {
    const state = this.activePointers.get(e.pointerId);
    if (!state) {
      this.updateHoverState(e.clientX, e.clientY);
      return;
    }

    const dx = e.clientX - state.lastX;
    const dy = e.clientY - state.lastY;
    state.lastX = e.clientX;
    state.lastY = e.clientY;
    state.maxMovePx = Math.max(
      state.maxMovePx,
      Math.hypot(e.clientX - state.startX, e.clientY - state.startY)
    );

    if (this.activePointers.size === 1) {
      this.targetYaw = Math.max(
        -MAX_YAW_RAD,
        Math.min(MAX_YAW_RAD, this.targetYaw - dx * 0.0055)
      );
      this.targetPitch = Math.max(
        MIN_PITCH_RAD,
        Math.min(MAX_PITCH_RAD, this.targetPitch + dy * 0.0025)
      );
    } else if (this.activePointers.size >= 2) {
      const pts = Array.from(this.activePointers.values());
      const dist = Math.hypot(
        pts[0].lastX - pts[1].lastX,
        pts[0].lastY - pts[1].lastY
      );
      if (this.lastPinchDist !== null && dist > 0) {
        const delta = this.lastPinchDist - dist;
        this.targetDistance = Math.max(
          MIN_ZOOM_DISTANCE,
          Math.min(MAX_ZOOM_DISTANCE, this.targetDistance + delta * 0.028)
        );
      }
      this.lastPinchDist = dist;
    }
  }

  private handlePointerUp(e: PointerEvent): void {
    const state = this.activePointers.get(e.pointerId);
    if (!state) return;
    this.activePointers.delete(e.pointerId);
    try {
      this.renderer.domElement.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore if pointer capture was not active
    }

    if (this.activePointers.size < 2) {
      this.lastPinchDist = null;
    }
    if (this.activePointers.size === 0) {
      this.renderer.domElement.style.cursor = this.defaultCursor();
    }

    if (!this.wasMultiTouch && state.maxMovePx < CLICK_MOVE_THRESHOLD_PX) {
      this.handleCanvasTap(e.clientX, e.clientY);
    }

    if (this.activePointers.size === 0) {
      this.wasMultiTouch = false;
    }
  }

  private handlePointerCancel(e: PointerEvent): void {
    if (!this.activePointers.has(e.pointerId)) return;
    this.activePointers.delete(e.pointerId);
    try {
      this.renderer.domElement.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore if pointer capture was not active
    }
    if (this.activePointers.size < 2) {
      this.lastPinchDist = null;
    }
    if (this.activePointers.size === 0) {
      this.wasMultiTouch = false;
      this.renderer.domElement.style.cursor = this.defaultCursor();
    }
  }

  private handleWheel(e: WheelEvent): void {
    e.preventDefault();
    this.targetDistance = Math.max(
      MIN_ZOOM_DISTANCE,
      Math.min(MAX_ZOOM_DISTANCE, this.targetDistance + e.deltaY * 0.01)
    );
  }

  private handleCanvasTap(clientX: number, clientY: number): void {
    if (!this.setRaycasterFromClient(clientX, clientY)) return;

    if (this.editMode && this.mode === "room" && this.floorHitMesh) {
      const floorHits = this.raycaster.intersectObject(this.floorHitMesh, false);
      if (floorHits.length > 0) {
        const pt = floorHits[0].point;
        const gx = worldToGridCoord(pt.x);
        const gy = worldToGridCoord(pt.z);
        this.callbacks.onTileClick?.(gx, gy);
        return;
      }
    }

    const petTargets = Array.from(this.petActors.values()).flatMap((a) =>
      a.getPickTargets()
    );
    if (petTargets.length === 0) return;

    const petHits = this.raycaster.intersectObjects(petTargets, true);
    if (petHits.length > 0) {
      const petId = petHits[0].object.userData.petId;
      if (typeof petId === "number") {
        this.petActors.get(petId)?.faceCamera(this.yaw);
        this.callbacks.onPetClick?.(petId);
      }
    }
  }

  private syncBubbleAnchorCallback(): void {
    if (!this.callbacks.onBubbleAnchorChange) return;
    if (this.bubbleAnchorPetId === null) {
      if (this.lastAnchorVisible) {
        this.lastAnchorVisible = false;
        this.lastAnchorX = -9999;
        this.lastAnchorY = -9999;
        this.callbacks.onBubbleAnchorChange(null, {
          width: this.viewportWidth,
          height: this.viewportHeight,
        });
      }
      return;
    }

    const next = this.getPetScreenAnchor(this.bubbleAnchorPetId);
    const nx = next ? Math.round(next.x) : -1;
    const ny = next ? Math.round(next.y) : -1;
    const nvis = Boolean(next?.visible);
    if (
      Math.abs(nx - this.lastAnchorX) >= 3 ||
      Math.abs(ny - this.lastAnchorY) >= 3 ||
      nvis !== this.lastAnchorVisible ||
      Math.abs(this.viewportWidth - this.lastAnchorViewportW) >= 2 ||
      Math.abs(this.viewportHeight - this.lastAnchorViewportH) >= 2
    ) {
      this.lastAnchorX = nx;
      this.lastAnchorY = ny;
      this.lastAnchorVisible = nvis;
      this.lastAnchorViewportW = this.viewportWidth;
      this.lastAnchorViewportH = this.viewportHeight;
      this.callbacks.onBubbleAnchorChange(next, {
        width: this.viewportWidth,
        height: this.viewportHeight,
      });
    }
  }

  private tick(nowMs: number): void {
    if (this.disposed) return;

    const dt = Math.min(0.1, Math.max(0.001, (nowMs - this.lastFrameMs) / 1000));
    this.lastFrameMs = nowMs;
    this.elapsedSec += dt;

    // Re-evaluate real-time clock every 500ms
    if (nowMs - this.lastClockEvalMs >= 500) {
      this.lastClockEvalMs = nowMs;
      const minOverride =
        this.creatorConfig?.enabled ? this.creatorConfig.timeMinute : null;
      const nextLighting = resolveLightingState(
        new Date(),
        this.timeOverride,
        minOverride
      );
      this.lastLighting = nextLighting;
      this.updateLightingTargets(nextLighting, false);
    }

    this.stepLightingLerp(dt);
    this.stepHouseTransition(dt);

    // Smooth camera damping
    const damp = 1 - Math.exp(-10 * dt);
    this.yaw += (this.targetYaw - this.yaw) * damp;
    this.pitch += (this.targetPitch - this.pitch) * damp;
    this.distance += (this.targetDistance - this.distance) * damp;
    this.cameraTarget.lerp(this.targetCameraTarget, damp);
    this.updateCameraTransform();

    // Animate Hub crystal, orbiting Memory Orbs & floating furniture accents
    if (this.hubOrbMesh) {
      this.hubOrbMesh.position.y = 0.95 + Math.sin(this.elapsedSec * 2.0) * 0.08;
      this.hubOrbMesh.rotation.y += dt * 0.9;
    }
    if (this.mode === "hub" && this.hubOrbs.length > 0) {
      for (const orb of this.hubOrbs) {
        const ang = orb.phase + this.elapsedSec * orb.speed;
        const ox = Math.cos(ang) * orb.radius;
        const oz = Math.sin(ang) * orb.radius;
        const oy = orb.baseY + Math.sin(this.elapsedSec * 1.9 + orb.phase) * 0.1;
        orb.mesh.position.set(ox, oy, oz);
        orb.halo.position.set(ox, oy, oz);
      }
    }
    const lampMult = this.creatorConfig?.enabled
      ? this.creatorConfig.lampGlow / 100
      : 1;
    if (this.harborHandle) {
      this.harborHandle.update(this.elapsedSec, this.lastLighting, lampMult);
    }
    if (this.houseInteriorHandle) {
      this.houseInteriorHandle.update(this.elapsedSec, this.lastLighting, lampMult);
    }
    for (const target of this.furnitureAnimTargets) {
      target.mesh.position.y =
        target.baseY + Math.sin(this.elapsedSec * target.speed) * target.amp;
      target.mesh.rotation.y += dt * 0.7;
    }

    // Animate ambient particles according to Creator weather mode (petals/rain/snow fall; fireflies float)
    const posAttr = this.ambientPoints.geometry.getAttribute(
      "position"
    ) as THREE.BufferAttribute;
    const arr = posAttr.array as Float32Array;
    const weather = this.creatorConfig?.enabled ? this.creatorConfig.weather : "fireflies";
    const falling = weather === "petals" || weather === "rain" || weather === "snow";
    const fallMult = weather === "rain" ? 13.5 : weather === "petals" ? 1.85 : 1.35;
    const isHarbor = this.isHarborActive();
    const xBoundScale = isHarbor ? 1.0 : 0.42;
    const zBoundScale = isHarbor ? 1.0 : 0.48;
    for (let i = 0; i < AMBIENT_PARTICLE_COUNT; i++) {
      let y = arr[i * 3 + 1];
      if (falling) {
        y -= this.particleSpeeds[i] * fallMult * dt;
        if (y < 0.2) y = isHarbor ? 5.15 : 3.55;
      } else {
        y += this.particleSpeeds[i] * dt;
        if (y > (isHarbor ? 4.4 : 3.55)) y = 0.35;
      }
      const phase = this.particlePhases[i];
      const sway = weather === "rain" ? 0.06 : weather === "petals" ? 0.58 : weather === "snow" ? 0.34 : 0.22;
      const windDrift = weather === "rain" ? -0.18 * (5.15 - y) : weather === "petals" ? Math.sin(this.elapsedSec * 0.5 + phase) * 0.35 : 0;
      arr[i * 3] =
        this.particleBaseX[i] * xBoundScale +
        Math.sin(this.elapsedSec * 0.9 + phase) * sway +
        windDrift;
      arr[i * 3 + 1] = y;
      arr[i * 3 + 2] =
        this.particleBaseZ[i] * zBoundScale +
        Math.cos(this.elapsedSec * 0.7 + phase) * (sway * 0.8);
    }
    posAttr.needsUpdate = true;

    // Update wandering 4-directional pixel pet billboards
    const bounds = this.getWanderBounds();
    const peers = Array.from(this.petActors.values());
    for (const actor of peers) {
      actor.update(dt, this.yaw, bounds, this.lastLighting.period, peers);
    }

    // Update 3D particle bursts
    this.vfxPool.update(dt);

    // Emit bubble anchor updates cleanly from within single rAF loop
    this.syncBubbleAnchorCallback();

    // Crisp storybook subject & town up close; soft painted landscape haze on far mountains/horizon.
    const refProfile = resolveVisualReference(
      this.creatorConfig?.enabled ? this.creatorConfig.renderReference : null
    );
    const paint = this.paintMaterial.uniforms;
    paint.uNear.value = this.camera.near;
    paint.uFar.value = this.camera.far;
    paint.uFocus.value =
      this.camera.position.distanceTo(this.cameraTarget) +
      (isHarbor ? 8.5 : 3.5);
    paint.uRange.value = isHarbor ? 22 : 12;
    paint.uBrush.value = 2.6 * refProfile.brushScale * this.renderer.getPixelRatio();
    (paint.uHaze.value as THREE.Color).copy(this.currSkyBot);
    paint.uHazeStrength.value = refProfile.hazeStrength;
    paint.uSaturation.value = refProfile.saturation;
    paint.uWarmth.value = refProfile.warmth;
    paint.uBloomLift.value =
      this.lastLighting.period === "night" || this.lastLighting.period === "sunset"
        ? refProfile.bloomLift * 1.28
        : refProfile.bloomLift;
    paint.uVignette.value = refProfile.vignette;
    this.renderer.setRenderTarget(this.paintTarget);
    this.renderer.render(this.scene, this.camera);
    this.renderer.setRenderTarget(null);
    this.renderer.render(this.paintScene, this.paintCamera);
    this.rafId = requestAnimationFrame((nextNow) => this.tick(nextNow));
  }

  /**
   * Stops the render loop, removes DOM/window observers & listeners, and frees all GPU resources.
   */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }

    this.resizeObserver?.disconnect();
    this.resizeObserver = null;

    const canvas = this.renderer.domElement;
    canvas.removeEventListener("pointerdown", this.onPointerDownBound);
    canvas.removeEventListener("pointermove", this.onPointerMoveBound);
    window.removeEventListener("pointerup", this.onPointerUpBound);
    window.removeEventListener("pointercancel", this.onPointerCancelBound);
    canvas.removeEventListener("wheel", this.onWheelBound);
    window.removeEventListener("resize", this.onWindowResizeBound);
    canvas.removeEventListener("webglcontextlost", this.onContextLostBound);
    canvas.removeEventListener("webglcontextrestored", this.onContextRestoredBound);

    for (const actor of this.petActors.values()) {
      this.petsGroup.remove(actor.group);
      actor.dispose();
    }
    this.petActors.clear();

    this.clearFurniture();
    this.clearEnvironment();
    disposeObjectSubtree(this.hubOrbsGroup);
    this.hubOrbsGroup.clear();
    this.hubOrbs = [];

    this.skyDomeMesh.geometry.dispose();
    (this.skyDomeMesh.material as THREE.Material).dispose();
    this.ambientPoints.geometry.dispose();
    this.ambientMaterial.dispose();

    disposeObjectSubtree(this.editOverlayGroup);
    this.editOverlayGroup.clear();
    this.vfxPool.dispose();
    this.textures.dispose();

    this.paintTarget.depthTexture?.dispose();
    this.paintTarget.dispose();
    this.paintMaterial.dispose();
    this.paintQuad.geometry.dispose();
    this.renderer.dispose();
    if (canvas.parentElement === this.container) {
      this.container.removeChild(canvas);
    }
  }
}
