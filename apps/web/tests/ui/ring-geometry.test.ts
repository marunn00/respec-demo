import { describe, expect, it } from "vitest";
import {
  buttonHitsSprite,
  DEFAULT_PET_RADIUS,
  layoutRing,
  RING_BUTTON,
  RING_MIN_RADIUS,
} from "@/components/home/ringGeometry";

// 390×844 phone: header + safe top ≈ 111, tab bar + today card ≈ 166 from the bottom
const PHONE = { left: 8, top: 111, right: 382, bottom: 678 };
const HALF = RING_BUTTON / 2;

function inside(p: { x: number; y: number }, b: typeof PHONE) {
  return p.x - HALF >= b.left - 0.01 && p.x + HALF <= b.right + 0.01 && p.y - HALF >= b.top - 0.01 && p.y + HALF <= b.bottom + 0.01;
}

describe("action ring geometry", () => {
  it("centres on the pet body with radius = sprite radius + 28 (min 72)", () => {
    const l = layoutRing({ x: 195, y: 380, radius: 60 }, PHONE);
    expect(l.cx).toBe(195);
    expect(l.cy).toBe(380);
    expect(l.r).toBe(88);
    expect(layoutRing({ x: 195, y: 380, radius: 20 }, PHONE).r).toBe(RING_MIN_RADIUS);
  });

  it("falls back to a 40px pet when the engine gives no radius", () => {
    const l = layoutRing({ x: 195, y: 380 }, PHONE);
    expect(l.petRadius).toBe(DEFAULT_PET_RADIUS);
    expect(l.r).toBe(Math.max(RING_MIN_RADIUS, DEFAULT_PET_RADIUS + 28));
  });

  it("buttons go clockwise from the top: 대화, 주 기록, 더보기, 방", () => {
    const [top, right, bottom, left] = layoutRing({ x: 195, y: 380, radius: 50 }, PHONE).buttons;
    expect(top.y).toBeLessThan(380);
    expect(right.x).toBeGreaterThan(195);
    expect(bottom.y).toBeGreaterThan(380);
    expect(left.x).toBeLessThan(195);
  });

  it("no button ever overlaps the sprite box, for any size", () => {
    for (const radius of [16, 30, 40, 60, 90]) {
      const a = { x: 195, y: 390, radius };
      const l = layoutRing(a, PHONE);
      for (const b of l.buttons) expect(buttonHitsSprite(b, a, l.petRadius)).toBe(false);
    }
  });

  it("shifts the whole ring inside the safe area near edges, still clear of the sprite", () => {
    const corners = [
      { x: 12, y: 130 },
      { x: 380, y: 130 },
      { x: 20, y: 660 },
      { x: 375, y: 640 },
      { x: 330, y: 400 },
    ];
    for (const c of corners) {
      const a = { ...c, radius: 44 };
      const l = layoutRing(a, PHONE);
      expect(l.shifted).toBe(true);
      for (const b of l.buttons) {
        expect(buttonHitsSprite(b, a, l.petRadius)).toBe(false);
      }
      for (const b of l.buttons) expect(inside(b, PHONE)).toBe(true);
      // still clockwise: each next button is further clockwise around the pet
      const ang = l.buttons.map((b) => Math.atan2(b.x - l.cx, -(b.y - l.cy)));
      for (let i = 1; i < ang.length; i += 1) {
        const step = ((ang[i] - ang[i - 1]) * 180) / Math.PI;
        expect(((step % 360) + 360) % 360).toBeLessThan(180);
      }
    }
  });

  it("a pet comfortably inside the world keeps every button in bounds", () => {
    const l = layoutRing({ x: 200, y: 400, radius: 48 }, PHONE);
    expect(l.shifted).toBe(false);
    for (const b of l.buttons) expect(inside(b, PHONE)).toBe(true);
  });
});
