/**
 * House name signs: a small wooden board on a post at the front-left of each pet's house,
 * showing the owner's face (cropped from its own sprite) so it is clear whose house it is.
 */
import * as THREE from "three";
import { composePetFrame } from "@respec/pixel-engine";
import type { VillagePetInput } from "@/lib/contracts";
import { genomeFromInput, wearablesFromInput } from "./villagePets";

export interface SignHouse {
  petId: number | null;
  door: THREE.Vector3;
  center: THREE.Vector3;
}

const FACE = 30; // px of the owner's sprite shown on the board
const PAD = 3;
const BOARD_W = FACE + PAD * 2;
const BOARD_H = FACE + PAD * 2;

/** Pure: opaque bounding box of a 64×64 RGBA frame, or null when empty. */
export function opaqueBounds(rgba: Uint8ClampedArray, size = 64): { x0: number; y0: number; x1: number; y1: number } | null {
  let x0 = size;
  let y0 = size;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (rgba[(y * size + x) * 4 + 3] > 0) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  return x1 < 0 ? null : { x0, y0, x1, y1 };
}

/** Pure: the square window of the sprite to show — the head (top of the body), or the whole stage-1 shape. */
export function faceWindow(b: { x0: number; y0: number; x1: number; y1: number }, size = FACE): { sx: number; sy: number } {
  const cx = Math.round((b.x0 + b.x1 + 1) / 2);
  const h = b.y1 - b.y0 + 1;
  // short sprites (stage 1) fit whole; taller ones show the top: head and ears
  const sy = h <= size + 4 ? b.y0 + Math.round((h - size) / 2) : b.y0 - 1;
  return { sx: Math.max(0, Math.min(64 - size, cx - size / 2)), sy: Math.max(0, Math.min(64 - size, sy)) };
}

function paintBoard(input: VillagePetInput): HTMLCanvasElement {
  const cv = document.createElement("canvas");
  cv.width = BOARD_W;
  cv.height = BOARD_H;
  const ctx = cv.getContext("2d")!;
  // plank board: dark rim, warm wood, a lighter top edge
  ctx.fillStyle = "#5a3a22";
  ctx.fillRect(1, 0, BOARD_W - 2, BOARD_H);
  ctx.fillRect(0, 1, BOARD_W, BOARD_H - 2);
  ctx.fillStyle = "#c58a52";
  ctx.fillRect(1, 1, BOARD_W - 2, BOARD_H - 2);
  ctx.fillStyle = "#dca46a";
  ctx.fillRect(1, 1, BOARD_W - 2, 1);
  ctx.fillStyle = "#f1dcb4";
  ctx.fillRect(PAD - 1, PAD - 1, FACE + 2, FACE + 2);
  try {
    const rgba = composePetFrame(genomeFromInput(input), wearablesFromInput(input), "idle", 0, "front");
    const b = opaqueBounds(rgba);
    if (b) {
      const w = faceWindow(b);
      // stage 1: skip the wing tips so the shell's pattern (what tells the kinds apart) fills the board
      const sx = w.sx;
      const sy = input.formStage <= 1 ? Math.min(64 - FACE, b.y0 + 4) : w.sy;
      const img = ctx.createImageData(FACE, FACE);
      for (let y = 0; y < FACE; y++) {
        for (let x = 0; x < FACE; x++) {
          const si = ((sy + y) * 64 + sx + x) * 4;
          const di = (y * FACE + x) * 4;
          img.data[di] = rgba[si];
          img.data[di + 1] = rgba[si + 1];
          img.data[di + 2] = rgba[si + 2];
          img.data[di + 3] = rgba[si + 3];
        }
      }
      const tmp = document.createElement("canvas");
      tmp.width = FACE;
      tmp.height = FACE;
      tmp.getContext("2d")!.putImageData(img, 0, 0);
      ctx.drawImage(tmp, PAD, PAD);
    }
  } catch {
    /* the board stays plain */
  }
  return cv;
}

export class HouseSigns {
  readonly group = new THREE.Group();
  private signs = new Map<number, { key: string; obj: THREE.Group; tex: THREE.CanvasTexture }>();

  constructor(private readonly density: number) {
    this.group.name = "house-signs";
  }

  update(houses: Iterable<SignHouse>, pets: readonly VillagePetInput[]): void {
    const seen = new Set<number>();
    for (const h of houses) {
      if (h.petId === null) continue;
      const pet = pets.find((p) => p.id === h.petId);
      if (!pet) continue;
      seen.add(pet.id);
      const key = JSON.stringify([pet.species, pet.formStage, pet.genome, pet.wearables, h.center.x, h.center.z]);
      const cur = this.signs.get(pet.id);
      if (cur?.key === key) continue;
      if (cur) this.remove(pet.id);
      this.signs.set(pet.id, { key, ...this.build(pet, h) });
    }
    for (const id of [...this.signs.keys()]) if (!seen.has(id)) this.remove(id);
  }

  private build(pet: VillagePetInput, h: SignHouse): { obj: THREE.Group; tex: THREE.CanvasTexture } {
    const tex = new THREE.CanvasTexture(paintBoard(pet));
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    tex.colorSpace = THREE.SRGBColorSpace;
    const w = BOARD_W / this.density;
    const hgt = BOARD_H / this.density;
    const obj = new THREE.Group();
    obj.name = `sign:${pet.id}`;
    const postH = 0.42;
    const post = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, postH + hgt * 0.5, 0.08),
      new THREE.MeshLambertMaterial({ color: "#6b4528" })
    );
    post.position.set(0, (postH + hgt * 0.5) / 2, 0);
    post.castShadow = true;
    obj.add(post);
    const board = new THREE.Mesh(
      new THREE.PlaneGeometry(w, hgt),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.5 })
    );
    board.position.set(0, postH + hgt / 2, 0.05);
    board.userData.petId = pet.id;
    obj.add(board);
    // front-left of the lot, mirroring the mailbox on the right
    obj.position.set(h.center.x - 1.2, h.door.y, h.center.z + 1.36);
    this.group.add(obj);
    return { obj, tex };
  }

  private remove(id: number): void {
    const s = this.signs.get(id);
    if (!s) return;
    this.group.remove(s.obj);
    s.obj.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose?.();
      const mat = m.material as THREE.Material | undefined;
      mat?.dispose?.();
    });
    s.tex.dispose();
    this.signs.delete(id);
  }

  dispose(): void {
    for (const id of [...this.signs.keys()]) this.remove(id);
  }
}
