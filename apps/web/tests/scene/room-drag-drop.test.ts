import { afterAll, beforeAll, describe, it, expect, vi } from "vitest";
import * as THREE from "three";
import {
  ROOM_DOOR_TILE,
  ROOM_GRID_SIZE,
  WALL_SNAP_ITEM_IDS,
  WALL_SNAP_ITEMS,
  WALKABLE_FURNITURE_IDS,
  FURNITURE_BASE_FOOTPRINTS,
  footprintWorldCenter,
  getFurnitureFootprint,
  getOccupiedTiles,
  normalizeDecorRotation,
  snapWallPlacement,
  validateRoomPlacement,
} from "@/lib/decor/footprint";
import { buildFurnitureMesh, resolveContextProps } from "@/scene/furniture3d";
import { resolveLightingState } from "@/scene/clock";
import type { TextureRegistry } from "@/scene/textures";
import type { DecorDraftDto, VillagePetInput } from "@/lib/contracts";
import type { PixelPipeline } from "@/scene/village/pixelPipeline";
import {
  ROOM_SELECTION_BOX_COLOR,
  ROOM_SELECTION_RING_COLOR,
  ROOM_SELECTION_TILE_COLOR,
  RoomWorld,
} from "@/scene/village/rooms";

const gAny = globalThis as { document?: unknown };
const hadDoc = "document" in gAny;
const prevDoc = gAny.document;

beforeAll(() => {
  if (typeof gAny.document === "undefined") {
    gAny.document = {
      createElement: () => ({
        width: 64,
        height: 64,
        getContext: () => ({
          imageSmoothingEnabled: false,
          font: "",
          textAlign: "center",
          textBaseline: "middle",
          fillStyle: "#000000",
          fillRect: () => {},
          fillText: () => {},
          clearRect: () => {},
          drawImage: () => {},
          measureText: (txt: string) => ({ width: txt.length * 8 }),
          createImageData: (w: number, h: number) => ({
            data: new Uint8ClampedArray(w * h * 4),
            width: w,
            height: h,
          }),
          getImageData: (_x: number, _y: number, w: number, h: number) => ({
            data: new Uint8ClampedArray(w * h * 4),
            width: w,
            height: h,
          }),
          putImageData: () => {},
        }),
      }),
    };
  }
});

afterAll(() => {
  if (hadDoc) gAny.document = prevDoc;
  else delete gAny.document;
});

const MOCK_TEXTURES = {
  getMaterialTexture: () => new THREE.Texture(),
  getFloorTexture: () => new THREE.Texture(),
  getWallTexture: () => new THREE.Texture(),
  getSkyWindowTexture: () =>
    new THREE.CanvasTexture({ width: 16, height: 16 } as unknown as HTMLCanvasElement),
  updateSkyWindowTexture: () => {},
} as unknown as TextureRegistry;

const DAY_LIGHT = resolveLightingState(new Date(2026, 5, 1, 13, 0, 0), "day");

function makePetInput(overrides: Partial<VillagePetInput> = {}): VillagePetInput {
  return {
    id: 42,
    name: "콩이",
    category: "study",
    species: "puppy",
    formStage: 2,
    paletteId: "default",
    rarity: "common",
    bondLevel: 3,
    mood: "happy",
    hunger: 80,
    energy: 80,
    routineSlot: "day",
    traitsJson: JSON.stringify({}),
    ...overrides,
  } as VillagePetInput;
}

/** Vertical downward ray hitting exact world `(wx, 0, wz)` (e.g., center of tile `(gx, gz)`). */
function rayToWorld(wx: number, wz: number): THREE.Raycaster {
  return new THREE.Raycaster(new THREE.Vector3(wx, 10, wz), new THREE.Vector3(0, -1, 0));
}

function rayToTile(gx: number, gz: number): THREE.Raycaster {
  return rayToWorld(gx - 3.5, gz - 3.5);
}

