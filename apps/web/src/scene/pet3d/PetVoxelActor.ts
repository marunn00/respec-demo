/**
 * Volumetric pixel pet: the designer's sprites carved into a voxel model
 * (@respec/pixel-engine voxel module) and rendered as one greedy-meshed, atlas-painted mesh.
 *
 * - One voxel ≈ one render-target pixel: pass `voxelWorldSize` = 1 / density
 *   (village 16 px/unit → 1/16, rooms 32 px/unit → 1/32).
 * - Geometry is cached per genome/wearables; each actor owns its small colour atlases so
 *   blinking only touches its own eyes.
 * - Faces show the designer's silhouette ink only while they look straight at the camera
 *   (within ~16°, i.e. a level front/side/back view reproduces the sprite exactly); otherwise
 *   the ink ring is replaced by the colour inside it and the pixel pipeline's depth outline
 *   draws the real 3D silhouette, so rotated/tilted views never show 2D ink seams.
 * - Motion is whole-body and voxel-quantised (bob, squash, hop, lean, nod).
 */
import * as THREE from "three";
import {
  buildPetVoxels,
  greedyMeshAtlas,
  type AnimState,
  type PetGenome,
  type PetWearables,
} from "@respec/pixel-engine";
import { EggWings } from "./eggWings";

export type PetVoxelState = AnimState;
export type PetVoxelReaction = "happy" | "surprise" | "nod" | "shake" | "spin";

export interface PetVoxelActorOptions {
  /** world units per voxel (default 1/16 = village density) */
  voxelWorldSize?: number;
  /** superellipse exponent of the carved cross-sections (default 3) */
  roundness?: number;
  /**
   * front-to-back voxel depth relative to width (default 1 = cubic voxels). Below 1 the
   * chibi heads show less crown under a steep camera so the faces stay dominant.
   */
  depthScale?: number;
  /** extra self-light so designer colours read in shade (0..1, default 0.12) */
  glow?: number;
  /** light with smooth body normals (round toon shading) instead of flat face normals (default true) */
  smoothShading?: boolean;
  /** share of the sun's direct light (lower = flatter, less staircase contrast; default 0.55) */
  direct?: number;
  /** albedo multiplier so lit faces land near the designer colours (default 0.78) */
  exposure?: number;
  /** hook to patch the material (e.g. W3 patchWorldMaterial for toon bands / clouds) */
  patchMaterial?: (mat: THREE.MeshLambertMaterial) => void;
  castShadow?: boolean;
  /** pet id stored on mesh.userData.petId for picking */
  petId?: number;
}

/* ───────────────────────── geometry cache ───────────────────────── */

interface PetVoxelAsset {
  geometry: THREE.BufferGeometry;
  atlas: Uint8Array;
  atlasAlt: Uint8Array;
  /** shared object-space normal map (smooth body normals) */
  normalMap: THREE.DataTexture;
  atlasW: number;
  atlasH: number;
  eyeTexels: { texel: number; open: number; closed: number }[];
  /** max horizontal distance of the feet (bottom 3 rows) from the pivot, voxels */
  footRadius: number;
  /** model size in voxels */
  width: number;
  height: number;
  depth: number;
  triangles: number;
  buildMs: number;
}

const assetCache = new Map<string, PetVoxelAsset>();

export function petVoxelKey(genome: PetGenome, wearables: PetWearables, roundness: number): string {
  const t = genome.traits;
  return [
    genome.species,
    genome.formStage,
    genome.paletteId,
    genome.rarity,
    t.headGear,
    t.tailBack,
    t.auraWing,
    t.eyes,
    t.effect,
    wearables.head ?? "-",
    wearables.face ?? "-",
    wearables.back ?? "-",
    roundness,
  ].join("|");
}

