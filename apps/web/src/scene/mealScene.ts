/**
 * 식단 펫 방 연출.
 *  - 워터 디스펜서 위 물 게이지 (오늘 마신 잔 / 목표 잔)
 *  - 물 기록 → 펫이 디스펜서 앞으로 걸어가 꿀꺽꿀꺽
 *  - 끼니 기록 → 밥상(tea_table)에 도트 음식이 차려지고 펫이 걸어가 하나씩 먹음
 * 8×8 방 타일 위에서 BFS로 빈 타일만 지나가는 경로를 만든다.
 */
import * as THREE from "three";
import type { PetActor } from "./petBillboard";
import { configurePixelTexture } from "./textures";

export const WATER_FURNITURE_ID = "water_station";
export const TABLE_FURNITURE_ID = "tea_table";

const GRID = 8;
const tileToWorld = (i: number) => i - 3.5;
const worldToTile = (v: number) => Math.max(0, Math.min(GRID - 1, Math.floor(v + 4)));
const key = (x: number, z: number) => `${x},${z}`;

/* ───────────── 경로 ───────────── */

/**
 * 시작 위치에서 goal 타일(가구) 옆 빈 칸까지 4방향 BFS.
 * 도착 칸은 가구 정면(preferDir)을 먼저 고른다. 경로가 없으면 null.
 */
export function planPathToFurniture(
  from: { x: number; z: number },
  goal: { gx: number; gz: number },
  blocked: ReadonlySet<string>,
  preferDir: [number, number] = [0, 1]
): { waypoints: { x: number; z: number }[]; face: { x: number; z: number } } | null {
  const dirs: [number, number][] = [preferDir, [0, 1], [1, 0], [-1, 0], [0, -1]];
  const targets: string[] = [];
  for (const [dx, dz] of dirs) {
    const tx = goal.gx + dx;
    const tz = goal.gz + dz;
    if (tx < 0 || tz < 0 || tx >= GRID || tz >= GRID) continue;
    const k = key(tx, tz);
    if (!blocked.has(k) && !targets.includes(k)) targets.push(k);
  }
  if (targets.length === 0) return null;

  const sx = worldToTile(from.x);
  const sz = worldToTile(from.z);
  const prev = new Map<string, string | null>([[key(sx, sz), null]]);
  const queue: [number, number][] = [[sx, sz]];
  let reached: string | null = null;
  // 우선순위: 정면 칸에 닿으면 바로, 아니면 처음 닿은 옆 칸
  const goalSet = new Set(targets);
  let firstReached: string | null = null;
  while (queue.length) {
    const [cx, cz] = queue.shift()!;
    const ck = key(cx, cz);
    if (goalSet.has(ck)) {
      if (ck === targets[0]) {
        reached = ck;
        break;
      }
      firstReached ??= ck;
    }
    for (const [dx, dz] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const nx = cx + dx;
      const nz = cz + dz;
      if (nx < 0 || nz < 0 || nx >= GRID || nz >= GRID) continue;
      const nk = key(nx, nz);
      if (prev.has(nk) || blocked.has(nk)) continue;
      prev.set(nk, ck);
      queue.push([nx, nz]);
    }
  }
  reached ??= firstReached;
  if (!reached) return null;

  const tiles: string[] = [];
  for (let k: string | null = reached; k; k = prev.get(k) ?? null) tiles.unshift(k);
  const waypoints = tiles.slice(1).map((k) => {
    const [x, z] = k.split(",").map(Number);
    return { x: tileToWorld(x), z: tileToWorld(z) };
  });
  // 마지막 칸에서 가구 쪽으로 살짝 다가선다 (붙어 서기)
  const [ex, ez] = reached.split(",").map(Number);
  const fx = tileToWorld(goal.gx);
  const fz = tileToWorld(goal.gz);
  const last = { x: tileToWorld(ex) + (fx - tileToWorld(ex)) * 0.28, z: tileToWorld(ez) + (fz - tileToWorld(ez)) * 0.28 };
  waypoints.push(last);
  return { waypoints, face: { x: fx, z: fz } };
}

/* ───────────── 도트 음식 ───────────── */

