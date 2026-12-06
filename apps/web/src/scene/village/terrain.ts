/**
 * Terrain: one merged, atlas-textured mesh for every land column (tops + exposed sides,
 * per-vertex AO), stairs, bridges, and the stylised pixel water surface with shore foam.
 */
import * as THREE from "three";
import type { Season } from "../../lib/contracts";
import { hash2, VILLAGE_SIZE, type TileKind, type VillageLayout } from "./layout";
import { ATLAS, cellUv, getBuildTexture, getTerrainAtlas, pathCell, sandCell } from "./pixelArt";
import { patchWorldMaterial, type WorldUniforms } from "./worldShader";
import { MeshBatcher, worldBox } from "./batch";

export const WATER_Y = -0.3;
export const HEIGHT_MIN = -0.5;
export const HEIGHT_MAX = 1.5;
const BOTTOM_Y = -0.75;
const HALF = VILLAGE_SIZE / 2;

/** Tile (x,z) → world centre. */
export function tileToWorld(x: number, z: number): { x: number; z: number } {
  return { x: x + 0.5 - HALF, z: z + 0.5 - HALF };
}
export function worldToTile(wx: number, wz: number): { x: number; z: number } {
  return { x: Math.floor(wx + HALF), z: Math.floor(wz + HALF) };
}

export function isPlaza(x: number, z: number): boolean {
  return x >= 9 && x <= 14 && z >= 9 && z <= 14;
}

export function topY(layout: VillageLayout, x: number, z: number): number {
  if (x < 0 || z < 0 || x >= layout.size || z >= layout.size) return BOTTOM_Y;
  const t = layout.tiles[z][x];
  if (t === "water" || t === "bridge") return BOTTOM_Y;
  if (layout.heights[z][x] === 1) return 1;
  if (t === "sand") return -0.125;
  return 0;
}

/** Stairs: a height-0 path tile whose neighbour is a height-1 path. Returns the up direction. */
export function stairDir(layout: VillageLayout, x: number, z: number): [number, number] | null {
  if (layout.tiles[z]?.[x] !== "path" || layout.heights[z][x] !== 0) return null;
  for (const [dx, dz] of [
    [0, -1],
    [0, 1],
    [1, 0],
    [-1, 0],
  ] as const) {
    const nx = x + dx;
    const nz = z + dz;
    if (layout.tiles[nz]?.[nx] === "path" && layout.heights[nz][nx] === 1) return [dx, dz];
  }
  return null;
}

/** Walking surface height at a world position (stairs ramp, bridges sit on the deck). */
export function surfaceY(layout: VillageLayout, wx: number, wz: number): number {
  const { x, z } = worldToTile(wx, wz);
  if (x < 0 || z < 0 || x >= layout.size || z >= layout.size) return 0;
  const t = layout.tiles[z][x];
  if (t === "bridge") return 0.06;
  const sd = stairDir(layout, x, z);
  if (sd) {
    const c = tileToWorld(x, z);
    const along = (wx - c.x) * sd[0] + (wz - c.z) * sd[1]; // -0.5..0.5
    return Math.max(0, Math.min(1, along + 0.5));
  }
  return Math.max(0, topY(layout, x, z));
}

type Family = "grass" | "sand" | "path" | "water" | "cliff";
function family(t: TileKind | undefined): Family {
  if (t === "flower" || t === "grass") return "grass";
  if (t === "bridge" || t === "water" || t === undefined) return "water";
  return t as Family;
}

export interface TerrainBuild {
  group: THREE.Group;
  waterMaterial: THREE.ShaderMaterial;
  heightMap: THREE.DataTexture;
  setSeason(season: Season): void;
  dispose(): void;
}

