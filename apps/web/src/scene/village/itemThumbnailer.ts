/**
 * Offscreen 64×64 pixel-art thumbnail generator for shop / inventory / collection catalog items.
 * Renders crisp isometric 3D furniture & room-theme swatches (with 3-band toon shading + 1px ink
 * outline) and isolated 2D pixel wearable sprites, cached in-memory by `itemId@size`.
 */
import * as THREE from "three";
import { composeWearableIcon } from "@respec/pixel-engine";
import { getCatalogItem, isHouseSkinId } from "../../lib/catalog";
import {
  applyFurnitureLighting,
  buildFurnitureMesh,
} from "../furniture3d";
import { resolveThemeSpec, TextureRegistry } from "../textures";
import {
  renderProceduralThumbnailDataUrl,
} from "./collectionThumbnails";
import {
  paintChecker,
  paintGreenhouseFloor,
  paintGreenhouseWall,
  paintKitchenWall,
} from "./roomArt";
import { pixelTexture } from "./pixelArt";
import { createWorldUniforms, patchRoomMaterial } from "./worldShader";

const DEFAULT_INK: [number, number, number] = [28, 22, 38];
const MAX_CACHE_ENTRIES = 128;

const thumbnailCache = new Map<string, string>();
let sharedRenderer: THREE.WebGLRenderer | null = null;
let sharedTextures: TextureRegistry | null = null;
let sharedRt: THREE.WebGLRenderTarget | null = null;
let sharedRtSize = 0;
let sharedScratch: {
  scene: THREE.Scene;
  cam: THREE.OrthographicCamera;
  sun: THREE.DirectionalLight;
  hemi: THREE.HemisphereLight;
  uniforms: ReturnType<typeof createWorldUniforms>;
} | null = null;

/**
 * Adds a 1-px dark ink silhouette outline on transparent pixels orthogonally adjacent
 * to opaque (`alpha >= 128`) pixels. Mutates `rgba` in place.
 */
export function applyPixelOutline(
  rgba: Uint8ClampedArray,
  w: number,
  h: number,
  inkRgb: [number, number, number] = DEFAULT_INK
): void {
  const opaque = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    if (rgba[i * 4 + 3] >= 128) opaque[i] = 1;
  }
  const [ir, ig, ib] = inkRgb;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      if (opaque[idx]) continue;
      const hit =
        (x > 0 && opaque[idx - 1]) ||
        (x + 1 < w && opaque[idx + 1]) ||
        (y > 0 && opaque[idx - w]) ||
        (y + 1 < h && opaque[idx + w]);
      if (hit) {
        const i4 = idx * 4;
        rgba[i4] = ir;
        rgba[i4 + 1] = ig;
        rgba[i4 + 2] = ib;
        rgba[i4 + 3] = 255;
      }
    }
  }
}

function setCached(key: string, url: string): string {
  if (thumbnailCache.size >= MAX_CACHE_ENTRIES) {
    const oldest = thumbnailCache.keys().next().value as string | undefined;
    if (oldest) thumbnailCache.delete(oldest);
  }
  thumbnailCache.set(key, url);
  return url;
}

export function clearThumbnailCache(): void {
  thumbnailCache.clear();
}

export function disposeThumbnailer(): void {
  thumbnailCache.clear();
  sharedRt?.dispose();
  sharedRt = null;
  sharedRtSize = 0;
  if (sharedRenderer) {
    sharedRenderer.dispose();
    sharedRenderer = null;
  }
  if (sharedTextures) {
    sharedTextures.dispose();
    sharedTextures = null;
  }
  sharedScratch = null;
}

function getScratch() {
  if (sharedScratch) return sharedScratch;
  const scene = new THREE.Scene();
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 40);
  const hemi = new THREE.HemisphereLight("#fff7ec", "#615473", 1.55);
  const sun = new THREE.DirectionalLight("#fff5e2", 1.85);
  sun.position.set(4.5, 8.0, 5.5);
  scene.add(hemi, sun);
  const uniforms = createWorldUniforms();
  uniforms.uCloud.value = 0;
  uniforms.uBands.value = 1;
  uniforms.uSunLum.value = 1.85;
  sharedScratch = { scene, cam, sun, hemi, uniforms };
  return sharedScratch;
}