describe("decor v4.1 shared footprint rules", () => {
  it("exposes expected constants, base footprints, and rotation normalization", () => {
    expect(ROOM_GRID_SIZE).toBe(8);
    expect(ROOM_DOOR_TILE).toEqual({ x: 3, y: 7 });
    expect(WALL_SNAP_ITEM_IDS).toEqual(["neon_sign", "shelf_keepsake"]);
    expect(WALL_SNAP_ITEMS.has("neon_sign")).toBe(true);
    expect(WALKABLE_FURNITURE_IDS).toEqual(["rug_woven", "yoga_mat"]);
    expect(FURNITURE_BASE_FOOTPRINTS.bed_cozy).toEqual({ w: 1, h: 2 });
    expect(FURNITURE_BASE_FOOTPRINTS.dining_table_wood).toEqual({ w: 2, h: 1 });

    expect(normalizeDecorRotation(-90)).toBe(270);
    expect(normalizeDecorRotation(450)).toBe(90);
    expect(normalizeDecorRotation(180)).toBe(180);
  });

  it("swaps WxH footprints at 90/270 degrees and computes occupied tiles & world centers", () => {
    expect(getFurnitureFootprint("bed_cozy", 0)).toEqual({ w: 1, h: 2 });
    expect(getFurnitureFootprint("bed_cozy", 90)).toEqual({ w: 2, h: 1 });
    expect(getFurnitureFootprint("bed_cozy", 180)).toEqual({ w: 1, h: 2 });
    expect(getFurnitureFootprint("bed_cozy", 270)).toEqual({ w: 2, h: 1 });
    expect(getFurnitureFootprint("dining_table_wood", 0)).toEqual({ w: 2, h: 1 });
    expect(getFurnitureFootprint("dining_table_wood", 90)).toEqual({ w: 1, h: 2 });
    expect(getFurnitureFootprint("desk_oak", 90)).toEqual({ w: 1, h: 1 });

    expect(getOccupiedTiles("dining_table_wood", 4, 2, 0)).toEqual([
      { x: 4, y: 2 },
      { x: 5, y: 2 },
    ]);
    expect(getOccupiedTiles("bed_cozy", 1, 2, 0)).toEqual([
      { x: 1, y: 2 },
      { x: 1, y: 3 },
    ]);
    expect(footprintWorldCenter(4, 2, 2, 1)).toEqual({ wx: 1.0, wz: -1.5 });
    expect(footprintWorldCenter(1, 2, 1, 2)).toEqual({ wx: -2.5, wz: -1.0 });
  });

  it("snaps wall items to back (y=0, rot=0) or left (x=0, rot=90) and toggles corner (0,0)", () => {
    expect(snapWallPlacement("neon_sign", 4, 2, 0)).toEqual({ x: 4, y: 0, rotation: 0 });
    expect(snapWallPlacement("shelf_keepsake", 1, 5, 0)).toEqual({ x: 0, y: 5, rotation: 90 });
    expect(snapWallPlacement("neon_sign", 0, 0, 0)).toEqual({ x: 0, y: 0, rotation: 0 });
    expect(snapWallPlacement("neon_sign", 0, 0, 90)).toEqual({ x: 0, y: 0, rotation: 90 });
  });

  it("validates out_of_bounds, door_blocked, pet_wait_blocked, wall_required, collision, and ignoreKey", () => {
    const existing = [
      { key: "k-bed", itemId: "bed_cozy", x: 0, y: 1, rotation: 0 }, // occupies (0,1) & (0,2)
      { key: "k-tbl", itemId: "dining_table_wood", x: 4, y: 4, rotation: 0 }, // (4,4) & (5,4)
    ];

    expect(
      validateRoomPlacement({ itemId: "dining_table_wood", x: 7, y: 2, rotation: 0 }, { existingItems: existing })
    ).toMatchObject({ valid: false, reason: "out_of_bounds" });

    expect(
      validateRoomPlacement({ itemId: "chair_wood", x: 3, y: 7, rotation: 0 }, { existingItems: existing })
    ).toMatchObject({ valid: false, reason: "door_blocked" });

    expect(
      validateRoomPlacement(
        { itemId: "chair_wood", x: 7, y: 7, rotation: 0 },
        { existingItems: existing, petWaitTile: [7, 7] }
      )
    ).toMatchObject({ valid: false, reason: "pet_wait_blocked" });

    // Multi-tile second cell collision: (5,4) is occupied by dining_table_wood anchored at (4,4)
    expect(
      validateRoomPlacement({ itemId: "lamp_desk", x: 5, y: 4, rotation: 0 }, { existingItems: existing })
    ).toMatchObject({ valid: false, reason: "collision" });

    // Rotating bed_cozy at (0,2) would still overlap k-bed if ignoreKey isn't passed, passes when ignoreKey matches
    expect(
      validateRoomPlacement(
        { itemId: "bed_cozy", x: 0, y: 1, rotation: 90 },
        { existingItems: existing, ignoreKey: "k-bed" }
      )
    ).toMatchObject({ valid: true });

    expect(
      validateRoomPlacement({ itemId: "neon_sign", x: 3, y: 3, rotation: 0 }, { existingItems: existing })
    ).toMatchObject({ valid: false, reason: "wall_required" });

    expect(
      validateRoomPlacement({ itemId: "neon_sign", x: 3, y: 0, rotation: 0 }, { existingItems: existing })
    ).toMatchObject({ valid: true });
  });
});

