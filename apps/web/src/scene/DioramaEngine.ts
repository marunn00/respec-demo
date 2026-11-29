import * as THREE from "three";
import type { FormStage, SpeciesId, TimePeriod } from "../lib/types";
import { resolveLightingState, type LightingState } from "./clock";
import {
  applyFurnitureLighting,
  buildFurnitureMesh,
  type LampHandle,
} from "./furniture3d";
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
}

export interface DioramaCallbacks {
  onPetClick?: (petId: number) => void;
  onTileClick?: (x: number, y: number) => void;
}

export interface PetScreenAnchor {
  x: number;
  y: number;
  visible: boolean;
}

const MAX_HUB_PETS = 8;
const DEFAULT_YAW_RAD = 0;
const MAX_YAW_RAD = (35 * Math.PI) / 180;
const DEFAULT_PITCH_RAD = (35 * Math.PI) / 180;
const MIN_PITCH_RAD = (32 * Math.PI) / 180;
const MAX_PITCH_RAD = (38 * Math.PI) / 180;
const DEFAULT_ROOM_DISTANCE = 12.2;
const DEFAULT_HUB_DISTANCE = 13.4;
const MIN_ZOOM_DISTANCE = 7.8;
const MAX_ZOOM_DISTANCE = 16.5;
const CLICK_MOVE_THRESHOLD_PX = 6;

interface PointerState {
  startX: number;
  startY: number;
  lastX: number;
  lastY: number;
  maxMovePx: number;
}