function getOffscreenRenderer(external?: THREE.WebGLRenderer): THREE.WebGLRenderer | null {
  if (external) return external;
  if (sharedRenderer) return sharedRenderer;
  if (typeof document === "undefined") return null;
  try {
    const canvas = document.createElement("canvas");
    canvas.width = 64;
    canvas.height = 64;
    const r = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      alpha: true,
      preserveDrawingBuffer: true,
    });
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.NoToneMapping;
    sharedRenderer = r;
    return r;
  } catch {
    return null;
  }
}

function getRt(size: number): THREE.WebGLRenderTarget {
  if (sharedRt && sharedRtSize === size) return sharedRt;
  sharedRt?.dispose();
  const rt = new THREE.WebGLRenderTarget(size, size, {
    minFilter: THREE.NearestFilter,
    magFilter: THREE.NearestFilter,
    format: THREE.RGBAFormat,
    type: THREE.UnsignedByteType,
    depthBuffer: true,
  });
  rt.texture.colorSpace = THREE.SRGBColorSpace;
  sharedRt = rt;
  sharedRtSize = size;
  return rt;
}

function getTextures(external?: TextureRegistry): TextureRegistry {
  if (external) return external;
  if (!sharedTextures) sharedTextures = new TextureRegistry();
  return sharedTextures;
}

function disposeTempGroup(root: THREE.Object3D): void {
  root.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.geometry.dispose();
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) m.dispose();
    }
  });
}

const _thumbBox = new THREE.Box3();
const _thumbCenter = new THREE.Vector3();
const _thumbSize = new THREE.Vector3();
const _thumbCorner = new THREE.Vector3();

function renderObjectToDataUrl(
  obj: THREE.Object3D,
  size: number,
  renderer: THREE.WebGLRenderer
): string | null {
  if (typeof document === "undefined") return null;
  const scratch = getScratch();
  const rt = getRt(size);
  scratch.scene.add(obj);
  obj.updateWorldMatrix(true, true);

  _thumbBox.setFromObject(obj);
  _thumbBox.getCenter(_thumbCenter);
  _thumbBox.getSize(_thumbSize);

  const horiz = Math.max(_thumbSize.x, _thumbSize.z, 0.25);
  const isFlatFloor = _thumbSize.y < horiz * 0.35;
  const yaw = Math.PI / 4;
  const pitch = isFlatFloor ? 0.8 : 0.56;
  const dist = 10;

  const cam = scratch.cam;
  cam.position.set(
    _thumbCenter.x + Math.sin(yaw) * Math.cos(pitch) * dist,
    _thumbCenter.y + Math.sin(pitch) * dist,
    _thumbCenter.z + Math.cos(yaw) * Math.cos(pitch) * dist
  );
  cam.lookAt(_thumbCenter);
  cam.updateMatrixWorld(true);

  let maxRight = 0.22;
  let maxUp = 0.22;
  const camInv = cam.matrixWorldInverse;
  const min = _thumbBox.min;
  const max = _thumbBox.max;
  for (let ix = 0; ix < 2; ix++) {
    for (let iy = 0; iy < 2; iy++) {
      for (let iz = 0; iz < 2; iz++) {
        _thumbCorner
          .set(ix ? max.x : min.x, iy ? max.y : min.y, iz ? max.z : min.z)
          .applyMatrix4(camInv);
        const ax = Math.abs(_thumbCorner.x);
        const ay = Math.abs(_thumbCorner.y);
        if (ax > maxRight) maxRight = ax;
        if (ay > maxUp) maxUp = ay;
      }
    }
  }
  const halfH = Math.max(maxRight, maxUp, 0.24) * 1.15;

  cam.left = -halfH;
  cam.right = halfH;
  cam.top = halfH;
  cam.bottom = -halfH;
  cam.near = 0.1;
  cam.far = 30;
  cam.updateProjectionMatrix();

  const prevRt = renderer.getRenderTarget();
  const prevAutoClear = renderer.autoClear;
  const prevViewport = new THREE.Vector4();
  renderer.getViewport(prevViewport);
  const prevClearColor = new THREE.Color();
  renderer.getClearColor(prevClearColor);
  const prevClearAlpha = renderer.getClearAlpha();

  renderer.autoClear = true;
  renderer.setRenderTarget(rt);
  renderer.setViewport(0, 0, size, size);
  renderer.setClearColor(0x000000, 0);
  renderer.clear(true, true, false);
  renderer.render(scratch.scene, cam);

  const pixels = new Uint8Array(size * size * 4);
  renderer.readRenderTargetPixels(rt, 0, 0, size, size, pixels);

  renderer.setRenderTarget(prevRt);
  renderer.setViewport(prevViewport);
  renderer.setClearColor(prevClearColor, prevClearAlpha);
  renderer.autoClear = prevAutoClear;
  scratch.scene.remove(obj);

  const cv = document.createElement("canvas");
  cv.width = size;
  cv.height = size;
  const ctx = cv.getContext("2d");
  if (!ctx) return null;

  const img = ctx.createImageData(size, size);
  const rowBytes = size * 4;
  for (let y = 0; y < size; y++) {
    const srcOff = (size - 1 - y) * rowBytes;
    const dstOff = y * rowBytes;
    img.data.set(pixels.subarray(srcOff, srcOff + rowBytes), dstOff);
  }
  applyPixelOutline(img.data, size, size);
  ctx.putImageData(img, 0, 0);
  return cv.toDataURL("image/png");
}

