/**
 * 별숲 섬(Starwood island) village layout — pure data, no three.js.
 * 24×24 tiles, x grows east, z grows south (toward the camera).
 * Spec §7.1; plan W3 Task 3.1.
 */
import type { ActivitySpot, VillageLocation, VillagePetInput } from "../../lib/contracts";
import type { PetCategory } from "../../lib/types";

export type TileKind = "grass" | "sand" | "path" | "water" | "bridge" | "flower" | "cliff";
export type HouseKind = "observatory" | "kitchen" | "weather" | "cottage" | "empty";

export interface TilePoint {
  x: number;
  z: number;
}

export interface VillageLot {
  lotId: number;
  /** north-west tile of the 3×3 house footprint */
  x: number;
  z: number;
  petId: number | null;
  houseKind: HouseKind;
  /** walkable tile right in front of the door (south of the footprint) */
  door: TilePoint;
  /** category this lot is reserved for first (null = any) */
  prefers: PetCategory | null;
}

export type DecorKind =
  | "tree"
  | "pine"
  | "bush"
  | "rock"
  | "lantern"
  | "bench"
  | "signpost"
  | "notice"
  | "fountain"
  | "telescope"
  | "picnic"
  | "hearth"
  | "crate"
  | "barrel"
  | "stone"
  | "reeds"
  | "shell"
  | "flowers"
  | "well"
  | "gardenbed";

export interface DecorItem {
  kind: DecorKind;
  /** tile-space position (tile centre = integer + 0.5) */
  x: number;
  z: number;
  variant: number;
  /** blocks the tile for walking */
  solid: boolean;
}

export interface VillageLayout {
  size: 24;
  tiles: TileKind[][];
  heights: number[][];
  lots: VillageLot[];
  spots: Record<VillageLocation, TilePoint>;
  /** tiles occupied by houses or solid decor (indexed [z][x]) */
  blocked: boolean[][];
  decor: DecorItem[];
  /** Village growth 0 (just founded, sparse) … 4 (full). See VILLAGE_MAX_LEVEL. */
  level: number;
}

export const VILLAGE_MAX_LEVEL = 4;

/**
 * Village growth (2026-12-10): the island starts plain and fills in as the user keeps going.
 * Tier = the first level a decor kind appears at. The notice board (한판) is always there.
 */
export const DECOR_TIER: Record<DecorKind, number> = {
  tree: 0,
  pine: 0,
  rock: 0,
  notice: 0,
  well: 0,
  gardenbed: 0,
  bush: 1,
  reeds: 1,
  shell: 1,
  flowers: 1,
  lantern: 1,
  bench: 2,
  signpost: 2,
  stone: 2,
  crate: 2,
  barrel: 2,
  picnic: 3,
  fountain: 2,
  hearth: 2,
  telescope: 2,
};

/** Share of trees kept per level (hash-picked, so the same trees stay as the village grows). */
const TREE_KEEP = [0.5, 0.65, 0.8, 0.92, 1];

/** Pure: decor visible at a growth level. */
export function decorForLevel(decor: DecorItem[], level: number): DecorItem[] {
  const lv = Math.max(0, Math.min(VILLAGE_MAX_LEVEL, Math.floor(level)));
  return decor.filter((d) => {
    if ((DECOR_TIER[d.kind] ?? 0) > lv) return false;
    if (d.kind === "tree" || d.kind === "pine" || d.kind === "bush") {
      return hash2(Math.floor(d.x * 7), Math.floor(d.z * 7), 77) < TREE_KEEP[lv];
    }
    return true;
  });
}

export const VILLAGE_SIZE = 24 as const;
export const HOUSE_W = 3;
export const HOUSE_D = 3;

/* ───────────────────────── static map ───────────────────────── */

interface LotSlot {
  x: number;
  z: number;
  prefers: PetCategory | null;
}

/** Display order: the first four are always shown. */
const LOT_SLOTS: readonly LotSlot[] = [
  { x: 3, z: 2, prefers: "saju" }, // plateau, next to the star deck
  { x: 11, z: 4, prefers: "meal" }, // north of the plaza: close to the plateau so two homes share one phone frame
  { x: 3, z: 14, prefers: null },
  { x: 19, z: 14, prefers: "weather" }, // south-east: open sky for the weather station
  { x: 19, z: 6, prefers: null }, // east bank
  { x: 7, z: 14, prefers: null },
];

const MIN_LOTS = 4;

