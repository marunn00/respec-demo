/**
 * Minimal pixel-pipeline stage for previewing voxel pets (dev page only).
 * Reuses the village PixelPipeline (low-res RT, texel snapping, depth outline) and the
 * world material patch (toon bands) without modifying them.
 */
import * as THREE from "three";
import type { PetGenome, PetWearables } from "@respec/pixel-engine";
import { PixelPipeline, quantizeZoom } from "../village/pixelPipeline";
import { createWorldUniforms, patchWorldMaterial } from "../village/worldShader";
import { PetVoxelActor, type PetVoxelReaction, type PetVoxelState } from "./PetVoxelActor";

export interface PreviewPet {
  genome: PetGenome;
  wearables: PetWearables;
  /** facing yaw (radians, 0 = toward the camera at camera yaw 0) */
  yaw: number;
  col: number;
  row: number;
}

export interface PetPreviewOptions {
  density?: number;
  roundness?: number;
  depthScale?: number;
  /** pixel-pipeline crease highlight override (village default 0.16) */
  highlight?: number;
  onStats?: (s: { triangles: number; calls: number; fps: number; buildMs: number; petTriangles: number }) => void;
}

const LOOKS = {
  day: { hemiSky: "#e4f0ff", hemiGround: "#7d8a5a", hemi: 1.7, sun: "#fff5e2", sunI: 2.6, bg: "#bfe0f2", ground: "#8fc27a" },
  night: { hemiSky: "#7088d0", hemiGround: "#262a48", hemi: 1.3, sun: "#a9c0ff", sunI: 1.15, bg: "#1d2244", ground: "#3c5a58" },
} as const;

export class PetPreview {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private pipe = new PixelPipeline();
  private hemi = new THREE.HemisphereLight();
  private sun = new THREE.DirectionalLight();
  private ground: THREE.Mesh;
  private uniforms = createWorldUniforms();
  private actors: { actor: PetVoxelActor; pet: PreviewPet }[] = [];
  private raf = 0;
  private last = 0;
  private fpsAcc = { t: 0, n: 0, fps: 0 };
  private density: number;
  private spacingX = 4.6;
  private spacingZ = 5.2;

  pitch = (48 * Math.PI) / 180;
  /** extra yaw added to every pet (turntable) */
  turn = 0;
  autoTurn = 0;
  stretch = false;
  /** lean-back tilt (radians), see PetVoxelActor.viewTilt */
  tilt = 0;
  toon = true;

