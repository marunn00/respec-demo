/**
 * createVillageEngine — the 3D village + rooms engine used by the app shell.
 * Contract: VillageEngineApi in src/lib/contracts.ts.
 */
import * as THREE from "three";
import type { TimePeriod } from "../../lib/types";
import type { VillageEngineApi, VillagePetInput } from "../../lib/contracts";
import { resolveLightingState, type LightingState } from "../clock";
import { TextureRegistry } from "../textures";
import { VfxPool } from "../petBillboard";
import { buildVillageLayout, type VillageLayout } from "./layout";
import { VillageWorld } from "./VillageScene";
import { VillagePets } from "./villagePets";
import { RoomWorld } from "./rooms";
import { Bursts, type BurstKind } from "./effects";

export interface VillageEngineOptions {
  reducedMotion: boolean;
  /** debug: called ~once per second with the measured fps */
  onFps?: (fps: number) => void;
}

const FOV = 28;
const PITCH = (48 * Math.PI) / 180;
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

function lotsSignature(layout: VillageLayout): string {
  return layout.lots.map((l) => `${l.lotId}:${l.petId ?? "-"}:${l.houseKind}`).join("|");
}

export function createVillageEngine(canvas: HTMLCanvasElement, opts: VillageEngineOptions): VillageEngineApi {
  return new VillageEngine(canvas, opts);
}

class VillageEngine implements VillageEngineApi {
  private renderer: THREE.WebGLRenderer;
  private camera = new THREE.PerspectiveCamera(FOV, 1, 0.5, 400);
  private textures = new TextureRegistry();
  private world = new VillageWorld();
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

  private override: TimePeriod | null = null;
  private lighting: LightingState;
  private lastLightingEval = 0;

  private cam: CamState = { x: 0, y: 0, z: 1, dist: 30, yaw: 0 };
  private camAnim: { from: CamState; to: CamState; t0: number; ms: number; done?: () => void } | null = null;
  private zoomStop: 0 | 1 = 0;
  private savedVillageCam: CamState | null = null;

  private wipe: { mesh: THREE.Mesh; scene: THREE.Scene; cam: THREE.OrthographicCamera; mat: THREE.ShaderMaterial };
  private wipeAnim: { from: number; to: number; t0: number; ms: number; done: () => void } | null = null;

  private petTapCbs = new Set<(id: number) => void>();
  private houseTapCbs = new Set<(id: number) => void>();
  private emptyTapCbs = new Set<() => void>();

