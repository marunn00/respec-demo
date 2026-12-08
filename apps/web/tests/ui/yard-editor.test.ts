import { afterEach, describe, expect, it, vi } from "vitest";
import type { InventoryItemSummary } from "@/lib/inventory";
import {
  availableYardStock,
  closeYard,
  commitYard,
  DEFAULT_HOUSE_SKIN_ID,
  draftFromHouseDecor,
  fetchHouseDecor,
  filterYardInventoryProps,
  formatYardError,
  getYardState,
  initYardHistory,
  isInsideYard,
  isYardDirty,
  moveYardItem,
  nearestEmptyYardTile,
  openYard,
  placeYardItem,
  redoYard,
  removeYardItem,
  resolveHouseSkinOptions,
  rotateYardItem,
  saveHouseDecor,
  setHouseSkin,
  toHouseDecorPayload,
  undoYard,
  YARD_HISTORY_LIMIT,
  YardApiError,
  yardTileProblem,
} from "@/components/yard";
import { subscribeYardState } from "@/components/yard/yardStore";

afterEach(() => {
  closeYard();
  vi.unstubAllGlobals();
});

describe("yardModel", () => {
  const sampleDecor = {
    skinId: "skin_starlight_roof",
    yard: [
      { id: 101, itemId: "yard_bench", x: 0, z: 0, rotation: 0 as const },
      { id: 102, itemId: "yard_lantern", x: 2, z: 1, rotation: 90 as const },
    ],
  };

  it("enforces 3x2 yard bounds and tile overlap checks", () => {
    const draft = draftFromHouseDecor(sampleDecor);
    expect(isInsideYard(0, 0)).toBe(true);
    expect(isInsideYard(2, 1)).toBe(true);
    expect(isInsideYard(3, 0)).toBe(false);
    expect(isInsideYard(0, 2)).toBe(false);
    expect(isInsideYard(-1, 0)).toBe(false);

    expect(yardTileProblem(draft, 0, 0)).toBe("이미 소품이 놓여 있어요");
    expect(yardTileProblem(draft, 0, 0, "y101")).toBeNull();
    expect(yardTileProblem(draft, 3, 1)).toBe("마당 밖이에요");
    expect(yardTileProblem(draft, 1, 0)).toBeNull();
  });

  it("supports place, rotate, move, remove, house skin switch, and undo/redo history", () => {
    const orig = draftFromHouseDecor(sampleDecor);
    let hist = initYardHistory(orig);
    expect(isYardDirty(orig, hist.present)).toBe(false);

    const tile = nearestEmptyYardTile(hist.present);
    expect(tile).toEqual({ x: 1, z: 0 });

    hist = commitYard(hist, placeYardItem(hist.present, "yard_mailbox", 1, 0, 0, "new1"));
    hist = commitYard(hist, rotateYardItem(hist.present, "new1"));
    hist = commitYard(hist, moveYardItem(hist.present, "new1", 1, 1));
    hist = commitYard(hist, setHouseSkin(hist.present, "skin_hanok_tile"));
    hist = commitYard(hist, removeYardItem(hist.present, "y102"));

    expect(isYardDirty(orig, hist.present)).toBe(true);
    expect(hist.present.skinId).toBe("skin_hanok_tile");
    expect(hist.present.yard.find((y) => y.key === "new1")).toMatchObject({ x: 1, z: 1, rotation: 90 });
    expect(hist.present.yard.some((y) => y.key === "y102")).toBe(false);

    for (let i = 0; i < 5; i += 1) hist = undoYard(hist);
    expect(isYardDirty(orig, hist.present)).toBe(false);

    hist = redoYard(redoYard(hist));
    expect(hist.present.yard.find((y) => y.key === "new1")).toMatchObject({ x: 1, z: 0, rotation: 90 });

    let cap = initYardHistory(orig);
    for (let i = 0; i < 45; i += 1) cap = commitYard(cap, rotateYardItem(cap.present, "y101"));
    expect(cap.past.length).toBe(YARD_HISTORY_LIMIT);
  });

  it("tracks draft stock and filters yard-only inventory & house skins", () => {
    const orig = draftFromHouseDecor(sampleDecor);
    const modified = removeYardItem(
      placeYardItem(orig, "yard_mailbox", 1, 0, 0, "n1"),
      "y101"
    );
    expect(availableYardStock("yard_bench", 0, orig, modified)).toBe(1);
    expect(availableYardStock("yard_mailbox", 1, orig, modified)).toBe(0);

    const inv = [
      { itemId: "desk_oak", type: "furniture", name: "책상", price: 80, category: "study", description: "", ownedQty: 1, usedQty: 0, availableQty: 1, usedIn: [] },
      { itemId: "yard_bench", type: "furniture", name: "벤치", price: 90, category: "all", description: "", ownedQty: 2, usedQty: 1, availableQty: 1, usedIn: [] },
      { itemId: "yard_pinwheel", type: "furniture", name: "바람개비", price: 65, category: "all", description: "", ownedQty: 0, usedQty: 0, availableQty: 0, usedIn: [] },
      { itemId: "skin_starlight_roof", type: "room_theme", name: "별빛", price: 150, category: "saju", description: "", ownedQty: 1, usedQty: 0, availableQty: 1, usedIn: [] },
    ] as InventoryItemSummary[];

    const props = filterYardInventoryProps(inv);
    expect(props.map((p) => p.itemId)).toEqual(["yard_bench"]);

    const skins = resolveHouseSkinOptions(inv);
    expect(skins.find((s) => s.id === DEFAULT_HOUSE_SKIN_ID)?.owned).toBe(true);
    expect(skins.find((s) => s.id === "skin_starlight_roof")?.owned).toBe(true);
    expect(skins.find((s) => s.id === "skin_hanok_tile")?.owned).toBe(false);
  });

  it("formats backend house-decor errors cleanly", () => {
    expect(formatYardError(new YardApiError(403, "skin_not_owned"))).toContain("보유하지 않은 집 외관");
    expect(formatYardError(new YardApiError(409, "tile_occupied"))).toContain("마당 칸");
    expect(formatYardError(new YardApiError(0, "network_error"))).toContain("네트워크");
  });
});