export function getPetVoxelAsset(genome: PetGenome, wearables: PetWearables, roundness = 3): PetVoxelAsset {
  const key = petVoxelKey(genome, wearables, roundness);
  const hit = assetCache.get(key);
  if (hit) return hit;
  const t0 = typeof performance !== "undefined" ? performance.now() : Date.now();
  const model = buildPetVoxels(genome, wearables, { roundness });
  const mesh = greedyMeshAtlas(model, { skipUndersides: true });
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(mesh.positions, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(mesh.normals, 3));
  g.setAttribute("uv", new THREE.BufferAttribute(mesh.uvs, 2));
  g.setIndex(new THREE.BufferAttribute(mesh.indices, 1));
  g.computeBoundingSphere();
  g.computeBoundingBox();
  let footRadius = 0;
  for (let v = 0; v < mesh.positions.length; v += 3)
    if (mesh.positions[v + 1] <= 3) footRadius = Math.max(footRadius, Math.hypot(mesh.positions[v], mesh.positions[v + 2]));
  const t1 = typeof performance !== "undefined" ? performance.now() : Date.now();
  const asset: PetVoxelAsset = {
    geometry: g,
    atlas: mesh.atlas,
    atlasAlt: mesh.atlasAlt,
    normalMap: (() => {
      const t = new THREE.DataTexture(mesh.atlasNormal, mesh.atlasWidth, mesh.atlasHeight, THREE.RGBAFormat, THREE.UnsignedByteType);
      t.colorSpace = THREE.NoColorSpace;
      t.magFilter = THREE.NearestFilter;
      t.minFilter = THREE.NearestFilter;
      t.generateMipmaps = false;
      t.flipY = false;
      t.needsUpdate = true;
      return t;
    })(),
    atlasW: mesh.atlasWidth,
    atlasH: mesh.atlasHeight,
    eyeTexels: mesh.eyeTexels,
    footRadius,
    width: mesh.bounds.max[0] - mesh.bounds.min[0],
    height: mesh.bounds.max[1],
    depth: mesh.bounds.max[2] - mesh.bounds.min[2],
    triangles: mesh.triangles,
    buildMs: t1 - t0,
  };
  assetCache.set(key, asset);
  return asset;
}

export function clearPetVoxelCache(): void {
  for (const a of assetCache.values()) {
    a.geometry.dispose();
    a.normalMap.dispose();
  }
  assetCache.clear();
}

/* ───────────────────────── material ───────────────────────── */

function atlasTexture(data: Uint8Array, w: number, h: number): THREE.DataTexture {
  const tex = new THREE.DataTexture(new Uint8Array(data), w, h, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.flipY = false;
  tex.needsUpdate = true;
  return tex;
}

/** cos of the max yaw angle between a face and the camera for designer ink to show */
const INK_COS = Math.cos((16 * Math.PI) / 180);

function createPetVoxelMaterial(
  map: THREE.Texture,
  alt: THREE.Texture,
  normalMap: THREE.Texture | null,
  glow: number,
  exposure: number,
  direct: number
): THREE.MeshLambertMaterial {
  const uniforms = {
    uDirect: { value: direct },
    uAltMap: { value: alt },
    uGlow: { value: glow },
    uInkCos: { value: INK_COS },
  };
  // undersides are not meshed (never visible from a camera looking down): cast shadows
  // from both sides so the open bottom does not leak light
  const mat = new THREE.MeshLambertMaterial({ map, shadowSide: THREE.DoubleSide });
  if (normalMap) {
    mat.normalMap = normalMap;
    mat.normalMapType = THREE.ObjectSpaceNormalMap;
  }
  mat.color.setScalar(exposure);
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uAltMap = uniforms.uAltMap;
    shader.uniforms.uGlow = uniforms.uGlow;
    shader.uniforms.uInkCos = uniforms.uInkCos;
    shader.uniforms.uDirect = uniforms.uDirect;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nuniform float uInkCos;\nvarying float vPvFront;")
      .replace(
        "#include <beginnormal_vertex>",
        `#include <beginnormal_vertex>
         {
           vec3 pvN = normalize(mat3(modelMatrix) * objectNormal);
           vec3 pvC = vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]);
           // designer silhouette ink only on faces looking straight at the camera
           vPvFront = step(uInkCos, dot(pvN, normalize(pvC)));
         }`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform sampler2D uAltMap;\nuniform float uGlow;\nuniform float uDirect;\nvarying float vPvFront;")
      .replace("#include <lights_fragment_end>", "#include <lights_fragment_end>\nreflectedLight.directDiffuse *= uDirect;")
      .replace(
        "#include <map_fragment>",
        `#ifdef USE_MAP
           vec4 pvA = texture2D(map, vMapUv);
           vec4 pvB = texture2D(uAltMap, vMapUv);
           diffuseColor *= mix(pvB, pvA, vPvFront);
         #endif`
      )
      .replace(
        "#include <emissivemap_fragment>",
        "#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * uGlow;"
      );
  };
  mat.userData.pvUniforms = uniforms;
  return mat;
}

let shadowTex: THREE.DataTexture | null = null;
function pixelShadowTexture(): THREE.DataTexture {
  if (shadowTex) return shadowTex;
  const W = 32;
  const H = 16;
  const d = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const u = (x + 0.5 - W / 2) / (W / 2);
      const v = (y + 0.5 - H / 2) / (H / 2);
      const o = (y * W + x) * 4;
      d[o] = 30;
      d[o + 1] = 24;
      d[o + 2] = 40;
      d[o + 3] = u * u + v * v <= 1 ? 255 : 0;
    }
  shadowTex = new THREE.DataTexture(d, W, H);
  shadowTex.magFilter = THREE.NearestFilter;
  shadowTex.minFilter = THREE.NearestFilter;
  shadowTex.needsUpdate = true;
  return shadowTex;
}