export type FoodSpriteKind =
  | "rice"
  | "donburi"
  | "bibim"
  | "stew_red"
  | "stew_brown"
  | "soup_clear"
  | "ramen"
  | "jjajang"
  | "jjamppong"
  | "kimbap"
  | "onigiri"
  | "tteok"
  | "salad"
  | "kimchi"
  | "chicken"
  | "cutlet"
  | "burger"
  | "pizza"
  | "sandwich"
  | "egg_fried"
  | "egg_boiled"
  | "tofu"
  | "banana"
  | "apple"
  | "sweetpotato"
  | "yogurt"
  | "milk"
  | "coffee"
  | "latte"
  | "soda"
  | "shake"
  | "chips"
  | "icecream"
  | "bar"
  | "meat"
  | "plate";

const SPRITE_RULES: [RegExp, FoodSpriteKind][] = [
  // 더 구체적인 이름을 먼저 (삼각김밥 → 김밥보다 먼저, 감자칩 → 감자보다 먼저)
  [/삼각|주먹밥/, "onigiri"],
  [/칩|과자/, "chips"],
  [/오트밀|죽/, "rice"],
  [/짜장|자장/, "jjajang"],
  [/짬뽕/, "jjamppong"],
  [/라면|국수|면|우동|파스타/, "ramen"],
  [/비빔밥/, "bibim"],
  [/덮밥|도시락|카레|오므라이스/, "donburi"],
  [/김치찌개|순두부|부대|육개장|짬/, "stew_red"],
  [/된장|찌개|탕/, "stew_brown"],
  [/국|수프|스프/, "soup_clear"],
  [/김밥/, "kimbap"],
  [/떡볶이|떡뽁이/, "tteok"],
  [/깍두기|김치/, "kimchi"],
  [/샐러드|채소|야채/, "salad"],
  [/치킨/, "chicken"],
  [/돈까스|돈가스|커틀릿/, "cutlet"],
  [/버거/, "burger"],
  [/피자/, "pizza"],
  [/샌드위치|토스트|빵/, "sandwich"],
  [/후라이|프라이/, "egg_fried"],
  [/계란|달걀/, "egg_boiled"],
  [/두부/, "tofu"],
  [/바나나우유/, "milk"],
  [/바나나/, "banana"],
  [/사과|과일/, "apple"],
  [/고구마|감자/, "sweetpotato"],
  [/요거트|요구르트/, "yogurt"],
  [/라떼/, "latte"],
  [/커피|아메리카노/, "coffee"],
  [/콜라|사이다|탄산|주스/, "soda"],
  [/쉐이크|프로틴\s*음료/, "shake"],
  [/우유/, "milk"],
  [/아이스크림/, "icecream"],
  [/바$|프로틴바|단백질바/, "bar"],
  [/제육|고기|닭가슴|불고기|삼겹/, "meat"],
  [/밥/, "rice"],
];

export function spriteKindForFood(name: string): FoodSpriteKind {
  for (const [re, kind] of SPRITE_RULES) if (re.test(name)) return kind;
  return "plate";
}

type Px = (x: number, y: number, w: number, h: number, c: string) => void;

const C = {
  plate: "#eef1f4",
  plateShade: "#b9c2cc",
  bowl: "#f2efe8",
  bowlShade: "#c7beb0",
  rice: "#fbfaf4",
  riceShade: "#e3ded0",
  outline: "#2b2f3a",
};

function bowl(px: Px, inner: string, innerShade?: string) {
  px(3, 8, 10, 1, C.outline);
  px(2, 9, 12, 1, C.outline);
  px(3, 9, 10, 1, inner);
  if (innerShade) px(4, 9, 3, 1, innerShade);
  px(2, 10, 12, 3, C.bowl);
  px(3, 13, 10, 1, C.bowlShade);
  px(5, 14, 6, 1, C.bowlShade);
  px(2, 10, 1, 3, C.outline);
  px(13, 10, 1, 3, C.outline);
}

function plate(px: Px) {
  px(2, 12, 12, 1, C.plate);
  px(1, 13, 14, 1, C.plate);
  px(2, 14, 12, 1, C.plateShade);
}

function cup(px: Px, body: string, liquid: string, lid = false) {
  px(5, 4, 6, 1, lid ? "#ffffff" : liquid);
  px(4, 5, 8, 9, body);
  px(5, 5, 6, 2, liquid);
  px(4, 14, 8, 1, C.outline);
  px(3, 5, 1, 9, C.outline);
  px(12, 5, 1, 9, C.outline);
  if (lid) px(4, 3, 8, 1, "#ffffff");
}

