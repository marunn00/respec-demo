/**
 * Static geometry batching: many small transformed pieces → one mesh per material.
 * UVs are world-scaled (1 world unit = one 16 px texture repeat) so texel density is constant.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

export type Tint = string | THREE.Color | [number, number, number] | null;

const tmpColor = new THREE.Color();

function ensureColor(geom: THREE.BufferGeometry, tint: Tint, shadeBottom = 0): void {
  const pos = geom.getAttribute("position");
  const colors = new Float32Array(pos.count * 3);
  if (tint == null) tmpColor.setRGB(1, 1, 1);
  else if (Array.isArray(tint)) tmpColor.setRGB(tint[0], tint[1], tint[2]);
  else tmpColor.set(tint);
  let minY = Infinity;
  let maxY = -Infinity;
  if (shadeBottom > 0) {
    for (let i = 0; i < pos.count; i++) {
      minY = Math.min(minY, pos.getY(i));
      maxY = Math.max(maxY, pos.getY(i));
    }
  }
  for (let i = 0; i < pos.count; i++) {
    let k = 1;
    if (shadeBottom > 0 && maxY > minY) k = 1 - shadeBottom * (1 - (pos.getY(i) - minY) / (maxY - minY));
    colors[i * 3] = tmpColor.r * k;
    colors[i * 3 + 1] = tmpColor.g * k;
    colors[i * 3 + 2] = tmpColor.b * k;
  }
  geom.setAttribute("color", new THREE.BufferAttribute(colors, 3));
}

/** BoxGeometry with UVs scaled to face size in world units (× texScale). */
export function worldBox(w: number, h: number, d: number, texScale = 1): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.getAttribute("uv") as THREE.BufferAttribute;
  // face order: +x, -x, +y, -y, +z, -z ; 4 verts each
  const sizes: [number, number][] = [
    [d, h],
    [d, h],
    [w, d],
    [w, d],
    [w, h],
    [w, h],
  ];
  for (let f = 0; f < 6; f++) {
    for (let v = 0; v < 4; v++) {
      const i = f * 4 + v;
      uv.setXY(i, uv.getX(i) * sizes[f][0] * texScale, uv.getY(i) * sizes[f][1] * texScale);
    }
  }
  return g;
}

/** Scale all UVs of an arbitrary geometry. */
export function scaleUv(g: THREE.BufferGeometry, su: number, sv: number = su): THREE.BufferGeometry {
  const uv = g.getAttribute("uv") as THREE.BufferAttribute | undefined;
  if (!uv) return g;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
  return g;
}

/** Gable roof prism: ridge along X. Width w (x), depth d (z), height h. Origin at eave centre. */
export function gableRoof(w: number, d: number, h: number, overhang = 0.18): THREE.BufferGeometry {
  const hw = w / 2 + overhang;
  const hd = d / 2 + overhang;
  const t = 0.12; // thickness
  const pos: number[] = [];
  const uv: number[] = [];
  const slope = Math.hypot(hd, h);
  const quad = (a: number[], b: number[], c: number[], dd: number[], uvq: number[]) => {
    pos.push(...a, ...b, ...c, ...a, ...c, ...dd);
    uv.push(uvq[0], uvq[1], uvq[2], uvq[3], uvq[4], uvq[5], uvq[0], uvq[1], uvq[4], uvq[5], uvq[6], uvq[7]);
  };
  // south slope (+z)
  quad([-hw, 0, hd], [hw, 0, hd], [hw, h, 0], [-hw, h, 0], [0, 0, w + overhang * 2, 0, w + overhang * 2, slope, 0, slope]);
  // north slope (-z)
  quad([hw, 0, -hd], [-hw, 0, -hd], [-hw, h, 0], [hw, h, 0], [0, 0, w + overhang * 2, 0, w + overhang * 2, slope, 0, slope]);
  // underside lips (thin)
  quad([-hw, -t, hd], [hw, -t, hd], [hw, 0, hd], [-hw, 0, hd], [0, 0, w, 0, w, t, 0, t]);
  quad([hw, -t, -hd], [-hw, -t, -hd], [-hw, 0, -hd], [hw, 0, -hd], [0, 0, w, 0, w, t, 0, t]);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

/** Triangular gable wall (fills the roof end). Faces +x when side = 1. */
export function gableEnd(d: number, h: number): THREE.BufferGeometry {
  const hd = d / 2;
  // both windings so it reads from either side regardless of rotation
  const pos = [0, 0, hd, 0, 0, -hd, 0, h, 0, 0, 0, -hd, 0, 0, hd, 0, h, 0];
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, d, 0, d / 2, h, d, 0, 0, 0, d / 2, h], 2));
  g.computeVertexNormals();
  return g;
}

export class MeshBatcher {
  private buckets = new Map<string, THREE.BufferGeometry[]>();
  private materials = new Map<string, THREE.Material>();

  constructor(private readonly makeMaterial: (key: string) => THREE.Material) {}

  add(
    geom: THREE.BufferGeometry,
    key: string,
    opts: {
      position?: [number, number, number];
      rotation?: [number, number, number];
      scale?: [number, number, number];
      tint?: Tint;
      shadeBottom?: number;
    } = {}
  ): void {
    const g = geom.index ? geom.toNonIndexed() : geom.clone();
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(...(opts.rotation ?? [0, 0, 0])));
    m.compose(new THREE.Vector3(...(opts.position ?? [0, 0, 0])), q, new THREE.Vector3(...(opts.scale ?? [1, 1, 1])));
    ensureColor(g, opts.tint ?? null, opts.shadeBottom ?? 0);
    g.applyMatrix4(m);
    if (!g.getAttribute("uv")) g.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array(g.getAttribute("position").count * 2), 2));
    if (!g.getAttribute("normal")) g.computeVertexNormals();
    for (const name of Object.keys(g.attributes)) if (!["position", "normal", "uv", "color"].includes(name)) g.deleteAttribute(name);
    const list = this.buckets.get(key) ?? [];
    list.push(g);
    this.buckets.set(key, list);
  }

  build(parent: THREE.Object3D, opts: { castShadow?: boolean | ((key: string) => boolean); receiveShadow?: boolean } = {}): Map<string, THREE.Mesh> {
    const out = new Map<string, THREE.Mesh>();
    for (const [key, list] of this.buckets) {
      if (!list.length) continue;
      const merged = mergeGeometries(list, false);
      list.forEach((g) => g.dispose());
      if (!merged) continue;
      let mat = this.materials.get(key);
      if (!mat) {
        mat = this.makeMaterial(key);
        this.materials.set(key, mat);
      }
      const mesh = new THREE.Mesh(merged, mat);
      const cs = opts.castShadow;
      mesh.castShadow = typeof cs === "function" ? cs(key) : cs ?? true;
      mesh.receiveShadow = opts.receiveShadow ?? true;
      mesh.name = `batch:${key}`;
      parent.add(mesh);
      out.set(key, mesh);
    }
    this.buckets.clear();
    return out;
  }
}