/** Pure height + openness map (24×24 RGBA) for GPU rain splash placement. */
export function buildHeightMapData(layout: VillageLayout): { data: Uint8Array; size: number } {
  const N = layout.size;
  const data = new Uint8Array(N * N * 4);
  for (let z = 0; z < N; z++) {
    for (let x = 0; x < N; x++) {
      const t = layout.tiles[z][x];
      let y: number;
      if (t === "water") y = WATER_Y + 0.02;
      else if (t === "bridge") y = 0.08;
      else if (t === "sand") y = -0.105;
      else if (stairDir(layout, x, z)) y = 0.52;
      else y = topY(layout, x, z) + 0.02;
      const norm = Math.max(0, Math.min(1, (y - HEIGHT_MIN) / (HEIGHT_MAX - HEIGHT_MIN)));
      const open = !layout.blocked[z][x] || t === "water" || t === "bridge" ? 255 : 0;
      const i = (z * N + x) * 4;
      data[i] = Math.round(norm * 255);
      data[i + 1] = open;
      data[i + 2] = 0;
      data[i + 3] = 255;
    }
  }
  return { data, size: N };
}

export function buildHeightMapTexture(layout: VillageLayout): THREE.DataTexture {
  const { data, size } = buildHeightMapData(layout);
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

export function buildTerrain(layout: VillageLayout, uniforms: WorldUniforms, emptyLots: { x: number; z: number }[]): TerrainBuild {
  const group = new THREE.Group();
  group.name = "terrain";
  const N = layout.size;
  const pos: number[] = [];
  const nor: number[] = [];
  const uvs: number[] = [];
  const col: number[] = [];
  const sandAttr: number[] = [];

  const soilTiles = new Set<string>();
  for (const lot of emptyLots) for (let z = lot.z; z < lot.z + 3; z++) for (let x = lot.x; x < lot.x + 3; x++) soilTiles.add(`${x},${z}`);

  const pushQuad = (
    a: number[],
    b: number[],
    c: number[],
    d: number[],
    n: number[],
    cell: number,
    vRange: [number, number] = [0, 1],
    shade: [number, number, number, number] = [1, 1, 1, 1],
    rotate = 0,
    isSand = 0
  ) => {
    const [u0, v0c, u1, v1c] = cellUv(cell);
    const vh = v1c - v0c;
    const vb = v0c + vh * vRange[0];
    const vt = v0c + vh * vRange[1];
    // a=bottom-left, b=bottom-right, c=top-right, d=top-left (in face space)
    let quv = [
      [u0, vb],
      [u1, vb],
      [u1, vt],
      [u0, vt],
    ];
    for (let r = 0; r < rotate; r++) quv = [quv[1], quv[2], quv[3], quv[0]];
    const verts = [a, b, c, a, c, d];
    const vuv = [quv[0], quv[1], quv[2], quv[0], quv[2], quv[3]];
    const vs = [shade[0], shade[1], shade[2], shade[0], shade[2], shade[3]];
    for (let i = 0; i < 6; i++) {
      pos.push(...verts[i]);
      nor.push(...n);
      uvs.push(...vuv[i]);
      col.push(vs[i], vs[i], vs[i]);
      sandAttr.push(isSand);
    }
  };

  const tileTopCell = (x: number, z: number): number => {
    const t = layout.tiles[z][x];
    const r = hash2(x, z, 77);
    if (soilTiles.has(`${x},${z}`)) return ATLAS.soil;
    if (t === "flower") return ATLAS.flower[Math.floor(r * ATLAS.flower.length)];
    if (t === "cliff") return ATLAS.cliffTop[Math.floor(r * 2)];
    if (t === "grass") return ATLAS.grass[Math.floor(r * ATLAS.grass.length)];
    const fam = family(t);
    let mask = 0;
    const dirs: [number, number, number][] = [
      [0, -1, 1],
      [1, 0, 2],
      [0, 1, 4],
      [-1, 0, 8],
    ];
    for (const [dx, dz, bit] of dirs) {
      const nt = layout.tiles[z + dz]?.[x + dx];
      const nf = family(nt);
      const sameLevel = layout.heights[z + dz]?.[x + dx] === layout.heights[z][x];
      if (fam === "path" && nf === "grass" && sameLevel) mask |= bit;
      if (fam === "sand" && (nf === "grass" || nf === "cliff")) mask |= bit;
    }
    if (t === "path" && isPlaza(x, z)) return ATLAS.plazaStone[Math.floor(r * 2)];
    if (t === "path") return pathCell(mask);
    if (t === "sand") return sandCell(mask);
    return ATLAS.grass[0];
  };

  for (let z = 0; z < N; z++) {
    for (let x = 0; x < N; x++) {
      const t = layout.tiles[z][x];
      if (t === "water" || t === "bridge") continue;
      const c = tileToWorld(x, z);
      const x0 = c.x - 0.5;
      const x1 = c.x + 0.5;
      const z0 = c.z - 0.5;
      const z1 = c.z + 0.5;
      const T = topY(layout, x, z);
      const stairs = stairDir(layout, x, z);

      // AO on top corners: darken where a neighbour is higher.
      const higher = (dx: number, dz: number) => topY(layout, x + dx, z + dz) > T + 0.01 && !stairDir(layout, x + dx, z + dz);
      const ao = (cx: number, cz: number) => {
        let k = 1;
        if (higher(cx, 0)) k -= 0.2;
        if (higher(0, cz)) k -= 0.2;
        if (higher(cx, cz)) k -= 0.08;
        return Math.max(0.6, k);
      };
      if (!stairs) {
        const rot = t === "grass" || t === "flower" ? Math.floor(hash2(x, z, 5) * 4) : 0;
        pushQuad(
          [x0, T, z1],
          [x1, T, z1],
          [x1, T, z0],
          [x0, T, z0],
          [0, 1, 0],
          tileTopCell(x, z),
          [0, 1],
          [ao(-1, 1), ao(1, 1), ao(1, -1), ao(-1, -1)],
          rot,
          t === "sand" ? 1 : 0
        );
      } else {
        // four steps rising toward the plateau
        const [dx, dz] = stairs;
        for (let k = 0; k < 4; k++) {
          const yTop = (k + 1) * 0.25;
          // slab from s0..s1 along the up direction (-0.5..0.5)
          const s0 = -0.5 + k * 0.25;
          const s1 = 0.5;
          const corner = (along: number, across: number): number[] => {
            // along axis = (dx,dz); across axis perpendicular
            const ax = dx;
            const az = dz;
            const px = -az;
            const pz = ax;
            return [c.x + ax * along + px * across, yTop, c.z + az * along + pz * across];
          };
          // tread (top of this step, only the exposed 0.25 strip)
          const a = corner(s0, -0.5);
          const b = corner(s0, 0.5);
          const cc = corner(s0 + 0.25, 0.5);
          const d = corner(s0 + 0.25, -0.5);
          pushQuad(a, b, cc, d, [0, 1, 0], ATLAS.stairs, [0.75 - k * 0.25, 1 - k * 0.25]);
          // riser facing down-stairs
          const ra = [a[0], yTop - 0.25, a[2]];
          const rb = [b[0], yTop - 0.25, b[2]];
          const flip = dx + dz > 0; // keep CCW toward -dir
          if (flip) pushQuad(ra, rb, b, a, [-dx, 0, -dz], ATLAS.sideCliff[0], [0.75, 1]);
          else pushQuad(rb, ra, a, b, [-dx, 0, -dz], ATLAS.sideCliff[0], [0.75, 1]);
          void s1;
        }
        // side walls of the stair block (stone)
        for (const side of [-0.5, 0.5]) {
          const px = -dz;
          const pz = dx;
          const n = [px * Math.sign(side), 0, pz * Math.sign(side)];
          for (let k = 0; k < 4; k++) {
            const y1 = (k + 1) * 0.25;
            const s0 = -0.5 + k * 0.25;
            const p0 = [c.x + dx * s0 + px * side, 0, c.z + dz * s0 + pz * side];
            const p1 = [c.x + dx * 0.5 + px * side, 0, c.z + dz * 0.5 + pz * side];
            const q = [p0, p1, [p1[0], y1, p1[2]], [p0[0], y1, p0[2]]];
            const ccw = (side > 0) === (dx + dz > 0) ? q : [q[1], q[0], q[3], q[2]];
            pushQuad(ccw[0], ccw[1], ccw[2], ccw[3], n, ATLAS.sideCliff[1], [0, 0.25]);
          }
        }
      }

      // Exposed sides.
      const sides: { dx: number; dz: number; a: number[]; b: number[]; n: number[] }[] = [
        { dx: 0, dz: 1, a: [x0, 0, z1], b: [x1, 0, z1], n: [0, 0, 1] },
        { dx: 1, dz: 0, a: [x1, 0, z1], b: [x1, 0, z0], n: [1, 0, 0] },
        { dx: 0, dz: -1, a: [x1, 0, z0], b: [x0, 0, z0], n: [0, 0, -1] },
        { dx: -1, dz: 0, a: [x0, 0, z0], b: [x0, 0, z1], n: [-1, 0, 0] },
      ];
      for (const s of sides) {
        const nb = topY(layout, x + s.dx, z + s.dz);
        const nbStairs = stairDir(layout, x + s.dx, z + s.dz);
        const bottom = nbStairs ? Math.max(nb, 0) : nb;
        if (bottom >= T - 0.001) continue;
        if (stairs) continue;
        const high = layout.heights[z][x] === 1;
        const fam = family(t);
        let remaining = T - bottom;
        let yTop = T;
        let first = true;
        while (remaining > 0.001) {
          const hseg = Math.min(1, remaining);
          const yBot = yTop - hseg;
          let cell: number;
          if (fam === "sand") cell = ATLAS.sideSand;
          else if (first) cell = t === "path" ? ATLAS.sidePathLip : high ? ATLAS.sideCliffLip : ATLAS.sideLip;
          else cell = high || yBot < -0.2 ? ATLAS.sideCliff[Math.floor(hash2(x, z, 9) * 2)] : ATLAS.sideDirt;
          const shTop = 1 - Math.max(0, (T - yTop) * 0.18);
          const shBot = Math.max(0.55, 1 - Math.max(0, (T - yBot) * 0.18) - (yBot < WATER_Y ? 0.2 : 0));
          pushQuad(
            [s.a[0], yBot, s.a[2]],
            [s.b[0], yBot, s.b[2]],
            [s.b[0], yTop, s.b[2]],
            [s.a[0], yTop, s.a[2]],
            s.n,
            cell,
            [1 - hseg, 1],
            [shBot, shBot, shTop, shTop],
            0,
            fam === "sand" ? 1 : 0
          );
          remaining -= hseg;
          yTop = yBot;
          first = false;
        }
      }
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geom.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  geom.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geom.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  geom.setAttribute("aSand", new THREE.Float32BufferAttribute(sandAttr, 1));
  geom.computeBoundingSphere();
  const terrainMat = patchWorldMaterial(
    new THREE.MeshLambertMaterial({ map: getTerrainAtlas(), vertexColors: true, side: THREE.DoubleSide }),
    uniforms,
    { cloud: true }
  );
  // Keep beach sand distinct from snowy grass under winter snow (without modifying worldShader.ts)
  const prevTerrainCompile = terrainMat.onBeforeCompile;
  terrainMat.onBeforeCompile = (shader, renderer) => {
    prevTerrainCompile?.call(terrainMat, shader, renderer);
    shader.vertexShader = "attribute float aSand;\nvarying float vSand;\n" + shader.vertexShader.replace(
      "#include <begin_vertex>",
      "#include <begin_vertex>\nvSand = aSand;"
    );
    shader.fragmentShader =
      "varying float vSand;\n" +
      shader.fragmentShader
        .replace("uSnowCover * 1.35", "uSnowCover * mix(1.35, 0.48, vSand)")
        .replace("cover * 0.84", "cover * mix(0.84, 0.28, vSand)");
  };
  terrainMat.customProgramCacheKey = () => "vg-terrain-sand-v4";
  const terrain = new THREE.Mesh(geom, terrainMat);
  terrain.receiveShadow = true;
  terrain.castShadow = true;
  terrain.name = "terrain-mesh";
  group.add(terrain);

  // Bridges & pier.
  const woodBatch = new MeshBatcher((key) =>
    patchWorldMaterial(new THREE.MeshLambertMaterial({ map: getBuildTexture(key === "wood" ? "planks" : "plankWall"), vertexColors: true }), uniforms, { cloud: true })
  );
  for (let z = 0; z < N; z++) {
    for (let x = 0; x < N; x++) {
      if (layout.tiles[z][x] !== "bridge") continue;
      const c = tileToWorld(x, z);
      const ew = family(layout.tiles[z][x - 1]) !== "water" || family(layout.tiles[z][x + 1]) !== "water" || layout.tiles[z][x - 1] === "bridge" || layout.tiles[z][x + 1] === "bridge";
      const along = ew ? [1, 0] : [0, 1];
      // deck
      woodBatch.add(worldBox(ew ? 1.0 : 0.94, 0.1, ew ? 0.94 : 1.0), ew ? "wood" : "woodV", { position: [c.x, 0.01, c.z], tint: hash2(x, z, 1) < 0.5 ? "#ffffff" : "#efe4d6" });
      // support beam under deck
      woodBatch.add(worldBox(ew ? 1 : 0.14, 0.14, ew ? 0.14 : 1), "woodV", { position: [c.x, -0.1, c.z], tint: "#8a7a6a" });
      // rails on both long sides + posts
      for (const s of [-1, 1]) {
        const ox = along[1] * s * 0.44;
        const oz = along[0] * s * 0.44;
        woodBatch.add(worldBox(ew ? 1 : 0.08, 0.07, ew ? 0.08 : 1), "woodV", { position: [c.x + ox, 0.36, c.z + oz] });
        woodBatch.add(worldBox(0.1, 0.42, 0.1), "woodV", { position: [c.x + ox - along[0] * 0.4, 0.2, c.z + oz - along[1] * 0.4], shadeBottom: 0.4 });
        // stilts down into the water
        woodBatch.add(worldBox(0.12, 0.6, 0.12), "woodV", { position: [c.x + ox - along[0] * 0.4, -0.35, c.z + oz - along[1] * 0.4], tint: "#7d6a58", shadeBottom: 0.6 });
      }
    }
  }
  woodBatch.build(group);

  // Water.
  const waterMaterial = buildWaterMaterial(layout, uniforms);
  const waterGeom = new THREE.PlaneGeometry(160, 160, 1, 1);
  waterGeom.rotateX(-Math.PI / 2);
  const water = new THREE.Mesh(waterGeom, waterMaterial);
  water.position.y = WATER_Y;
  water.name = "water";
  water.renderOrder = -1;
  group.add(water);

  const heightMap = buildHeightMapTexture(layout);

  return {
    group,
    waterMaterial,
    heightMap,
    setSeason(season: Season) {
      const next = getTerrainAtlas(season);
      if (terrainMat.map !== next) terrainMat.map = next;
    },
    dispose() {
      group.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.geometry.dispose();
          const m = o.material as THREE.Material;
          m.dispose();
        }
      });
      (waterMaterial.uniforms.uShore.value as THREE.Texture).dispose();
      heightMap.dispose();
    },
  };
}