/** 16×16 도트 음식 그림. */
export function drawFoodSprite(kind: FoodSpriteKind): HTMLCanvasElement {
  const cv = document.createElement("canvas");
  cv.width = 16;
  cv.height = 16;
  const ctx = cv.getContext("2d");
  if (!ctx) return cv;
  ctx.imageSmoothingEnabled = false;
  const px: Px = (x, y, w, h, c) => {
    ctx.fillStyle = c;
    ctx.fillRect(x, y, w, h);
  };
  switch (kind) {
    case "rice":
      px(4, 6, 8, 3, C.rice);
      px(5, 5, 6, 1, C.rice);
      px(6, 7, 2, 1, C.riceShade);
      bowl(px, C.rice, C.riceShade);
      break;
    case "donburi":
      px(4, 6, 8, 3, "#b4542f");
      px(5, 5, 4, 1, "#d06a3a");
      px(9, 6, 2, 1, "#6fae4a");
      bowl(px, "#c85c33");
      break;
    case "bibim":
      px(4, 6, 3, 2, "#6fae4a");
      px(7, 6, 2, 2, "#e8833a");
      px(9, 6, 3, 2, "#8a4b2a");
      px(6, 5, 4, 1, "#ffd84a");
      px(7, 5, 2, 1, "#fff6d0");
      bowl(px, "#d8453b");
      break;
    case "stew_red":
      px(5, 7, 2, 1, "#f4f0e6");
      px(9, 7, 2, 1, "#6fae4a");
      bowl(px, "#d8453b", "#b63328");
      px(4, 3, 1, 3, "#dfe6ee");
      px(8, 2, 1, 3, "#dfe6ee");
      px(11, 3, 1, 3, "#dfe6ee");
      break;
    case "stew_brown":
      px(6, 7, 2, 1, "#f4f0e6");
      px(9, 7, 1, 1, "#6fae4a");
      bowl(px, "#a9733e", "#8a5a2e");
      px(5, 3, 1, 3, "#dfe6ee");
      px(10, 2, 1, 3, "#dfe6ee");
      break;
    case "soup_clear":
      px(5, 7, 5, 1, "#2f5a3a");
      bowl(px, "#e8dcc0", "#d1c39f");
      px(7, 3, 1, 3, "#dfe6ee");
      break;
    case "ramen":
      px(4, 6, 8, 2, "#f1c75b");
      px(5, 5, 2, 1, "#f1c75b");
      px(8, 6, 2, 1, "#e9573f");
      px(10, 5, 2, 1, "#6fae4a");
      bowl(px, "#e9873f");
      break;
    case "jjajang":
      px(4, 6, 8, 2, "#f1d27a");
      px(5, 5, 6, 2, "#3b2516");
      px(7, 4, 2, 1, "#7cc35a");
      bowl(px, "#3b2516");
      break;
    case "jjamppong":
      px(4, 6, 8, 2, "#f1d27a");
      px(5, 5, 2, 1, "#ff8c69");
      px(9, 5, 2, 1, "#2a2a2a");
      bowl(px, "#d8352b", "#a92218");
      break;
    case "kimbap":
      for (const x of [2, 6, 10]) {
        px(x, 8, 4, 4, "#1f2a1f");
        px(x + 1, 9, 2, 2, C.rice);
        px(x + 1, 9, 1, 1, "#ffd84a");
        px(x + 2, 10, 1, 1, "#e8833a");
      }
      plate(px);
      break;
    case "onigiri":
      px(7, 3, 2, 1, C.rice);
      px(6, 4, 4, 1, C.rice);
      px(5, 5, 6, 1, C.rice);
      px(4, 6, 8, 2, C.rice);
      px(3, 8, 10, 3, C.rice);
      px(6, 8, 4, 3, "#1f2a1f");
      px(3, 11, 10, 1, C.riceShade);
      plate(px);
      break;
    case "tteok":
      for (const [x, y] of [
        [3, 8],
        [6, 9],
        [9, 8],
        [5, 10],
        [8, 10],
      ] as const) {
        px(x, y, 4, 2, "#e04a35");
        px(x, y, 1, 1, "#ff8a73");
      }
      px(4, 7, 2, 1, "#f4e2b0");
      plate(px);
      break;
    case "salad":
      px(3, 7, 4, 3, "#58a845");
      px(7, 6, 4, 3, "#7cc35a");
      px(10, 8, 3, 2, "#58a845");
      px(6, 9, 2, 2, "#e8453b");
      px(9, 7, 1, 1, "#ffd84a");
      bowl(px, "#7cc35a");
      break;
    case "kimchi":
      px(4, 8, 3, 3, "#d8453b");
      px(7, 7, 3, 3, "#e9634e");
      px(9, 9, 3, 2, "#d8453b");
      px(5, 8, 1, 1, "#f6e9c9");
      px(8, 8, 1, 1, "#f6e9c9");
      plate(px);
      break;
    case "chicken":
      px(3, 6, 5, 5, "#c9772f");
      px(4, 7, 3, 3, "#e09a45");
      px(8, 7, 5, 4, "#b8662a");
      px(9, 8, 3, 2, "#d68b3c");
      px(7, 5, 1, 2, "#f4e6cf");
      plate(px);
      break;
    case "cutlet":
      px(2, 7, 9, 4, "#c9772f");
      px(3, 7, 7, 1, "#e5a552");
      px(4, 9, 1, 1, "#f2c06b");
      px(7, 8, 1, 1, "#f2c06b");
      px(10, 8, 1, 3, "#f4e2c8");
      px(11, 8, 3, 3, "#7cc35a");
      px(2, 10, 9, 1, "#5a3315");
      plate(px);
      break;
    case "burger":
      px(4, 4, 8, 1, "#d99a45");
      px(3, 5, 10, 2, "#e8ad55");
      px(5, 5, 1, 1, "#fff2c8");
      px(9, 6, 1, 1, "#fff2c8");
      px(3, 7, 10, 1, "#6fae4a");
      px(3, 8, 10, 1, "#ffd84a");
      px(3, 9, 10, 2, "#6b3a1f");
      px(3, 11, 10, 1, "#e8ad55");
      plate(px);
      break;
    case "pizza":
      px(3, 5, 10, 1, "#c9873f");
      px(4, 6, 8, 1, "#ffd27a");
      px(5, 7, 6, 1, "#ffd27a");
      px(6, 8, 4, 1, "#ffd27a");
      px(7, 9, 2, 1, "#ffd27a");
      px(6, 6, 1, 1, "#d8453b");
      px(9, 7, 1, 1, "#d8453b");
      px(7, 8, 1, 1, "#6fae4a");
      plate(px);
      break;
    case "sandwich":
      px(3, 6, 10, 1, "#e8c487");
      px(3, 7, 10, 1, "#6fae4a");
      px(3, 8, 10, 1, "#f2a0a0");
      px(3, 9, 10, 1, "#ffd84a");
      px(3, 10, 10, 1, "#e8c487");
      px(3, 6, 1, 5, "#c9984f");
      plate(px);
      break;
    case "egg_fried":
      px(3, 8, 10, 3, "#ffffff");
      px(4, 7, 7, 1, "#ffffff");
      px(6, 8, 3, 2, "#ffc533");
      px(6, 8, 1, 1, "#ffe08a");
      plate(px);
      break;
    case "egg_boiled":
      px(5, 5, 4, 1, "#f2ead8");
      px(4, 6, 6, 5, "#f2ead8");
      px(5, 11, 4, 1, "#d9ccb0");
      px(9, 7, 3, 4, "#f2ead8");
      px(10, 8, 1, 2, "#ffc533");
      plate(px);
      break;
    case "tofu":
      px(4, 7, 8, 4, "#f7f3e8");
      px(4, 7, 8, 1, "#ffffff");
      px(4, 10, 8, 1, "#ddd5c2");
      px(6, 6, 1, 1, "#6fae4a");
      plate(px);
      break;
    case "banana":
      px(3, 8, 2, 2, "#e8c23a");
      px(4, 10, 3, 1, "#ffd84a");
      px(6, 11, 5, 1, "#ffd84a");
      px(10, 9, 2, 2, "#ffd84a");
      px(12, 7, 1, 2, "#6b4a1f");
      px(5, 9, 6, 2, "#ffe36b");
      break;
    case "apple":
      px(5, 6, 6, 1, "#e0403a");
      px(4, 7, 8, 5, "#e0403a");
      px(5, 12, 6, 1, "#b52e29");
      px(5, 7, 2, 2, "#ff8a7a");
      px(8, 4, 1, 2, "#6b4a1f");
      px(9, 4, 2, 1, "#58a845");
      break;
    case "sweetpotato":
      px(3, 8, 10, 3, "#8a3f6b");
      px(4, 7, 7, 1, "#9e4a7c");
      px(10, 8, 2, 2, "#ffc85a");
      px(5, 9, 1, 1, "#b0628f");
      plate(px);
      break;
    case "yogurt":
      cup(px, "#ffffff", "#f8f1e4");
      px(5, 7, 6, 2, "#9fd0ff");
      px(6, 5, 2, 1, "#c03050");
      break;
    case "milk":
      px(5, 3, 6, 2, "#dfe6ee");
      px(4, 5, 8, 9, "#ffffff");
      px(5, 7, 6, 3, "#6cb4ee");
      px(4, 14, 8, 1, C.outline);
      px(6, 8, 4, 1, "#ffffff");
      break;
    case "coffee":
      cup(px, "#f4efe6", "#3b2516", true);
      px(4, 8, 8, 3, "#8a5a2e");
      break;
    case "latte":
      cup(px, "#f4efe6", "#d9b48a");
      px(6, 5, 4, 1, "#ffffff");
      px(4, 8, 8, 3, "#8a5a2e");
      break;
    case "soda":
      px(6, 2, 4, 1, "#cfd6de");
      px(5, 3, 6, 11, "#d8352b");
      px(5, 7, 6, 2, "#ffffff");
      px(6, 4, 1, 9, "#ff6a5f");
      px(5, 14, 6, 1, C.outline);
      break;
    case "shake":
      cup(px, "#e5e9ef", "#c9a4e8", true);
      px(9, 1, 1, 3, "#ff6a9a");
      break;
    case "chips":
      px(4, 3, 8, 1, "#c9a23a");
      px(3, 4, 10, 10, "#ffcf3a");
      px(5, 6, 6, 4, "#e9573f");
      px(6, 7, 4, 2, "#ffe28a");
      px(3, 14, 10, 1, "#c9a23a");
      break;
    case "icecream":
      px(5, 3, 6, 2, "#ffb6cf");
      px(4, 5, 8, 2, "#ffd0e0");
      px(6, 4, 1, 1, "#ffffff");
      px(5, 7, 6, 1, "#d8a25a");
      px(6, 8, 4, 2, "#e8b46a");
      px(7, 10, 2, 3, "#d8a25a");
      break;
    case "bar":
      px(2, 7, 12, 4, "#6b3a1f");
      px(2, 7, 12, 1, "#8a5230");
      px(5, 7, 5, 4, "#ffcf3a");
      px(6, 8, 3, 1, "#ffffff");
      plate(px);
      break;
    case "meat":
      px(3, 7, 10, 4, "#b84a2a");
      px(4, 7, 3, 1, "#e06a3a");
      px(8, 8, 2, 1, "#e06a3a");
      px(10, 6, 2, 1, "#6fae4a");
      px(5, 9, 1, 1, "#ffd84a");
      plate(px);
      break;
    default:
      px(4, 7, 8, 4, "#c98a4a");
      px(5, 7, 3, 1, "#e5a96a");
      plate(px);
  }
  return cv;
}