describe("yardStore & yardApi", () => {
  it("opens and closes yard editor store and notifies subscribers", () => {
    const seen: Array<{ open: boolean; petId: number | null }> = [];
    const off = subscribeYardState(() => seen.push(getYardState()));
    openYard(-1);
    expect(getYardState()).toEqual({ open: false, petId: null });
    openYard(7);
    expect(getYardState()).toEqual({ open: true, petId: 7 });
    closeYard();
    expect(getYardState()).toEqual({ open: false, petId: null });
    off();
    expect(seen).toEqual([
      { open: true, petId: 7 },
      { open: false, petId: null },
    ]);
  });

  it("loads via GET and saves via PATCH /api/pets/[id]/house-decor with explicit error states", async () => {
    const fetchMock = vi.fn<typeof fetch>();
    vi.stubGlobal("fetch", fetchMock);

    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          ok: true,
          petId: 5,
          houseDecor: {
            skinId: "skin_herb_cottage",
            yard: [{ id: 1, itemId: "yard_mailbox", x: 1, z: 0, rotation: 90 }],
          },
        }),
        { status: 200 }
      )
    );

    const loaded = await fetchHouseDecor("별이", 5);
    expect(loaded.skinId).toBe("skin_herb_cottage");
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/pets/5/house-decor?nickname=%EB%B3%84%EC%9D%B4",
      expect.objectContaining({ cache: "no-store" })
    );

    const draft = placeYardItem(draftFromHouseDecor(loaded), "yard_bench", 0, 1, 180, "n1");
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          ok: true,
          petId: 5,
          houseDecor: { skinId: draft.skinId, yard: toHouseDecorPayload(draft).yard },
        }),
        { status: 200 }
      )
    );

    const saved = await saveHouseDecor("별이", 5, toHouseDecorPayload(draft));
    expect(saved.houseDecor.yard).toHaveLength(2);
    expect(fetchMock).toHaveBeenLastCalledWith(
      "/api/pets/5/house-decor",
      expect.objectContaining({ method: "PATCH" })
    );

    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ ok: false, error: "skin_not_owned" }), { status: 403 })
    );
    await expect(saveHouseDecor("별이", 5, { skinId: "skin_hanok_tile", yard: [] })).rejects.toMatchObject({
      status: 403,
      code: "skin_not_owned",
    });
  });
});