  private pointers = new Map<number, { x: number; y: number; sx: number; sy: number; button: number; shift: boolean }>();
  private gesture: { dist: number; angle: number; zoomed: boolean } | null = null;
  private moved = false;
  private wheelAcc = 0;
  private raycaster = new THREE.Raycaster();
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
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: "high-performance" });
    this.dpr = Math.min(window.devicePixelRatio || 1, this.dprCap);
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.autoClear = false;
    canvas.style.touchAction = "none";

    this.pets = new VillagePets(this.textures, {
      doorOf: (petId) => this.layout?.lots.find((l) => l.petId === petId)?.door ?? null,
      kindOf: (petId) => this.layout?.lots.find((l) => l.petId === petId)?.houseKind ?? null,
    });
    this.world.scene.add(this.pets.group, this.villageVfx.root);
    this.villageBursts = new Bursts(this.world.scene);

    this.lighting = resolveLightingState(new Date(), "realtime");
    this.world.setLighting(this.lighting, true);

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
    const layout = buildVillageLayout(this.petInputs);
    const sig = lotsSignature(layout);
    if (sig !== this.lotsSig) {
      this.lotsSig = sig;
      this.layout = layout;
      this.world.build(layout);
      this.pets.setLayout(layout);
      this.pets.relayout();
    }
    this.pets.setPets(this.petInputs, !first);
    if (this.room) {
      const me = this.petInputs.find((p) => p.id === this.room!.petId);
      if (me) this.room.setRoutine(me.routineSlot, true);
    }
  }

  focusHouse(petId: number): Promise<void> {
    if (this.mode !== "village") return Promise.resolve();
    const lot = this.layout?.lots.find((l) => l.petId === petId);
    const house = lot ? this.world.props?.houses.get(lot.lotId) : null;
    const target = house ? house.center : this.pets.get(petId)?.group.position;
    if (!target) return Promise.resolve();
    this.zoomStop = 1;
    return this.animateCam({ x: target.x, y: target.y, z: target.z + 0.9, dist: this.nearDist() * 0.92, yaw: 0 }, CAMERA_MS);
  }

  async enterRoom(petId: number): Promise<void> {
    if (this.disposed) return;
    const input = this.petInputs.find((p) => p.id === petId);
    if (!input) return;
    if (this.mode === "room" && this.room?.petId === petId) return;
    const token = ++this.transitionToken;
    if (this.mode === "village") {
      this.savedVillageCam = { ...this.cam };
      const lot = this.layout?.lots.find((l) => l.petId === petId);
      const house = lot ? this.world.props?.houses.get(lot.lotId) : null;
      if (house && !this.opts.reducedMotion) {
        await this.animateCam({ x: house.door.x, y: house.door.y + 0.4, z: house.door.z - 0.2, dist: this.nearDist() * 0.45, yaw: 0 }, CAMERA_MS);
      }
    }
    if (token !== this.transitionToken || this.disposed) return;
    this.wipe.mat.uniforms.uColor.value.set(CATEGORY_COLOR[input.category] ?? "#4f8a6b");
    await this.runWipe(true);
    if (token !== this.transitionToken || this.disposed) return;
    this.disposeRoom();
    this.room = new RoomWorld(input, { textures: this.textures, reducedMotion: this.opts.reducedMotion });
    this.roomVfx = new VfxPool();
    this.room.scene.add(this.roomVfx.root);
    this.roomBursts = new Bursts(this.room.scene);
    this.mode = "room";
    this.camAnim = null;
    this.cam = this.roomCam();
    await this.runWipe(false);
  }

  async exitRoom(): Promise<void> {
    if (this.mode !== "room" || this.disposed) return;
    const token = ++this.transitionToken;
    const petId = this.room?.petId;
    const input = this.petInputs.find((p) => p.id === petId);
    this.wipe.mat.uniforms.uColor.value.set(CATEGORY_COLOR[input?.category ?? ""] ?? "#4f8a6b");
    await this.runWipe(true);
    if (token !== this.transitionToken || this.disposed) return;
    this.disposeRoom();
    this.mode = "village";
    const lot = this.layout?.lots.find((l) => l.petId === petId);
    const house = lot ? this.world.props?.houses.get(lot.lotId) : null;
    const back = this.savedVillageCam ?? this.homeCam();
    if (house && !this.opts.reducedMotion) {
      this.cam = { x: house.door.x, y: house.door.y + 0.4, z: house.door.z - 0.2, dist: this.nearDist() * 0.45, yaw: 0 };
      await this.runWipe(false);
      await this.animateCam(back, CAMERA_MS);
    } else {
      this.cam = { ...back };
      await this.runWipe(false);
    }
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
    this.lighting = resolveLightingState(new Date(), period ?? "realtime");
    this.world.setLighting(this.lighting, this.opts.reducedMotion);
  }

  playReaction(petId: number, kind: "happy" | "eat" | "drink" | "levelup"): void {
    if (this.disposed) return;
    const burst: BurstKind = kind === "levelup" ? "star" : kind === "happy" ? "heart" : kind === "drink" ? "drop" : "food";
    if (this.mode === "room" && this.room?.petId === petId) {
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
    this.villageVfx.dispose();
    this.villageBursts.dispose();
    this.world.dispose();
    this.textures.dispose();
    this.wipe.mesh.geometry.dispose();
    this.wipe.mat.dispose();
    this.renderer.dispose();
    this.petTapCbs.clear();
    this.houseTapCbs.clear();
    this.emptyTapCbs.clear();
  }

  /* ───────────────────────── camera ───────────────────────── */

  private get aspect(): number {
    return this.width / Math.max(1, this.height);
  }

  private distForWidth(w: number, minH: number): number {
    const t = Math.tan((FOV * Math.PI) / 360);
    return Math.max(w / (2 * t * this.aspect), minH / (2 * t));
  }

  private farDist(): number {
    return this.aspect >= 1 ? this.distForWidth(24, 19) : this.distForWidth(15.5, 0);
  }
  private nearDist(): number {
    return this.aspect >= 1 ? this.distForWidth(14, 8.5) : this.distForWidth(9.5, 0);
  }

  private homeCam(): CamState {
    return { x: 0, y: 0, z: this.aspect >= 1 ? -0.6 : 0.2, dist: this.zoomStop ? this.nearDist() : this.farDist(), yaw: 0 };
  }

  private roomCam(): CamState {
    const t = Math.tan((FOV * Math.PI) / 360);
    const dist = Math.max(10.2 / (2 * t * this.aspect), 8.2 / (2 * t));
    return { x: 0.15, y: 0.9, z: -0.2, dist, yaw: 0.12 };
  }

  private clampCam(c: CamState): CamState {
    if (this.mode === "room") return { ...c, x: Math.max(-1.5, Math.min(1.5, c.x)), z: Math.max(-1.5, Math.min(1.5, c.z)), yaw: Math.max(-MAX_YAW, Math.min(MAX_YAW, c.yaw)) };
    const t = Math.tan((FOV * Math.PI) / 360);
    const halfW = c.dist * t * this.aspect;
    const limX = Math.max(0, 11 - halfW * 0.75);
    const limZ = Math.max(1.5, 9 - c.dist * t * 0.6);
    return {
      ...c,
      x: Math.max(-limX, Math.min(limX, c.x)),
      z: Math.max(-limZ, Math.min(limZ + 1, c.z)),
      yaw: Math.max(-MAX_YAW, Math.min(MAX_YAW, c.yaw)),
    };
  }

  private animateCam(to: CamState, ms: number): Promise<void> {
    return new Promise((resolve) => {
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

  private applyCamera(): void {
    const c = this.cam;
    const cp = Math.cos(PITCH);
    this.camera.position.set(c.x + Math.sin(c.yaw) * cp * c.dist, c.y + Math.sin(PITCH) * c.dist, c.z + Math.cos(c.yaw) * cp * c.dist);
    this.camera.lookAt(c.x, c.y, c.z);
    this.camera.near = Math.max(0.5, c.dist * 0.3);
    this.camera.far = c.dist * 4 + 200;
    this.camera.updateProjectionMatrix();
    this.world.uniforms.uYaw.value = c.yaw;
    const fog = this.world.scene.fog as THREE.Fog;
    fog.near = c.dist * 1.05;
    fog.far = c.dist * 2.4;
  }

  /* ───────────────────────── input ───────────────────────── */

  private onContext = (e: Event) => e.preventDefault();

  private onDown = (e: PointerEvent) => {
    if (this.wipeAnim) return;
    this.canvas.setPointerCapture?.(e.pointerId);
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, button: e.button, shift: e.shiftKey });
    if (this.pointers.size === 1) this.moved = false;
    if (this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()];
      this.gesture = { dist: Math.hypot(a.x - b.x, a.y - b.y), angle: Math.atan2(b.y - a.y, b.x - a.x), zoomed: false };
      this.moved = true;
    }
  };

  private onMove = (e: PointerEvent) => {
    const p = this.pointers.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    p.x = e.clientX;
    p.y = e.clientY;
    if (Math.hypot(p.x - p.sx, p.y - p.sy) > TAP_SLOP) this.moved = true;
    if (!this.moved) return;
    this.camAnim = null;
    if (this.pointers.size >= 2 && this.gesture) {
      const [a, b] = [...this.pointers.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      const angle = Math.atan2(b.y - a.y, b.x - a.x);
      const ratio = dist / Math.max(1, this.gesture.dist);
      if (!this.gesture.zoomed && (ratio > 1.22 || ratio < 0.82)) {
        this.gesture.zoomed = true;
        this.setZoom(ratio > 1 ? 1 : 0);
      }
      let da = angle - this.gesture.angle;
      if (da > Math.PI) da -= Math.PI * 2;
      if (da < -Math.PI) da += Math.PI * 2;
      this.cam = this.clampCam({ ...this.cam, yaw: this.cam.yaw - da });
      this.gesture.angle = angle;
      return;
    }
    const rotate = this.mode === "room" || p.button === 2 || p.shift;
    if (rotate) {
      this.cam = this.clampCam({ ...this.cam, yaw: this.cam.yaw - dx * 0.006 });
      return;
    }
    // pan on the ground plane
    const t = Math.tan((FOV * Math.PI) / 360);
    const unitsPerPx = (2 * this.cam.dist * t) / Math.max(1, this.height);
    const cy = Math.cos(this.cam.yaw);
    const sy = Math.sin(this.cam.yaw);
    const mx = -dx * unitsPerPx;
    const mz = (-dy * unitsPerPx) / Math.sin(PITCH);
    this.cam = this.clampCam({ ...this.cam, x: this.cam.x + mx * cy + mz * sy, z: this.cam.z - mx * sy + mz * cy });
  };

  private onUp = (e: PointerEvent) => {
    const p = this.pointers.get(e.pointerId);
    if (!p) return;
    this.pointers.delete(e.pointerId);
    if (this.pointers.size < 2) this.gesture = null;
    if (!this.moved && this.pointers.size === 0 && p.button === 0) this.handleTap(e.clientX, e.clientY);
  };

  private onWheel = (e: WheelEvent) => {
    e.preventDefault();
    this.wheelAcc += e.deltaY;
    if (Math.abs(this.wheelAcc) > 60) {
      this.setZoom(this.wheelAcc < 0 ? 1 : 0);
      this.wheelAcc = 0;
    }
  };

  private setZoom(stop: 0 | 1): void {
    if (this.mode !== "village") return;
    if (stop === this.zoomStop) return;
    this.zoomStop = stop;
    void this.animateCam(this.clampCam({ ...this.cam, dist: stop ? this.nearDist() : this.farDist() }), 380);
  }

  private handleTap(clientX: number, clientY: number): void {
    if (this.wipeAnim || this.camAnim) return;
    const rect = this.canvas.getBoundingClientRect();
    this.ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(this.ndc, this.camera);
    if (this.mode === "room") {
      const a = this.room?.actor;
      if (a && this.raycaster.intersectObject(a.hitMesh, false).length) {
        a.triggerHappy(1.2);
        this.petTapCbs.forEach((cb) => cb(a.id));
      }
      return;
    }
    const petMeshes = this.pets.actors.map((a) => a.hitMesh);
    const petHit = this.raycaster.intersectObjects(petMeshes, false)[0];
    const houseHit = this.raycaster.intersectObjects(this.world.props?.hitTargets ?? [], false)[0];
    if (petHit && (!houseHit || petHit.distance <= houseHit.distance + 1.5)) {
      const id = petHit.object.userData.petId as number;
      this.pets.get(id)?.triggerHappy(1.0);
      this.petTapCbs.forEach((cb) => cb(id));
      return;
    }
    if (houseHit) {
      const { petId } = houseHit.object.userData as { petId: number | null };
      if (petId == null) this.emptyTapCbs.forEach((cb) => cb());
      else this.houseTapCbs.forEach((cb) => cb(petId));
    }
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
    this.camera.aspect = w / h;
    this.wipe.mat.uniforms.uAspect.value = w / h;
    if (this.mode === "room") this.cam = this.roomCam();
    else if (wasFar || this.zoomStop === 0) this.cam = this.clampCam({ ...this.cam, dist: this.farDist() });
    else this.cam = this.clampCam({ ...this.cam, dist: this.nearDist() });
  };

  private tick = (now: number) => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.tick);
    const dt = Math.min(0.1, (now - this.lastMs) / 1000);
    this.lastMs = now;
    this.elapsed += dt;

    // realtime lighting refresh every 20 s
    if (!this.override && now - this.lastLightingEval > 20000) {
      this.lastLightingEval = now;
      this.lighting = resolveLightingState(new Date(), "realtime");
      this.world.setLighting(this.lighting, false);
    }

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
    this.world.uniforms.uWind.value = rm ? 0 : 1;
    let scene: THREE.Scene;
    if (this.mode === "room" && this.room) {
      this.room.update(dt, this.cam.yaw, this.lighting);
      this.roomVfx?.update(dt);
      this.roomBursts?.update(dt);
      scene = this.room.scene;
    } else {
      this.world.update(dt, rm ? 0 : this.elapsed, rm);
      this.pets.update(dt, this.cam.yaw, this.lighting.period, rm);
      this.villageVfx.update(dt);
      this.villageBursts.update(dt);
      scene = this.world.scene;
    }
    this.renderer.clear();
    this.renderer.render(scene, this.camera);
    const r = this.wipe.mat.uniforms.uR.value as number;
    if (this.wipeAnim || r < Math.hypot(this.aspect, 1) / 2) {
      this.renderer.clearDepth();
      this.renderer.render(this.wipe.scene, this.wipe.cam);
    }
    this.trackFps(dt);
  };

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
