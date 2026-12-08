/** Small pixel particle bursts for pet reactions (hearts, stars, water drops, food sparkles). */
import * as THREE from "three";
import { paintIcon, pixelTexture } from "./pixelArt";

export type BurstKind = "heart" | "star" | "drop" | "food" | "dust";

interface Particle {
  sprite: THREE.Sprite;
  vel: THREE.Vector3;
  age: number;
  life: number;
}

export class Bursts {
  private textures: Record<BurstKind, THREE.Texture>;
  private live: Particle[] = [];
  private free: THREE.Sprite[] = [];

  constructor(private readonly scene: THREE.Scene) {
    this.textures = {
      heart: pixelTexture(paintIcon("heart")),
      star: pixelTexture(paintIcon("star")),
      drop: pixelTexture(paintIcon("drop")),
      food: pixelTexture(paintIcon("sparkle")),
      dust: pixelTexture(paintIcon("smoke")),
    };
  }

  spawn(origin: THREE.Vector3, kind: BurstKind, reducedMotion: boolean): void {
    const n = reducedMotion ? 2 : kind === "star" ? 10 : kind === "dust" ? 9 : 7;
    for (let i = 0; i < n; i++) {
      const sprite = this.free.pop() ?? new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false }));
      const mat = sprite.material as THREE.SpriteMaterial;
      mat.map = this.textures[kind];
      mat.color.set(kind === "food" ? "#ffe08a" : kind === "dust" ? "#e8dcc8" : "#ffffff");
      mat.needsUpdate = true;
      mat.opacity = 1;
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.4;
      const spread = reducedMotion ? 0 : 0.6 + Math.random() * 0.4;
      sprite.position.copy(origin).add(new THREE.Vector3(Math.cos(a) * 0.15, 0, Math.sin(a) * 0.15));
      sprite.scale.setScalar(kind === "star" ? 0.32 : 0.28);
      sprite.renderOrder = 8;
      this.scene.add(sprite);
      this.live.push({
        sprite,
        vel:
          kind === "dust"
            ? new THREE.Vector3(Math.cos(a) * 1.4, 0.25 + Math.random() * 0.3, Math.sin(a) * 0.9)
            : new THREE.Vector3(Math.cos(a) * spread, reducedMotion ? 0.3 : 1.2 + Math.random() * 0.6, Math.sin(a) * spread * 0.5),
        age: 0,
        life: reducedMotion ? 0.6 : 1.1 + Math.random() * 0.4,
      });
    }
  }

  update(dt: number): void {
    for (let i = this.live.length - 1; i >= 0; i--) {
      const p = this.live[i];
      p.age += dt;
      p.vel.y -= 1.4 * dt;
      p.sprite.position.addScaledVector(p.vel, dt);
      const k = p.age / p.life;
      (p.sprite.material as THREE.SpriteMaterial).opacity = k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3;
      if (k >= 1) {
        this.scene.remove(p.sprite);
        this.free.push(p.sprite);
        this.live.splice(i, 1);
      }
    }
  }

  dispose(): void {
    for (const p of this.live) {
      this.scene.remove(p.sprite);
      p.sprite.material.dispose();
    }
    for (const s of this.free) s.material.dispose();
    this.live = [];
    this.free = [];
    Object.values(this.textures).forEach((t) => t.dispose());
  }
}

/**
 * Instanced 1–2 RT px screen-facing billboard quads (replaces PointsMaterial blobs).
 * One draw call; sizes scale cleanly with render-target texel size `uPx`.
 */
export class PixelQuadParticles {
  readonly mesh: THREE.InstancedMesh;
  private readonly geom: THREE.InstancedBufferGeometry;
  private readonly posArr: Float32Array;
  private readonly colArr: Float32Array;
  private readonly sizeArr: Float32Array;
  private readonly posAttr: THREE.InstancedBufferAttribute;
  private readonly colAttr: THREE.InstancedBufferAttribute;
  private readonly sizeAttr: THREE.InstancedBufferAttribute;
  private readonly mat: THREE.ShaderMaterial;

  constructor(readonly maxCount: number, opts: { blending?: THREE.Blending; renderOrder?: number } = {}) {
    const quad = new THREE.PlaneGeometry(1, 1);
    const geom = new THREE.InstancedBufferGeometry();
    geom.index = quad.index;
    geom.setAttribute("position", quad.getAttribute("position"));
    geom.setAttribute("uv", quad.getAttribute("uv"));
    quad.dispose();

    this.posArr = new Float32Array(maxCount * 3);
    this.colArr = new Float32Array(maxCount * 4);
    this.sizeArr = new Float32Array(maxCount);

    this.posAttr = new THREE.InstancedBufferAttribute(this.posArr, 3);
    this.posAttr.setUsage(THREE.DynamicDrawUsage);
    this.colAttr = new THREE.InstancedBufferAttribute(this.colArr, 4);
    this.colAttr.setUsage(THREE.DynamicDrawUsage);
    this.sizeAttr = new THREE.InstancedBufferAttribute(this.sizeArr, 1);
    this.sizeAttr.setUsage(THREE.DynamicDrawUsage);

    geom.setAttribute("aPos", this.posAttr);
    geom.setAttribute("aCol", this.colAttr);
    geom.setAttribute("aSize", this.sizeAttr);
    geom.instanceCount = maxCount;
    this.geom = geom;

    this.mat = new THREE.ShaderMaterial({
      uniforms: { uPx: { value: 1 / 32 } },
      vertexShader: /* glsl */ `
        attribute vec3 aPos;
        attribute vec4 aCol;
        attribute float aSize;
        uniform float uPx;
        varying vec4 vCol;
        void main() {
          vCol = aCol;
          vec4 mv = modelViewMatrix * vec4(aPos, 1.0);
          mv.xy += position.xy * (aSize * uPx);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec4 vCol;
        void main() {
          if (vCol.a < 0.02) discard;
          gl_FragColor = vCol;
          #include <colorspace_fragment>
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: opts.blending ?? THREE.NormalBlending,
    });

    this.mesh = new THREE.InstancedMesh(geom, this.mat, maxCount);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = opts.renderOrder ?? 7;
  }

  setParticle(i: number, x: number, y: number, z: number, r: number, g: number, b: number, a: number, sizePx = 1): void {
    const p = i * 3;
    this.posArr[p] = x;
    this.posArr[p + 1] = y;
    this.posArr[p + 2] = z;
    const c = i * 4;
    this.colArr[c] = r;
    this.colArr[c + 1] = g;
    this.colArr[c + 2] = b;
    this.colArr[c + 3] = a;
    this.sizeArr[i] = sizePx;
  }

  commit(px: number, activeCount = this.maxCount): void {
    this.mat.uniforms.uPx.value = px;
    this.geom.instanceCount = Math.max(0, Math.min(this.maxCount, activeCount));
    this.posAttr.needsUpdate = true;
    this.colAttr.needsUpdate = true;
    this.sizeAttr.needsUpdate = true;
  }

  dispose(): void {
    this.geom.dispose();
    this.mat.dispose();
  }
}