const SPOTS: Record<VillageLocation, TilePoint> = {
  plaza: { x: 11, z: 13 },
  home: { x: 13, z: 10 },
  garden: { x: 6, z: 12 },
  observatory: { x: 8, z: 2 },
  kitchen: { x: 18, z: 12 },
};

/** Integer hash → [0,1). Deterministic across engines. */
export function hash2(x: number, z: number, seed = 0): number {
  let h = (x * 374761393 + z * 668265263 + seed * 2246822519) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = h ^ (h >>> 16);
  return ((h >>> 0) % 100000) / 100000;
}

function inIsland(x: number, z: number): boolean {
  const dx = (x + 0.5 - 12) / 11.4;
  const dz = (z + 0.5 - 11.6) / 10.9;
  const wob = 0.07 * Math.sin(x * 1.7 + z * 0.9) + 0.05 * Math.cos(z * 2.3 - x * 0.6);
  if (z < 1 || z > 22 || x < 1 || x > 22) return false;
  return Math.pow(Math.abs(dx), 2.4) + Math.pow(Math.abs(dz), 2.4) < 1 - wob;
}

/** River columns per row (two tiles wide, gentle meander). */
function riverCols(z: number): number[] {
  if (z <= 5) return [15, 16];
  if (z <= 13) return [16, 17];
  return [15, 16];
}

interface BaseMap {
  tiles: TileKind[][];
  heights: number[][];
  decor: DecorItem[];
}

let cachedBase: BaseMap | null = null;

function setRect(grid: TileKind[][], x0: number, z0: number, x1: number, z1: number, kind: TileKind, onlyLand = true): void {
  for (let z = z0; z <= z1; z++) {
    for (let x = x0; x <= x1; x++) {
      if (z < 0 || x < 0 || z >= VILLAGE_SIZE || x >= VILLAGE_SIZE) continue;
      const cur = grid[z][x];
      if (onlyLand && (cur === "water" || cur === "bridge")) continue;
      grid[z][x] = kind;
    }
  }
}

function buildBase(): BaseMap {
  if (cachedBase) return cachedBase;
  const N = VILLAGE_SIZE;
  const tiles: TileKind[][] = [];
  const heights: number[][] = [];
  for (let z = 0; z < N; z++) {
    tiles.push(new Array<TileKind>(N).fill("water"));
    heights.push(new Array<number>(N).fill(0));
  }
  const land = (x: number, z: number) => x >= 0 && z >= 0 && x < N && z < N && inIsland(x, z);

  for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) if (land(x, z)) tiles[z][x] = "grass";

  // Beaches: south rows and any coast tile in the southern half.
  for (let z = 0; z < N; z++) {
    for (let x = 0; x < N; x++) {
      if (tiles[z][x] !== "grass") continue;
      let coast = false;
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) if (!land(x + dx, z + dz)) coast = true;
      if (z >= 19 || (coast && z >= 12)) tiles[z][x] = "sand";
    }
  }

  // Plateau (height 1) in the north-west; seaward rim becomes rocky cliff.
  for (let z = 0; z <= 8; z++) {
    for (let x = 0; x <= 10; x++) {
      if (!land(x, z)) continue;
      heights[z][x] = 1;
      tiles[z][x] = "grass";
      let coast = false;
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) if (!land(x + dx, z + dz)) coast = true;
      if (coast && hash2(x, z, 3) < 0.55 && !(x === 8 && z <= 2)) tiles[z][x] = "cliff";
    }
  }

  // River.
  for (let z = 0; z < N; z++) for (const x of riverCols(z)) tiles[z][x] = "water";

  // Paths.
  setRect(tiles, 2, 11, 21, 11, "path"); // main east–west road
  setRect(tiles, 9, 9, 14, 14, "path"); // plaza
  setRect(tiles, 12, 7, 12, 8, "path"); // to the north-centre lot
  setRect(tiles, 4, 5, 8, 5, "path"); // plateau lane
  setRect(tiles, 8, 1, 8, 10, "path"); // star deck → stairs → road
  setRect(tiles, 20, 9, 20, 10, "path"); // east lot
  setRect(tiles, 4, 17, 20, 17, "path"); // south lane
  setRect(tiles, 11, 15, 12, 16, "path"); // plaza → south lane
  setRect(tiles, 11, 18, 11, 19, "path"); // south lane → beach
  // Bridges over the river (and a little pier into the sea).
  for (const z of [11, 17]) for (const x of riverCols(z)) tiles[z][x] = "bridge";
  for (let z = 20; z < N; z++) {
    if (tiles[z][11] === "water") tiles[z][11] = "bridge";
    if (z >= 22) break;
  }
  // Flower meadow (community garden) between the road and the south-west lots.
  setRect(tiles, 2, 12, 6, 13, "flower");
  setRect(tiles, 6, 12, 6, 12, "grass");
  setRect(tiles, 13, 18, 14, 19, "flower");
  setRect(tiles, 2, 6, 3, 7, "flower");

  const decor: DecorItem[] = [];
  const add = (kind: DecorKind, x: number, z: number, solid: boolean, variant = 0) =>
    decor.push({ kind, x, z, solid, variant });

  // Plaza furniture.
  add("fountain", 12, 12, true);
  add("notice", 10.5, 9.5, true);
  add("bench", 13.5, 9.5, true);
  add("bench", 9.5, 13.5, true, 1);
  add("signpost", 14.5, 10.5, true);
  add("telescope", 8.5, 1.5, true);
  // Picnic kitchen on the east bank.
  add("picnic", 19.5, 12.5, true);
  add("hearth", 21.5, 12.5, true);
  add("crate", 18.5, 13.5, true);
  add("barrel", 20.5, 13.2, true);
  // life-sim spots: community well and a raised garden bed in the flower meadow
  add("well", 14.5, 15.5, true);
  add("gardenbed", 3.5, 12.5, true);
  // Lanterns along the main road and lanes.
  for (const [x, z] of [
    [3.5, 10.5],
    [7.5, 10.5],
    [14.5, 14.5],
    [18.5, 10.5],
    [21.5, 10.5],
    [9.5, 8.5],
    [7.5, 4.5],
    [10.5, 16.5],
    [17.5, 16.5],
    [5.5, 18.5],
    [12.5, 18.5],
  ] as const)
    add("lantern", x, z, true);

  cachedBase = { tiles, heights, decor };
  return cachedBase;
}

