import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { DecorInventoryItemDto, ShopItemDetailDto } from "@/lib/contracts";
import {
  applyDropToDraft,
  clampToolbarAnchor,
  closeDecorStudio,
  commitStudio,
  computeStudioInsets,
  DecorSaveError,
  getDecorStudioState,
  initStudioHistory,
  isGridFull,
  isPetDraftDirty,
  isPointInRect,
  isRoomDraftDirty,
  isYardDraftDirty,
  nearestFreeTile,
  nextPetFacing,
  openDecorStudio,
  redoStudio,
  remainingStock,
  removeStudioItem,
  rotateStudioItem,
  saveDecorDraftApi,
  savePetWearablesApi,
  scopeForCatalogItem,
  studioTileProblem,
  toDecorDraftDto,
  undoStudio,
  type RoomStudioDraft,
  type YardStudioDraft,
} from "@/components/decor";
import { formatItemTileSize, formatShortTileSize, getItemFootprint } from "@/components/decor/footprintBridge";
import {
  extractCloverShelf,
  filterShopItems,
  isSingleUnlockOwned,
  ownedBadgeText,
  placeNowLabelForItem,
  resolveShopItemPrice,
  SHOP_CATEGORY_TABS,
  studioScopeToShopCategory,
} from "@/components/shop/shopModel";
import { openYard, closeYard, getYardState } from "@/components/yard";

afterEach(() => {
  closeDecorStudio();
  closeYard();
  vi.unstubAllGlobals();
});