/* ───────────── 물 게이지 ───────────── */

const DIGITS: Record<string, string[]> = {
  "0": ["111", "101", "101", "101", "111"],
  "1": ["010", "110", "010", "010", "111"],
  "2": ["111", "001", "111", "100", "111"],
  "3": ["111", "001", "111", "001", "111"],
  "4": ["101", "101", "111", "001", "001"],
  "5": ["111", "100", "111", "001", "111"],
  "6": ["111", "100", "111", "101", "111"],
  "7": ["111", "001", "010", "010", "010"],
  "8": ["111", "101", "111", "101", "111"],
  "9": ["111", "101", "111", "001", "111"],
  "/": ["001", "001", "010", "100", "100"],
};

export interface WaterGaugeInfo {
  ml: number;
  goalMl: number;
  cupMl: number;
}

export function cupsOf(info: WaterGaugeInfo): { done: number; goal: number } {
  const cup = Math.max(50, info.cupMl);
  return { done: Math.floor(info.ml / cup), goal: Math.max(1, Math.ceil(info.goalMl / cup)) };
}

/** 32×16 게이지: 위는 잔 칸(목표 잔 수만큼), 아래는 "마신/목표" 숫자. */
export function drawWaterGauge(info: WaterGaugeInfo): HTMLCanvasElement {
  const cv = document.createElement("canvas");
  cv.width = 32;
  cv.height = 16;
  const ctx = cv.getContext("2d");
  if (!ctx) return cv;
  const px: Px = (x, y, w, h, c) => {
    ctx.fillStyle = c;
    ctx.fillRect(x, y, w, h);
  };
  const { done, goal } = cupsOf(info);
  const full = info.ml >= info.goalMl;
  const fill = full ? "#ffd84a" : "#6cb4ee";
  // 배경 판
  px(0, 0, 32, 16, "rgba(20,24,34,0.82)");
  px(0, 0, 32, 1, "#3a4354");
  px(0, 15, 32, 1, "#3a4354");
  // 잔 칸 (최대 12칸, 넘으면 비율)
  const cells = Math.min(12, goal);
  const cellW = Math.floor(28 / cells);
  const filled = goal <= 12 ? Math.min(cells, done) : Math.round((Math.min(done, goal) / goal) * cells);
  const startX = Math.floor((32 - cellW * cells) / 2);
  for (let i = 0; i < cells; i++) {
    const x = startX + i * cellW;
    px(x, 2, cellW - 1, 5, "#2a3140");
    if (i < filled) {
      px(x, 2, cellW - 1, 5, fill);
      px(x, 2, Math.max(1, cellW - 2), 1, full ? "#fff3b0" : "#b9e1ff");
    }
  }
  // 부분 잔 (지금 채우는 중인 칸)
  if (goal <= 12 && filled < cells) {
    const part = (info.ml % Math.max(50, info.cupMl)) / Math.max(50, info.cupMl);
    const h = Math.round(part * 5);
    if (h > 0) px(startX + filled * cellW, 7 - h, cellW - 1, h, fill);
  }
  // 숫자
  const text = `${Math.min(done, 99)}/${Math.min(goal, 99)}`;
  const tw = text.length * 4 - 1;
  let x = Math.floor((32 - tw) / 2);
  for (const ch of text) {
    const g = DIGITS[ch];
    if (g) {
      g.forEach((row, ry) =>
        [...row].forEach((b, rx) => {
          if (b === "1") px(x + rx, 9 + ry, 1, 1, full ? "#ffd84a" : "#e6edf2");
        })
      );
    }
    x += 4;
  }
  return cv;
}