function buildMiniThemeSwatch(itemId: string, textures: TextureRegistry): {
  group: THREE.Group;
  extraTextures: THREE.Texture[];
} {
  const uniforms = getScratch().uniforms;
  const group = new THREE.Group();
  const extraTextures: THREE.Texture[] = [];

  let floorTex: THREE.Texture;
  let wallTex: THREE.Texture;
  let trimHex = "#8d7b68";

  if (itemId === "theme_kitchen") {
    floorTex = pixelTexture(paintChecker("#efe2c8", "#dca487"), true);
    wallTex = pixelTexture(paintKitchenWall(), true);
    trimHex = "#7fb39a";
    extraTextures.push(floorTex, wallTex);
  } else if (itemId === "theme_greenhouse") {
    floorTex = pixelTexture(paintGreenhouseFloor(), true);
    wallTex = pixelTexture(paintGreenhouseWall(), true);
    trimHex = "#5c8c7c";
    extraTextures.push(floorTex, wallTex);
  } else {
    const spec = resolveThemeSpec(itemId);
    floorTex = textures.getFloorTexture(itemId);
    wallTex = textures.getWallTexture(itemId);
    trimHex = spec.trimColor;
  }

  const floorMat = patchRoomMaterial(new THREE.MeshLambertMaterial({ map: floorTex }), uniforms);
  const wallMat = patchRoomMaterial(new THREE.MeshLambertMaterial({ map: wallTex }), uniforms);
  const trimMat = patchRoomMaterial(new THREE.MeshLambertMaterial({ color: trimHex }), uniforms);

  const floor = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.14, 1.1), floorMat);
  floor.position.set(0, -0.07, 0);
  const backWall = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.85, 0.1), wallMat);
  backWall.position.set(0, 0.425, -0.5);
  const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.85, 1.1), wallMat);
  leftWall.position.set(-0.5, 0.425, 0);
  const trimBack = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.08, 0.14), trimMat);
  trimBack.position.set(0, 0.87, -0.5);
  const trimLeft = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.08, 1.12), trimMat);
  trimLeft.position.set(-0.5, 0.87, 0);

  group.add(floor, backWall, leftWall, trimBack, trimLeft);

  const addMini = (
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    color: string,
    emissiveHex?: string
  ) => {
    const matOpts: THREE.MeshLambertMaterialParameters = emissiveHex
      ? { color, emissive: new THREE.Color(emissiveHex), emissiveIntensity: 0.55 }
      : { color };
    const m = patchRoomMaterial(new THREE.MeshLambertMaterial(matOpts), uniforms);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    mesh.position.set(x, y, z);
    group.add(mesh);
    return mesh;
  };

  if (itemId === "theme_study") {
    addMini(0.36, 0.36, 0.05, 0.12, 0.52, -0.44, "#92c5e6", "#6da8d6");
    addMini(0.5, 0.05, 0.3, -0.04, 0.24, -0.14, "#9e6b43");
    addMini(0.06, 0.22, 0.06, -0.22, 0.11, -0.06, "#66432b");
    addMini(0.06, 0.22, 0.06, 0.14, 0.11, -0.06, "#66432b");
    addMini(0.18, 0.08, 0.14, -0.06, 0.3, -0.12, "#c95f4e");
    addMini(0.12, 0.12, 0.12, 0.16, 0.36, -0.14, "#f5ca5e", "#f3c15a");
  } else if (itemId === "theme_gym") {
    addMini(0.46, 0.42, 0.04, 0.08, 0.5, -0.44, "#bfe2f5", "#9ad0eb");
    addMini(0.32, 0.03, 0.56, 0.08, 0.015, 0.08, "#4ca393");
    addMini(0.42, 0.36, 0.18, -0.18, 0.18, -0.22, "#4f5866");
    addMini(0.26, 0.08, 0.08, -0.18, 0.28, -0.18, "#c2ccd6");
  } else if (itemId === "theme_observatory") {
    addMini(0.38, 0.38, 0.06, 0.14, 0.54, -0.44, "#243a7a");
    addMini(0.24, 0.24, 0.07, 0.14, 0.54, -0.43, "#fce288", "#f3d56f");
    addMini(0.22, 0.28, 0.22, -0.08, 0.14, 0.04, "#54487a");
    addMini(0.2, 0.2, 0.2, -0.08, 0.38, 0.04, "#7b9be6", "#7b9be6");
  } else if (itemId === "theme_rooftop") {
    addMini(0.56, 0.32, 0.05, 0.12, 0.54, -0.44, "#e8946f", "#d47555");
    addMini(0.34, 0.05, 0.3, 0.02, 0.18, 0.06, "#c78f4a");
    addMini(0.34, 0.28, 0.05, 0.02, 0.31, -0.06, "#c78f4a");
    addMini(0.06, 0.5, 0.06, -0.28, 0.25, -0.26, "#55606e");
    addMini(0.14, 0.14, 0.14, -0.28, 0.54, -0.26, "#f7d469", "#f3c15a");
  } else if (itemId === "theme_teahouse") {
    addMini(0.48, 0.42, 0.04, 0.1, 0.5, -0.44, "#f5ebd2", "#ebd8ad");
    addMini(0.48, 0.14, 0.34, 0.04, 0.07, 0.06, "#7d4f32");
    addMini(0.14, 0.12, 0.14, 0.04, 0.2, 0.06, "#b86342");
    addMini(0.16, 0.26, 0.16, -0.26, 0.13, -0.24, "#f0c975", "#f0c975");
  } else if (itemId === "theme_cozy_loft") {
    addMini(0.4, 0.42, 0.16, -0.02, 0.21, -0.38, "#9c6244");
    addMini(0.22, 0.2, 0.08, -0.02, 0.11, -0.32, "#f08a42", "#e86828");
    addMini(0.52, 0.03, 0.44, 0.06, 0.015, 0.12, "#c96f53");
    addMini(0.16, 0.18, 0.16, 0.3, 0.09, -0.2, "#4e8f58");
  } else if (itemId === "theme_kitchen") {
    addMini(0.42, 0.3, 0.05, 0.12, 0.56, -0.44, "#b8e2f4");
    addMini(0.68, 0.28, 0.28, -0.02, 0.14, -0.3, "#ebe3d5");
    addMini(0.18, 0.12, 0.18, -0.14, 0.34, -0.3, "#d67b4f");
    addMini(0.14, 0.16, 0.14, 0.16, 0.35, -0.3, "#68b5d6");
  } else if (itemId === "theme_greenhouse") {
    addMini(0.46, 0.46, 0.04, 0.1, 0.5, -0.44, "#c9ebf7", "#a5dcf2");
    addMini(0.44, 0.46, 0.04, -0.43, 0.5, 0.1, "#c9ebf7", "#a5dcf2");
    addMini(0.2, 0.18, 0.2, -0.18, 0.09, -0.1, "#b86342");
    addMini(0.28, 0.24, 0.28, -0.18, 0.28, -0.1, "#58a866");
    addMini(0.18, 0.14, 0.18, 0.18, 0.07, 0.14, "#b86342");
    addMini(0.24, 0.2, 0.24, 0.18, 0.22, 0.14, "#67bd75");
  }

  return { group, extraTextures };
}

