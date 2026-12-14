/**
 * 성장 1단계(Form I) = 작은 천사 날개가 달린 알. (v4 15종)
 *
 * - 15종 모두 같은 달걀꼴에, 종의 털빛·무늬를 껍질 무늬로 옮겨 그린다. 눈·코·입은 없다.
 * - 양옆에 작은 천사 날개. 프레임마다 날개 자세(위·가운데·아래)가 바뀌어 파닥인다.
 *   걷기 = 날갯짓하며 통통 떠오르기(내려칠 때 뜨고, 올릴 때 내려앉음), 대기·말하기 = 살랑살랑,
 *   기쁨 = 점프하며 크게 파닥, 잠 = 날개를 접고 내려앉음.
 * - compositor는 anchors.egg면 공용 얼굴·얼굴 착용 아이템·꼬리/날개 특성을 그리지 않는다.
 * - 3D 복셀(buildPetVoxels)은 정면·옆·뒷면 첫 프레임으로 깎으므로 날개를 편 알 모양이 된다.
 */
import { FIXED_SWATCHES, type PetPalette, type Rgba } from "./palettes";
import { PixelGrid } from "./primitives";
import type { DirectionalAnchors, FrameMotion, SpeciesLayers } from "./speciesSprites";
import type { FacingView, SpeciesId } from "./types";

const EGG_HALF_W = 12;
const EGG_HALF_H = 16;
const EGG_BOTTOM = 57;

interface EggShape {
  cx: number;
  cy: number;
  topY: number;
  bottomY: number;
  /** 위쪽으로 갈수록 이만큼 옆으로 기울인다 (뒤뚱) */
  tilt: number;
}

function tiltAt(e: EggShape, y: number): number {
  const t = (e.bottomY - y) / (e.bottomY - e.topY);
  return Math.round(e.tilt * Math.max(0, Math.min(1, t)));
}

/** 알 단면: u∈[-1(위),1(아래)] → 반폭. 아래가 더 넓은 달걀꼴. */
function halfWidth(u: number): number {
  if (u <= -1 || u >= 1) return 0;
  return EGG_HALF_W * Math.sqrt(1 - u * u) * (1 + 0.17 * u);
}

interface ShellPoint {
  x: number;
  y: number;
  /** -1 위 ~ 1 아래 */
  u: number;
  /** -1 왼쪽 가장자리 ~ 1 오른쪽 가장자리 (무늬 기준) */
  v: number;
}

function shade(p: ShellPoint, light: Rgba, main: Rgba, shadow: Rgba, deep: Rgba): Rgba {
  const nz = Math.sqrt(Math.max(0, 1 - p.v * p.v * 0.85 - p.u * p.u * 0.6));
  const d = -0.55 * p.v - 0.6 * p.u + 0.75 * nz;
  const checker = ((p.x + p.y) & 1) === 0;
  if (d > 0.95) return light;
  if (d > 0.88) return checker ? light : main;
  if (d > 0.2) return main;
  if (d > 0.12) return checker ? main : shadow;
  if (d < -0.35) return deep;
  return shadow;
}

type PatternFn = (p: ShellPoint, base: Rgba) => Rgba;

/** 둥근 점 무늬 공통 */
function spots(list: [number, number, number][], inner: Rgba, edge: Rgba | null): PatternFn {
  return (p, base) => {
    for (const [sv, su, r] of list) {
      const d = ((p.v - sv) * (p.v - sv)) / (r * r * 1.2) + ((p.u - su) * (p.u - su)) / (r * r * 0.8);
      if (d < (edge ? 0.6 : 1)) return inner;
      if (edge && d < 1) return edge;
    }
    return base;
  };
}

/** 옆에서 들어오는 줄무늬 공통 (rows: 줄 높이 u 목록) */
function stripes(rows: number[], color: Rgba, reach = 0.6, thick = 0.07): PatternFn {
  return (p, base) => {
    for (const sy of rows) {
      const r = reach - (sy + 0.7) * 0.18;
      if (Math.abs(p.u - sy) < thick && Math.abs(p.v) > 1 - r) return color;
    }
    return base;
  };
}

