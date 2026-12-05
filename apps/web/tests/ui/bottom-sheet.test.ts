import { describe, expect, it } from "vitest";
import {
  DEFAULT_SNAPS,
  resolveSnapAfterDrag,
  sheetOffsetPx,
  springStep,
} from "@/components/shell/sheetSnap";

const VH = 800;

describe("sheetSnap", () => {
  it("default snaps are 0.35 / 0.6 / 0.92", () => {
    expect(DEFAULT_SNAPS).toEqual([0.35, 0.6, 0.92]);
  });

  it("slow drag settles on the nearest snap", () => {
    // at 0.6, drag up 200px (0.25 vh) slowly → 0.85 → nearest 0.92
    expect(
      resolveSnapAfterDrag({ current: 0.6, dragPx: -200, velocity: 0, viewportH: VH })
    ).toBe(0.92);
    // at 0.92, drag down 150px (~0.19) → 0.73 → nearest 0.6
    expect(
      resolveSnapAfterDrag({ current: 0.92, dragPx: 150, velocity: 0.1, viewportH: VH })
    ).toBe(0.6);
  });

  it("fast flick moves exactly one snap in the flick direction", () => {
    expect(
      resolveSnapAfterDrag({ current: 0.35, dragPx: -20, velocity: -1.2, viewportH: VH })
    ).toBe(0.6);
    expect(
      resolveSnapAfterDrag({ current: 0.92, dragPx: 20, velocity: 1.2, viewportH: VH })
    ).toBe(0.6);
  });

  it("flick down from the lowest snap closes", () => {
    expect(
      resolveSnapAfterDrag({ current: 0.35, dragPx: 30, velocity: 0.9, viewportH: VH })
    ).toBe("close");
  });

  it("dragging far below the lowest snap closes even slowly", () => {
    expect(
      resolveSnapAfterDrag({ current: 0.6, dragPx: 420, velocity: 0, viewportH: VH })
    ).toBe("close");
  });

  it("respects custom snap lists", () => {
    expect(
      resolveSnapAfterDrag({ current: 0.92, dragPx: 10, velocity: 0, viewportH: VH, snaps: [0.92] })
    ).toBe(0.92);
    expect(
      resolveSnapAfterDrag({ current: 0.92, dragPx: 40, velocity: 1.5, viewportH: VH, snaps: [0.92] })
    ).toBe("close");
  });

  it("offset is 0 at the top snap and grows as the sheet lowers", () => {
    expect(sheetOffsetPx(0.92, 0.92, VH)).toBe(0);
    expect(sheetOffsetPx(0.6, 0.92, VH)).toBeCloseTo(256);
  });

  it("spring converges to target (stiffness 400, damping 36)", () => {
    let s = { x: 300, v: 0 };
    for (let i = 0; i < 120; i += 1) s = springStep(s, 0, 1 / 60);
    expect(Math.abs(s.x)).toBeLessThan(0.5);
    expect(Math.abs(s.v)).toBeLessThan(1);
  });
});