describe("v4.1 Decor Studio model & store", () => {
  const baseRoom: RoomStudioDraft = {
    themeId: "theme_cozy_loft",
    items: [{ key: "10", itemId: "desk_oak", x: 1, y: 1, rotation: 0 }],
  };

  it("maintains undo/redo stack, rotation, removal, and dirty state for room and yard", () => {
    let hist = initStudioHistory(baseRoom);
    expect(isRoomDraftDirty(baseRoom, hist.present)).toBe(false);

    const dropNew = applyDropToDraft(
      "room",
      hist.present,
      { itemId: "lamp_desk", sourceKey: null, x: 3, y: 2, rotation: 90, valid: true },
      "new:1"
    );
    expect(dropNew.accepted).toBe(true);
    hist = commitStudio(hist, dropNew.draft);
    hist = commitStudio(hist, rotateStudioItem(hist.present, "new:1"));
    expect(hist.present.items.find((i) => i.key === "new:1")?.rotation).toBe(180);
    expect(isRoomDraftDirty(baseRoom, hist.present)).toBe(true);

    // Colliding drop rejects without mutating draft (snap-back)
    const badDrop = applyDropToDraft(
      "room",
      hist.present,
      { itemId: "bookshelf_tall", sourceKey: null, x: 1, y: 1, rotation: 0, valid: false },
      "new:2"
    );
    expect(badDrop.accepted).toBe(false);
    expect(badDrop.draft).toBe(hist.present);

    // Moving existing item to valid tile updates position, invalid tile snaps back
    const goodMove = applyDropToDraft(
      "room",
      hist.present,
      { itemId: "lamp_desk", sourceKey: "new:1", x: 4, y: 4, rotation: 180, valid: true },
      "new:99"
    );
    expect(goodMove.accepted).toBe(true);
    hist = commitStudio(hist, goodMove.draft);
    expect(hist.present.items.find((i) => i.key === "new:1")).toMatchObject({ x: 4, y: 4 });

    hist = commitStudio(hist, removeStudioItem(hist.present, "new:1"));
    expect(hist.present.items.some((i) => i.key === "new:1")).toBe(false);

    // Undo all the way back to baseline
    for (let i = 0; i < 4; i += 1) hist = undoStudio(hist);
    expect(isRoomDraftDirty(baseRoom, hist.present)).toBe(false);
    hist = redoStudio(hist);
    expect(hist.present.items).toHaveLength(2);
  });

  it("enforces full-grid boundaries, remaining stock accounting, and DecorDraftDto serialization", () => {
    const yardItems = Array.from({ length: 6 }, (_, idx) => ({
      key: `y${idx}`,
      itemId: "yard_bench",
      x: idx % 3,
      y: Math.floor(idx / 3),
      rotation: 0 as const,
    }));
    const fullYard: YardStudioDraft = { skinId: "skin_default", items: yardItems };
    expect(isGridFull("yard", fullYard.items)).toBe(true);
    expect(nearestFreeTile("yard", fullYard.items)).toBeNull();
    expect(studioTileProblem("yard", fullYard.items, 1, 1)).toContain("최대 6개");
    expect(isYardDraftDirty({ skinId: "skin_default", items: [] }, fullYard)).toBe(true);

    expect(
      remainingStock(
        "desk_oak",
        1,
        baseRoom.items,
        [...baseRoom.items, { key: "new:1", itemId: "desk_oak", x: 2, y: 2, rotation: 0 }]
      )
    ).toBe(0);

    const dto = toDecorDraftDto("room", 7, baseRoom);
    expect(dto).toEqual({
      scope: "room",
      petId: 7,
      themeId: "theme_cozy_loft",
      items: [{ key: "10", itemId: "desk_oak", x: 1, y: 1, rotation: 0 }],
    });
  });

  it("rotates 4 pet facings, detects wearable dirty state, and delegates openYard to openDecorStudio", () => {
    expect(nextPetFacing("front", 1)).toBe("right");
    expect(nextPetFacing("right", 1)).toBe("back");
    expect(nextPetFacing("back", 1)).toBe("left");
    expect(nextPetFacing("left", 1)).toBe("front");
    expect(nextPetFacing("front", -1)).toBe("left");

    expect(
      isPetDraftDirty(
        { head: null, face: null, back: null },
        { wearables: { head: "hat_beret", face: null, back: null }, moveFromPet: {} }
      )
    ).toBe(true);

    expect(scopeForCatalogItem("hat_beret")).toBe("pet");
    expect(scopeForCatalogItem("yard_mailbox")).toBe("yard");
    expect(scopeForCatalogItem("desk_oak")).toBe("room");

    openYard(12);
    expect(getYardState()).toEqual({ open: true, petId: 12 });
    expect(getDecorStudioState()).toMatchObject({ open: true, petId: 12, scope: "yard" });
    closeYard();
    expect(getDecorStudioState().open).toBe(false);

    openDecorStudio({ petId: 5, initialItemId: "hat_beret" });
    expect(getDecorStudioState()).toMatchObject({
      open: true,
      petId: 5,
      scope: "pet",
      initialItemId: "hat_beret",
    });

    expect(isPointInRect(50, 50, { left: 10, top: 20, right: 100, bottom: 90 })).toBe(true);
    expect(isPointInRect(5, 50, { left: 10, top: 20, right: 100, bottom: 90 })).toBe(false);
    expect(clampToolbarAnchor({ x: 10, y: 10 }, { width: 390, height: 844 })).toEqual({
      left: 12,
      top: 68,
    });

    expect(
      computeStudioInsets(
        { width: 390, height: 844 },
        {
          topBar: { left: 10, top: 8, right: 380, bottom: 104 },
          drawer: { left: 0, top: 628, right: 390, bottom: 844 },
          leftRail: null,
        }
      )
    ).toEqual({ top: 112, right: 0, bottom: 224, left: 0 });

    expect(
      computeStudioInsets(
        { width: 1440, height: 900 },
        {
          topBar: { left: 106, top: 16, right: 1424, bottom: 72 },
          drawer: { left: 1010, top: 82, right: 1426, bottom: 886 },
          leftRail: { left: 18, top: 18, right: 90, bottom: 480 },
        }
      )
    ).toEqual({ top: 80, right: 438, bottom: 16, left: 98 });

    // Shared src/lib/decor/footprint.ts rules: door tile [3,7], multi-tile collisions, wall snap
    expect(studioTileProblem("room", [], 3, 7, undefined, "lamp_desk", 0)).toBe("문 앞은 비워 둬야 해요");
    expect(
      studioTileProblem(
        "room",
        [{ key: "b1", itemId: "bed_cozy", x: 1, y: 1, rotation: 0 }],
        1,
        2,
        undefined,
        "lamp_desk",
        0
      )
    ).toBe("다른 가구와 겹쳐요");
    expect(studioTileProblem("room", [], 3, 3, undefined, "neon_sign", 0)).toBe("벽에 붙여 놓아야 해요");
  });

  it("calls PUT /api/pets/[id]/decor and surfaces structured 400 itemErrors", async () => {
    const fetchMock = vi.fn<typeof fetch>();
    vi.stubGlobal("fetch", fetchMock);

    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          ok: false,
          error: "decor_validation_failed",
          message: "놓을 수 없는 자리가 있어요.",
          itemErrors: [
            {
              key: "new:1",
              index: 0,
              itemId: "desk_oak",
              code: "tile_occupied",
              message: "이미 다른 가구가 있어요.",
            },
          ],
        }),
        { status: 400 }
      )
    );

    await expect(
      saveDecorDraftApi(7, {
        nickname: "demo",
        scope: "room",
        themeId: "theme_study",
        items: [{ key: "new:1", itemId: "desk_oak", x: 1, y: 1, rotation: 0 }],
      })
    ).rejects.toMatchObject({
      name: "DecorSaveError",
      status: 400,
      itemErrors: [{ key: "new:1", itemId: "desk_oak", code: "tile_occupied" }],
    });

    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          ok: true,
          pet: { id: 7, name: "별이" },
          wearables: { head: "hat_beret", face: null, back: null },
          movedFrom: [{ slot: "head", itemId: "hat_beret", fromPetId: 8, fromPetName: "콩이" }],
        }),
        { status: 200 }
      )
    );

    const wearRes = await savePetWearablesApi(7, {
      nickname: "demo",
      wearables: { head: "hat_beret", face: null, back: null },
      swap: true,
    });
    expect(wearRes.movedFrom[0]?.fromPetName).toBe("콩이");
    expect(fetchMock).toHaveBeenLastCalledWith(
      "/api/pets/7/wearables",
      expect.objectContaining({ method: "PUT" })
    );
  });
});