/* ───────────────────────── motion helpers ───────────────────────── */

const TILT_AXIS = new THREE.Vector3();
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

interface Reaction {
  kind: PetVoxelReaction;
  t: number;
  dur: number;
}

const REACTION_SEC: Record<PetVoxelReaction, number> = {
  happy: 1.1,
  surprise: 0.6,
  nod: 0.8,
  shake: 0.75,
  spin: 0.6,
};

/* ───────────────────────── actor ───────────────────────── */

export class PetVoxelActor {
  /** world position (add this to the scene) */
  readonly group = new THREE.Group();
  /** camera-facing lean-back tilt (see `viewTilt`) */
  readonly view = new THREE.Group();
  /** facing yaw */
  readonly turn = new THREE.Group();
  /** whole-body motion (pivot at the feet) */
  readonly body = new THREE.Group();
  /** the pet mesh (raycast target; userData.petId) */
  readonly mesh: THREE.Mesh;
  readonly shadowMesh: THREE.Mesh;

  /** vertical stretch (e.g. 1/cos(pitch) to keep the front proportions under a steep camera) */
  stretchY = 1;
  /**
   * Lean back away from the camera (radians). The sprites are drawn for a level view; under
   * a steep camera (48°) a chibi's big crown hides the face. Tilting the model back about
   * the camera's right axis lowers the effective view pitch to (pitch − viewTilt); the body
   * is lifted just enough that the feet stay on the ground. 0 = off.
   */
  viewTilt = 0;
  /** camera yaw (radians) the tilt leans away from; set every frame by the scene */
  cameraYaw = 0;
  reducedMotion = false;
  /** blink by itself every few seconds */
  autoBlink = true;

  private asset: PetVoxelAsset;
  private map: THREE.DataTexture;
  private alt: THREE.DataTexture;
  private material: THREE.MeshLambertMaterial;
  private readonly vs: number;
  private readonly opts: PetVoxelActorOptions;

  private state: PetVoxelState = "idle";
  private stateT = 0;
  private yaw = 0;
  private yawFrom = 0;
  private yawTo = 0;
  private yawT = 1;
  private reaction: Reaction | null = null;
  private blinkLeft = 0;
  private blinkTimer = 1.5 + Math.random() * 3;
  private eyesClosed = false;
  /** 성장 1단계 알의 천사 날개 (따로 파닥이는 얇은 판) */
  private eggWings: EggWings | null = null;