/* ───────────────────────── pets → lots ───────────────────────── */

export function houseKindFor(category: PetCategory): HouseKind {
  if (category === "saju") return "observatory";
  if (category === "meal") return "kitchen";
  if (category === "weather") return "weather";
  return "cottage";
}

function assignLots(pets: readonly VillagePetInput[]): VillageLot[] {
  const sorted = [...pets].sort((a, b) => a.id - b.id);
  const count = Math.min(LOT_SLOTS.length, Math.max(MIN_LOTS, sorted.length + 1));
  const lots: VillageLot[] = LOT_SLOTS.slice(0, count).map((s, i) => ({
    lotId: i,
    x: s.x,
    z: s.z,
    petId: null,
    houseKind: "empty",
    door: { x: s.x + 1, z: s.z + HOUSE_D },
    prefers: s.prefers,
  }));
  const pending: VillagePetInput[] = [];
  // First pass: reserved lots for matching categories.
  for (const pet of sorted) {
    const lot = lots.find((l) => l.petId === null && l.prefers === pet.category);
    if (lot) {
      lot.petId = pet.id;
      lot.houseKind = houseKindFor(pet.category);
    } else pending.push(pet);
  }
  // Second pass: unreserved lots, then any free lot.
  for (const pet of pending) {
    const lot =
      lots.find((l) => l.petId === null && l.prefers === null) ?? lots.find((l) => l.petId === null);
    if (!lot) break; // more pets than lots: the rest live at the plaza
    lot.petId = pet.id;
    lot.houseKind = houseKindFor(pet.category);
  }
  return lots;
}

/* ───────────────────────── public API ───────────────────────── */

