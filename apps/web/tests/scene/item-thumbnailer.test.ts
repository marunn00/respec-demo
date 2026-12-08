import { describe, it, expect } from "vitest";
import { composeWearableIcon } from "@respec/pixel-engine";
import { CATALOG_ITEMS } from "@/lib/catalog";
import { COLLECTION_CATALOG } from "@/lib/collections";
import {
  COLLECTION_THUMBNAIL_KEYS,
  composeProceduralThumbnailRgba,
  HOUSE_SKIN_THUMBNAIL_KEYS,
} from "@/scene/village/collectionThumbnails";
import { applyPixelOutline, renderItemThumbnail } from "@/scene/village/itemThumbnailer";

function decodePngHeader(dataUrl: string): { width: number; height: number; magic: string } {
  const b64 = dataUrl.replace(/^data:image\/png;base64,/, "");
  const bytes = Buffer.from(b64, "base64");
  return {
    magic: bytes.subarray(1, 4).toString("ascii"),
    width: bytes.readUInt32BE(16),
    height: bytes.readUInt32BE(20),
  };
}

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

  it("renders unique, binary-alpha 64px pixel thumbnails for every collection catalog entry, gift fallback, and house skin", async () => {
    const allKeys = new Set<string>([
      ...COLLECTION_CATALOG.map((c) => c.itemKey),
      ...COLLECTION_THUMBNAIL_KEYS,
      ...HOUSE_SKIN_THUMBNAIL_KEYS,
    ]);
    expect(allKeys.size).toBeGreaterThanOrEqual(42);

    const fingerprints = new Set<string>();
    for (const key of allKeys) {
      const sprite = composeProceduralThumbnailRgba(key);
      expect(sprite, `${key} procedural buffer`).not.toBeNull();
      const { width, height, rgba } = sprite!;
      expect(width).toBe(20);
      expect(height).toBe(20);

      let opaque = 0;
      const colors = new Set<number>();
      for (let i = 0; i < rgba.length; i += 4) {
        const a = rgba[i + 3];
        expect(a === 0 || a === 255, `${key} binary alpha`).toBe(true);
        if (a === 255) {
          opaque += 1;
          colors.add((rgba[i] << 16) | (rgba[i + 1] << 8) | rgba[i + 2]);
        }
      }
      expect(opaque, `${key} opaque pixel count`).toBeGreaterThanOrEqual(30);
      expect(colors.size, `${key} palette diversity`).toBeGreaterThanOrEqual(3);

      const fp = Buffer.from(rgba).toString("base64");
      expect(fingerprints.has(fp), `${key} duplicate artwork`).toBe(false);
      fingerprints.add(fp);

      const url64 = await renderItemThumbnail(key, 64);
      expect(url64, `${key}@64`).toMatch(/^data:image\/png;base64,/);
      const hdr64 = decodePngHeader(url64!);
      expect(hdr64).toEqual({ magic: "PNG", width: 64, height: 64 });

      const url44 = await renderItemThumbnail(key, 44);
      expect(url44, `${key}@44`).toMatch(/^data:image\/png;base64,/);
      expect(decodePngHeader(url44!)).toEqual({ magic: "PNG", width: 44, height: 44 });
    }
  });

  it("renders unique, multi-color 64px PNG thumbnails (no plain squares) for every furniture item and room theme", async () => {
    const furnitureAndThemes = CATALOG_ITEMS.filter(
      (it) => it.type === "furniture" || it.type === "room_theme"
    );
    expect(furnitureAndThemes.length).toBeGreaterThanOrEqual(38);

    const fingerprints = new Set<string>();
    for (const item of furnitureAndThemes) {
      const sprite = composeProceduralThumbnailRgba(item.id);
      expect(sprite, `${item.id} procedural sprite`).not.toBeNull();
      const { width, height, rgba } = sprite!;
      expect(width).toBe(20);
      expect(height).toBe(20);

      let opaque = 0;
      const colors = new Set<number>();
      for (let i = 0; i < rgba.length; i += 4) {
        const a = rgba[i + 3];
        expect(a === 0 || a === 255, `${item.id} binary alpha`).toBe(true);
        if (a === 255) {
          opaque += 1;
          colors.add((rgba[i] << 16) | (rgba[i + 1] << 8) | rgba[i + 2]);
        }
      }
      expect(opaque, `${item.id} opaque count`).toBeGreaterThanOrEqual(40);
      expect(colors.size, `${item.id} color richness (must not be a plain square)`).toBeGreaterThanOrEqual(3);

      const fp = Buffer.from(rgba).toString("base64");
      expect(fingerprints.has(fp), `${item.id} duplicate artwork`).toBe(false);
      fingerprints.add(fp);

      const url64 = await renderItemThumbnail(item.id, 64);
      expect(url64, `${item.id}@64`).toMatch(/^data:image\/png;base64,/);
      expect(decodePngHeader(url64!)).toEqual({ magic: "PNG", width: 64, height: 64 });
    }
  });

  it("returns null gracefully for unknown catalog item ids", async () => {
    expect(await renderItemThumbnail("no_such_item")).toBeNull();
  });
});