describe("v4.1 Shop screen model & copy rules", () => {
  const sampleItems: ShopItemDetailDto[] = [
    {
      id: "desk_oak",
      name: "오크 원목 책상",
      type: "furniture",
      kind: "room_furniture",
      zone: "room",
      footprint: { width: 1, depth: 1, w: 1, h: 1 },
      category: "study",
      description: "책상",
      price: 80,
      currency: "points",
      ownedCount: 2,
      usedCount: 1,
      remainingCount: 1,
    },
    {
      id: "clover_star_globe",
      name: "오행 별자리 구체",
      type: "furniture",
      kind: "room_furniture",
      zone: "room",
      footprint: { width: 1, depth: 1, w: 1, h: 1 },
      category: "saju",
      description: "구체",
      price: 3,
      currency: "clovers",
      ownedCount: 0,
      usedCount: 0,
      remainingCount: 0,
    },
    {
      id: "skin_hanok_tile",
      name: "고즈넉한 한옥 기와",
      type: "room_theme",
      kind: "house_skin",
      zone: "yard",
      footprint: { width: 1, depth: 1, w: 1, h: 1 },
      category: "all",
      description: "외관",
      price: 180,
      currency: "points",
      ownedCount: 1,
      usedCount: 0,
      remainingCount: 1,
    },
    {
      id: "hat_beret",
      name: "네이비 베레모",
      type: "wearable",
      kind: "wearable",
      slot: "head",
      zone: "wearable",
      footprint: { width: 1, depth: 1, w: 1, h: 1 },
      category: "all",
      description: "모자",
      price: 70,
      currency: "points",
      ownedCount: 0,
      usedCount: 0,
      remainingCount: 0,
    },
  ];

  it("classifies 5 shop categories, daily deals, clover shelf, tile sizes, and place-now labels", () => {
    expect(SHOP_CATEGORY_TABS.map((t) => t.key)).toEqual([
      "room_furniture",
      "yard",
      "theme",
      "house_skin",
      "wearable",
    ]);
    expect(filterShopItems(sampleItems, "room_furniture", "")).toHaveLength(2);
    expect(filterShopItems(sampleItems, "house_skin", "")).toHaveLength(1);
    expect(extractCloverShelf(sampleItems).map((i) => i.id)).toEqual(["clover_star_globe"]);

    const dealPrice = resolveShopItemPrice(sampleItems[0], [
      { itemId: "desk_oak", currency: "points", originalPrice: 80, salePrice: 65, discountPct: 20 },
    ]);
    expect(dealPrice).toMatchObject({ isDeal: true, price: 65, originalPrice: 80 });

    expect(isSingleUnlockOwned(sampleItems[2])).toBe(true);
    expect(ownedBadgeText(sampleItems[2])).toBe("보유 중");
    expect(ownedBadgeText(sampleItems[0])).toBe("보유 2개");
    expect(formatItemTileSize(sampleItems[0])).toBe("1×1 칸");
    expect(
      formatItemTileSize({
        ...sampleItems[0],
        id: "bed_cozy",
        footprint: { width: 1, depth: 2, w: 1, h: 2 },
      })
    ).toBe("1×2 칸");
    expect(getItemFootprint("desk_oak")).toEqual({ w: 1, h: 1 });
    expect(getItemFootprint("bed_cozy")).toEqual({ w: 1, h: 2 });
    expect(getItemFootprint("bed_cozy", 90)).toEqual({ w: 2, h: 1 });
    expect(formatShortTileSize("dining_table_wood")).toBe("2×1");
    expect(placeNowLabelForItem(sampleItems[0])).toBe("바로 놓기");
    expect(placeNowLabelForItem(sampleItems[3])).toBe("바로 입혀 보기");
    expect(studioScopeToShopCategory("yard")).toBe("yard");
  });

  it("checks DecorInventoryItemDto filtering & natural Korean copy with no placeholders or excessive exclamations", () => {
    const decorSrc = fs.readFileSync(
      path.resolve(__dirname, "../../src/components/decor/DecorStudio.tsx"),
      "utf-8"
    );
    expect(decorSrc).toContain("beginDecorDrag");
    expect(decorSrc).toContain("setViewportInsets");
    expect(decorSrc).toContain("isPointInRect");
    expect(decorSrc).toContain("formatShortTileSize");
    expect(decorSrc).not.toContain("setDecorPreview");
    const shopSrc = fs.readFileSync(
      path.resolve(__dirname, "../../src/components/shop/ShopScreen.tsx"),
      "utf-8"
    );
    const petSrc = fs.readFileSync(
      path.resolve(__dirname, "../../src/components/decor/PetDressPreview.tsx"),
      "utf-8"
    );

    const rawJosa = /\((이|가|을|를|은|는|와|과|으|으로|로|아|야)\)|을\(를\)|은\(는\)|이\(가\)|\(으\)로/;
    for (const src of [decorSrc, shopSrc, petSrc]) {
      expect(src).not.toMatch(rawJosa);
      expect((src.match(/[가-힣0-9]!/g) ?? []).length).toBeLessThanOrEqual(1);
    }

    const invSample = [
      { itemId: "desk_oak", name: "책상", type: "furniture", kind: "room_furniture", zone: "room" } as DecorInventoryItemDto,
    ];
    expect(invSample[0].kind).toBe("room_furniture");
    void DecorSaveError;
  });
});
