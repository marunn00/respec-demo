import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as THREE from "three";
import { buildVillageLayout } from "@/scene/village/layout";
import { createWorldUniforms } from "@/scene/village/worldShader";
import {
  buildProps,
  evalInvalidReturn,
  HOUSE_SKIN_IDS,
  isYardPlacementValid,
  resolveHouseSkin,
  skinCrossFadeWeights,
  worldToYardTile,
  YARD_COLS,
  YARD_ROWS,
  yardItemFootprint,
  yardOccupiedCells,
  yardTileToWorld,
} from "@/scene/village/houses";

let prevDoc: unknown;

function installCanvasStub(): void {
  prevDoc = (globalThis as { document?: unknown }).document;
  (globalThis as { document?: unknown }).document = {
    createElement(tag: string) {
      if (tag !== "canvas") return {};
      const cv = {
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
      return cv;
    },
  };
}

beforeAll(installCanvasStub);
afterAll(() => {
  (globalThis as { document?: unknown }).document = prevDoc;
});

describe("Wave 2 house skins & 3x2 yard placement", () => {
  const layout = buildVillageLayout([
    { id: 11, name: "별이", species: "spirit", formStage: 2, category: "saju", location: "home", routineSlot: "rest", hasUnread: false },
    { id: 12, name: "콩이", species: "panda", formStage: 1, category: "meal", location: "home", routineSlot: "meal", hasUnread: false },
    { id: 13, name: "구름이", species: "redpanda", formStage: 1, category: "weather", location: "home", routineSlot: "rest", hasUnread: false },
  ]);

  it("resolves all 5 BE-2 house skin IDs with distinct roof/wall/door materials and falls back safely", () => {
    const roofs = new Set<string | null>();
    const walls = new Set<string | null>();
    const doors = new Set<string | null>();

    for (const skinId of HOUSE_SKIN_IDS) {
      const spec = resolveHouseSkin(skinId);
      expect(spec.id).toBe(skinId);
      if (skinId !== "skin_default") {
        expect(spec.roofTex).toBeTruthy();
        expect(spec.wallTex).toBeTruthy();
        expect(spec.doorTex).toBeTruthy();
        roofs.add(spec.roofTex);
        walls.add(spec.wallTex);
        doors.add(spec.doorTex);
      }
    }
    expect(roofs.size).toBe(4);
    expect(walls.size).toBe(4);
    expect(doors.size).toBe(4);
    expect(resolveHouseSkin("nonexistent_skin").id).toBe("skin_default");
  });

  it("maps 3x2 yard tile coordinates to world and back accurately", () => {
    for (const lot of layout.lots.filter((l) => l.petId !== null)) {
      for (let z = 0; z < YARD_ROWS; z++) {
        for (let x = 0; x < YARD_COLS; x++) {
          const w = yardTileToWorld(layout, lot, x, z);
          const back = worldToYardTile(lot, w.x, w.z);
          expect(back).toEqual({ x, z });
        }
      }
      const far = yardTileToWorld(layout, lot, 0, 0);
      expect(worldToYardTile(lot, far.x - 4, far.z)).toBeNull();
    }
  });

  it("rebuilds house skins, renders all 5 yard props with landing squash/dust, and toggles 3x2 yard edit + ghost", () => {
    const props = buildProps(layout, createWorldUniforms());
    const baseLightsCount = props.lights.length;
    const landed: string[] = [];

    props.setHouseDecor(
      11,
      {
        skinId: "skin_starlight_roof",
        yard: [
          { itemId: "yard_lantern", x: 0, z: 0, rotation: 0 },
          { itemId: "yard_mailbox", x: 2, z: 1, rotation: 90 },
        ],
      },
      {
        animate: true,
        onLand: (_pos, itemId) => landed.push(itemId),
      }
    );
    expect(landed).toEqual(["yard_lantern", "yard_mailbox"]);
    expect(props.lights.length).toBeGreaterThan(baseLightsCount);

    // Calling again with identical yard layout must not re-trigger landing dust
    props.setHouseDecor(
      11,
      {
        skinId: "skin_hanok_tile",
        yard: [
          { itemId: "yard_lantern", x: 0, z: 0, rotation: 0 },
          { itemId: "yard_mailbox", x: 2, z: 1, rotation: 90 },
        ],
      },
      {
        animate: true,
        onLand: (_pos, itemId) => landed.push(itemId),
      }
    );
    expect(landed).toHaveLength(2);

    // Apply remaining BE-2 yard catalog props + skins to pet 12 & 13
    props.setHouseDecor(12, {
      skinId: "skin_herb_cottage",
      yard: [
        { itemId: "yard_bench", x: 0, z: 1, rotation: 0 },
        { itemId: "yard_flower_arch", x: 1, z: 0, rotation: 180 },
      ],
    });
    props.setHouseDecor(13, {
      skinId: "skin_raindrop_glass",
      yard: [{ itemId: "yard_pinwheel", x: 2, z: 0, rotation: 270 }],
    });

    // Yard edit mode exposes 6 tappable 3x2 tiles, clean square LineSegments borders (no wireframe slash), and valid/invalid ghost tint
    const edit = props.setYardEditMode(12);
    expect(edit).not.toBeNull();
    expect(props.yardHitTargets).toHaveLength(6);
    const editGroup = props.group.getObjectByName("yard-edit") as THREE.Group;
    const lineRims = editGroup.children.filter((c) => c instanceof THREE.LineSegments);
    expect(lineRims).toHaveLength(6);

    props.setYardGhost({ itemId: "yard_bench", x: 1, z: 1, rotation: 90, valid: true });
    const ghostGroup = props.group.getObjectByName("yard-ghost") as THREE.Group;
    expect(ghostGroup.children.length).toBeGreaterThan(0);

    props.setYardGhost({ itemId: "yard_bench", x: 1, z: 0, rotation: 0, valid: false });
    props.setWind(28);
    props.setSeason("autumn", "chuseok_lanterns");
    props.update(0.1, 1.5, 0.5, 0.2, false, 1 / 32);

    props.setYardEditMode(null);
    expect(props.yardHitTargets).toHaveLength(0);
    expect(ghostGroup.children).toHaveLength(0);
    expect(editGroup.children).toHaveLength(0);

    props.dispose();
  });

  it("validates 3x2 yard placement, cross-fade & return curves, picking, selection ring, anchors, and skin cross-fade", () => {
    expect(yardItemFootprint("yard_bench", 0)).toEqual({ w: 1, d: 1 });
    expect(yardOccupiedCells("yard_bench", 1, 1, 90)).toEqual([{ x: 1, z: 1 }]);

    const existing = [
      { key: "k1", itemId: "yard_bench", x: 0, y: 0, rotation: 0 as const },
      { key: "k2", itemId: "yard_lantern", x: 2, y: 1, rotation: 90 as const },
    ];
    expect(isYardPlacementValid(existing, { itemId: "yard_mailbox", x: 1, y: 0, rotation: 0 })).toBe(true);
    expect(isYardPlacementValid(existing, { itemId: "yard_mailbox", x: 0, y: 0, rotation: 0 })).toBe(false);
    expect(isYardPlacementValid(existing, { itemId: "yard_mailbox", x: 0, y: 0, rotation: 0, ignoreKey: "k1" })).toBe(true);
    expect(isYardPlacementValid(existing, { itemId: "yard_mailbox", x: 3, y: 0, rotation: 0 })).toBe(false);
    expect(isYardPlacementValid(existing, { itemId: "yard_mailbox", x: 0, y: 2, rotation: 0 })).toBe(false);

    const midFade = skinCrossFadeWeights(0.18, 0.36, false);
    expect(midFade.done).toBe(false);
    expect(midFade.inOpacity).toBeCloseTo(0.5, 2);
    expect(midFade.outOpacity).toBeCloseTo(0.5, 2);
    expect(skinCrossFadeWeights(0.05, 0.36, true)).toEqual({ outOpacity: 0, inOpacity: 1, done: true });

    const arcMid = evalInvalidReturn(0.5, { x: 0, y: 0, z: 0 }, { x: 2, y: 0, z: 2 });
    expect(arcMid.x).toBeCloseTo(1.75, 2);
    expect(arcMid.y).toBeGreaterThan(0.15);
    const fadeDrop = evalInvalidReturn(1, { x: 1, y: 0, z: 1 }, null);
    expect(fadeDrop.opacity).toBeCloseTo(0, 5);

    const props = buildProps(layout, createWorldUniforms());
    props.setHouseDecor(11, {
      skinId: "skin_default",
      yard: [
        { key: "y1", itemId: "yard_bench", x: 0, z: 0, rotation: 0 },
        { key: "y2", itemId: "yard_lantern", x: 2, z: 1, rotation: 90 },
      ],
    });
    props.setYardEditMode(11);
    expect(props.yardItemHitTargets).toHaveLength(2);

    const focus = props.getYardFocusFrame(11);
    expect(focus).not.toBeNull();
    expect(focus!.radiusWorld).toBeGreaterThan(1.5);

    // Downward ray over (0, 0) hits placed item y1 in pickYard, while pickYardTile still returns the underlying tile
    const w0 = props.getYardTileWorld(11, 0, 0)!;
    const downRay0 = new THREE.Ray(new THREE.Vector3(w0.x, w0.y + 5, w0.z), new THREE.Vector3(0, -1, 0));
    const itemPick = props.pickYard(downRay0);
    expect(itemPick).toMatchObject({ kind: "item", key: "y1", itemId: "yard_bench", x: 0, z: 0, rotation: 0 });
    const tilePick0 = props.pickYardTile(downRay0);
    expect(tilePick0).toMatchObject({ x: 0, z: 0 });

    // Hiding y1 prevents pickYard from hitting it and lets tile show through
    props.setYardHiddenKey("y1");
    expect(props.pickYard(downRay0)).toMatchObject({ kind: "tile", x: 0, z: 0 });
    expect(props.getYardItemAnchorWorld("y1")).toBeNull();

    // Selecting y2 reveals selection ring and returns world anchor above the lantern
    props.setYardSelection("y2");
    const selGroup = props.group.getObjectByName("yard-selection")!;
    expect(selGroup.visible).toBe(true);
    const anchor = props.getYardItemAnchorWorld("y2");
    expect(anchor).not.toBeNull();
    expect(anchor!.y).toBeGreaterThan(w0.y + 0.5);

    // Invalid return animates and restores y1 when finished
    const w1 = props.getYardTileWorld(11, 1, 0)!;
    props.playYardInvalidReturn({
      itemId: "yard_bench",
      fromWorld: w1,
      toWorld: w0,
      rotation: 0,
      restoreKey: "y1",
      reducedMotion: false,
    });
    for (let i = 0; i < 12; i++) props.update(0.03, i * 0.03, 0.4, 0.1, false, 1 / 32);
    expect(props.pickYard(downRay0)).toMatchObject({ kind: "item", key: "y1" });

    // Cross-fade house skin change cleans up temporary fade group once done
    props.setHouseDecor(
      11,
      {
        skinId: "skin_starlight_roof",
        yard: [
          { key: "y1", itemId: "yard_bench", x: 0, z: 0, rotation: 0 },
          { key: "y2", itemId: "yard_lantern", x: 2, z: 1, rotation: 90 },
        ],
      },
      { crossFade: true, reducedMotion: false }
    );
    expect(props.group.children.some((c) => c.name === "house-fade-out")).toBe(true);
    for (let i = 0; i < 20; i++) props.update(0.03, i * 0.03, 0.4, 0.1, false, 1 / 32);
    expect(props.group.children.some((c) => c.name === "house-fade-out")).toBe(false);

    props.setYardEditMode(null);
    props.dispose();
  });
});
