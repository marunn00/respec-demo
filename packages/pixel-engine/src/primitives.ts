import type { PetPalette, Rgba } from "./palettes";
import { GRID_SIZE } from "./types";

export interface ShadeRamp {
  light: Rgba;
  main: Rgba;
  shadow: Rgba;
  deep?: Rgba;
  accentShadowFallback?: Rgba;
}

export function bodyRamp(p: PetPalette): ShadeRamp {
  return {
    light: p.bodyLight,
    main: p.bodyMain,
    shadow: p.bodyShadow,
    deep: p.bodyDeep,
  };
}

export function accentRamp(p: PetPalette): ShadeRamp {
  return {
    light: p.accentLight,
    main: p.accentMain,
    shadow: p.accentShadow,
    deep: p.bodyShadow,
  };
}

export function trimRamp(p: PetPalette): ShadeRamp {
  return {
    light: p.trimLight,
    main: p.trimMain,
    shadow: p.trimShadow,
    deep: p.outline,
  };
}

export function auraRamp(p: PetPalette): ShadeRamp {
  return {
    light: p.auraLight,
    main: p.auraMain,
    shadow: p.auraShadow,
    deep: p.bodyDeep,
  };
}

const LIGHT_X = -0.62;
const LIGHT_Y = -0.78;

function pickRampColor(
  nx: number,
  ny: number,
  px: number,
  py: number,
  ramp: ShadeRamp,
  dither = true
): Rgba {
  const dot = nx * LIGHT_X + ny * LIGHT_Y;
  const checker = ((px + py) & 1) === 0;
  if (dot > 0.34) return ramp.light;
  if (dither && dot > 0.22) return checker ? ramp.light : ramp.main;
  if (dot > -0.24) return ramp.main;
  if (dither && dot > -0.36) return checker ? ramp.main : ramp.shadow;
  if (ramp.deep && dot < -0.64) return ramp.deep;
  return ramp.shadow;
}

/**
 * 64x64 binary-alpha pixel buffer helper with hard-edged raster primitives
 * sharing a consistent top-left directional light source.
 */
export class PixelGrid {
  readonly size: number;
  readonly data: Uint8ClampedArray;

  constructor(size = GRID_SIZE) {
    this.size = size;
    this.data = new Uint8ClampedArray(size * size * 4);
  }

  inBounds(x: number, y: number): boolean {
    return x >= 0 && x < this.size && y >= 0 && y < this.size;
  }

  getAlpha(x: number, y: number): number {
    const ix = Math.round(x);
    const iy = Math.round(y);
    if (!this.inBounds(ix, iy)) return 0;
    return this.data[(iy * this.size + ix) * 4 + 3];
  }

  getPixel(x: number, y: number): Rgba | null {
    const ix = Math.round(x);
    const iy = Math.round(y);
    if (!this.inBounds(ix, iy)) return null;
    const idx = (iy * this.size + ix) * 4;
    if (this.data[idx + 3] === 0) return null;
    return [this.data[idx], this.data[idx + 1], this.data[idx + 2], 255];
  }

  setPixel(x: number, y: number, color: Rgba): void {
    const ix = Math.round(x);
    const iy = Math.round(y);
    if (!this.inBounds(ix, iy)) return;
    if (color[3] === 0) return;
    const idx = (iy * this.size + ix) * 4;
    this.data[idx] = color[0];
    this.data[idx + 1] = color[1];
    this.data[idx + 2] = color[2];
    this.data[idx + 3] = 255;
  }

  clearPixel(x: number, y: number): void {
    const ix = Math.round(x);
    const iy = Math.round(y);
    if (!this.inBounds(ix, iy)) return;
    const idx = (iy * this.size + ix) * 4;
    this.data[idx] = 0;
    this.data[idx + 1] = 0;
    this.data[idx + 2] = 0;
    this.data[idx + 3] = 0;
  }

  fillRect(x: number, y: number, w: number, h: number, color: Rgba): void {
    for (let dy = 0; dy < h; dy++) {
      for (let dx = 0; dx < w; dx++) {
        this.setPixel(x + dx, y + dy, color);
      }
    }
  }

