import { describe, expect, it } from "vitest";
import { insetsFromBoxes, type Box } from "@/components/home/worldInsets";
import { layoutRing } from "@/components/home/ringGeometry";

const box = (left: number, top: number, width: number, height: number): Box => ({
  left,
  top,
  width,
  height,
  right: left + width,
  bottom: top + height,
});

describe("world insets under floating chrome", () => {
  it("desktop: floating rail left, floating panel right", () => {
    const i = insetsFromBoxes(1440, 900, [box(20, 20, 84, 380), box(960, 20, 460, 860)]);
    expect(i.right).toBe(1440 - 960 + 8);
    expect(i.left).toBe(112);
    expect(i.top).toBe(0);
  });
  it("tall dock on the left becomes a left band", () => {
    const i = insetsFromBoxes(820, 1180, [box(16, 300, 64, 620)]);
    expect(i.left).toBe(88);
  });
  it("phone: header on top, pill bar + today card at the bottom", () => {
    const i = insetsFromBoxes(390, 844, [box(0, 0, 390, 52), box(12, 772, 366, 62), box(16, 690, 358, 64)]);
    expect(i.top).toBe(60);
    expect(i.bottom).toBe(844 - 690 + 8);
    expect(i.left).toBe(0);
    expect(i.right).toBe(0);
  });
  it("collapsed panel frees the right band", () => {
    expect(insetsFromBoxes(1440, 900, []).right).toBe(0);
  });
  it("the ring stays inside the uncovered area", () => {
    const w = 1440;
    const h = 900;
    const ins = insetsFromBoxes(w, h, [box(960, 20, 460, 860)]);
    const l = layoutRing({ x: 930, y: 450, radius: 40 }, { left: ins.left + 8, top: ins.top + 8, right: w - ins.right - 8, bottom: h - ins.bottom - 8 });
    for (const b of l.buttons) expect(b.x + 26).toBeLessThanOrEqual(w - ins.right);
  });
});