/** 카메라에서 가구를 본 방향으로 한 칸 (가구 뒤편). */
export function farSideDir(furniture: { x: number; z: number }, camera: { x: number; z: number }): [number, number] {
  const dx = furniture.x - camera.x;
  const dz = furniture.z - camera.z;
  return Math.abs(dx) > Math.abs(dz) ? [Math.sign(dx) || 1, 0] : [0, Math.sign(dz) || 1];
}

/* ───────────── 컨트롤러 ───────────── */

function makeSprite(canvas: HTMLCanvasElement, w: number, h: number): THREE.Sprite {
  const tex =
    typeof document !== "undefined"
      ? configurePixelTexture(new THREE.CanvasTexture(canvas))
      : configurePixelTexture(new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1));
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, alphaTest: 0.05, depthWrite: false });
  const sp = new THREE.Sprite(mat);
  sp.scale.set(w, h, 1);
  sp.renderOrder = 5;
  return sp;
}

function disposeSprite(sp: THREE.Sprite) {
  sp.removeFromParent();
  sp.material.map?.dispose();
  sp.material.dispose();
}

interface FoodSprite {
  sprite: THREE.Sprite;
  base: number;
  eaten: number; // 0~1
}

export class MealSceneController {
  private gauge: THREE.Sprite | null = null;
  private gaugeInfo: WaterGaugeInfo | null = null;
  private gaugeSig = "";
  private foods: FoodSprite[] = [];
  private foodFadeTimer = 0;
  private droplet: THREE.Sprite | null = null;
  private dropletPet: PetActor | null = null;
  private elapsed = 0;