export function buildVillageLayout(pets: readonly VillagePetInput[], level: number = VILLAGE_MAX_LEVEL): VillageLayout {
  const base = buildBase();
  const N = VILLAGE_SIZE;
  const tiles = base.tiles.map((r) => [...r]);
  const heights = base.heights.map((r) => [...r]);
  const lots = assignLots(pets);
  const blocked: boolean[][] = [];
  for (let z = 0; z < N; z++) blocked.push(new Array<boolean>(N).fill(false));

  const decor: DecorItem[] = base.decor.map((d) => ({ ...d }));

  for (const lot of lots) {
    // Lots sit on plain grass with a doorstep path.
    setRect(tiles, lot.x, lot.z, lot.x + HOUSE_W - 1, lot.z + HOUSE_D - 1, "grass");
    if (tiles[lot.door.z][lot.door.x] !== "bridge") tiles[lot.door.z][lot.door.x] = "path";
    if (lot.houseKind !== "empty") {
      for (let z = lot.z; z < lot.z + HOUSE_D; z++) for (let x = lot.x; x < lot.x + HOUSE_W; x++) blocked[z][x] = true;
    }
  }

  const reserved = new Set<string>();
  const keyOf = (x: number, z: number) => `${x},${z}`;
  for (const lot of lots) {
    for (let z = lot.z - 1; z <= lot.z + HOUSE_D; z++)
      for (let x = lot.x - 1; x <= lot.x + HOUSE_W; x++) reserved.add(keyOf(x, z));
  }
  for (const s of Object.values(SPOTS)) reserved.add(keyOf(s.x, s.z));
  // keep the doorstep view clear: no trees in the three rows in front of any lot's door
  for (const lot of LOT_SLOTS)
    for (let z = lot.z + HOUSE_D + 1; z <= lot.z + HOUSE_D + 3; z++)
      for (let x = lot.x; x <= lot.x + 2; x++) reserved.add(keyOf(x, z));

  // Solid hand-placed decor.
  for (const d of decor) if (d.solid) blocked[Math.floor(d.z)][Math.floor(d.x)] = true;
  // The fountain is 2×2.
  blocked[11][11] = blocked[11][12] = blocked[12][11] = blocked[12][12] = true;

  // Scattered nature (deterministic): trees on grass away from paths/lots.
  const nearPath = (x: number, z: number) => {
    for (let dz = -1; dz <= 1; dz++)
      for (let dx = -1; dx <= 1; dx++) {
        const t = tiles[z + dz]?.[x + dx];
        if (t === "path" || t === "bridge") return true;
      }
    return false;
  };
  for (let z = 0; z < N; z++) {
    for (let x = 0; x < N; x++) {
      const t = tiles[z][x];
      const r = hash2(x, z, 11);
      const k = keyOf(x, z);
      if (t === "grass" && !reserved.has(k) && !blocked[z][x] && !nearPath(x, z)) {
        const edge = Math.hypot(x + 0.5 - 12, z + 0.5 - 11.6) > 7.5;
        if (r < (edge ? 0.78 : 0.34)) {
          const kind: DecorKind = heights[z][x] === 1 || (z < 6 && r < 0.3) ? "pine" : r < 0.12 ? "bush" : "tree";
          add(decor, kind, x + 0.5 + (hash2(x, z, 2) - 0.5) * 0.3, z + 0.5 + (hash2(x, z, 4) - 0.5) * 0.3, kind !== "bush", Math.floor(hash2(x, z, 9) * 3));
          if (kind !== "bush") blocked[z][x] = true;
          continue;
        }
      }
      if (t === "sand" && !reserved.has(k) && r < 0.12) add(decor, r < 0.05 ? "shell" : "rock", x + 0.3 + hash2(x, z, 5) * 0.4, z + 0.3 + hash2(x, z, 6) * 0.4, false, Math.floor(hash2(x, z, 8) * 3));
      if (t === "cliff") add(decor, "rock", x + 0.5, z + 0.5, true, 2);
    }
  }
  // Reeds along river banks.
  for (let z = 1; z < N - 3; z++) {
    for (const x of riverCols(z)) {
      for (const nx of [x - 1, x + 1]) {
        const t = tiles[z][nx];
        if ((t === "grass" || t === "sand") && !blocked[z][nx] && hash2(nx, z, 21) < 0.4 && !reserved.has(keyOf(nx, z)))
          add(decor, "reeds", nx + (nx < x ? 0.75 : 0.25), z + 0.5, false, Math.floor(hash2(nx, z, 22) * 2));
      }
    }
  }

  const lv = Math.max(0, Math.min(VILLAGE_MAX_LEVEL, Math.floor(level)));
  // flower beds bloom from level 1; before that they are plain grass
  if (lv < 1) for (const row of tiles) for (let x = 0; x < row.length; x++) if (row[x] === "flower") row[x] = "grass";
  const shown = decorForLevel(decor, lv);
  if (shown.length !== decor.length) {
    // hidden solid decor no longer blocks walking
    for (const d of decor) if (d.solid && !shown.includes(d)) blocked[Math.floor(d.z)][Math.floor(d.x)] = false;
    for (const d of shown) if (d.solid) blocked[Math.floor(d.z)][Math.floor(d.x)] = true;
    for (const lot of lots) {
      if (lot.houseKind === "empty") continue;
      for (let z = lot.z; z < lot.z + HOUSE_D; z++) for (let x = lot.x; x < lot.x + HOUSE_W; x++) blocked[z][x] = true;
    }
  }
  return { size: VILLAGE_SIZE, tiles, heights, lots, spots: { ...SPOTS }, blocked, decor: shown, level: lv };
}