function disposeObjectSubtree(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh || obj instanceof THREE.LineSegments) {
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

function blendHex(hexA: string, hexB: string, t: number): THREE.Color {
  const cA = new THREE.Color(hexA);
  const cB = new THREE.Color(hexB);
  return cA.lerp(cB, Math.max(0, Math.min(1, t)));
}

/**
 * Pure vanilla Three.js 2.5D HD-2D diorama engine supporting Mind Hub & 8x8 Pet Rooms,
 * real-time day/night lighting, voxel furniture with night PointLights, animated pixel
 * billboard pets, camera orbit/zoom controls, raycast picking, and 3D particle VFX.
 */
export class DioramaEngine {
  private container: HTMLElement;
  private callbacks: DioramaCallbacks;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private textures: TextureRegistry;
  private vfxPool: VfxPool;

  private sunLight: THREE.DirectionalLight;
  private ambientLight: THREE.AmbientLight;
  private hemiLight: THREE.HemisphereLight;
  private hubOrbLight: THREE.PointLight | null = null;
  private hubOrbMesh: THREE.Mesh | null = null;

  private environmentGroup = new THREE.Group();
  private furnitureGroup = new THREE.Group();
  private petsGroup = new THREE.Group();
  private editOverlayGroup = new THREE.Group();

  private floorHitMesh: THREE.Mesh | null = null;
  private hoverHighlightMesh: THREE.Mesh | null = null;
  private skyWindowMaterial: THREE.MeshBasicMaterial | null = null;
  private skyWindowTexture: THREE.CanvasTexture | null = null;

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
  private editMode = false;
  private lastRoomKey = "";
  private lastFurnitureSig = "";
  private lastSkyPeriod: TimePeriod | null = null;
  private lastSkyTheme = "";

  private timeOverride: TimePeriod | "realtime" = "realtime";
  private lastLighting: LightingState;
  private lastClockEvalMs = 0;

  // Camera spherical orbit state
  private yaw = DEFAULT_YAW_RAD;
  private targetYaw = DEFAULT_YAW_RAD;
  private pitch = DEFAULT_PITCH_RAD;
  private targetPitch = DEFAULT_PITCH_RAD;
  private distance = DEFAULT_HUB_DISTANCE;
  private targetDistance = DEFAULT_HUB_DISTANCE;
  private cameraTarget = new THREE.Vector3(0, 0.72, 0);
  private viewportWidth = 1;
  private viewportHeight = 1;
  private aspectFitFactor = 1;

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

  constructor(container: HTMLElement, callbacks: DioramaCallbacks = {}) {
    this.container = container;
    this.callbacks = callbacks;

    this.renderer = new THREE.WebGLRenderer({
      antialias: false,
      alpha: false,
      powerPreference: "high-performance",
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;

    const canvas = this.renderer.domElement;
    canvas.style.width = "100%";
    canvas.style.height = "100%";
    canvas.style.display = "block";
    canvas.style.touchAction = "none";
    canvas.style.cursor = "grab";
    this.container.appendChild(canvas);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color("#0d111a");
    this.scene.fog = new THREE.FogExp2("#0d111a", 0.018);

    this.camera = new THREE.PerspectiveCamera(36, 1, 0.1, 100);
    this.textures = new TextureRegistry();
    this.vfxPool = new VfxPool();

    this.ambientLight = new THREE.AmbientLight("#b8c8e0", 0.65);
    this.scene.add(this.ambientLight);

    this.hemiLight = new THREE.HemisphereLight("#c9dcf2", "#262b38", 0.35);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight("#fff4dc", 1.35);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.camera.left = -7;
    this.sunLight.shadow.camera.right = 7;
    this.sunLight.shadow.camera.top = 7;
    this.sunLight.shadow.camera.bottom = -7;
    this.sunLight.shadow.camera.near = 1;
    this.sunLight.shadow.camera.far = 36;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.scene.add(this.environmentGroup);
    this.scene.add(this.furnitureGroup);
    this.scene.add(this.petsGroup);
    this.scene.add(this.editOverlayGroup);
    this.scene.add(this.vfxPool.root);

    this.buildEditOverlay();

    this.lastLighting = resolveLightingState(new Date(), this.timeOverride);
    this.applyLighting(this.lastLighting);

    this.handleResize();
    this.updateCameraTransform();

    canvas.addEventListener("pointerdown", this.onPointerDownBound);
    canvas.addEventListener("pointermove", this.onPointerMoveBound);
    window.addEventListener("pointerup", this.onPointerUpBound);
    window.addEventListener("pointercancel", this.onPointerCancelBound);
    canvas.addEventListener("wheel", this.onWheelBound, { passive: false });
    window.addEventListener("resize", this.onWindowResizeBound);

    if (typeof ResizeObserver !== "undefined") {
      this.resizeObserver = new ResizeObserver(() => this.handleResize());
      this.resizeObserver.observe(this.container);
    }

    this.lastFrameMs = performance.now();
    this.rafId = requestAnimationFrame((now) => this.tick(now));
  }

  private buildEditOverlay(): void {
    // Invisible 8x8 floor hit plane for accurate tile picking
    const hitGeom = new THREE.PlaneGeometry(8, 8);
    hitGeom.rotateX(-Math.PI / 2);
    const hitMat = new THREE.MeshBasicMaterial({
      visible: false,
    });
    this.floorHitMesh = new THREE.Mesh(hitGeom, hitMat);
    this.floorHitMesh.position.y = 0.005;
    this.editOverlayGroup.add(this.floorHitMesh);

    // 8x8 tile grid lines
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

    // Active tile hover highlight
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
      roughness: 0.9,
      metalness: 0.05,
    });
    const topFloor = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.2, 9.6), floorMat);
    topFloor.position.y = -0.1;
    topFloor.receiveShadow = true;
    this.environmentGroup.add(topFloor);

    // Dark terrarium slab & glowing rune edge trim
    const baseMat = new THREE.MeshStandardMaterial({
      color: "#141a29",
      roughness: 0.95,
    });
    const baseSlab = new THREE.Mesh(new THREE.BoxGeometry(10.0, 0.38, 10.0), baseMat);
    baseSlab.position.y = -0.39;
    baseSlab.receiveShadow = true;
    this.environmentGroup.add(baseSlab);

    const trimMat = new THREE.MeshStandardMaterial({
      color: "#3d7a78",
      emissive: new THREE.Color("#4eb5ad"),
      emissiveIntensity: 0.35,
      roughness: 0.6,
    });
    const ringFloor = new THREE.Mesh(
      new THREE.RingGeometry(0.95, 1.12, 24),
      trimMat
    );
    ringFloor.rotation.x = -Math.PI / 2;
    ringFloor.position.y = 0.012;
    this.environmentGroup.add(ringFloor);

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
      new THREE.CylinderGeometry(0.78, 0.88, 0.14, 8),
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
      new THREE.CylinderGeometry(0.5, 0.46, 0.06, 8),
      shrineGoldMat
    );
    cap.position.y = 0.41;
    cap.castShadow = true;
    this.environmentGroup.add(cap);

    const orbMat = new THREE.MeshStandardMaterial({
      color: "#80e8de",
      emissive: new THREE.Color("#62d2c8"),
      emissiveIntensity: 0.9,
      roughness: 0.25,
    });
    const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), orbMat);
    orb.position.y = 0.92;
    orb.castShadow = true;
    this.environmentGroup.add(orb);
    this.hubOrbMesh = orb;

    const shrineLight = new THREE.PointLight("#74e0d4", 1.8, 8.5, 1.5);
    shrineLight.position.set(0, 1.15, 0);
    shrineLight.castShadow = false;
    this.environmentGroup.add(shrineLight);
    this.hubOrbLight = shrineLight;

    // 4 corner hub bollards
    const bollardCapMat = new THREE.MeshStandardMaterial({
      color: "#f3cf7a",
      emissive: new THREE.Color("#f3c15a"),
      emissiveIntensity: 0.75,
      roughness: 0.4,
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
      }
    }
  }

  private buildWindowFrame(
    style: WindowStyle,
    frameMat: THREE.Material
  ): THREE.Group {
    const winGroup = new THREE.Group();
    const w = 2.86;
    const h = 1.9;
    const t = 0.1;

    // Outer frame borders
    const top = new THREE.Mesh(new THREE.BoxGeometry(w, t, 0.12), frameMat);
    top.position.set(0, h / 2, 0);
    const bot = new THREE.Mesh(new THREE.BoxGeometry(w + 0.16, t * 1.2, 0.18), frameMat);
    bot.position.set(0, -h / 2, 0.03);
    const left = new THREE.Mesh(new THREE.BoxGeometry(t, h, 0.12), frameMat);
    left.position.set(-w / 2 + t / 2, 0, 0);
    const right = new THREE.Mesh(new THREE.BoxGeometry(t, h, 0.12), frameMat);
    right.position.set(w / 2 - t / 2, 0, 0);
    winGroup.add(top, bot, left, right);

    // Style-specific mullions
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
      roughness: 0.9,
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

    // Cutaway low side ledges (height 0.56 keeps every tile visible from +/-35 deg yaw)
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

    // Top crown molding on back wall
    const crown = new THREE.Mesh(new THREE.BoxGeometry(8.48, 0.14, 0.26), trimMat);
    crown.position.set(0, 3.52, -4.08);
    this.environmentGroup.add(crown);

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

    this.syncSkyWindow(this.lastLighting);
  }

  private clearEnvironment(): void {
    this.hubOrbLight = null;
    this.hubOrbMesh = null;
    this.skyWindowMaterial = null;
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
      minX: -3.35,
      maxX: 3.35,
      minZ: -3.15,
      maxZ: 3.35,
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

    const modeChanged = prevMode !== this.mode;
    const roomKey = `${this.mode}:${this.mode === "hub" ? "hub" : this.themeId}`;
    if (roomKey !== this.lastRoomKey) {
      this.lastRoomKey = roomKey;
      if (this.mode === "hub") {
        this.buildHubEnvironment();
      } else {
        this.buildRoomEnvironment(this.themeId);
      }
    }

    if (this.mode === "hub") {
      if (this.furnitureGroup.children.length > 0) {
        this.clearFurniture();
      }
      this.lastFurnitureSig = "";
    } else {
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
        this.targetDistance =
          this.mode === "hub" ? DEFAULT_HUB_DISTANCE : DEFAULT_ROOM_DISTANCE;
      }
      this.applyLighting(this.lastLighting);
    }
  }

  /**
   * Sets time-of-day preview override ("morning" | "day" | "sunset" | "night") or "realtime".
   */
  setTimeOverride(override: TimePeriod | "realtime"): void {
    if (this.disposed) return;
    this.timeOverride = override;
    this.lastLighting = resolveLightingState(new Date(), this.timeOverride);
    this.applyLighting(this.lastLighting);
  }

  /**
   * Triggers a 3D particle burst & celebratory pet animation around the given pet ID.
   */
  triggerVfx(petId: number, kind: VfxKind): void {
    if (this.disposed) return;
    const actor = this.petActors.get(petId);
    if (!actor) return;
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
   * Smoothly restores the diorama camera back to its default front angle & zoom distance.
   */
  resetCamera(): void {
    this.targetYaw = DEFAULT_YAW_RAD;
    this.targetPitch = DEFAULT_PITCH_RAD;
    this.targetDistance =
      this.mode === "hub" ? DEFAULT_HUB_DISTANCE : DEFAULT_ROOM_DISTANCE;
  }

  private applyLighting(lighting: LightingState): void {
    this.sunLight.color.set(lighting.sunColor);
    this.sunLight.intensity = lighting.sunIntensity;
    this.sunLight.position.set(
      lighting.sunPosition[0],
      lighting.sunPosition[1],
      lighting.sunPosition[2]
    );

    this.ambientLight.color.set(lighting.ambientColor);
    this.ambientLight.intensity = lighting.ambientIntensity;

    const terrariumBase =
      this.mode === "hub"
        ? "#0b111c"
        : resolveThemeSpec(this.themeId).backdropTint;
    const bgColor = blendHex(terrariumBase, lighting.skyColor, 0.24);
    this.scene.background = bgColor;
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.copy(bgColor);
    }

    this.hemiLight.color.set(lighting.skyColor);
    this.hemiLight.intensity = lighting.lightsOn ? 0.28 : 0.42;

    if (this.hubOrbLight) {
      this.hubOrbLight.intensity = lighting.lightsOn
        ? 2.6
        : lighting.period === "sunset"
          ? 2.0
          : 1.4;
    }

    applyFurnitureLighting(this.furnitureLamps, lighting);
    this.syncSkyWindow(lighting);
  }

  private handleResize(): void {
    if (this.disposed) return;
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.viewportWidth = width;
    this.viewportHeight = height;

    const aspect = width / height;
    this.camera.aspect = aspect;

    // Fit full 8x8 diorama cleanly on narrow portrait screens (e.g. 390x844 mobile)
    if (aspect < 0.85) {
      const clampedAspect = Math.max(0.45, aspect);
      this.camera.fov = Math.min(50, 36 + (0.85 - clampedAspect) * 32);
      this.aspectFitFactor = Math.min(1.65, 0.85 / clampedAspect);
    } else {
      this.camera.fov = 36;
      this.aspectFitFactor = 1;
    }

    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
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

    const petHitMeshes = Array.from(this.petActors.values()).map((a) => a.hitMesh);
    if (petHitMeshes.length > 0) {
      const petHits = this.raycaster.intersectObjects(petHitMeshes, false);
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

    const petHitMeshes = Array.from(this.petActors.values()).map((a) => a.hitMesh);
    if (petHitMeshes.length === 0) return;

    const petHits = this.raycaster.intersectObjects(petHitMeshes, false);
    if (petHits.length > 0) {
      const petId = petHits[0].object.userData.petId;
      if (typeof petId === "number") {
        this.callbacks.onPetClick?.(petId);
      }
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
      const nextLighting = resolveLightingState(new Date(), this.timeOverride);
      this.lastLighting = nextLighting;
      this.applyLighting(nextLighting);
    }

    // Smooth camera damping
    const damp = 1 - Math.exp(-10 * dt);
    this.yaw += (this.targetYaw - this.yaw) * damp;
    this.pitch += (this.targetPitch - this.pitch) * damp;
    this.distance += (this.targetDistance - this.distance) * damp;
    this.updateCameraTransform();

    // Animate Hub orb & floating furniture accents
    if (this.hubOrbMesh) {
      this.hubOrbMesh.position.y = 0.92 + Math.sin(this.elapsedSec * 2.0) * 0.08;
      this.hubOrbMesh.rotation.y += dt * 0.9;
    }
    for (const target of this.furnitureAnimTargets) {
      target.mesh.position.y =
        target.baseY + Math.sin(this.elapsedSec * target.speed) * target.amp;
      target.mesh.rotation.y += dt * 0.7;
    }

    // Update wandering pixel pet billboards
    const bounds = this.getWanderBounds();
    const peers = Array.from(this.petActors.values());
    for (const actor of peers) {
      actor.update(dt, this.yaw, bounds, this.lastLighting.period, peers);
    }

    // Update 3D particle bursts
    this.vfxPool.update(dt);

    this.renderer.render(this.scene, this.camera);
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

    for (const actor of this.petActors.values()) {
      this.petsGroup.remove(actor.group);
      actor.dispose();
    }
    this.petActors.clear();

    this.clearFurniture();
    this.clearEnvironment();
    disposeObjectSubtree(this.editOverlayGroup);
    this.editOverlayGroup.clear();
    this.vfxPool.dispose();
    this.textures.dispose();

    this.renderer.dispose();
    if (canvas.parentElement === this.container) {
      this.container.removeChild(canvas);
    }
  }
}