function patternFor(species: SpeciesId, pal: PetPalette): PatternFn {
  const accent = (p: ShellPoint) => shade(p, pal.accentLight, pal.accentMain, pal.accentShadow, pal.accentShadow);
  const belly = (p: ShellPoint, w = 0.42, h = 0.3, cu = 0.42) => (p.v * p.v) / w + ((p.u - cu) * (p.u - cu)) / h < 1;
  switch (species) {
    case "rabbit":
      // A pair of pink ears above a mint book cover.
      return (p, base) => {
        if (p.u > 0.26 - 0.13 * Math.abs(p.v)) return accent(p);
        if (Math.abs(p.v) > 0.16 && Math.abs(p.v) < 0.42 && p.u > -0.6 && p.u < 0.06) return pal.trimMain;
        return base;
      };
    case "fox":
      return (p, base) => {
        const zig = Math.abs(((p.x + 64) % 6) - 3) * 0.06;
        if (p.u > 0.32 + zig) return accent(p);
        if (p.u > 0.2 + zig) return pal.bodyDeep;
        return base;
      };
    case "cat":
      // 크림 껍질에 주황 줄무늬 (치즈 태비)
      return stripes([-0.62, -0.36, -0.1, 0.16], pal.accentMain, 0.5, 0.06);
    case "owl":
      return (p, base) => {
        const col = Math.round((p.x + 1) / 4);
        const row = Math.round((p.y + (col % 2) * 2) / 4);
        const lx = p.x + 1 - col * 4;
        const ly = p.y + (col % 2) * 2 - row * 4;
        if (belly(p)) {
          if (p.u > 0.1 && ly === 1 && Math.abs(lx) === 1) return pal.accentShadow;
          return accent(p);
        }
        if (p.u > -0.5 && ly === 0 && Math.abs(lx) === 1) return pal.bodyShadow;
        return base;
      };
    case "dragon":
      return spots(
        [
          [-0.45, -0.45, 0.16],
          [0.35, -0.2, 0.2],
          [-0.15, 0.25, 0.18],
          [0.55, 0.45, 0.14],
          [-0.6, 0.35, 0.12],
          [0.1, -0.72, 0.1],
        ],
        pal.accentLight,
        pal.accentShadow
      );
    case "shiba":
      return (p, base) => (p.u > 0.16 - 0.2 * (1 - p.v * p.v) ? accent(p) : base);
    case "spirit": {
      const stars: [number, number][] = [
        [-0.5, -0.4],
        [0.45, -0.1],
        [-0.2, 0.45],
        [0.55, 0.55],
        [0.05, -0.75],
      ];
      return (p, base) => {
        for (const [sv, su] of stars) {
          const dx = Math.round((p.v - sv) * EGG_HALF_W);
          const dy = Math.round((p.u - su) * EGG_HALF_H);
          if ((dx === 0 && Math.abs(dy) <= 1) || (dy === 0 && Math.abs(dx) <= 1)) {
            return dx === 0 && dy === 0 ? FIXED_SWATCHES.goldLight : FIXED_SWATCHES.goldMain;
          }
        }
        return base;
      };
    }
    case "panda":
      // 흰 껍질 + 위쪽 가는 검은 고리 + 아래 검은 띠 (점 무늬는 눈처럼 보여서 띠로만)
      return (p, base) => {
        if (p.u > 0.45) return pal.accentMain;
        if (p.u > 0.38) return pal.accentShadow;
        if (Math.abs(p.u + 0.5) < 0.07) return pal.accentMain;
        return base;
      };
    case "deer":
      // 갈색 껍질에 흰 점 (꽃사슴)
      return spots(
        [
          [-0.5, -0.35, 0.1],
          [-0.15, -0.55, 0.09],
          [0.3, -0.4, 0.1],
          [0.6, -0.05, 0.09],
          [-0.55, 0.15, 0.09],
          [0.1, -0.1, 0.08],
          [0.35, 0.3, 0.09],
          [-0.2, 0.45, 0.08],
        ],
        pal.accentLight,
        null
      );
    case "penguin":
      // 회청색 껍질 + 큰 흰 배
      return (p, base) => (belly(p, 0.5, 0.55, 0.3) ? accent(p) : base);
    case "koala":
      // 회색 껍질 + 양옆 위 복슬 털뭉치 + 밝은 배
      return (p, base) => {
        if (belly(p, 0.3, 0.22, 0.5)) return accent(p);
        const tuft = spots(
          [
            [-0.85, -0.45, 0.2],
            [0.85, -0.45, 0.2],
          ],
          pal.accentLight,
          pal.accentShadow
        );
        return tuft(p, base);
      };
    case "axolotl":
      // 분홍 껍질 + 위쪽 양옆 아가미 모양 + 작은 점
      return (p, base) => {
        for (const side of [-1, 1]) {
          for (const [gu, len] of [
            [-0.55, 0.28],
            [-0.38, 0.34],
            [-0.21, 0.28],
          ] as [number, number][]) {
            if (Math.abs(p.u - gu) < 0.05 && side * p.v > 1 - len) return pal.trimMain;
          }
        }
        return spots(
          [
            [-0.3, 0.3, 0.06],
            [0.25, 0.1, 0.06],
            [0.05, 0.5, 0.05],
          ],
          pal.trimShadow,
          null
        )(p, base);
      };
    case "redpanda":
      // 적갈색 껍질 + 크림 아래쪽 + 꼬리 고리 같은 진한 띠
      return (p, base) => {
        if (p.u > 0.5) return accent(p);
        if (Math.abs(p.u + 0.35) < 0.07 || Math.abs(p.u - 0.1) < 0.07) return pal.trimMain;
        return base;
      };
    case "tiger":
      // 연주황 껍질 + 굵은 갈색 줄
      return stripes([-0.68, -0.42, -0.16, 0.1, 0.36], pal.trimShadow, 0.55, 0.06);
    case "puppy":
      // 크림 껍질 + 갈색 큰 얼룩 하나 + 작은 얼룩
      return spots(
        [
          [-0.5, -0.4, 0.34],
          [0.55, 0.4, 0.16],
        ],
        pal.accentMain,
        pal.accentShadow
      );
  }
}