function add(list: DecorItem[], kind: DecorKind, x: number, z: number, solid: boolean, variant = 0): void {
  list.push({ kind, x, z, solid, variant });
}

const WALKABLE: Record<TileKind, boolean> = {
  grass: true,
  sand: true,
  path: true,
  bridge: true,
  flower: true,
  water: false,
  cliff: false,
};

export function isWalkable(layout: VillageLayout, x: number, z: number): boolean {
  if (x < 0 || z < 0 || x >= layout.size || z >= layout.size) return false;
  return WALKABLE[layout.tiles[z][x]] && !layout.blocked[z][x];
}

function canStep(layout: VillageLayout, a: TilePoint, b: TilePoint): boolean {
  if (!isWalkable(layout, b.x, b.z)) return false;
  if (layout.heights[a.z][a.x] === layout.heights[b.z][b.x]) return true;
  // Height changes only on stairs (path ↔ path).
  return layout.tiles[a.z][a.x] === "path" && layout.tiles[b.z][b.x] === "path";
}

/** A* over 4-neighbour walkable tiles. Returns tiles from `from` to `to` inclusive, or [] if unreachable. */
export function findPath(layout: VillageLayout, from: TilePoint, to: TilePoint): TilePoint[] {
  const N = layout.size;
  const inB = (p: TilePoint) => p.x >= 0 && p.z >= 0 && p.x < N && p.z < N;
  if (!inB(from) || !inB(to)) return [];
  if (!isWalkable(layout, to.x, to.z)) return [];
  if (from.x === to.x && from.z === to.z) return [{ x: from.x, z: from.z }];

  const idx = (x: number, z: number) => z * N + x;
  const g = new Float64Array(N * N).fill(Infinity);
  const came = new Int32Array(N * N).fill(-1);
  const closed = new Uint8Array(N * N);
  const open: number[] = [];
  const f = new Float64Array(N * N).fill(Infinity);
  const h = (x: number, z: number) => Math.abs(x - to.x) + Math.abs(z - to.z);
  const start = idx(from.x, from.z);
  g[start] = 0;
  f[start] = h(from.x, from.z);
  open.push(start);
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  while (open.length) {
    let bi = 0;
    for (let i = 1; i < open.length; i++) if (f[open[i]] < f[open[bi]] || (f[open[i]] === f[open[bi]] && open[i] < open[bi])) bi = i;
    const cur = open.splice(bi, 1)[0];
    if (closed[cur]) continue;
    closed[cur] = 1;
    const cx = cur % N;
    const cz = (cur - cx) / N;
    if (cx === to.x && cz === to.z) {
      const out: TilePoint[] = [];
      let c = cur;
      while (c !== -1) {
        out.push({ x: c % N, z: Math.floor(c / N) });
        c = came[c];
      }
      return out.reverse();
    }
    for (const [dx, dz] of dirs) {
      const nx = cx + dx;
      const nz = cz + dz;
      if (nx < 0 || nz < 0 || nx >= N || nz >= N) continue;
      const ni = idx(nx, nz);
      if (closed[ni]) continue;
      // The start tile may be blocked (pet standing on a doorstep prop); only neighbours must be walkable.
      if (!canStep(layout, { x: cx, z: cz }, { x: nx, z: nz })) continue;
      // Prefer roads: grass/sand cost a bit more so pets follow paths.
      const t = layout.tiles[nz][nx];
      const cost = t === "path" || t === "bridge" ? 1 : 1.6;
      const ng = g[cur] + cost;
      if (ng < g[ni]) {
        g[ni] = ng;
        f[ni] = ng + h(nx, nz);
        came[ni] = cur;
        open.push(ni);
      }
    }
  }
  return [];
}

/* ───────────────────────── life-sim activity spots ───────────────────────── */


