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
      drop: pixelTexture(paintIcon("note")),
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
      mat.color.set(kind === "drop" ? "#9fd6ff" : kind === "food" ? "#ffe08a" : kind === "dust" ? "#e8dcc8" : "#ffffff");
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