function drawShell(grid: PixelGrid, e: EggShape, species: SpeciesId, pal: PetPalette, view: FacingView, q: boolean) {
  const pattern = patternFor(species, pal);
  const halfH = (e.bottomY - e.topY) / 2;
  for (let y = Math.floor(e.topY); y <= Math.ceil(e.bottomY); y++) {
    const u = (y + 0.5 - e.cy) / halfH;
    const hw = halfWidth(u);
    if (hw <= 0.3) continue;
    const off = tiltAt(e, y);
    for (let x = Math.floor(e.cx - hw); x <= Math.ceil(e.cx + hw); x++) {
      const v = (x + 0.5 - e.cx) / hw;
      if (Math.abs(v) > 1) continue;
      // 옆·3/4 모습은 무늬를 앞쪽으로 돌려 보이게, 뒷모습은 좌우를 뒤집는다
      const turn = view === "side" ? 0.25 : q ? 0.14 : 0;
      const pv = Math.max(-1, Math.min(1, (view === "back" ? -v : v) - turn));
      const base = shade({ x, y, u, v }, pal.bodyLight, pal.bodyMain, pal.bodyShadow, pal.bodyDeep);
      grid.setPixel(x + off, y, pattern({ x, y, u, v: pv }, base));
    }
  }
  // 정수리 쪽 작은 금
  if (view !== "back") {
    const qdx = q ? 2 : 0;
    for (const [dx, dy] of [
      [3, -11],
      [4, -10],
      [3, -9],
      [5, -8],
      [6, -9],
    ]) {
      const y = Math.round(e.cy + dy * (halfH / EGG_HALF_H));
      grid.setPixel(Math.round(e.cx + dx) + qdx + tiltAt(e, y), y, pal.outline);
    }
  }
  const hy = Math.round(e.cy - halfH * 0.55);
  const hx = Math.round(e.cx - EGG_HALF_W * 0.45);
  grid.setPixel(hx + tiltAt(e, hy), hy, FIXED_SWATCHES.creamLight);
  grid.setPixel(hx + tiltAt(e, hy + 1), hy + 1, FIXED_SWATCHES.creamLight);
}

/* ───────────── 천사 날개 ───────────── */

export type WingPose = "up" | "mid" | "down";

