/**
 * 3D pixel-art render pipeline (t3ssel8r-style):
 *  1. the scene renders into a small render target where 1 RT pixel == 1 world texel
 *     (orthographic camera, density px/unit fixed per scene);
 *  2. the camera is snapped to the view-aligned texel grid so static texels never crawl;
 *  3. one blit pass upscales with nearest filtering by an integer factor, shifts by the
 *     sub-texel remainder (smooth camera motion), and draws a 1-px depth outline plus a
 *     soft highlight on convex creases.
 * The math helpers are pure so they can be unit-tested.
 */
import * as THREE from "three";
import { pixelAlignOffset } from "../petMotion";

/* ───────────────────────── pure math ───────────────────────── */

/**
 * Integer upscale factor and the exact half-height that makes `density` RT px per world
 * unit at the target plane. `halfH` is the desired ortho half height in world units.
 */
export function quantizeZoom(
  halfH: number,
  deviceH: number,
  density: number,
  prefer: "nearest" | "out" = "nearest"
): { k: number; halfH: number } {
  const exact = deviceH / (2 * halfH * density);
  // "out": never show less than asked for (fit views); "nearest": closest integer scale
  // "out": use the nearest scale unless it would crop more than 8% (then step out one level)
  let k = Math.round(exact);
  if (prefer === "out" && k > exact * 1.08) k = Math.floor(exact + 1e-6);
  k = Math.max(1, k);
  return { k, halfH: deviceH / k / density / 2 };
}

/** World size of one RT texel for an ortho half-height and inner RT height. */
export function texelSize(halfH: number, innerH: number): number {
  return (2 * halfH) / Math.max(1, innerH);
}

/**
 * Snap a camera position to the texel grid along its right/up axes.
 * Returns the snapped position and the remainder (in texels) that the blit must shift by
 * so the on-screen image still moves smoothly.
 */
export function snapToTexelGrid(
  pos: { x: number; y: number; z: number },
  right: { x: number; y: number; z: number },
  up: { x: number; y: number; z: number },
  texel: number
): { pos: { x: number; y: number; z: number }; offset: [number, number] } {
  const a = (pos.x * right.x + pos.y * right.y + pos.z * right.z) / texel;
  const b = (pos.x * up.x + pos.y * up.y + pos.z * up.z) / texel;
  const da = Math.round(a) - a; // camera moves +da texels along right
  const db = Math.round(b) - b;
  return {
    pos: {
      x: pos.x + (da * right.x + db * up.x) * texel,
      y: pos.y + (da * right.y + db * up.y) * texel,
      z: pos.z + (da * right.z + db * up.z) * texel,
    },
    // content moved by −da/−db RT px; sample that far back to show it where it belongs
    offset: [-da, -db],
  };
}

/**
 * Orthographic pan: new ground target (x,z) so world point `p` lands at the horizontal centre
 * and at `ratio` of the screen height (0 = top). `viewH` = visible height in world units.
 * Moving the target along the ground shifts every point linearly: right ↔ screen-x,
 * forward ↔ screen-y × sin(pitch); height above the target adds y × cos(pitch).
 */
export function panTargetFor(
  cam: { x: number; y: number; z: number; yaw: number },
  p: { x: number; y: number; z: number },
  ratio: number,
  pitch: number,
  viewH: number
): { x: number; z: number } {
  const cy = Math.cos(cam.yaw);
  const sy = Math.sin(cam.yaw);
  const dx = p.x - cam.x;
  const dz = p.z - cam.z;
  const dy = p.y - cam.y;
  const right = dx * cy - dz * sy;
  const fwd = -(dx * sy + dz * cy);
  const up = fwd * Math.sin(pitch) + dy * Math.cos(pitch);
  const wantUp = (0.5 - ratio) * viewH;
  const mf = (up - wantUp) / Math.sin(pitch);
  return { x: cam.x + right * cy - mf * sy, z: cam.z - right * sy - mf * cy };
}

/**
 * World shift (camera right/up) that moves the view centre into the visible area left by
 * floating UI: insets in CSS px, `upp` = world units per CSS px.
 */
