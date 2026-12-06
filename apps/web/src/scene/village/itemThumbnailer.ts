/**
 * Offscreen 64×64 pixel-art thumbnail generator for shop / inventory / collection catalog items.
 * Renders crisp isometric 3D furniture & room-theme swatches (with 3-band toon shading + 1px ink
 * outline) and isolated 2D pixel wearable sprites, cached in-memory by `itemId@size`.
 */
import * as THREE from "three";
import { composeWearableIcon } from "@respec/pixel-engine";
import { getCatalogItem, isHouseSkinId } from "../../lib/catalog";
import { buildFurnitureMesh } from "../furniture3d";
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
import { createWorldUniforms, patchRoomMaterial, patchWorldMaterial } from "./worldShader";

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

function renderObjectToDataUrl(
  obj: THREE.Object3D,
  size: number,
  renderer: THREE.WebGLRenderer
): string | null {
  if (typeof document === "undefined") return null;
  const scratch = getScratch();
  const rt = getRt(size);
  scratch.scene.add(obj);

  const box = new THREE.Box3().setFromObject(obj);
  const center = new THREE.Vector3();
  const bsize = new THREE.Vector3();
  box.getCenter(center);
  box.getSize(bsize);
  const span = Math.max(bsize.x, bsize.y, bsize.z, 0.35);
  const halfH = span * 0.8;

  const cam = scratch.cam;
  cam.left = -halfH;
  cam.right = halfH;
  cam.top = halfH;
  cam.bottom = -halfH;
  cam.near = 0.1;
  cam.far = 30;
  cam.updateProjectionMatrix();

  const yaw = Math.PI / 4;
  const pitch = 0.56;
  const dist = 10;
  cam.position.set(
    center.x + Math.sin(yaw) * Math.cos(pitch) * dist,
    center.y + Math.sin(pitch) * dist,
    center.z + Math.cos(yaw) * Math.cos(pitch) * dist
  );
  cam.lookAt(center);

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

function buildYardMiniMesh(itemId: string): THREE.Group | null {
  if (itemId !== "yard_mailbox" && itemId !== "yard_pinwheel") return null;
  const group = new THREE.Group();
  const uniforms = getScratch().uniforms;
  const addPart = (w: number, h: number, d: number, x: number, y: number, z: number, color: string) => {
    const mat = new THREE.MeshLambertMaterial({ color });
    patchWorldMaterial(mat, uniforms, { cloud: false });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, y, z);
    group.add(mesh);
  };
  if (itemId === "yard_mailbox") {
    addPart(0.08, 0.48, 0.08, 0, 0.24, 0, "#875f44");
    addPart(0.24, 0.18, 0.3, 0, 0.54, 0, "#cf5b4e");
    addPart(0.2, 0.05, 0.28, 0, 0.64, 0, "#e37466");
    addPart(0.04, 0.12, 0.03, 0.13, 0.58, -0.06, "#ffd85a");
    addPart(0.18, 0.05, 0.03, 0, 0.56, 0.16, "#fbf6ec");
  } else {
    addPart(0.56, 0.12, 0.42, 0, 0.06, 0, "#b8b2a6");
    addPart(0.46, 0.04, 0.32, 0, 0.13, 0, "#5c9e56");
    addPart(0.05, 0.55, 0.05, 0, 0.4, 0, "#9c6d49");
    for (let k = 0; k < 4; k++) {
      const mat = new THREE.MeshLambertMaterial({ color: k % 2 ? "#69b8d4" : "#fbf6ec" });
      patchWorldMaterial(mat, uniforms, { cloud: false });
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.07, 0.025).translate(0.09, 0, 0), mat);
      blade.position.set(0, 0.66, 0.04);
      blade.rotation.z = (k * Math.PI) / 2;
      group.add(blade);
    }
    addPart(0.05, 0.05, 0.05, 0, 0.66, 0.05, "#ffd85a");
  }
  return group;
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
      const fb = renderFallbackSwatch(s, paletteHex);
      return fb ? setCached(cacheKey, fb) : null;
    }
    const { group, extraTextures } = buildMiniThemeSwatch(itemId, textures);
    const url = renderObjectToDataUrl(group, s, renderer);
    disposeTempGroup(group);
    for (const t of extraTextures) t.dispose();
    if (url) return setCached(cacheKey, url);
    const fb = renderFallbackSwatch(s, paletteHex);
    return fb ? setCached(cacheKey, fb) : null;
  }

  // Yard props without a furniture3d mesh use buildYardMiniMesh in WebGL or procedural sprite fallback.
  const yardMini = renderer ? buildYardMiniMesh(itemId) : null;
  if (yardMini && renderer) {
    const url = renderObjectToDataUrl(yardMini, s, renderer);
    disposeTempGroup(yardMini);
    if (url) return setCached(cacheKey, url);
  }

  // furniture
  if (!renderer) {
    const proc = renderProceduralThumbnailDataUrl(itemId, s);
    if (proc) return setCached(cacheKey, proc);
    const fb = renderFallbackSwatch(s, paletteHex);
    return fb ? setCached(cacheKey, fb) : null;
  }
  const built = buildFurnitureMesh(itemId, 0, textures, getScratch().uniforms);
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