/**
 * 왼쪽 날개 도트 (오른쪽은 좌우 반전). 붙는 점 = 맨 오른쪽 열, ROOT_ROW 행.
 * W 밝은 깃털 · w 깃털 · s 그늘 깃털 (윤곽선은 레이어 outline이 그림)
 */
export const EGG_WING_MASKS: Record<WingPose, string[]> = {
  up: [
    "..WW.......",
    ".WWWW......",
    "WWWwWW.....",
    ".WwwwwW....",
    ".swwwwwW...",
    "..swwwwwWW.",
    "...sswwwwWW",
    "....sswwwwW",
    "......ssswW",
    ".........ss",
  ],
  mid: [
    "...........",
    "...WWW.....",
    ".WWWWWWW...",
    "WWwwwwwWWW.",
    ".swwwwwwwWW",
    "..swwwwwwwW",
    "...sswwwwww",
    ".....ssswww",
    "........sss",
    "...........",
  ],
  down: [
    ".........WW",
    ".......wWWW",
    ".....wwwwWW",
    "...wwwwwwWW",
    "..swwwwwwW.",
    ".sswwwwwW..",
    ".sswwwww...",
    ".ssww.ss...",
    "..s........",
    "...........",
  ],
};
export const EGG_WING_ROOT_ROW = 6;
const ROOT_ROW = EGG_WING_ROOT_ROW;
const WING_MASKS = EGG_WING_MASKS;

export const EGG_WING_COLORS = {
  W: [255, 255, 255, 255] as Rgba,
  w: [236, 240, 250, 255] as Rgba,
  s: [196, 206, 228, 255] as Rgba,
};

function drawWing(grid: PixelGrid, rootX: number, rootY: number, dir: -1 | 1, pose: WingPose) {
  const mask = WING_MASKS[pose];
  const w = mask[0].length;
  for (let r = 0; r < mask.length; r++) {
    for (let c = 0; c < w; c++) {
      const ch = mask[r][c];
      if (ch === ".") continue;
      // 붙는 점(마스크 맨 오른쪽 열)에서 dir 쪽 바깥으로 뻗는다 (왼쪽 날개 dir=-1, 오른쪽 dir=1)
      grid.setPixel(rootX + dir * (w - 1 - c), rootY + r - ROOT_ROW, EGG_WING_COLORS[ch as keyof typeof EGG_WING_COLORS]);
    }
  }
}

/** 프레임 모션 → 날개 자세. 떠오를 때(bodyDy<0) 내려치고, 웅크릴 때 올린다. */
export function wingPoseFor(motion: FrameMotion): WingPose {
  if (motion.eyeMode === "rest") return "down";
  if (motion.bodyDy < 0 || motion.legStride !== 0) return "down";
  if (motion.bodyDy > 0) return "up";
  if (motion.tailDx < 0) return "down";
  if (motion.tailDx > 0) return "up";
  return "mid";
}

function drawSpiritHalo(grid: PixelGrid, cx: number, topY: number) {
  const y = Math.round(topY) - 4;
  for (let dx = -5; dx <= 5; dx++) {
    const edge = Math.abs(dx) === 5;
    grid.setPixel(cx + dx, edge ? y + 1 : y, FIXED_SWATCHES.goldMain);
    if (!edge && Math.abs(dx) <= 3) grid.setPixel(cx + dx, y - 1, FIXED_SWATCHES.goldLight);
  }
}