/** Village spots: where the pet stands and what it faces (tile space, centre = +0.5). */
const VILLAGE_SPOTS: Partial<Record<ActivitySpot, { stand: TilePoint; face: { x: number; z: number } }>> = {
  kitchen_stove: { stand: { x: 20, z: 12 }, face: { x: 21.5, z: 12.5 } }, // beside the outdoor hearth (pan stays visible)
  garden_bed: { stand: { x: 3, z: 13 }, face: { x: 3.5, z: 12.5 } },
  well: { stand: { x: 14, z: 16 }, face: { x: 14.5, z: 15.5 } },
  pier: { stand: { x: 11, z: 22 }, face: { x: 11.5, z: 24 } }, // end of the pier, looking out to sea
  bench: { stand: { x: 13, z: 10 }, face: { x: 13.5, z: 12 } },
  plaza_fountain: { stand: { x: 11, z: 13 }, face: { x: 12, z: 12 } },
  observatory_scope: { stand: { x: 8, z: 2 }, face: { x: 8.5, z: 0.5 } },
  beach: { stand: { x: 8, z: 20 }, face: { x: 8.5, z: 23 } },
  flower_field: { stand: { x: 5, z: 13 }, face: { x: 5.5, z: 14.5 } },
};

/** Village spots with a fixed place (room:* and door spots are resolved per pet). */
export const FIXED_VILLAGE_SPOTS = Object.keys(VILLAGE_SPOTS) as ActivitySpot[];

export function isRoomSpot(spot: string): boolean {
  return spot.startsWith("room:");
}

/** Nearest walkable tile to `t` (breadth-first), or null. */
export function nearestWalkable(layout: VillageLayout, t: TilePoint): TilePoint | null {
  if (isWalkable(layout, t.x, t.z)) return t;
  const seen = new Set<string>([`${t.x},${t.z}`]);
  const q: TilePoint[] = [t];
  while (q.length) {
    const c = q.shift()!;
    for (const [dx, dz] of [
      [0, 1],
      [1, 0],
      [-1, 0],
      [0, -1],
    ]) {
      const n = { x: c.x + dx, z: c.z + dz };
      const k = `${n.x},${n.z}`;
      if (seen.has(k) || n.x < 0 || n.z < 0 || n.x >= layout.size || n.z >= layout.size) continue;
      seen.add(k);
      if (isWalkable(layout, n.x, n.z)) return n;
      q.push(n);
    }
  }
  return null;
}

/**
 * Where a pet goes for an activity spot. Door spots use the given home/friend doorsteps
 * (standing one tile out, facing the door); room:* spots map to the pet's own doorstep
 * (the pet is "inside"); unknown spots fall back to the plaza.
 */
export function resolveVillageSpot(
  layout: VillageLayout,
  spot: ActivitySpot | string,
  ctx: { ownDoor?: TilePoint | null; friendDoor?: TilePoint | null } = {}
): { stand: TilePoint; face: { x: number; z: number } } {
  const door = spot === "friend_door" ? ctx.friendDoor : spot === "home_door" || isRoomSpot(spot) ? ctx.ownDoor : null;
  if (door) {
    const out = nearestWalkable(layout, { x: door.x, z: door.z + 1 }) ?? door;
    return { stand: out, face: { x: door.x + 0.5, z: door.z - 0.5 } };
  }
  const s = VILLAGE_SPOTS[spot as ActivitySpot];
  if (s) {
    const stand = nearestWalkable(layout, s.stand) ?? layout.spots.plaza;
    return { stand, face: s.face };
  }
  const p = layout.spots.plaza;
  return { stand: p, face: { x: p.x + 0.5, z: p.z + 2 } };
}

/** ASCII dump for debugging/tuning the map. */
export function layoutToAscii(layout: VillageLayout): string {
  const ch: Record<TileKind, string> = { grass: "g", sand: "s", path: "p", water: "~", bridge: "b", flower: "f", cliff: "c" };
  const lines: string[] = [];
  for (let z = 0; z < layout.size; z++) {
    let line = "";
    for (let x = 0; x < layout.size; x++) {
      let c = ch[layout.tiles[z][x]];
      if (layout.heights[z][x] === 1) c = c.toUpperCase();
      if (layout.blocked[z][x]) c = "#";
      const lot = layout.lots.find((l) => x >= l.x && x < l.x + HOUSE_W && z >= l.z && z < l.z + HOUSE_D);
      if (lot) c = String(lot.lotId);
      line += c;
    }
    lines.push(line);
  }
  return lines.join("\n");
}