  constructor(
    private readonly scene: THREE.Scene,
    private readonly furnitureGroup: THREE.Group,
    private readonly blockedTiles: ReadonlySet<string>
  ) {}

  /** itemId 가구의 월드 위치와 타일. 없으면 null. */
  findFurniture(itemId: string): { obj: THREE.Object3D; gx: number; gz: number; rotY: number } | null {
    for (const child of this.furnitureGroup.children) {
      if (child.userData.furnitureItemId === itemId || child.userData.itemId === itemId) {
        return {
          obj: child,
          gx: worldToTile(child.position.x),
          gz: worldToTile(child.position.z),
          rotY: child.rotation.y,
        };
      }
    }
    return null;
  }

  private findTable(): { obj: THREE.Object3D; gx: number; gz: number; rotY: number; surfaceY: number } | null {
    const tea = this.findFurniture(TABLE_FURNITURE_ID);
    if (tea) return { ...tea, surfaceY: 0.28 };
    const dining = this.findFurniture("dining_table_wood");
    if (dining) return { ...dining, surfaceY: 0.52 };
    return null;
  }

  /** 가구 정면 방향(기본 +z를 회전). */
  private frontDir(rotY: number): [number, number] {
    const dx = Math.round(Math.sin(rotY));
    const dz = Math.round(Math.cos(rotY));
    return [dx, dz];
  }

