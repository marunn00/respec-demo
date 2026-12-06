import { describe, it, expect } from "vitest";
import { composeWearableIcon } from "@respec/pixel-engine";
import { CATALOG_ITEMS } from "@/lib/catalog";
import { applyPixelOutline, renderItemThumbnail } from "@/scene/village/itemThumbnailer";

describe("catalog item thumbnailer & wearable icons", () => {
  it("adds a 1px dark-ink outline strictly to transparent 4-neighbors of opaque pixels", () => {
    const w = 5;
    const h = 5;
    const rgba = new Uint8ClampedArray(w * h * 4);
    // Center pixel (2,2) opaque red
    const c = (2 * w + 2) * 4;
    rgba[c] = 220;
    rgba[c + 1] = 80;
    rgba[c + 2] = 60;
    rgba[c + 3] = 255;

    applyPixelOutline(rgba, w, h, [28, 22, 38]);

    // 4 cardinal neighbors get ink
    for (const [x, y] of [
      [1, 2],
      [3, 2],
      [2, 1],
      [2, 3],
    ]) {
      const i = (y * w + x) * 4;
      expect(rgba[i + 3], `(${x},${y}) alpha`).toBe(255);
      expect([rgba[i], rgba[i + 1], rgba[i + 2]]).toEqual([28, 22, 38]);
    }

    // Center pixel remains red
    expect([rgba[c], rgba[c + 1], rgba[c + 2]]).toEqual([220, 80, 60]);

    // Diagonals remain transparent
    for (const [x, y] of [
      [1, 1],
      [3, 1],
      [1, 3],
      [3, 3],
    ]) {
      expect(rgba[(y * w + x) * 4 + 3]).toBe(0);
    }
  });

  it("composes isolated crisp pixel artwork for every wearable in the catalog", () => {
    const wearables = CATALOG_ITEMS.filter((it) => it.type === "wearable");
    expect(wearables.length).toBeGreaterThanOrEqual(15);
    for (const item of wearables) {
      const buf = composeWearableIcon(item.id);
      expect(buf, item.id).not.toBeNull();
      let opaque = 0;
      for (let i = 3; i < buf!.length; i += 4) if (buf![i] > 0) opaque++;
      expect(opaque, `${item.id} opaque count`).toBeGreaterThanOrEqual(4);
    }
    expect(composeWearableIcon("unknown_wearable_xyz")).toBeNull();
  });

  it("returns null gracefully for unknown catalog item ids", async () => {
    expect(await renderItemThumbnail("no_such_item")).toBeNull();
  });
});