function renderWearableDataUrl(itemId: string, size: number, fallbackHex: string): string | null {
  if (typeof document === "undefined") return null;
  const cv = document.createElement("canvas");
  cv.width = size;
  cv.height = size;
  const ctx = cv.getContext("2d");
  if (!ctx) return null;
  ctx.imageSmoothingEnabled = false;

  const rgba = composeWearableIcon(itemId);
  if (rgba) {
    let x0 = 64;
    let y0 = 64;
    let x1 = -1;
    let y1 = -1;
    for (let y = 0; y < 64; y++) {
      for (let x = 0; x < 64; x++) {
        if (rgba[(y * 64 + x) * 4 + 3] > 0) {
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
          if (y < y0) y0 = y;
          if (y > y1) y1 = y;
        }
      }
    }
    if (x1 >= x0 && y1 >= y0) {
      const bw = x1 - x0 + 1;
      const bh = y1 - y0 + 1;
      const srcCv = document.createElement("canvas");
      srcCv.width = 64;
      srcCv.height = 64;
      const sctx = srcCv.getContext("2d");
      if (sctx) {
        sctx.putImageData(new ImageData(new Uint8ClampedArray(rgba), 64, 64), 0, 0);
        const pad = Math.max(6, Math.round(size * 0.12));
        const maxDim = Math.max(8, size - pad * 2);
        const scale = Math.max(1, Math.floor(Math.min(maxDim / bw, maxDim / bh)));
        const dw = bw * scale;
        const dh = bh * scale;
        const dx = Math.floor((size - dw) / 2);
        const dy = Math.floor((size - dh) / 2);
        ctx.drawImage(srcCv, x0, y0, bw, bh, dx, dy, dw, dh);
        return cv.toDataURL("image/png");
      }
    }
  }

  // Fallback swatch if wearable had no sprite stamp
  const half = Math.round(size * 0.25);
  ctx.fillStyle = fallbackHex;
  ctx.fillRect(half, half, size - half * 2, size - half * 2);
  const img = ctx.getImageData(0, 0, size, size);
  applyPixelOutline(img.data, size, size);
  ctx.putImageData(img, 0, 0);
  return cv.toDataURL("image/png");
}

