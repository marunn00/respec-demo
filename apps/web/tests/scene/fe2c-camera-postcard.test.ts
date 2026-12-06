import { describe, it, expect } from "vitest";
import { formatPostcardCaption, isDoubleTap, stepCameraPhysics } from "@/scene/village/VillageApi";

describe("camera inertia, edge spring, double-tap & postcard (TDD)", () => {
  it("stepCameraPhysics decays velocity inside bounds and springs back from overscroll", () => {
    const bounds = { minX: -5, maxX: 5, minZ: -4, maxZ: 6 };

    // 1. Coasting inside bounds decays velocity smoothly
    const coast = { x: 0, z: 0, vx: 6, vz: -4 };
    stepCameraPhysics(coast, bounds, 0.05, false);
    expect(coast.x).toBeGreaterThan(0);
    expect(coast.vx).toBeLessThan(6);
    expect(coast.vx).toBeGreaterThan(0);

    // 2. Overscrolled past maxX springs back inside bounds
    const over = { x: 6.4, z: 0, vx: 0, vz: 0 };
    for (let i = 0; i < 60; i++) stepCameraPhysics(over, bounds, 1 / 60, false);
    expect(over.x).toBeLessThanOrEqual(bounds.maxX + 0.05);
    expect(over.x).toBeGreaterThanOrEqual(bounds.maxX - 0.15);
    expect(Number.isFinite(over.x)).toBe(true);

    // 3. Reduced motion snaps directly to bounds and stops velocity
    const rm = { x: 7.2, z: -8, vx: 5, vz: -5 };
    stepCameraPhysics(rm, bounds, 0.016, true);
    expect(rm.x).toBe(bounds.maxX);
    expect(rm.z).toBe(bounds.minZ);
    expect(rm.vx).toBe(0);
    expect(rm.vz).toBe(0);
  });

  it("isDoubleTap detects quick nearby taps and rejects slow or distant ones", () => {
    const first = { x: 180, y: 320, atMs: 1000 };
    expect(isDoubleTap(null, first)).toBe(false);
    expect(isDoubleTap(first, { x: 192, y: 330, atMs: 1240 })).toBe(true);
    expect(isDoubleTap(first, { x: 192, y: 330, atMs: 1500 })).toBe(false);
    expect(isDoubleTap(first, { x: 260, y: 330, atMs: 1180 })).toBe(false);
  });

  it("formatPostcardCaption formats KST date and Korean solar term", () => {
    const d = new Date("2026-12-06T20:00:00Z"); // 2026-12-07 05:00 KST!
    expect(formatPostcardCaption(d, "대설")).toBe("별숲 섬 · 2026.12.07 · 대설");
  });
});
