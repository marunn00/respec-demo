import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as THREE from "three";
import { buildVillageLayout } from "@/scene/village/layout";
import { createWorldUniforms } from "@/scene/village/worldShader";
import { buildProps, clampStarCount } from "@/scene/village/houses";
import { plazaBoardGatherSpots } from "@/scene/village/VillageApi";

let prevDoc: unknown;

beforeAll(() => {
  prevDoc = (globalThis as { document?: unknown }).document;
  (globalThis as { document?: unknown }).document = {
    createElement(tag: string) {
      if (tag !== "canvas") return {};
      return {
        width: 16,
        height: 16,
        getContext() {
          return {
            imageSmoothingEnabled: false,
            font: "",
            textAlign: "left",
            textBaseline: "alphabetic",
            fillStyle: "#000",
            createImageData(w: number, h: number) {
              return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) };
            },
            getImageData(_x: number, _y: number, w: number, h: number) {
              return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) };
            },
            putImageData() {},
            drawImage() {},
            fillRect() {},
            fillText() {},
          };
        },
      };
    },
  };
});

afterAll(() => {
  (globalThis as { document?: unknown }).document = prevDoc;
});

describe("Wave 2 plaza 별숲 한판 star jar, pennant & celebration", () => {
  const layout = buildVillageLayout([
    { id: 11, name: "별이", species: "spirit", formStage: 2, category: "saju", location: "plaza", routineSlot: "rest", hasUnread: false },
    { id: 12, name: "콩이", species: "panda", formStage: 1, category: "meal", location: "plaza", routineSlot: "meal", hasUnread: false },
    { id: 13, name: "구름이", species: "redpanda", formStage: 1, category: "weather", location: "plaza", routineSlot: "rest", hasUnread: false },
  ]);

  it("clamps star jar particle counts cleanly within 3..24", () => {
    expect(clampStarCount(0)).toBe(3);
    expect(clampStarCount(12)).toBe(12);
    expect(clampStarCount(40)).toBe(24);
    expect(clampStarCount(Number.NaN)).toBe(3);
  });

  it("places gathered pets in front of the plaza notice board and clear of the central fountain", () => {
    const props = buildProps(layout, createWorldUniforms());
    expect(props.boardPos).not.toBeNull();
    const spots = plazaBoardGatherSpots(props.boardPos!, 3);
    expect(spots).toHaveLength(3);
    for (const s of spots) {
      expect(s.z).toBeGreaterThan(props.boardPos!.z + 0.5);
      // Center fountain sits at world (0, 0) with radius ~1.1
      expect(Math.hypot(s.x, s.z)).toBeGreaterThan(1.3);
    }
    props.dispose();
  });

  it("mounts star jar + outcome pennant on the plaza board, animates stars, and clears on null", () => {
    const props = buildProps(layout, createWorldUniforms());
    const baseLights = props.lights.length;

    for (const outcome of ["ahead", "tied", "behind"] as const) {
      props.setPlazaClash({ ownerTotal: 15, outcome });
      const clashGroup = props.group.getObjectByName("plaza-clash") as THREE.Group;
      expect(clashGroup.children.length).toBeGreaterThan(4);
      expect(props.lights.length).toBe(baseLights + 1);
      props.update(0.05, 2.0, 0.8, 0.9, false, 1 / 32);
    }

    props.setPlazaClash(null);
    const clashGroup = props.group.getObjectByName("plaza-clash") as THREE.Group;
    expect(clashGroup.children).toHaveLength(0);
    expect(props.lights.length).toBe(baseLights);

    props.dispose();
  });
});