export function drawEggLayers(
  species: SpeciesId,
  view: FacingView,
  palette: PetPalette,
  motion: FrameMotion,
  /** 3/4 모습 (화면 오른쪽으로 돌아선 정면/뒷면) */
  q = false,
  /** false면 날개 없이 알만 (3D 복셀은 몸통을 이걸로 깎고 날개는 따로 붙인다) */
  wings = true
): SpeciesLayers {
  const behindBody = new PixelGrid(),
    torso = new PixelGrid(),
    head = new PixelGrid(),
    frontOver = new PixelGrid();
  const resting = motion.eyeMode === "rest";
  const pose = wingPoseFor(motion);
  // 날갯짓 높이: 걸을 때 내려치는 프레임에서 붕 떠오름, 정령은 늘 조금 떠 있음
  const flutterLift = motion.legStride !== 0 ? 3 : 0;
  const hoverLift = species === "spirit" ? 3 : 0;
  const bottomY = EGG_BOTTOM - hoverLift - flutterLift + Math.min(motion.bodyDy, 0) + (resting ? 1 : 0);
  const height = EGG_HALF_H * 2 * (motion.bodyDy > 0 || resting ? 0.94 : 1);
  const e: EggShape = {
    cx: 32 + motion.bodyDx,
    bottomY,
    topY: bottomY - height,
    cy: bottomY - height / 2,
    tilt: motion.legStride,
  };
  drawShell(torso, e, species, palette, view, q && view !== "side");

  // 날개: 붙는 높이는 알 가운데보다 조금 위
  const rootY = Math.round(e.cy - 2);
  const halfAtRoot = Math.round(halfWidth((rootY + 0.5 - e.cy) / ((e.bottomY - e.topY) / 2)));
  const rootOff = tiltAt(e, rootY);
  const cx = Math.round(e.cx) + rootOff;
  // 정면·뒷면은 같은 자리(알 양옆)에 날개를 둔다 → 3D 복셀이 정면·뒷면 실루엣과 어긋나지 않는다.
  // 3/4 모습: 화면 오른쪽으로 돌아서면 오른쪽 날개는 알 뒤로 반쯤 숨는다.
  const leftRoot = cx - halfAtRoot + 1;
  const rightRoot = cx + halfAtRoot - 1 - (q ? 5 : 0);
  if (!wings) {
    // 날개 없음 (3D 복셀 몸통용)
  } else if (view === "front") {
    drawWing(behindBody, leftRoot, rootY, -1, pose);
    drawWing(behindBody, rightRoot, rootY - (q ? 1 : 0), 1, pose);
  } else if (view === "back") {
    // 등에 붙은 모습: 껍질 위로 겹쳐 그린다
    drawWing(frontOver, leftRoot, rootY, -1, pose);
    drawWing(q ? behindBody : frontOver, rightRoot, rootY - (q ? 1 : 0), 1, pose);
  } else {
    // 옆모습(오른쪽 보기): 날개는 등 쪽(왼쪽)으로 뻗는다. 먼 날개는 살짝 위·뒤에
    drawWing(behindBody, cx - halfAtRoot + 7, rootY - 2, -1, pose);
    drawWing(frontOver, cx - halfAtRoot + 6, rootY, -1, pose);
  }

  if (species === "spirit") drawSpiritHalo(frontOver, Math.round(e.cx) + tiltAt(e, e.topY), e.topY);

  const headX = cx;
  const eyeY = rootY;
  const anchors: DirectionalAnchors = {
    headX,
    headTopY: Math.round(e.topY) + tiltAt(e, e.topY),
    eyeY,
    leftEyeX: headX - 7,
    rightEyeX: headX + 3,
    sideEyeX: headX + 1,
    sideEyeY: eyeY,
    mouthX: headX,
    mouthY: eyeY + 6,
    cheekY: eyeY + 4,
    shoulderY: Math.round(e.cy - 2),
    backX: Math.round(e.cx),
    backY: Math.round(e.cy + 2),
    tailX: Math.round(e.cx) - 11,
    tailY: Math.round(e.cy + 6),
    hovering: species === "spirit",
    customFace: true,
    egg: true,
  };
  return { behindBody, torso, head, frontOver, anchors };
}

/**
 * 3D 복셀 알에 날개를 따로 붙이기 위한 자리 (대기 첫 프레임 정면 기준, 스프라이트 좌표).
 * rootY: 날개 뿌리 행 · leftRootX/rightRootX: 뿌리 열 · bottomRow: 알 맨 아래 행
 */
export function eggWingLayout(species: SpeciesId): { rootY: number; leftRootX: number; rightRootX: number; bottomRow: number; halfDepth: number } {
  const bottomY = EGG_BOTTOM - (species === "spirit" ? 3 : 0);
  const height = EGG_HALF_H * 2;
  const cy = bottomY - height / 2;
  const rootY = Math.round(cy - 2);
  const halfAtRoot = Math.round(halfWidth((rootY + 0.5 - cy) / (height / 2)));
  return { rootY, leftRootX: 32 - halfAtRoot + 1, rightRootX: 32 + halfAtRoot - 1, bottomRow: Math.ceil(bottomY), halfDepth: EGG_HALF_W };
}
