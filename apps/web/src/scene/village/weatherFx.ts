/**
 * Weather particles for the pixel village: rain streaks, snow flakes and splash rings.
 * One instanced quad per particle; all motion happens in the vertex shader (no per-frame CPU),
 * the visible count follows the current amount, sizes are in RT pixels so they stay crisp.
 */
import * as THREE from "three";

export type PrecipKind = "rain" | "snow" | "splash";

const COUNT: Record<PrecipKind, number> = { rain: 1600, snow: 1100, splash: 150 };

/** Normalized wind sway multiplier for worldShader (0 when reducedMotion). */
export function windStrength(windKmh: number, reducedMotion: boolean): number {
  if (reducedMotion) return 0;
  const kmh = Number.isFinite(windKmh) ? Math.max(0, windKmh) : 8;
  return Math.max(0.25, Math.min(3.8, 0.35 + (kmh / 10) * 0.85));
}

function makeDefaultHeightMap(): THREE.DataTexture {
  // Default 1×1 encodes y = 0.02 inside [-0.5, 1.5] -> r = (0.52 / 2.0) * 255 ≈ 66, mask = 255
  const tex = new THREE.DataTexture(new Uint8Array([66, 255, 0, 255]), 1, 1, THREE.RGBAFormat);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.needsUpdate = true;
  return tex;
}

function seeds(n: number, salt: number): Float32Array {
  const a = new Float32Array(n * 4);
  let s = 1234567 + salt * 7919;
  const r = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  for (let i = 0; i < n * 4; i++) a[i] = r();
  return a;
}

export class PrecipLayer {
  readonly mesh: THREE.InstancedMesh;
  private readonly defaultHeightMap: THREE.DataTexture;
  readonly uniforms: {
    uTime: { value: number };
    uAmount: { value: number };
    uCenter: { value: THREE.Vector3 };
    uWind: { value: number };
    uPx: { value: number };
    uColor: { value: THREE.Color };
    uAlpha: { value: number };
    uHeightMap: { value: THREE.DataTexture };
    uMapSize: { value: number };
  };