  drawStamp(
    offsetX: number,
    offsetY: number,
    rows: readonly string[],
    paletteMap: Record<string, Rgba | undefined>
  ): void {
    for (let ry = 0; ry < rows.length; ry++) {
      const row = rows[ry];
      for (let rx = 0; rx < row.length; rx++) {
        const ch = row[rx];
        if (ch === "." || ch === " ") continue;
        const color = paletteMap[ch];
        if (color) {
          this.setPixel(offsetX + rx, offsetY + ry, color);
        }
      }
    }
  }

  drawLine(x0: number, y0: number, x1: number, y1: number, color: Rgba): void {
    let ix0 = Math.round(x0);
    let iy0 = Math.round(y0);
    const ix1 = Math.round(x1);
    const iy1 = Math.round(y1);
    const dx = Math.abs(ix1 - ix0);
    const sx = ix0 < ix1 ? 1 : -1;
    const dy = -Math.abs(iy1 - iy0);
    const sy = iy0 < iy1 ? 1 : -1;
    let err = dx + dy;

    while (true) {
      this.setPixel(ix0, iy0, color);
      if (ix0 === ix1 && iy0 === iy1) break;
      const e2 = 2 * err;
      if (e2 >= dy) {
        err += dy;
        ix0 += sx;
      }
      if (e2 <= dx) {
        err += dx;
        iy0 += sy;
      }
    }
  }