  getWaterGauge(): WaterGaugeInfo | null {
    return this.gaugeInfo;
  }

  setWaterGauge(info: WaterGaugeInfo | null): void {
    this.gaugeInfo = info;
    this.syncGauge();
  }

  /** 가구를 다시 만든 뒤(방 바뀜/편집) 게이지를 다시 붙인다. */
  onFurnitureRebuilt(): void {
    this.gaugeSig = "";
    if (this.gauge) {
      disposeSprite(this.gauge);
      this.gauge = null;
    }
    this.clearFoods();
    this.syncGauge();
  }

  /** Shows persistent food sprites on the room's table without starting an eat walk script. */
  showStaticFoods(foodNames: string[]): void {
    const table = this.findTable();
    if (!table || foodNames.length === 0) {
      this.clearFoods();
      return;
    }
    this.serveFoods(table.obj, foodNames.slice(0, 6), table.surfaceY);
    this.elapsed = 1; // already popped in
    for (const f of this.foods) {
      f.sprite.scale.set(f.base, f.base, 1);
      f.sprite.material.opacity = 1;
    }
  }

  private syncGauge(): void {
    const st = this.findFurniture(WATER_FURNITURE_ID);
    if (!st || !this.gaugeInfo) {
      if (this.gauge) {
        disposeSprite(this.gauge);
        this.gauge = null;
      }
      this.gaugeSig = "";
      return;
    }
    const sig = `${this.gaugeInfo.ml}/${this.gaugeInfo.goalMl}/${this.gaugeInfo.cupMl}`;
    if (this.gauge && sig === this.gaugeSig && this.gauge.parent) return;
    if (this.gauge) disposeSprite(this.gauge);
    this.gauge = makeSprite(
      typeof document !== "undefined"
        ? drawWaterGauge(this.gaugeInfo)
        : ({ width: 32, height: 16 } as unknown as HTMLCanvasElement),
      0.84,
      0.42
    );
    this.gauge.position.set(st.obj.position.x, 1.52, st.obj.position.z);
    this.gauge.userData.mealGauge = true;
    this.scene.add(this.gauge);
    this.gaugeSig = sig;
  }

  /** 펫이 디스펜서로 가서 마신다. 디스펜서가 없으면 false. */
  playDrink(actor: PetActor, onDone?: () => void): boolean {
    const st = this.findFurniture(WATER_FURNITURE_ID);
    if (!st) return false;
    const path = planPathToFurniture(actor.getWorldPosition(), { gx: st.gx, gz: st.gz }, this.blockedTiles, this.frontDir(st.rotY));
    if (!path) return false;
    actor.runScript({
      kind: "drink",
      waypoints: path.waypoints.map((w) => new THREE.Vector3(w.x, 0, w.z)),
      faceTo: new THREE.Vector3(path.face.x, 0, path.face.z),
      actSec: 2.4,
      onArrive: () => this.showDroplet(actor),
      onDone: () => {
        this.hideDroplet();
        onDone?.();
      },
    });
    return true;
  }

  /**
   * 밥상에 음식을 차리고 펫이 걸어가 하나씩 먹는다. 밥상이 없으면 false.
   * cameraPos가 있으면 카메라 반대편에 앉아서 음식이 펫에 가리지 않게 한다.
   */
  playEat(actor: PetActor, foodNames: string[], onDone?: () => void, cameraPos?: { x: number; z: number }): boolean {
    const table = this.findTable();
    if (!table || foodNames.length === 0) return false;
    this.serveFoods(table.obj, foodNames.slice(0, 6), table.surfaceY);
    const prefer = cameraPos ? farSideDir(table.obj.position, cameraPos) : this.frontDir(table.rotY);
    const path = planPathToFurniture(actor.getWorldPosition(), { gx: table.gx, gz: table.gz }, this.blockedTiles, prefer);
    const perFood = 1.1;
    const actSec = Math.min(7, 0.6 + perFood * this.foods.length);
    const foods = this.foods;
    actor.runScript({
      kind: "eat",
      waypoints: (path?.waypoints ?? []).map((w) => new THREE.Vector3(w.x, 0, w.z)),
      faceTo: new THREE.Vector3(table.obj.position.x, 0, table.obj.position.z),
      actSec,
      onProgress: (r) => {
        // 음식을 순서대로 줄여 간다
        const n = foods.length;
        foods.forEach((f, i) => {
          f.eaten = Math.max(0, Math.min(1, r * n - i));
        });
      },
      onDone: () => {
        this.foodFadeTimer = 0.4;
        onDone?.();
      },
    });
    return true;
  }