  constructor(readonly kind: PrecipKind) {
    const n = COUNT[kind];
    const geom = new THREE.InstancedBufferGeometry();
    const quad = new THREE.PlaneGeometry(1, 1);
    geom.index = quad.index;
    geom.setAttribute("position", quad.getAttribute("position"));
    geom.setAttribute("uv", quad.getAttribute("uv"));
    quad.dispose();
    geom.setAttribute("aSeed", new THREE.InstancedBufferAttribute(seeds(n, kind.length), 4));
    geom.instanceCount = n;
    this.defaultHeightMap = makeDefaultHeightMap();
    this.uniforms = {
      uTime: { value: 0 },
      uAmount: { value: 0 },
      uCenter: { value: new THREE.Vector3() },
      uWind: { value: 0 },
      uPx: { value: 1 / 32 },
      uColor: { value: new THREE.Color(kind === "snow" ? "#f4f8ff" : kind === "splash" ? "#dff1ff" : "#c9e2ff") },
      uAlpha: { value: kind === "snow" ? 0.95 : 0.55 },
      uHeightMap: { value: this.defaultHeightMap },
      uMapSize: { value: 24 },
    };
    const vertex = /* glsl */ `
      attribute vec4 aSeed;
      uniform float uTime, uAmount, uWind, uPx, uMapSize;
      uniform vec3 uCenter;
      uniform sampler2D uHeightMap;
      varying float vAlive;
      varying vec2 vUv;
      varying float vPhase;
      const float W = 30.0;
      const float H = 16.0;
      void main() {
        vUv = uv;
        vAlive = step(aSeed.w, uAmount);
        vec3 p = vec3(0.0);
        vec2 size = vec2(1.0);
        vec3 worldPos = uCenter;
        ${
          kind === "rain"
            ? `
        float speed = 14.0 + aSeed.z * 6.0;
        float y = mod(aSeed.y * H - uTime * speed, H);
        p = vec3((aSeed.x - 0.5) * W + uWind * (y - H * 0.5) * 0.06, y - 1.0, (aSeed.z - 0.5) * W);
        worldPos = uCenter + p;
        size = vec2(1.0, 5.0 + aSeed.z * 3.0) * uPx;`
            : kind === "snow"
              ? `
        float speed = 1.1 + aSeed.z * 0.7;
        float y = mod(aSeed.y * H - uTime * speed, H);
        float sway = sin(uTime * (0.8 + aSeed.x) + aSeed.y * 30.0) * 0.35;
        p = vec3((aSeed.x - 0.5) * W + sway + uWind * (y - H * 0.5) * 0.03, y - 1.0, (aSeed.z - 0.5) * W);
        worldPos = uCenter + p;
        size = vec2(aSeed.z > 0.7 ? 2.0 : 1.0) * uPx;`
              : `
        // splash rings: snap to tile-space heightmap (ground/water) and hide over solid roofs/trees
        float cyc = uTime * 1.6 + aSeed.y * 10.0;
        float k = fract(cyc);
        float id = floor(cyc);
        vec2 h = fract(sin(vec2(id * 12.9898 + aSeed.x * 78.233, id * 39.346 + aSeed.z * 11.135)) * 43758.5453);
        vec2 snapC = floor(uCenter.xz);
        vec2 wxz = snapC + vec2((h.x - 0.5) * W * 0.8, (h.y - 0.5) * W * 0.8);
        vec2 huv = (wxz + uMapSize * 0.5) / uMapSize;
        float inMap = step(0.0, huv.x) * step(huv.x, 1.0) * step(0.0, huv.y) * step(huv.y, 1.0);
        vec4 hm = texture2D(uHeightMap, clamp(huv, 0.0, 1.0));
        float groundY = mix(-0.28, mix(-0.5, 1.5, hm.r), inMap);
        vAlive *= mix(1.0, step(0.5, hm.g), inMap);
        worldPos = vec3(wxz.x, groundY, wxz.y);
        vPhase = k;
        size = vec2(2.0 + floor(k * 4.0) * 2.0, 1.0 + floor(k * 2.0)) * uPx;`
        }
        vec4 mv = modelViewMatrix * vec4(worldPos, 1.0);
        ${
          kind === "rain"
            ? `// streak leans with the wind (screen space)
        float a = clamp(uWind * 0.012, -0.5, 0.5);
        vec2 off = vec2(position.x * size.x + position.y * size.y * a, position.y * size.y);`
            : `vec2 off = position.xy * size;`
        }
        mv.xy += off;
        gl_Position = projectionMatrix * mv;
      }
    `;
    const fragment = /* glsl */ `
      uniform vec3 uColor;
      uniform float uAlpha;
      varying float vAlive;
      varying vec2 vUv;
      varying float vPhase;
      void main() {
        if (vAlive < 0.5) discard;
        float a = uAlpha;
        ${kind === "splash" ? `
        // hollow ring that fades as it grows
        vec2 q = abs(vUv - 0.5) * 2.0;
        if (q.x < 0.6 && q.y < 0.5) discard;
        a *= 1.0 - vPhase;` : ""}
        gl_FragColor = vec4(uColor, a);
        #include <colorspace_fragment>
      }
    `;
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: vertex,
      fragmentShader: fragment,
      transparent: true,
      depthWrite: false,
    });
    this.mesh = new THREE.InstancedMesh(geom, mat, n);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 9;
    this.mesh.visible = false;
  }

  update(t: number, amount: number, center: THREE.Vector3, wind: number, px: number, reducedMotion: boolean): void {
    // reduced motion: fewer, frozen particles still communicate the weather
    const amt = reducedMotion ? amount * 0.35 : amount;
    this.mesh.visible = amt > 0.01;
    this.uniforms.uAmount.value = amt;
    this.uniforms.uTime.value = reducedMotion ? 3.7 : t;
    this.uniforms.uCenter.value.copy(center);
    this.uniforms.uWind.value = wind;
    this.uniforms.uPx.value = px;
  }

  setHeightMap(tex: THREE.DataTexture | null, size = 24): void {
    this.uniforms.uHeightMap.value = tex ?? this.defaultHeightMap;
    this.uniforms.uMapSize.value = size;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.defaultHeightMap.dispose();
  }
}

/** Thunder flashes: an occasional double flicker (none under reduced motion). */
export class ThunderFlash {
  private next = 4 + Math.random() * 6;
  private t = 0;
  private flashT = -1;

  update(dt: number, thunder: number, reducedMotion: boolean): number {
    this.t += dt;
    if (thunder < 0.4) {
      this.flashT = -1;
      return 0;
    }
    if (this.flashT < 0 && this.t > this.next) {
      this.flashT = 0;
      this.next = this.t + 5 + Math.random() * 9;
    }
    if (this.flashT < 0) return 0;
    this.flashT += dt;
    const f = this.flashT;
    if (f > 0.5) {
      this.flashT = -1;
      return 0;
    }
    // two quick pulses
    const v = f < 0.08 ? 1 : f < 0.16 ? 0.25 : f < 0.24 ? 0.8 : Math.max(0, 0.8 - (f - 0.24) * 3);
    return (reducedMotion ? 0.15 : 0.55) * v * thunder;
  }
}