export function insetShift(
  insets: { top: number; right: number; bottom: number; left: number },
  upp: number
): { right: number; up: number } {
  return { right: ((insets.left - insets.right) / 2) * upp, up: -((insets.top - insets.bottom) / 2) * upp };
}

/* ───────────────────────── pipeline ───────────────────────── */

export interface PixelPostParams {
  /** 0..1 strength of the dark silhouette outline */
  outline: number;
  /** 0..1 strength of the convex-edge highlight */
  highlight: number;
  /** world-units depth jump that counts as a silhouette */
  threshold: number;
}

export class PixelPipeline {
  readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.5, 400);
  private rt: THREE.WebGLRenderTarget;
  private quadScene = new THREE.Scene();
  private quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private mat: THREE.ShaderMaterial;
  /** device px per RT px */
  k = 1;
  rtW = 2;
  rtH = 2;
  innerW = 1;
  innerH = 1;
  deviceW = 1;
  deviceH = 1;
  /** sub-texel blit shift (RT px) from camera snapping */
  offset: [number, number] = [0, 0];
  /** world size of one RT px for the current frame */
  texel = 1 / 32;

  constructor() {
    this.rt = this.makeRt(2, 2);
    this.mat = new THREE.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      uniforms: {
        tColor: { value: this.rt.texture },
        tDepth: { value: this.rt.depthTexture },
        uRt: { value: new THREE.Vector2(2, 2) },
        uK: { value: 1 },
        uOff: { value: new THREE.Vector2() },
        uNear: { value: 0.5 },
        uFar: { value: 400 },
        uOutline: { value: 0.55 },
        uHighlight: { value: 0.16 },
        uThreshold: { value: 0.45 },
        uInk: { value: new THREE.Color("#1c1626") },
        // focus spotlight: device-px centre + radius; uDim 0 = off
        uFocus: { value: new THREE.Vector3(0, 0, 1) },
        uDim: { value: 0 },
        uFlash: { value: 0 },
      },
      vertexShader: /* glsl */ `void main(){ gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D tColor;
        uniform sampler2D tDepth;
        uniform vec2 uRt;
        uniform float uK;
        uniform vec2 uOff;
        uniform float uNear, uFar, uOutline, uHighlight, uThreshold;
        uniform vec3 uInk;
        uniform vec3 uFocus;
        uniform float uDim;
        uniform float uFlash;
        float viewZ(vec2 cell) {
          float d = texture2D(tDepth, cell / uRt).r;
          return uNear + d * (uFar - uNear); // orthographic: linear depth
        }
        void main() {
          vec2 rtPx = gl_FragCoord.xy / uK + 1.0 + uOff;
          vec2 cell = floor(rtPx) + 0.5;
          vec4 c = texture2D(tColor, cell / uRt);
          float d  = viewZ(cell);
          float dl = viewZ(cell + vec2(-1.0, 0.0));
          float dr = viewZ(cell + vec2( 1.0, 0.0));
          float du = viewZ(cell + vec2(0.0,  1.0));
          float dd = viewZ(cell + vec2(0.0, -1.0));
          // silhouette: a neighbour is much farther → this pixel is the near object's edge
          float farJump = max(max(dl, dr), max(du, dd)) - d;
          float edge = step(uThreshold, farJump) * step(d, uFar * 0.98);
          // convex crease (box edges, roof ridges): centre closer than the neighbour average
          float cx = (dl + dr) * 0.5 - d;
          float cy = (du + dd) * 0.5 - d;
          float crease = step(0.035, max(cx, cy)) * (1.0 - edge) * step(farJump, uThreshold);
          vec3 col = c.rgb;
          // outline = the pixel's own colour two steps darker, nudged cool (hue-shifted, not black)
          col = mix(col, col * 0.45 + uInk * 0.25, edge * uOutline);
          // crease highlight = one step lighter, nudged warm and kept away from pure white
          col += crease * uHighlight * (vec3(1.0, 0.93, 0.78) - col);
          if (uDim > 0.0) {
            // everything outside the focused pet dims and desaturates a little (soft-edged, stepped)
            float dist = length(gl_FragCoord.xy - uFocus.xy) / max(uFocus.z, 1.0);
            float outside = smoothstep(1.0, 2.2, dist);
            float lum = dot(col, vec3(0.299, 0.587, 0.114));
            col = mix(col, mix(col, vec3(lum), 0.15) * (1.0 - uDim), outside);
          }
          // thunder flash: a cold white wash, stepped so it stays pixel-art
          col = mix(col, vec3(0.92, 0.95, 1.0), floor(uFlash * 6.0) / 6.0);
          gl_FragColor = vec4(col, 1.0);
          #include <colorspace_fragment>
        }
      `,
    });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat);
    quad.frustumCulled = false;
    this.quadScene.add(quad);
  }

  private makeRt(w: number, h: number): THREE.WebGLRenderTarget {
    const depth = new THREE.DepthTexture(w, h);
    depth.type = THREE.UnsignedIntType;
    const rt = new THREE.WebGLRenderTarget(w, h, {
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      generateMipmaps: false,
      type: THREE.HalfFloatType,
      depthBuffer: true,
      depthTexture: depth,
    });
    rt.texture.colorSpace = THREE.LinearSRGBColorSpace;
    return rt;
  }

  /** Configure for a drawing buffer size and integer scale. Reallocates only when needed. */
  configure(deviceW: number, deviceH: number, k: number): void {
    k = Math.max(1, Math.round(k));
    const innerW = Math.ceil(deviceW / k);
    const innerH = Math.ceil(deviceH / k);
    const rtW = innerW + 2;
    const rtH = innerH + 2;
    this.k = k;
    this.deviceW = deviceW;
    this.deviceH = deviceH;
    this.innerW = deviceW / k;
    this.innerH = deviceH / k;
    if (rtW !== this.rtW || rtH !== this.rtH) {
      this.rtW = rtW;
      this.rtH = rtH;
      this.rt.setSize(rtW, rtH);
      this.rt.depthTexture!.image.width = rtW;
      this.rt.depthTexture!.image.height = rtH;
    }
    this.mat.uniforms.uRt.value.set(this.rtW, this.rtH);
    this.mat.uniforms.uK.value = k;
  }

  /**
   * Place the ortho camera: `target`, view direction from yaw/pitch, distance and visible
   * half height (world units at `innerH` RT px). Applies texel snapping.
   */
  placeCamera(
    target: THREE.Vector3,
    yaw: number,
    pitch: number,
    dist: number,
    halfH: number,
    /** world-unit shift of the view (right, up) so the target sits at the visible-area centre */
    shift: { right: number; up: number } = { right: 0, up: 0 }
  ): void {
    const cam = this.camera;
    const cp = Math.cos(pitch);
    cam.position.set(target.x + Math.sin(yaw) * cp * dist, target.y + Math.sin(pitch) * dist, target.z + Math.cos(yaw) * cp * dist);
    cam.lookAt(target);
    if (shift.right || shift.up) {
      cam.updateMatrixWorld();
      const m = cam.matrixWorld.elements;
      // moving the camera left/down makes the target appear right/lower on screen
      cam.position.x -= m[0] * shift.right + m[4] * shift.up;
      cam.position.y -= m[1] * shift.right + m[5] * shift.up;
      cam.position.z -= m[2] * shift.right + m[6] * shift.up;
    }
    const texel = texelSize(halfH, this.innerH);
    this.texel = texel;
    // frustum covers the RT including its 1-px margin
    const hh = (texel * this.rtH) / 2;
    const hw = (texel * this.rtW) / 2;
    cam.left = -hw;
    cam.right = hw;
    cam.top = hh;
    cam.bottom = -hh;
    cam.near = 0.5;
    cam.far = dist * 3 + 120;
    cam.updateMatrixWorld();
    const e = cam.matrixWorld.elements;
    const right = { x: e[0], y: e[1], z: e[2] };
    const up = { x: e[4], y: e[5], z: e[6] };
    const s = snapToTexelGrid(cam.position, right, up, texel);
    cam.position.set(s.pos.x, s.pos.y, s.pos.z);
    // offset: blit samples relative to the margin-centred frustum; the RT is centred on the
    // frustum so the inner area starts 1 px in, plus any odd-size half-pixel difference
    this.offset = s.offset;
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    this.mat.uniforms.uNear.value = cam.near;
    this.mat.uniforms.uFar.value = cam.far;
    // centre correction: inner area is deviceW/k wide inside rtW → shift so it is centred
    const cxShift = (this.rtW - 2 - this.innerW) / 2;
    const cyShift = (this.rtH - 2 - this.innerH) / 2;
    this.mat.uniforms.uOff.value.set(this.offset[0] + cxShift, this.offset[1] + cyShift);
  }

  setFlash(v: number): void {
    this.mat.uniforms.uFlash.value = Math.max(0, Math.min(0.8, v));
  }

  /** Dim strength (≤0.15) outside a circle around the focused pet; 0 disables. */
  setFocusDim(amount: number): void {
    this.mat.uniforms.uDim.value = Math.max(0, Math.min(0.15, amount));
  }

  /** Focus circle in canvas CSS px (converted to device px for gl_FragCoord). */
  setFocusCircle(cssX: number, cssY: number, cssR: number, dpr: number): void {
    this.mat.uniforms.uFocus.value.set(cssX * dpr, this.deviceH - cssY * dpr, cssR * dpr);
  }

  /**
   * World offset that puts a sprite anchored at `p` (feet, bottom-centre of an even-width
   * sprite) on RT pixel boundaries for the current snapped camera → crisp 1:1 sampling.
   */
  alignOffset(p: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
    const e = this.camera.matrixWorld.elements;
    const rx = e[0], ry = e[1], rz = e[2];
    const ux = e[4], uy = e[5], uz = e[6];
    const dr = pixelAlignOffset(p.x * rx + p.y * ry + p.z * rz, this.texel, this.rtW % 2 === 1);
    const du = pixelAlignOffset(p.x * ux + p.y * uy + p.z * uz, this.texel, this.rtH % 2 === 1);
    return out.set(rx * dr + ux * du, ry * dr + uy * du, rz * dr + uz * du);
  }

  setPost(p: Partial<PixelPostParams>): void {
    if (p.outline !== undefined) this.mat.uniforms.uOutline.value = p.outline;
    if (p.highlight !== undefined) this.mat.uniforms.uHighlight.value = p.highlight;
    if (p.threshold !== undefined) this.mat.uniforms.uThreshold.value = p.threshold;
  }

  render(renderer: THREE.WebGLRenderer, scene: THREE.Scene): void {
    renderer.setRenderTarget(this.rt);
    renderer.clear();
    renderer.render(scene, this.camera);
    renderer.setRenderTarget(null);
    renderer.clear();
    renderer.render(this.quadScene, this.quadCam);
  }

  /** NDC of the pipeline camera → canvas CSS px. */
  ndcToCss(ndcX: number, ndcY: number, dpr: number): { x: number; y: number } {
    const o = this.mat.uniforms.uOff.value as THREE.Vector2;
    const rx = ((ndcX + 1) / 2) * this.rtW; // RT px from left
    const ry = ((ndcY + 1) / 2) * this.rtH; // RT px from bottom
    const devX = (rx - 1 - o.x) * this.k;
    const devYb = (ry - 1 - o.y) * this.k;
    return { x: devX / dpr, y: (this.deviceH - devYb) / dpr };
  }

  /** Canvas CSS px → NDC of the pipeline camera (for raycasting). */
  cssToNdc(cssX: number, cssY: number, dpr: number): { x: number; y: number } {
    const o = this.mat.uniforms.uOff.value as THREE.Vector2;
    const rx = (cssX * dpr) / this.k + 1 + o.x;
    const ry = ((this.deviceH - cssY * dpr) / this.k) + 1 + o.y;
    return { x: (rx / this.rtW) * 2 - 1, y: (ry / this.rtH) * 2 - 1 };
  }

  dispose(): void {
    this.rt.depthTexture?.dispose();
    this.rt.dispose();
    this.mat.dispose();
    (this.quadScene.children[0] as THREE.Mesh).geometry.dispose();
  }
}