function renderFallbackSwatch(size: number, hex: string): string | null {
  if (typeof document === "undefined") return null;
  const cv = document.createElement("canvas");
  cv.width = size;
  cv.height = size;
  const ctx = cv.getContext("2d");
  if (!ctx) return null;
  const m = Math.round(size * 0.22);
  ctx.fillStyle = hex;
  ctx.fillRect(m, m, size - m * 2, size - m * 2);
  const img = ctx.getImageData(0, 0, size, size);
  applyPixelOutline(img.data, size, size);
  ctx.putImageData(img, 0, 0);
  return cv.toDataURL("image/png");
}

export interface ThumbnailRenderOptions {
  renderer?: THREE.WebGLRenderer;
  textures?: TextureRegistry;
}

/**
 * Generates and caches a crisp 64×64 (or custom `size`) transparent PNG data URL
 * for any catalog item, house skin, or collection/gift item key.
 */
export async function renderItemThumbnail(
  itemId: string,
  size = 64,
  opts: ThumbnailRenderOptions = {}
): Promise<string | null> {
  const s = Math.max(16, Math.min(256, Math.round(size)));
  const cacheKey = `${itemId}@${s}`;
  const cached = thumbnailCache.get(cacheKey);
  if (cached) return cached;

  // House skins use bespoke cottage facade pixel art (including "skin_default").
  if (isHouseSkinId(itemId)) {
    const url = renderProceduralThumbnailDataUrl(itemId, s);
    return url ? setCached(cacheKey, url) : null;
  }

  const item = getCatalogItem(itemId);
  if (!item) {
    // Collection & gift keys (creatures, constellations, seasonal, foods, keepsakes, saju cards).
    const procUrl = renderProceduralThumbnailDataUrl(itemId, s);
    return procUrl ? setCached(cacheKey, procUrl) : null;
  }

  if (typeof document === "undefined") {
    const procUrl = renderProceduralThumbnailDataUrl(itemId, s);
    return procUrl ? setCached(cacheKey, procUrl) : null;
  }

  const paletteHex = item.paletteHex ?? "#8d7b68";

  if (item.type === "wearable") {
    const url = renderWearableDataUrl(itemId, s, paletteHex);
    return url ? setCached(cacheKey, url) : null;
  }

  const renderer = getOffscreenRenderer(opts.renderer);
  const textures = getTextures(opts.textures);

  if (item.type === "room_theme") {
    if (!renderer) {
      const proc = renderProceduralThumbnailDataUrl(itemId, s);
      if (proc) return setCached(cacheKey, proc);
      const fb = renderFallbackSwatch(s, paletteHex);
      return fb ? setCached(cacheKey, fb) : null;
    }
    const { group, extraTextures } = buildMiniThemeSwatch(itemId, textures);
    const url = renderObjectToDataUrl(group, s, renderer);
    disposeTempGroup(group);
    for (const t of extraTextures) t.dispose();
    if (url) return setCached(cacheKey, url);
    const proc = renderProceduralThumbnailDataUrl(itemId, s);
    if (proc) return setCached(cacheKey, proc);
    const fb = renderFallbackSwatch(s, paletteHex);
    return fb ? setCached(cacheKey, fb) : null;
  }

  // furniture (including all 26 room items and 5 yard props via furniture3d.ts)
  if (!renderer) {
    const proc = renderProceduralThumbnailDataUrl(itemId, s);
    if (proc) return setCached(cacheKey, proc);
    const fb = renderFallbackSwatch(s, paletteHex);
    return fb ? setCached(cacheKey, fb) : null;
  }
  const built = buildFurnitureMesh(itemId, 0, textures, getScratch().uniforms);
  if (built.lamps.length > 0) {
    applyFurnitureLighting(built.lamps, {
      period: "night",
      sunColor: "#94b4f5",
      sunIntensity: 0.52,
      sunPosition: [4.5, 8.0, 5.5],
      ambientColor: "#465c91",
      ambientIntensity: 0.54,
      skyColor: "#111b3b",
      windowGlow: 0.95,
      lightsOn: true,
    });
  }
  const url = renderObjectToDataUrl(built.group, s, renderer);
  disposeTempGroup(built.group);
  if (url) return setCached(cacheKey, url);
  const proc = renderProceduralThumbnailDataUrl(itemId, s);
  if (proc) return setCached(cacheKey, proc);
  const fb = renderFallbackSwatch(s, paletteHex);
  return fb ? setCached(cacheKey, fb) : null;
}

if (process.env.NODE_ENV === "development" && typeof window !== "undefined") {
  (window as unknown as Record<string, unknown>).__fe2aThumb = renderItemThumbnail;
}