  private serveFoods(table: THREE.Object3D, names: string[], surfaceY = 0.28): void {
    this.clearFoods();
    const n = names.length;
    const cols = Math.min(3, n);
    const rows = Math.ceil(n / 3);
    const size = 0.3;
    names.forEach((name, i) => {
      const kind = spriteKindForFood(name);
      const sp = makeSprite(
        typeof document !== "undefined" ? drawFoodSprite(kind) : ({ width: 16, height: 16 } as unknown as HTMLCanvasElement),
        size,
        size
      );
      const col = i % 3;
      const row = Math.floor(i / 3);
      const rowCount = row === rows - 1 ? n - row * 3 : cols;
      const lx = (col - (rowCount - 1) / 2) * 0.24;
      const lz = rows > 1 ? (row === 0 ? -0.1 : 0.1) : 0;
      // 밥상 회전을 따라 로컬 → 월드
      const local = new THREE.Vector3(lx, 0, lz).applyAxisAngle(new THREE.Vector3(0, 1, 0), table.rotation.y);
      sp.position.set(table.position.x + local.x, surfaceY + size / 2 - 0.02 + row * 0.01, table.position.z + local.z);
      sp.userData.mealFood = name;
      this.scene.add(sp);
      this.foods.push({ sprite: sp, base: size, eaten: 0 });
      // 차려지는 순간 살짝 튀어오르게
      sp.scale.set(0.01, 0.01, 1);
    });
    this.elapsed = 0;
  }

  private clearFoods(): void {
    for (const f of this.foods) disposeSprite(f.sprite);
    this.foods = [];
    this.foodFadeTimer = 0;
  }

  private showDroplet(actor: PetActor): void {
    this.hideDroplet();
    const cv = document.createElement("canvas");
    cv.width = 8;
    cv.height = 8;
    const ctx = cv.getContext("2d");
    if (ctx) {
      const p = (x: number, y: number, w: number, h: number, c: string) => {
        ctx.fillStyle = c;
        ctx.fillRect(x, y, w, h);
      };
      p(3, 0, 2, 1, "#6cb4ee");
      p(2, 1, 4, 2, "#6cb4ee");
      p(1, 3, 6, 3, "#6cb4ee");
      p(2, 6, 4, 1, "#3d86c6");
      p(2, 3, 1, 2, "#d6efff");
    }
    this.droplet = makeSprite(cv, 0.22, 0.22);
    this.dropletPet = actor;
    this.scene.add(this.droplet);
  }

  private hideDroplet(): void {
    if (this.droplet) disposeSprite(this.droplet);
    this.droplet = null;
    this.dropletPet = null;
  }

  update(dt: number): void {
    this.elapsed += dt;
    // 음식: 등장 팝 → 먹는 만큼 작아짐 → 다 먹으면 사라짐
    if (this.foods.length) {
      const pop = Math.min(1, this.elapsed / 0.35);
      const popScale = pop < 1 ? 1.15 * Math.sin((pop * Math.PI) / 2) : 1;
      for (const f of this.foods) {
        const s = f.base * popScale * (1 - f.eaten * 0.85);
        f.sprite.scale.set(Math.max(0.01, s), Math.max(0.01, s), 1);
        f.sprite.material.opacity = f.eaten >= 1 ? 0.35 : 1;
      }
      if (this.foodFadeTimer > 0) {
        this.foodFadeTimer -= dt;
        if (this.foodFadeTimer <= 0) this.clearFoods();
      }
    }
    if (this.droplet && this.dropletPet) {
      const top = this.dropletPet.getTopWorldPosition();
      this.droplet.position.set(top.x, top.y + 0.1 + Math.abs(Math.sin(this.elapsed * 6)) * 0.08, top.z);
    }
  }

  dispose(): void {
    this.clearFoods();
    this.hideDroplet();
    if (this.gauge) disposeSprite(this.gauge);
    this.gauge = null;
  }
}