  constructor(genome: PetGenome, wearables: PetWearables, opts: PetVoxelActorOptions = {}) {
    this.opts = opts;
    this.vs = opts.voxelWorldSize ?? 1 / 16;
    this.asset = getPetVoxelAsset(genome, wearables, opts.roundness ?? 3);
    this.map = atlasTexture(this.asset.atlas, this.asset.atlasW, this.asset.atlasH);
    this.alt = atlasTexture(this.asset.atlasAlt, this.asset.atlasW, this.asset.atlasH);
    this.material = this.makeMaterial();
    this.mesh = new THREE.Mesh(this.asset.geometry, this.material);
    this.mesh.scale.set(this.vs, this.vs, this.vs * (opts.depthScale ?? 1));
    this.mesh.castShadow = opts.castShadow ?? true;
    this.mesh.receiveShadow = false;
    if (opts.petId !== undefined) this.mesh.userData.petId = opts.petId;
    this.body.add(this.mesh);
    this.syncEggWings(genome);
    this.turn.add(this.body);
    this.view.add(this.turn);
    this.view.matrixAutoUpdate = false;
    this.group.add(this.view);

    const sm = new THREE.MeshBasicMaterial({ map: pixelShadowTexture(), transparent: true, opacity: 0.28, depthWrite: false, alphaTest: 0.5 });
    this.shadowMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), sm);
    this.shadowMesh.rotation.x = -Math.PI / 2;
    this.shadowMesh.position.y = 0.01;
    this.group.add(this.shadowMesh);
    this.sizeShadow();
  }

  private makeMaterial(): THREE.MeshLambertMaterial {
    const mat = createPetVoxelMaterial(
      this.map,
      this.alt,
      this.opts.smoothShading === false ? null : this.asset.normalMap,
      this.opts.glow ?? 0.12,
      this.opts.exposure ?? 0.78,
      this.opts.direct ?? 0.55
    );
    if (this.opts.patchMaterial) {
      this.opts.patchMaterial(mat);
      const outer = mat.customProgramCacheKey.bind(mat);
      mat.customProgramCacheKey = () => `petvox|${outer()}`;
    } else {
      mat.customProgramCacheKey = () => "petvox";
    }
    return mat;
  }

  /* ── info ── */

  get triangles(): number {
    return this.asset.triangles;
  }
  get buildMs(): number {
    return this.asset.buildMs;
  }
  /** world height of the model (without motion) */
  get heightWorld(): number {
    return this.asset.height * this.vs * this.stretchY;
  }

  getWorldPosition(target = new THREE.Vector3()): THREE.Vector3 {
    return target.copy(this.group.position);
  }

  getTopWorldPosition(target = new THREE.Vector3()): THREE.Vector3 {
    return target.set(this.group.position.x, this.group.position.y + this.body.position.y + this.heightWorld, this.group.position.z);
  }

  /**
   * Per-frame camera hookup: leans the pet back by `lean` × the camera pitch (default ½,
   * i.e. the pet is seen as if from pitch/2 — face readable, crown still shows volume).
   */
  setCamera(cameraYaw: number, cameraPitch: number, lean = 0.5): void {
    this.cameraYaw = cameraYaw;
    this.viewTilt = Math.max(0, cameraPitch) * lean;
  }

  /**
   * Self-light so designer colours stay readable in dim light (0..1). Scenes raise it at
   * night (≈0.45) like the sprite billboards' emissive; default from options (0.12).
   */
  setGlow(glow: number): void {
    this.glow = glow;
    (this.material.userData.pvUniforms as { uGlow: { value: number } }).uGlow.value = glow;
  }
  private glow: number | null = null;

  /* ── control ── */

  setPosition(x: number, y: number, z: number): void {
    this.group.position.set(x, y, z);
  }

  /** Smoothly turn to `yaw` (radians, 0 = facing +z) over ~200 ms. */
  setFacingYaw(yaw: number, immediate = false): void {
    const target = this.yaw + wrapAngle(yaw - this.yaw);
    if (immediate || this.reducedMotion) {
      this.yaw = this.yawTo = this.yawFrom = target;
      this.yawT = 1;
      this.turn.rotation.y = this.yaw;
      return;
    }
    if (Math.abs(target - this.yawTo) < 1e-4) return;
    this.yawFrom = this.yaw;
    this.yawTo = target;
    this.yawT = 0;
  }

  get facingYaw(): number {
    return this.yawTo;
  }

  setState(state: PetVoxelState): void {
    if (state === this.state) return;
    this.state = state;
    this.stateT = 0;
  }

  get currentState(): PetVoxelState {
    return this.state;
  }

  blink(): void {
    this.blinkLeft = 0.13;
  }

  playReaction(kind: PetVoxelReaction): void {
    this.reaction = { kind, t: 0, dur: REACTION_SEC[kind] };
  }

  /** 1단계(알)면 날개를 붙이고, 진화하면 뗀다. */
  private syncEggWings(genome: PetGenome): void {
    const want = genome.formStage === 1;
    if (this.eggWings && (!want || this.eggWings.group.userData.species !== genome.species)) {
      this.body.remove(this.eggWings.group);
      this.eggWings.dispose();
      this.eggWings = null;
    }
    if (want && !this.eggWings) {
      this.eggWings = new EggWings(genome.species, this.vs, this.opts.depthScale ?? 1);
      this.eggWings.group.userData.species = genome.species;
      this.body.add(this.eggWings.group);
    }
  }

  /** Swap genome/wearables (evolution, outfit change). */
  setAppearance(genome: PetGenome, wearables: PetWearables): void {
    this.syncEggWings(genome);
    const next = getPetVoxelAsset(genome, wearables, this.opts.roundness ?? 3);
    if (next === this.asset) return;
    this.asset = next;
    this.map.dispose();
    this.alt.dispose();
    this.map = atlasTexture(next.atlas, next.atlasW, next.atlasH);
    this.alt = atlasTexture(next.atlasAlt, next.atlasW, next.atlasH);
    // the alt-atlas uniform is captured in onBeforeCompile: rebuild the material
    const old = this.material;
    this.material = this.makeMaterial();
    this.mesh.material = this.material;
    if (this.glow !== null) this.setGlow(this.glow);
    this.mesh.geometry = next.geometry;
    old.dispose();
    this.eyesClosed = false;
    this.sizeShadow();
  }

  /* ── per frame ── */

  update(dt: number): void {
    const d = Math.min(dt, 0.1);
    this.stateT += d;

    // facing ease
    if (this.yawT < 1) {
      this.yawT = Math.min(1, this.yawT + d / 0.2);
      this.yaw = this.yawFrom + (this.yawTo - this.yawFrom) * easeInOut(this.yawT);
    }
    let yawOffset = 0;

    // eyes
    if (this.autoBlink && this.state !== "rest" && !this.reducedMotion) {
      this.blinkTimer -= d;
      if (this.blinkTimer <= 0) {
        this.blinkLeft = 0.13;
        this.blinkTimer = 2.6 + Math.random() * 3;
      }
    }
    this.blinkLeft = Math.max(0, this.blinkLeft - d);
    this.eggWings?.update(d, this.state, this.reducedMotion);
    this.setEyes(this.state === "rest" || this.blinkLeft > 0);

    // body motion in voxels (quantised) + rotations
    const H = this.asset.height;
    const t = this.stateT;
    let lift = 0; // voxels
    let squash = 0; // voxels (+ = shorter)
    let lean = 0; // radians, + = forward
    let roll = 0;
    if (!this.reducedMotion) {
      switch (this.state) {
        case "idle": {
          // breathing: 1 voxel squash for half of a 1.2 s cycle
          squash = (t % 1.2) < 0.6 ? 0 : 1;
          break;
        }
        case "walk": {
          // two steps per 0.56 s cycle: bob 1 voxel on each step, lean forward, sway
          const ph = (t % 0.56) / 0.56;
          lift = Math.round(Math.abs(Math.sin(ph * Math.PI * 2)) * 1.4);
          lean = 0.09;
          roll = Math.sin(ph * Math.PI * 2) * 0.05;
          break;
        }
        case "talk": {
          const ph = (t % 0.5) / 0.5;
          lean = Math.max(0, Math.sin(ph * Math.PI * 2)) * 0.08;
          squash = ph > 0.5 ? 1 : 0;
          break;
        }
        case "happy": {
          const hop = this.hopAt(t % 0.55);
          lift = hop.lift;
          squash = hop.squash;
          break;
        }
        case "rest": {
          // lowered (2 voxels) + slow 2.4 s breath
          squash = 2 + ((t % 2.4) < 1.2 ? 0 : 1);
          lean = 0.05;
          break;
        }
      }
      const r = this.reaction;
      if (r) {
        r.t += d;
        const k = r.t / r.dur;
        if (k >= 1) this.reaction = null;
        else if (r.kind === "happy") {
          const hop = this.hopAt(r.t % 0.55);
          lift = hop.lift;
          squash = hop.squash;
        } else if (r.kind === "surprise") {
          const up = Math.sin(Math.min(1, k * 1.6) * Math.PI);
          lift = Math.round(up * 4);
          squash = k < 0.12 ? 2 : k < 0.6 ? -2 : 0;
          lean = -0.08 * up;
        } else if (r.kind === "nod") {
          lean = Math.max(0, Math.sin(k * Math.PI * 4)) * 0.16;
        } else if (r.kind === "shake") {
          yawOffset = Math.sin(k * Math.PI * 6) * 0.35 * (1 - k);
        } else if (r.kind === "spin") {
          yawOffset = easeInOut(k) * Math.PI * 2;
          lift = Math.round(Math.sin(k * Math.PI) * 3);
        }
      }
    }
    const vs = this.vs;
    const sy = (H - squash) / H;
    const sxz = 1 + (squash > 0 ? squash * 0.35 : squash * 0.25) / Math.max(8, this.asset.width);
    this.body.position.y = lift * vs * this.stretchY;
    this.body.rotation.set(lean, 0, roll);
    this.body.scale.set(sxz, sy * this.stretchY, sxz);
    this.turn.rotation.y = this.yaw + yawOffset;
    // lean back: rotate about the camera's horizontal right axis so the top moves away from
    // the camera; lift by the feet's radius × sin(tilt) so no foot sinks into the ground
    const a = this.viewTilt;
    const cy = Number.isFinite(this.cameraYaw) ? this.cameraYaw : 0;
    TILT_AXIS.set(-Math.cos(cy), 0, Math.sin(cy));
    this.view.matrix.makeRotationAxis(TILT_AXIS, a);
    this.view.matrix.setPosition(0, this.asset.footRadius * this.vs * Math.sin(Math.abs(a)), 0);
    this.view.matrixWorldNeedsUpdate = true;

    // shadow shrinks while airborne
    const s = Math.max(0.6, 1 - lift * 0.06);
    this.shadowMesh.scale.set(this.shadowW * s, this.shadowD * s, 1);
  }

  private hopAt(t: number): { lift: number; squash: number } {
    // 0–0.1 crouch, 0.1–0.45 airborne (parabola up to 6 voxels, stretched), 0.45–0.55 land squash
    if (t < 0.1) return { lift: 0, squash: 2 };
    if (t < 0.45) {
      const k = (t - 0.1) / 0.35;
      return { lift: Math.round(4 * k * (1 - k) * 6), squash: k < 0.5 ? -2 : -1 };
    }
    return { lift: 0, squash: 1 };
  }

  private shadowW = 1;
  private shadowD = 1;
  private sizeShadow(): void {
    this.shadowW = this.asset.width * this.vs * 0.8;
    this.shadowD = Math.max(this.asset.depth, this.asset.width * 0.5) * this.vs * 0.7;
    this.shadowMesh.scale.set(this.shadowW, this.shadowD, 1);
  }

  private setEyes(closed: boolean): void {
    if (closed === this.eyesClosed) return;
    this.eyesClosed = closed;
    const a = this.map.image.data as Uint8Array;
    const b = this.alt.image.data as Uint8Array;
    for (const e of this.asset.eyeTexels) {
      const c = closed ? e.closed : e.open;
      const o = e.texel * 4;
      a[o] = b[o] = c & 255;
      a[o + 1] = b[o + 1] = (c >>> 8) & 255;
      a[o + 2] = b[o + 2] = (c >>> 16) & 255;
    }
    this.map.needsUpdate = true;
    this.alt.needsUpdate = true;
  }

  dispose(): void {
    // geometry is shared through the cache
    this.eggWings?.dispose();
    this.material.dispose();
    this.map.dispose();
    this.alt.dispose();
    this.shadowMesh.geometry.dispose();
    (this.shadowMesh.material as THREE.Material).dispose();
  }
}