/* ───────────────────────── water ───────────────────────── */

const SHORE_RES = 8; // texels per tile
const SHORE_SPAN = 40; // world units covered by the shore texture

function buildShoreTexture(layout: VillageLayout): THREE.DataTexture {
  const S = SHORE_SPAN * SHORE_RES;
  const mask = new Float32Array(S * S);
  const off = (SHORE_SPAN - layout.size) / 2;
  for (let j = 0; j < S; j++)
    for (let i = 0; i < S; i++) {
      const tx = Math.floor(i / SHORE_RES - off);
      const tz = Math.floor(j / SHORE_RES - off);
      const t = layout.tiles[tz]?.[tx];
      mask[j * S + i] = t && t !== "water" && t !== "bridge" ? 1 : 0;
    }
  // separable box blur, 3 passes → soft distance-to-shore field
  const tmp = new Float32Array(S * S);
  const R = 5;
  for (let pass = 0; pass < 3; pass++) {
    for (let j = 0; j < S; j++)
      for (let i = 0; i < S; i++) {
        let s = 0;
        for (let k = -R; k <= R; k++) s += mask[j * S + Math.min(S - 1, Math.max(0, i + k))];
        tmp[j * S + i] = s / (2 * R + 1);
      }
    for (let j = 0; j < S; j++)
      for (let i = 0; i < S; i++) {
        let s = 0;
        for (let k = -R; k <= R; k++) s += tmp[Math.min(S - 1, Math.max(0, j + k)) * S + i];
        mask[j * S + i] = Math.max(mask[j * S + i] * (pass === 0 ? 1 : 0), s / (2 * R + 1));
      }
  }
  const data = new Uint8Array(S * S * 4);
  for (let k = 0; k < S * S; k++) {
    const v = Math.round(Math.min(1, mask[k]) * 255);
    data[k * 4] = v;
    data[k * 4 + 1] = v;
    data[k * 4 + 2] = v;
    data[k * 4 + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

function buildWaterMaterial(layout: VillageLayout, uniforms: WorldUniforms): THREE.ShaderMaterial {
  const mat = new THREE.ShaderMaterial({
    fog: true,
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uShore: { value: buildShoreTexture(layout) },
        uDeep: { value: new THREE.Color("#2b7fb0") },
        uMid: { value: new THREE.Color("#3fa6c8") },
        uShallow: { value: new THREE.Color("#7fd6d2") },
        uFoam: { value: new THREE.Color("#f2fbff") },
        uGlint: { value: new THREE.Color("#ffffff") },
        uSpan: { value: SHORE_SPAN },
        uDensity: { value: 16 },
        uRain: { value: 0 },
        uMist: { value: 0 },
      },
    ]),
    vertexShader: /* glsl */ `
      #include <fog_pars_vertex>
      varying vec3 vWorld;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorld = wp.xyz;
        vec4 mvPosition = viewMatrix * wp;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <fog_pars_fragment>
      uniform sampler2D uShore;
      uniform vec3 uDeep, uMid, uShallow, uFoam, uGlint;
      uniform float uSpan;
      uniform float uTime;
      uniform float uDensity;
      uniform float uRain;
      uniform float uMist;
      varying vec3 vWorld;
      float h21(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main() {
        vec2 p = floor(vWorld.xz * uDensity) / uDensity + 0.5 / uDensity; // pixel-snap to the render density
        vec2 suv = (p + uSpan * 0.5) / uSpan;
        float s = (suv.x < 0.0 || suv.y < 0.0 || suv.x > 1.0 || suv.y > 1.0) ? 0.0 : texture2D(uShore, suv).r;
        // depth bands (posterised)
        float shallow = smoothstep(0.02, 0.42, s);
        vec3 col = mix(uDeep, uMid, step(0.06, s));
        col = mix(col, uShallow, step(0.3, s));
        // gentle wave stripes
        float wave = sin(p.y * 2.1 + sin(p.x * 0.45 + uTime * 0.5) * 1.6 + uTime * 0.8) * sin(p.x * 0.37 + p.y * 0.2);
        col += step(0.9, wave) * 0.05 * (1.0 - shallow);
        // foam rings that breathe toward the shore
        float ring = fract(s * 3.0 - uTime * 0.22);
        float foam = step(0.18, s) * step(s, 0.62) * step(0.86, ring);
        float edge = step(0.5, s) * step(s, 0.9);
        col = mix(col, uFoam, max(foam * 0.85, edge * (0.55 + 0.45 * step(0.5, h21(floor(p * 4.0) + floor(uTime * 2.0))))));
        // sparkles (shore & river channels only — no open-ocean confetti)
        vec2 cell = floor(p * 4.0);
        float g = h21(cell + floor(uTime * 1.3) * 7.13);
        float nearShore = smoothstep(0.03, 0.16, s) * (1.0 - edge);
        float tw = step(0.994, g) * nearShore;
        col = mix(col, uGlint, tw * 0.85);
        // rain: tiny pixel ripple rings popping up across the surface
        if (uRain > 0.01) {
          vec2 rc = floor(p * 3.0);
          float rh = h21(rc);
          float ph = fract(uTime * 1.3 + rh * 7.0);
          float live = step(1.0 - uRain * 0.28, h21(rc + floor(uTime * 1.3 + rh * 7.0)));
          vec2 lp = fract(p * 3.0) - 0.5;
          float r = length(lp);
          float ring = step(abs(r - ph * 0.45), 0.06) * (1.0 - ph);
          col = mix(col, uFoam, ring * live * 0.5);
          col *= 1.0 - uRain * 0.12;
        }
        // fog: a low, banded mist lying on the water
        if (uMist > 0.01) {
          float band = 0.55 + 0.45 * step(0.5, fract(p.y * 0.35 + sin(p.x * 0.3 + uTime * 0.15) * 0.6));
          col = mix(col, vec3(0.80, 0.84, 0.88), uMist * 0.55 * band);
        }
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `,
  });
  mat.uniforms.uTime = uniforms.uTime;
  return mat;
}