  constructor(private canvas: HTMLCanvasElement, private opts: PetPreviewOptions = {}) {
    this.density = opts.density ?? 16;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.scene.add(this.hemi, this.sun, this.sun.target);
    this.sun.position.set(-6, 14, 9);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.left = -24;
    sc.right = 24;
    sc.top = 24;
    sc.bottom = -24;
    sc.near = 1;
    sc.far = 80;
    this.sun.shadow.bias = -0.0008;
    this.sun.shadow.normalBias = 0.03;

    // checker ground, 1 tile = 1 world unit, 16 texels per tile
    const T = 32;
    const d = new Uint8Array(T * T * 4);
    for (let y = 0; y < T; y++)
      for (let x = 0; x < T; x++) {
        const o = (y * T + x) * 4;
        const c = ((x >> 4) + (y >> 4)) & 1 ? 255 : 236;
        d[o] = d[o + 1] = d[o + 2] = c;
        d[o + 3] = 255;
      }
    const tex = new THREE.DataTexture(d, T, T);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(30, 30);
    tex.needsUpdate = true;
    const gm = patchWorldMaterial(new THREE.MeshLambertMaterial({ map: tex }), this.uniforms, { cloud: true });
    this.ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), gm);
    this.ground.rotation.x = -Math.PI / 2;
    this.ground.receiveShadow = true;
    this.scene.add(this.ground);
    this.uniforms.uCloud.value = 0;
    this.setTime("day");
    if (opts.highlight !== undefined) this.pipe.setPost({ highlight: opts.highlight });
  }

  private night = false;

  setTime(t: "day" | "night"): void {
    this.night = t === "night";
    for (const a of this.actors) a.actor.setGlow(this.night ? 0.45 : 0.12);
    const L = LOOKS[t];
    this.hemi.color.set(L.hemiSky);
    this.hemi.groundColor.set(L.hemiGround);
    this.hemi.intensity = L.hemi;
    this.sun.color.set(L.sun);
    this.sun.intensity = L.sunI;
    this.scene.background = new THREE.Color(L.bg);
    (this.ground.material as THREE.MeshLambertMaterial).color.set(L.ground);
    this.uniforms.uSunLum.value = L.sunI * (0.299 * this.sun.color.r + 0.587 * this.sun.color.g + 0.114 * this.sun.color.b);
  }

  setToon(on: boolean): void {
    this.toon = on;
    this.uniforms.uBands.value = on ? 1 : 0;
  }

  setPets(pets: PreviewPet[]): void {
    for (const a of this.actors) {
      this.scene.remove(a.actor.group);
      a.actor.dispose();
    }
    this.actors = pets.map((pet) => {
      const actor = new PetVoxelActor(pet.genome, pet.wearables, {
        voxelWorldSize: 1 / this.density,
        roundness: this.opts.roundness,
        depthScale: this.opts.depthScale,
        patchMaterial: (m) => patchWorldMaterial(m, this.uniforms, { cloud: true }),
      });
      actor.setFacingYaw(pet.yaw, true);
      actor.setGlow(this.night ? 0.45 : 0.12);
      this.scene.add(actor.group);
      return { actor, pet };
    });
    this.layout();
  }

  setState(s: PetVoxelState): void {
    for (const a of this.actors) a.actor.setState(s);
  }

  react(kind: PetVoxelReaction): void {
    for (const a of this.actors) a.actor.playReaction(kind);
  }

  blink(): void {
    for (const a of this.actors) a.actor.blink();
  }

  private bounds = { cols: 1, rows: 1 };

  private layout(): void {
    let cols = 1;
    let rows = 1;
    for (const { pet } of this.actors) {
      cols = Math.max(cols, pet.col + 1);
      rows = Math.max(rows, pet.row + 1);
    }
    this.bounds = { cols, rows };
    // rows far enough apart in depth that pets never overlap on screen
    this.spacingZ = Math.min(14, Math.max(3.5, (4.2 * Math.cos(this.pitch) + 1) / Math.max(0.25, Math.sin(this.pitch))));
    for (const { actor, pet } of this.actors) {
      actor.setPosition((pet.col - (cols - 1) / 2) * this.spacingX, 0, (pet.row - (rows - 1) / 2) * this.spacingZ);
    }
  }

  start(): void {
    const loop = (now: number) => {
      this.raf = requestAnimationFrame(loop);
      const dt = this.last ? Math.min(0.1, (now - this.last) / 1000) : 0.016;
      this.last = now;
      this.frame(dt);
    };
    this.raf = requestAnimationFrame(loop);
  }

  private frame(dt: number): void {
    this.uniforms.uTime.value += dt;
    this.turn += this.autoTurn * dt;
    this.layout();
    const stretchY = this.stretch ? 1 / Math.cos(this.pitch) : 1;
    for (const { actor, pet } of this.actors) {
      actor.stretchY = stretchY;
      actor.viewTilt = this.tilt;
      actor.cameraYaw = 0;
      if (this.autoTurn) actor.setFacingYaw(pet.yaw + this.turn, true);
      actor.update(dt);
    }
    this.render();
    const f = this.fpsAcc;
    f.t += dt;
    f.n++;
    if (f.t >= 0.5) {
      f.fps = f.n / f.t;
      f.t = 0;
      f.n = 0;
      const a0 = this.actors[0]?.actor;
      this.opts.onStats?.({
        triangles: this.renderer.info.render.triangles,
        calls: this.renderer.info.render.calls,
        fps: f.fps,
        buildMs: a0?.buildMs ?? 0,
        petTriangles: a0?.triangles ?? 0,
      });
    }
  }

  /** Rotate every pet to its base yaw + `turn` (manual turntable). */
  applyTurn(turn: number): void {
    this.turn = turn;
    for (const { actor, pet } of this.actors) actor.setFacingYaw(pet.yaw + turn);
  }

  private render(): void {
    const cssW = this.canvas.clientWidth || 1;
    const cssH = this.canvas.clientHeight || 1;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const devW = Math.round(cssW * dpr);
    const devH = Math.round(cssH * dpr);
    if (this.canvas.width !== devW || this.canvas.height !== devH) this.renderer.setSize(devW, devH, false);
    // fit all pets: width = cols × spacing, height = rows depth (foreshortened) + pet height
    const { cols, rows } = this.bounds;
    const petH = 4.2;
    const wWorld = cols * this.spacingX;
    const hWorld = (rows - 1) * this.spacingZ * Math.sin(this.pitch) + petH * Math.cos(this.pitch) + 1.2 + (this.stretch ? 1 : 0);
    const want = Math.max(hWorld / 2, wWorld / 2 / (devW / devH)) * 1.08;
    const q = quantizeZoom(want, devH, this.density, "out");
    this.pipe.configure(devW, devH, q.k);
    const target = new THREE.Vector3(0, petH * 0.42, 0);
    this.pipe.placeCamera(target, 0, this.pitch, 40, q.halfH);
    this.sun.target.position.set(0, 0, 0);
    this.pipe.render(this.renderer, this.scene);
  }

  dispose(): void {
    cancelAnimationFrame(this.raf);
    for (const a of this.actors) a.actor.dispose();
    this.pipe.dispose();
    this.renderer.dispose();
  }
}