  fillDisc(cx: number, cy: number, radius: number, color: Rgba): void {
    const r = Math.max(0, radius);
    if (r < 0.6) {
      this.setPixel(cx, cy, color);
      return;
    }
    const minX = Math.floor(cx - r);
    const maxX = Math.ceil(cx + r);
    const minY = Math.floor(cy - r);
    const maxY = Math.ceil(cy + r);
    const rSq = (r + 0.35) * (r + 0.35);
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const dx = x - cx;
        const dy = y - cy;
        if (dx * dx + dy * dy <= rSq) {
          this.setPixel(x, y, color);
        }
      }
    }
  }

  fillShadedEllipse(
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    ramp: ShadeRamp,
    opts?: {
      dither?: boolean;
      clipYMin?: number;
      clipYMax?: number;
      clipXMin?: number;
      clipXMax?: number;
      biasY?: number;
    }
  ): void {
    if (rx <= 0 || ry <= 0) return;
    const minX = Math.max(opts?.clipXMin ?? 0, Math.floor(cx - rx - 1));
    const maxX = Math.min(opts?.clipXMax ?? this.size - 1, Math.ceil(cx + rx + 1));
    const minY = Math.max(opts?.clipYMin ?? 0, Math.floor(cy - ry - 1));
    const maxY = Math.min(opts?.clipYMax ?? this.size - 1, Math.ceil(cy + ry + 1));
    const dither = opts?.dither ?? true;
    const biasY = opts?.biasY ?? 0;

    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const nx = (x - cx) / rx;
        const ny = (y - cy) / ry;
        if (nx * nx + ny * ny <= 1.03) {
          const color = pickRampColor(nx, ny + biasY, x, y, ramp, dither);
          this.setPixel(x, y, color);
        }
      }
    }
  }

  /**
   * Sticker-style soft fill: mostly the main tone, a thin shadow rim on the
   * lower right and a small highlight crescent on the upper left. No dithering.
   */
  fillSoftEllipse(
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    ramp: ShadeRamp,
    _opts?: unknown
  ): void {
    if (rx <= 0 || ry <= 0) return;
    // highlight is a half step between main and light so the coat stays matte
    const soft: Rgba = [
      Math.round((ramp.main[0] + ramp.light[0]) / 2),
      Math.round((ramp.main[1] + ramp.light[1]) / 2),
      Math.round((ramp.main[2] + ramp.light[2]) / 2),
      255,
    ];
    const minX = Math.max(0, Math.floor(cx - rx - 1));
    const maxX = Math.min(this.size - 1, Math.ceil(cx + rx + 1));
    const minY = Math.max(0, Math.floor(cy - ry - 1));
    const maxY = Math.min(this.size - 1, Math.ceil(cy + ry + 1));
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const nx = (x - cx) / rx;
        const ny = (y - cy) / ry;
        const d = nx * nx + ny * ny;
        if (d > 1.03) continue;
        const dot = nx * LIGHT_X + ny * LIGHT_Y;
        let color = ramp.main;
        if (d > 0.52 && dot < -0.4) color = ramp.shadow;
        else if (d > 0.36 && d < 0.66 && dot > 0.56) color = soft;
        this.setPixel(x, y, color);
      }
    }
  }

  fillShadedPolygon(
    points: ReadonlyArray<readonly [number, number]>,
    ramp: ShadeRamp,
    opts?: { dither?: boolean }
  ): void {
    if (points.length < 3) return;
    let minX = this.size - 1;
    let maxX = 0;
    let minY = this.size - 1;
    let maxY = 0;

    for (const [px, py] of points) {
      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (py < minY) minY = py;
      if (py > maxY) maxY = py;
    }

    const iMinX = Math.max(0, Math.floor(minX));
    const iMaxX = Math.min(this.size - 1, Math.ceil(maxX));
    const iMinY = Math.max(0, Math.floor(minY));
    const iMaxY = Math.min(this.size - 1, Math.ceil(maxY));
    const cx = (minX + maxX) * 0.5;
    const cy = (minY + maxY) * 0.5;
    const halfW = Math.max(1, (maxX - minX) * 0.5);
    const halfH = Math.max(1, (maxY - minY) * 0.5);
    const dither = opts?.dither ?? false;

    for (let y = iMinY; y <= iMaxY; y++) {
      const py = y + 0.01;
      const intersections: number[] = [];
      for (let i = 0; i < points.length; i++) {
        const [x1, y1] = points[i];
        const [x2, y2] = points[(i + 1) % points.length];
        if ((y1 <= py && y2 > py) || (y2 <= py && y1 > py)) {
          const t = (py - y1) / (y2 - y1);
          intersections.push(x1 + t * (x2 - x1));
        }
      }
      intersections.sort((a, b) => a - b);
      for (let k = 0; k + 1 < intersections.length; k += 2) {
        const startX = Math.max(iMinX, Math.round(intersections[k]));
        const endX = Math.min(iMaxX, Math.round(intersections[k + 1]));
        for (let x = startX; x <= endX; x++) {
          const nx = (x - cx) / halfW;
          const ny = (y - cy) / halfH;
          this.setPixel(x, y, pickRampColor(nx, ny, x, y, ramp, dither));
        }
      }
    }
  }

  /**
   * Draws a tapered curve sampled through quadratic/polyline control points.
   * For 3 control points [p0, p1, p2], interpolates a smooth quadratic Bezier;
   * for N points, subdivides each segment smoothly.
   */
  drawThickCurve(
    points: ReadonlyArray<readonly [number, number]>,
    rStart: number,
    rEnd: number,
    ramp: ShadeRamp,
    opts?: {
      tipColor?: Rgba;
      tipLight?: Rgba;
      tipFrom?: number;
      steps?: number;
    }
  ): void {
    if (points.length < 2) return;
    const steps = opts?.steps ?? 28;
    const tipFrom = opts?.tipFrom ?? 1.1;

    const sampleAt = (t: number): [number, number] => {
      if (points.length === 2) {
        return [
          points[0][0] + (points[1][0] - points[0][0]) * t,
          points[0][1] + (points[1][1] - points[0][1]) * t,
        ];
      }
      if (points.length === 3) {
        const u = 1 - t;
        return [
          u * u * points[0][0] + 2 * u * t * points[1][0] + t * t * points[2][0],
          u * u * points[0][1] + 2 * u * t * points[1][1] + t * t * points[2][1],
        ];
      }
      // Smooth piecewise Catmull-Rom / quadratic spline across N points
      const scaled = t * (points.length - 1);
      const idx = Math.min(points.length - 2, Math.floor(scaled));
      const localT = scaled - idx;
      const p0 = points[Math.max(0, idx - 1)];
      const p1 = points[idx];
      const p2 = points[idx + 1];
      const p3 = points[Math.min(points.length - 1, idx + 2)];
      const t2 = localT * localT;
      const t3 = t2 * localT;
      const x =
        0.5 *
        (2 * p1[0] +
          (-p0[0] + p2[0]) * localT +
          (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
          (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
      const y =
        0.5 *
        (2 * p1[1] +
          (-p0[1] + p2[1]) * localT +
          (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
          (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
      return [x, y];
    };

    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const [sx, sy] = sampleAt(t);
      const r = rStart + (rEnd - rStart) * t;
      const isTip = t >= tipFrom && Boolean(opts?.tipColor);
      const activeRamp: ShadeRamp = isTip
        ? {
            light: opts?.tipLight ?? opts!.tipColor!,
            main: opts!.tipColor!,
            shadow: ramp.accentShadowFallback ?? ramp.shadow,
          }
        : ramp;
      const effectiveRadius = Math.max(0.6, r);
      const minX = Math.floor(sx - effectiveRadius - 1);
      const maxX = Math.ceil(sx + effectiveRadius + 1);
      const minY = Math.floor(sy - effectiveRadius - 1);
      const maxY = Math.ceil(sy + effectiveRadius + 1);
      const rSq = (effectiveRadius + 0.35) * (effectiveRadius + 0.35);

      for (let py = minY; py <= maxY; py++) {
        for (let px = minX; px <= maxX; px++) {
          const dx = px - sx;
          const dy = py - sy;
          if (dx * dx + dy * dy <= rSq) {
            const nx = dx / Math.max(1, effectiveRadius);
            const ny = dy / Math.max(1, effectiveRadius);
            this.setPixel(px, py, pickRampColor(nx, ny, px, py, activeRamp, false));
          }
        }
      }
    }
  }

  /**
   * Composites another PixelGrid on top of this one, optionally shifting by (dx, dy).
   */
  blitFrom(src: PixelGrid, dx = 0, dy = 0): void {
    const limit = Math.min(this.size, src.size);
    for (let y = 0; y < limit; y++) {
      for (let x = 0; x < limit; x++) {
        const idx = (y * src.size + x) * 4;
        if (src.data[idx + 3] === 255) {
          this.setPixel(x + dx, y + dy, [
            src.data[idx],
            src.data[idx + 1],
            src.data[idx + 2],
            255,
          ]);
        }
      }
    }
  }

  /**
   * Returns a horizontally mirrored copy of this pixel buffer (x -> size - 1 - x).
   */
  mirrorHorizontal(): PixelGrid {
    const out = new PixelGrid(this.size);
    for (let y = 0; y < this.size; y++) {
      for (let x = 0; x < this.size; x++) {
        const srcIdx = (y * this.size + x) * 4;
        if (this.data[srcIdx + 3] === 255) {
          const mx = this.size - 1 - x;
          const dstIdx = (y * this.size + mx) * 4;
          out.data[dstIdx] = this.data[srcIdx];
          out.data[dstIdx + 1] = this.data[srcIdx + 1];
          out.data[dstIdx + 2] = this.data[srcIdx + 2];
          out.data[dstIdx + 3] = 255;
        }
      }
    }
    return out;
  }

  /**
   * Adds a clean 1px orthogonal dark tinted outline around all opaque pixels
   * currently bordered by transparency.
   */
  applyOutline(outlineColor: Rgba): void {
    const toOutline: Array<[number, number]> = [];
    for (let y = 0; y < this.size; y++) {
      for (let x = 0; x < this.size; x++) {
        if (this.getAlpha(x, y) !== 0) continue;
        if (
          this.getAlpha(x - 1, y) === 255 ||
          this.getAlpha(x + 1, y) === 255 ||
          this.getAlpha(x, y - 1) === 255 ||
          this.getAlpha(x, y + 1) === 255
        ) {
          toOutline.push([x, y]);
        }
      }
    }
    for (const [x, y] of toOutline) {
      this.setPixel(x, y, outlineColor);
    }
  }
}