describe("furniture3d multi-tile & yard props", () => {
  it("builds bespoke multi-part meshes for yard_mailbox and yard_pinwheel", () => {
    const mailbox = buildFurnitureMesh("yard_mailbox", 0, MOCK_TEXTURES);
    expect(mailbox.group.children.length).toBeGreaterThanOrEqual(5);

    const pinwheel = buildFurnitureMesh("yard_pinwheel", 90, MOCK_TEXTURES);
    expect(pinwheel.group.children.length).toBeGreaterThanOrEqual(4);
  });

  it("detects adjacency context props along either tile of 1x2 bed_cozy", () => {
    const props = resolveContextProps([
      { key: "bed", itemId: "bed_cozy", gx: 0, gz: 1, rotation: 0 }, // covers (0,1) and (0,2)
      { key: "tea", itemId: "tea_table", gx: 1, gz: 2, rotation: 0 }, // adjacent to second tile (0,2)!
    ]);
    expect(props).toEqual([{ targetKey: "tea", kind: "bedside_book", surfaceY: 0.28 }]);
  });
});

describe("RoomWorld v4.1 drag & drop engine", () => {
  function makeRoom(): RoomWorld {
    const room = new RoomWorld(makePetInput(), { textures: MOCK_TEXTURES, reducedMotion: false }, "#d9826c");
    room.update(0.016, 0, DAY_LIGHT);
    return room;
  }

  it("toggles decor mode grid + [3,7] door marker and parks pet on unblocked non-door wait tile", () => {
    const room = makeRoom();
    const internal = room as unknown as {
      grid: THREE.LineSegments;
      doorMarker: THREE.Group;
      decorWaitTile: [number, number] | null;
    };
    expect(internal.grid.visible).toBe(false);
    expect(internal.doorMarker.visible).toBe(false);

    room.setDecorMode(true);
    expect(internal.grid.visible).toBe(true);
    expect(internal.doorMarker.visible).toBe(true);
    expect(internal.decorWaitTile).not.toBeNull();
    expect(internal.decorWaitTile).not.toEqual([ROOM_DOOR_TILE.x, ROOM_DOOR_TILE.y]);

    room.setDecorMode(false);
    expect(internal.grid.visible).toBe(false);
    expect(internal.doorMarker.visible).toBe(false);
    room.dispose();
  });

  it("diffs setDecorDraft by key: reuses unchanged groups, blocks all multi-tile cells, and animates rotation", () => {
    const room = makeRoom();
    const draft1: DecorDraftDto = {
      scope: "room",
      petId: 42,
      themeId: null,
      items: [
        { key: "bed-1", itemId: "bed_cozy", x: 0, y: 1, rotation: 0 },
        { key: "yoga-1", itemId: "yoga_mat", x: 3, y: 2, rotation: 0 },
        { key: "lamp-1", itemId: "lamp_desk", x: 5, y: 1, rotation: 0 },
      ],
    };
    room.setDecorDraft(draft1);

    const internal = room as unknown as {
      placed: Map<string, { group: THREE.Group; rotT: number | null }>;
      blocked: Set<string>;
    };
    const origBedGroup = internal.placed.get("bed-1")!.group;
    const origLampGroup = internal.placed.get("lamp-1")!.group;
    expect(internal.blocked.has("0,1")).toBe(true);
    expect(internal.blocked.has("0,2")).toBe(true); // second tile of 1x2 bed_cozy!
    expect(internal.blocked.has("3,2")).toBe(false); // yoga_mat is walkable
    expect(internal.blocked.has("3,3")).toBe(false);

    // Rotate bed-1 only; lamp-1 unchanged
    room.setDecorDraft({
      ...draft1,
      items: [
        { key: "bed-1", itemId: "bed_cozy", x: 0, y: 1, rotation: 90 },
        { key: "yoga-1", itemId: "yoga_mat", x: 3, y: 2, rotation: 0 },
        { key: "lamp-1", itemId: "lamp_desk", x: 5, y: 1, rotation: 0 },
      ],
    });
    expect(internal.placed.get("bed-1")!.group).toBe(origBedGroup);
    expect(internal.placed.get("lamp-1")!.group).toBe(origLampGroup);
    expect(internal.placed.get("bed-1")!.rotT).not.toBeNull();
    // After 90 deg rotation, bed_cozy is 2x1 -> (0,1) & (1,1) blocked, (0,2) freed
    expect(internal.blocked.has("0,1")).toBe(true);
    expect(internal.blocked.has("1,1")).toBe(true);
    expect(internal.blocked.has("0,2")).toBe(false);
    room.dispose();
  });

  it("supports catalog drag, multi-tile footprint check, door rejection, rotation, and wall-snap", () => {
    const room = makeRoom();
    room.setDecorMode(true);
    room.setDecorDraft({
      scope: "room",
      petId: 42,
      themeId: null,
      items: [{ key: "k1", itemId: "chair_wood", x: 2, y: 2, rotation: 0 }],
    });

    const dragMoves: unknown[] = [];
    const drops: unknown[] = [];
    const sounds: string[] = [];
    room.setDecorCallbacks({
      onDragMove: (ev) => dragMoves.push(ev),
      onDrop: (ev) => drops.push(ev),
      onSound: (s) => sounds.push(s),
    });

    // Drag dining_table_wood (2x1) from catalog
    room.beginDecorDrag("dining_table_wood", rayToTile(4, 3), { clientX: 200, clientY: 300 }, 0);
    expect(room.isDecorDragging()).toBe(true);
    expect(dragMoves.at(-1)).toMatchObject({ itemId: "dining_table_wood", x: 4, y: 3, valid: true });
    expect(sounds).toContain("pickup");

    // Hover over door tile [3,7] -> invalid
    const evDoor = room.handleDecorPointerMove(rayToTile(3, 7), { clientX: 210, clientY: 500 });
    expect(evDoor).toMatchObject({ valid: false });

    // Hover off-board toward bottom drawer -> null
    const evOff = room.handleDecorPointerMove(rayToWorld(0, 7.0), { clientX: 200, clientY: 810 });
    expect(evOff).toBeNull();

    // Hover back onto free spot (4,4) and rotate 90° -> 1x2, valid drop
    room.handleDecorPointerMove(rayToTile(4, 4), { clientX: 220, clientY: 420 });
    expect(room.rotateDecorDrag()).toBe(true);
    expect(sounds).toContain("rotate");

    const dropped = room.handleDecorPointerUp(rayToTile(4, 4), { clientX: 220, clientY: 420 });
    expect(dropped).toMatchObject({
      scope: "room",
      itemId: "dining_table_wood",
      sourceKey: null,
      x: 4,
      y: 4,
      rotation: 90,
      valid: true,
    });
    expect(room.isDecorDragging()).toBe(false);
    expect(drops).toHaveLength(1);
    expect(sounds).toContain("drop_valid");

    // Wall-snap item neon_sign snapped cleanly from floor tile (5, 2) -> back wall y=0 rot=0
    room.beginDecorDrag("neon_sign", rayToTile(5, 2), { clientX: 250, clientY: 220 }, 0);
    const snapEv = room.handleDecorPointerUp(rayToTile(5, 2), { clientX: 250, clientY: 220 });
    expect(snapEv).toMatchObject({ itemId: "neon_sign", x: 5, y: 0, rotation: 0, valid: true });

    // Left wall snap (1, 5) -> x=0 rot=90
    room.beginDecorDrag("shelf_keepsake", rayToTile(1, 5), { clientX: 110, clientY: 380 }, 0);
    const leftSnap = room.handleDecorPointerUp(rayToTile(1, 5), { clientX: 110, clientY: 380 });
    expect(leftSnap).toMatchObject({ itemId: "shelf_keepsake", x: 0, y: 5, rotation: 90, valid: true });

    room.dispose();
  });

  it("distinguishes <6px tap select from >=6px pickup drag and springs back on invalid drop", () => {
    const room = makeRoom();
    room.setDecorMode(true);
    room.setDecorDraft({
      scope: "room",
      petId: 42,
      themeId: null,
      items: [
        { key: "k-chair", itemId: "chair_wood", x: 2, y: 2, rotation: 0 },
        { key: "k-lamp", itemId: "lamp_desk", x: 5, y: 5, rotation: 0 },
      ],
    });

    const pickUps: { key: string; dragging: boolean }[] = [];
    const drops: { sourceKey: string | null; x: number; y: number; valid: boolean }[] = [];
    const sounds: string[] = [];
    room.setDecorCallbacks({
      onPickUp: (e) => pickUps.push({ key: e.key, dragging: e.dragging }),
      onDrop: (e) => drops.push({ sourceKey: e.sourceKey, x: e.x, y: e.y, valid: e.valid }),
      onSound: (s) => sounds.push(s),
    });

    // Ray straight down onto k-chair at (2, 2) -> world (-1.5, *, -1.5)
    const hitChair = room.handleDecorPointerDown(rayToTile(2, 2), { clientX: 100, clientY: 100 });
    expect(hitChair).toBe("k-chair");
    // Move < 6px -> no drag activation
    expect(room.handleDecorPointerMove(rayToTile(2, 2), { clientX: 103, clientY: 102 })).toBeNull();
    expect(room.isDecorDragging()).toBe(false);
    // Release -> tap select
    expect(room.handleDecorPointerUp(rayToTile(2, 2), { clientX: 103, clientY: 102 })).toBeNull();
    expect(pickUps).toEqual([{ key: "k-chair", dragging: false }]);
    expect(drops).toHaveLength(0);

    // Selected item can be rotated via rotateDecorDrag()
    expect(room.rotateDecorDrag()).toBe(true);
    expect(drops).toHaveLength(1);
    expect(drops[0]).toMatchObject({ sourceKey: "k-chair", x: 2, y: 2, valid: true });

    // Now press on k-chair and drag >= 6px onto blocked k-lamp (5, 5)
    room.handleDecorPointerDown(rayToTile(2, 2), { clientX: 100, clientY: 100 });
    const moveEv = room.handleDecorPointerMove(rayToTile(5, 5), { clientX: 200, clientY: 200 });
    expect(room.isDecorDragging()).toBe(true);
    expect(pickUps.at(-1)).toEqual({ key: "k-chair", dragging: true });
    expect(moveEv).toMatchObject({ sourceKey: "k-chair", x: 5, y: 5, valid: false });

    const invalidDrop = room.handleDecorPointerUp(rayToTile(5, 5), { clientX: 200, clientY: 200 });
    expect(invalidDrop).toMatchObject({ sourceKey: "k-chair", x: 2, y: 2, valid: false });
    expect(sounds).toContain("drop_invalid");
    expect(room.isDecorDragging()).toBe(false);

    // Reduced motion completes cleanly on cancel & anchor check
    room.beginDecorDrag("lamp_desk", rayToTile(4, 2), { clientX: 150, clientY: 150 });
    room.cancelDecorDrag();
    expect(room.isDecorDragging()).toBe(false);
    expect(sounds).toContain("cancel");

    room.dispose();
  });

  it("computes finite screen anchor above placed item and honors reducedMotion immediately", () => {
    const room = makeRoom();
    room.setDecorMode(true);
    room.setDecorDraft({
      scope: "room",
      petId: 42,
      themeId: null,
      items: [{ key: "k-desk", itemId: "desk_oak", x: 3, y: 3, rotation: 0 }],
    });

    const cam = new THREE.PerspectiveCamera(40, 390 / 844, 0.1, 100);
    cam.position.set(0, 8, 10);
    cam.lookAt(0, 0, 0);
    cam.updateMatrixWorld(true);

    const mockPipe = {
      deviceW: 780,
      deviceH: 1688,
      ndcToCss: (nx: number, ny: number, dpr: number) => ({
        x: ((nx + 1) * 0.5 * 780) / dpr,
        y: ((1 - ny) * 0.5 * 1688) / dpr,
      }),
    } as unknown as PixelPipeline;

    const anchor = room.getDecorItemScreenAnchor("k-desk", cam, mockPipe, 2);
    expect(anchor).not.toBeNull();
    expect(anchor!.visible).toBe(true);
    expect(anchor!.x).toBeGreaterThan(0);
    expect(anchor!.x).toBeLessThan(390);
    expect(anchor!.y).toBeGreaterThan(0);
    expect(anchor!.y).toBeLessThan(844);
    expect(room.getDecorItemScreenAnchor("missing-key", cam, mockPipe, 2)).toBeNull();

    // Reduced motion snaps timers immediately
    room.setReducedMotion(true);
    room.beginDecorDrag("chair_wood", rayToTile(1, 1), { clientX: 50, clientY: 50 });
    const internal = room as unknown as { ghostSnapTimer: number; ghostShake: number };
    expect(internal.ghostSnapTimer).toBe(0);
    expect(internal.ghostShake).toBe(0);

    // Zero unhandled errors during update ticks
    const tickSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    room.update(0.016, 0, DAY_LIGHT);
    expect(tickSpy).not.toHaveBeenCalled();
    tickSpy.mockRestore();

    room.dispose();
  });

  it("uses warm gold selection colors instead of red category accent (#e2674f) for placed items", () => {
    const room = new RoomWorld(
      makePetInput({ category: "meal" }),
      { textures: MOCK_TEXTURES, reducedMotion: false },
      "#e2674f"
    );
    room.setDecorMode(true);
    room.setDecorDraft({
      scope: "room",
      petId: 42,
      themeId: null,
      items: [{ key: "k-tbl", itemId: "dining_table_wood", x: 2, y: 3, rotation: 0 }],
    });
    room.setDecorSelection("k-tbl");

    const internal = room as unknown as {
      selection: THREE.Box3Helper | null;
      selectionRing: THREE.Mesh;
      footprintCells: THREE.Mesh[];
    };

    const ringHex = `#${(internal.selectionRing.material as THREE.MeshBasicMaterial).color.getHexString()}`;
    const boxHex = `#${(internal.selection!.material as THREE.LineBasicMaterial).color.getHexString()}`;
    const tileHex = `#${(internal.footprintCells[0].material as THREE.MeshBasicMaterial).color.getHexString()}`;

    expect(ringHex).toBe(ROOM_SELECTION_RING_COLOR);
    expect(boxHex).toBe(ROOM_SELECTION_BOX_COLOR);
    expect(tileHex).toBe(ROOM_SELECTION_TILE_COLOR);
    expect(ringHex).not.toBe("#e2674f");
    expect(boxHex).not.toBe("#e2674f");
    expect(tileHex).not.toBe("#e2674f");

    room.dispose();
  });
});
