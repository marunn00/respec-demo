import { beforeEach, describe, expect, it } from "vitest";
import { createJsonRequest, prisma, resetDb } from "../helpers/db";
import { POST as enterPost } from "@/app/api/users/enter/route";
import { POST as petsPost } from "@/app/api/pets/route";
import { GET as decorGet, PUT as decorPut } from "@/app/api/pets/[id]/decor/route";
import { GET as decorInvGet } from "@/app/api/decor/inventory/route";
import { PATCH as wearablesPatch, PUT as wearablesPut } from "@/app/api/pets/[id]/wearables/route";
import { GET as shopGet } from "@/app/api/shop/route";
import { POST as shopBuyPost } from "@/app/api/shop/buy/route";
import { PATCH as roomPatch } from "@/app/api/pets/[id]/room/route";
import { GET as houseDecorGet } from "@/app/api/pets/[id]/house-decor/route";
import { POST as weightPost } from "@/app/api/pets/[id]/meal/weight/route";

const petParams = (id: number) => ({ params: Promise.resolve({ id: String(id) }) });

async function setupStudioUser(nickname: string, birthYear = 1998, points = 1200, clovers = 10) {
  const enterRes = await enterPost(
    createJsonRequest("http://localhost/api/users/enter", { nickname, birthYear })
  );
  expect(enterRes.status).toBe(200);
  const { user } = await enterRes.json();
  await prisma.user.update({ where: { id: user.id }, data: { points, clovers } });

  const p1Res = await petsPost(
    createJsonRequest("http://localhost/api/pets", {
      nickname,
      track: "life",
      category: "saju",
      name: "별이",
      species: "spirit",
    })
  );
  const p2Res = await petsPost(
    createJsonRequest("http://localhost/api/pets", {
      nickname,
      track: "goal",
      category: "meal",
      name: "콩이",
      species: "panda",
    })
  );
  expect(p1Res.status).toBe(201);
  expect(p2Res.status).toBe(201);
  const pet1 = (await p1Res.json()).pet;
  const pet2 = (await p2Res.json()).pet;
  return { user, pet1, pet2 };
}

describe("v4.1 decor studio, wearables PUT, inventory & shop APIs", () => {
  beforeEach(async () => {
    await resetDb();
  });

  it("PUT /api/pets/[id]/decor replaces room and yard atomically, keeps stable keys, and returns detailed 400 per-item errors", async () => {
    const { pet1 } = await setupStudioUser("studio_a");

    // Buy a room theme, a house skin, 2 room furniture items, and 2 yard props
    for (const itemId of ["theme_study", "skin_starlight_roof", "bed_cozy", "rug_woven", "yard_bench", "yard_lantern"]) {
      const b = await shopBuyPost(
        createJsonRequest("http://localhost/api/shop/buy", { nickname: "studio_a", itemId })
      );
      expect(b.status).toBe(200);
    }

    // Load initial draft
    const initialRoom = await (
      await decorGet(new Request(`http://localhost/api/pets/${pet1.id}/decor?nickname=studio_a&scope=room`), petParams(pet1.id))
    ).json();
    expect(initialRoom.draft.items.length).toBeGreaterThanOrEqual(2);
    const firstExisting = initialRoom.draft.items[0];

    // Invalid batch (wrong scope yard item in room, out-of-bounds, overlap, unowned theme)
    const badRes = await decorPut(
      createJsonRequest(
        `http://localhost/api/pets/${pet1.id}/decor`,
        {
          nickname: "studio_a",
          scope: "room",
          themeId: "theme_rooftop", // unowned
          items: [
            { key: firstExisting.key, itemId: firstExisting.itemId, x: 0, y: 0, rotation: 0 },
            { key: "new:1", itemId: "bed_cozy", x: 0, y: 0, rotation: 0 }, // overlaps (0,0)
            { key: "new:2", itemId: "rug_woven", x: 8, y: 0, rotation: 0 }, // out of bounds
            { key: "new:3", itemId: "yard_bench", x: 4, y: 4, rotation: 0 }, // yard item in room
            { key: "new:4", itemId: "dining_table_wood", x: 5, y: 5, rotation: 45 }, // unowned + invalid rotation
          ],
        },
        "PUT"
      ),
      petParams(pet1.id)
    );
    expect(badRes.status).toBe(400);
    const badJson = await badRes.json();
    expect(badJson.error).toBe("decor_validation_failed");
    expect(badJson.themeError).toBeTruthy();
    const codesByKey = new Map(badJson.itemErrors.map((e: { key: string; code: string }) => [`${e.key}:${e.code}`, true]));
    expect(codesByKey.has("new:1:tile_occupied")).toBe(true);
    expect(codesByKey.has("new:2:out_of_bounds")).toBe(true);
    expect(codesByKey.has("new:3:wrong_scope")).toBe(true);
    expect(codesByKey.has("new:4:invalid_rotation")).toBe(true);
    expect(codesByKey.has("new:4:item_not_owned")).toBe(true);

    // Original layout remained untouched after failed atomic save
    const unchanged = await (
      await decorGet(new Request(`http://localhost/api/pets/${pet1.id}/decor?nickname=studio_a&scope=room`), petParams(pet1.id))
    ).json();
    expect(unchanged.draft.themeId).toBe("theme_observatory");

    // Valid batch save: move existing item, add two new ones, switch theme
    const save1 = await decorPut(
      createJsonRequest(
        `http://localhost/api/pets/${pet1.id}/decor`,
        {
          nickname: "studio_a",
          scope: "room",
          themeId: "theme_study",
          items: [
            { key: firstExisting.key, itemId: firstExisting.itemId, x: 6, y: 6, rotation: 90 },
            { key: "new:1", itemId: "bed_cozy", x: 1, y: 1, rotation: 0 },
            { key: "new:2", itemId: "rug_woven", x: 3, y: 4, rotation: 180 },
          ],
        },
        "PUT"
      ),
      petParams(pet1.id)
    );
    expect(save1.status).toBe(200);
    const save1Json = await save1.json();
    expect(save1Json.draft.themeId).toBe("theme_study");
    expect(save1Json.draft.items).toHaveLength(3);
    expect(save1Json.keyMap[firstExisting.key]).toBe(firstExisting.key);
    const savedBedKey = save1Json.keyMap["new:1"];
    expect(savedBedKey).toMatch(/^\d+$/);

    // Second save keeps same stable DB key when swapping positions
    const save2 = await decorPut(
      createJsonRequest(
        `http://localhost/api/pets/${pet1.id}/decor`,
        {
          nickname: "studio_a",
          scope: "room",
          items: [
            { key: savedBedKey, itemId: "bed_cozy", x: 3, y: 4, rotation: 270 },
            { key: save1Json.keyMap["new:2"], itemId: "rug_woven", x: 1, y: 1, rotation: 0 },
          ],
        },
        "PUT"
      ),
      petParams(pet1.id)
    );
    expect(save2.status).toBe(200);
    const save2Json = await save2.json();
    expect(save2Json.draft.items.find((i: { itemId: string }) => i.itemId === "bed_cozy")?.key).toBe(savedBedKey);

    // Yard batch save + old endpoint compatibility
    const yardSave = await decorPut(
      createJsonRequest(
        `http://localhost/api/pets/${pet1.id}/decor`,
        {
          nickname: "studio_a",
          scope: "yard",
          skinId: "skin_starlight_roof",
          items: [
            { key: "new:y1", itemId: "yard_bench", x: 0, y: 0, rotation: 0 },
            { key: "new:y2", itemId: "yard_lantern", x: 2, y: 1, rotation: 90 },
          ],
        },
        "PUT"
      ),
      petParams(pet1.id)
    );
    expect(yardSave.status).toBe(200);
    const yardJson = await yardSave.json();
    expect(yardJson.draft.skinId).toBe("skin_starlight_roof");
    expect(yardJson.draft.items).toHaveLength(2);

    const oldHouseGet = await (
      await houseDecorGet(new Request(`http://localhost/api/pets/${pet1.id}/house-decor?nickname=studio_a`), petParams(pet1.id))
    ).json();
    expect(oldHouseGet.houseDecor.skinId).toBe("skin_starlight_roof");
    expect(oldHouseGet.houseDecor.yard).toHaveLength(2);

    const oldRoomPatch = await roomPatch(
      createJsonRequest(
        `http://localhost/api/pets/${pet1.id}/room`,
        { nickname: "studio_a", action: "rotate", placementId: Number(savedBedKey), rotation: 90 },
        "PATCH"
      ),
      petParams(pet1.id)
    );
    expect(oldRoomPatch.status).toBe(200);
  });

  it("enforces cross-room and cross-yard ownership counts and handles concurrent saves safely", async () => {
    const { pet1, pet2 } = await setupStudioUser("studio_race");

    // Buy exactly 1 desk_oak and 1 yard_bench
    await shopBuyPost(createJsonRequest("http://localhost/api/shop/buy", { nickname: "studio_race", itemId: "desk_oak" }));
    await shopBuyPost(createJsonRequest("http://localhost/api/shop/buy", { nickname: "studio_race", itemId: "yard_bench" }));

    // Concurrent room saves both trying to place the single desk_oak
    const [r1, r2] = await Promise.all([
      decorPut(
        createJsonRequest(
          `http://localhost/api/pets/${pet1.id}/decor`,
          {
            nickname: "studio_race",
            scope: "room",
            items: [{ key: "new:1", itemId: "desk_oak", x: 0, y: 0, rotation: 0 }],
          },
          "PUT"
        ),
        petParams(pet1.id)
      ),
      decorPut(
        createJsonRequest(
          `http://localhost/api/pets/${pet2.id}/decor`,
          {
            nickname: "studio_race",
            scope: "room",
            items: [{ key: "new:2", itemId: "desk_oak", x: 1, y: 1, rotation: 0 }],
          },
          "PUT"
        ),
        petParams(pet2.id)
      ),
    ]);
    const statuses = [r1.status, r2.status].sort();
    expect(statuses).toEqual([200, 400]);

    const totalPlaced = await prisma.placedFurniture.count({
      where: { itemId: "desk_oak", room: { pet: { userId: pet1.userId } } },
    });
    expect(totalPlaced).toBe(1);

    // Concurrent yard saves on same pet settle cleanly with valid single state
    const [y1, y2] = await Promise.all([
      decorPut(
        createJsonRequest(
          `http://localhost/api/pets/${pet1.id}/decor`,
          {
            nickname: "studio_race",
            scope: "yard",
            items: [{ key: "new:a", itemId: "yard_bench", x: 0, y: 0, rotation: 0 }],
          },
          "PUT"
        ),
        petParams(pet1.id)
      ),
      decorPut(
        createJsonRequest(
          `http://localhost/api/pets/${pet1.id}/decor`,
          {
            nickname: "studio_race",
            scope: "yard",
            items: [{ key: "new:b", itemId: "yard_bench", x: 2, y: 1, rotation: 90 }],
          },
          "PUT"
        ),
        petParams(pet1.id)
      ),
    ]);
    expect(y1.status).toBe(200);
    expect(y2.status).toBe(200);
    expect(
      await prisma.placedYardItem.count({ where: { itemId: "yard_bench", room: { pet: { userId: pet1.userId } } } })
    ).toBe(1);
  });

  it("GET /api/decor/inventory returns remaining counts, petId/scope usage, footprint, zone & category", async () => {
    const { pet1 } = await setupStudioUser("inv_drawer");
    await shopBuyPost(createJsonRequest("http://localhost/api/shop/buy", { nickname: "inv_drawer", itemId: "yard_mailbox" }));
    await shopBuyPost(createJsonRequest("http://localhost/api/shop/buy", { nickname: "inv_drawer", itemId: "hat_beret" }));

    await decorPut(
      createJsonRequest(
        `http://localhost/api/pets/${pet1.id}/decor`,
        {
          nickname: "inv_drawer",
          scope: "yard",
          items: [{ key: "new:m1", itemId: "yard_mailbox", x: 1, y: 0, rotation: 0 }],
        },
        "PUT"
      ),
      petParams(pet1.id)
    );

    const yardInv = await (
      await decorInvGet(new Request("http://localhost/api/decor/inventory?nickname=inv_drawer&scope=yard"))
    ).json();
    const mailbox = yardInv.items.find((i: { itemId: string }) => i.itemId === "yard_mailbox");
    expect(mailbox).toMatchObject({
      itemId: "yard_mailbox",
      kind: "yard",
      zone: "yard",
      category: "all",
      ownedQty: 1,
      usedQty: 1,
      remainingQty: 0,
      footprint: { width: 1, depth: 1, w: 1, h: 1 },
    });
    expect(mailbox.usedIn[0]).toMatchObject({
      petId: pet1.id,
      scope: "yard",
      x: 1,
      y: 0,
    });
  });

  it("PUT /api/pets/[id]/wearables updates atomically and enforces swap flag across pets", async () => {
    const { pet1, pet2 } = await setupStudioUser("wear_user");
    await shopBuyPost(createJsonRequest("http://localhost/api/shop/buy", { nickname: "wear_user", itemId: "hat_beret" }));
    await shopBuyPost(createJsonRequest("http://localhost/api/shop/buy", { nickname: "wear_user", itemId: "glasses_round" }));

    const put1 = await wearablesPut(
      createJsonRequest(
        `http://localhost/api/pets/${pet1.id}/wearables`,
        { nickname: "wear_user", head: "hat_beret", face: "glasses_round", back: null },
        "PUT"
      ),
      petParams(pet1.id)
    );
    expect(put1.status).toBe(200);
    expect((await put1.json()).wearables).toEqual({
      head: "hat_beret",
      face: "glasses_round",
      back: null,
    });

    // Without swap flag, trying to equip an item in use by pet1 returns 409 wearable_in_use
    const blocked = await wearablesPut(
      createJsonRequest(
        `http://localhost/api/pets/${pet2.id}/wearables`,
        { nickname: "wear_user", head: "hat_beret", face: null, back: null },
        "PUT"
      ),
      petParams(pet2.id)
    );
    expect(blocked.status).toBe(409);
    expect((await blocked.json()).error).toBe("wearable_in_use");

    // With swap: true, moves hat_beret off pet1 onto pet2 cleanly
    const swapped = await wearablesPut(
      createJsonRequest(
        `http://localhost/api/pets/${pet2.id}/wearables`,
        { nickname: "wear_user", head: "hat_beret", face: null, back: null, swap: true },
        "PUT"
      ),
      petParams(pet2.id)
    );
    expect(swapped.status).toBe(200);
    const swappedJson = await swapped.json();
    expect(swappedJson.movedFrom).toHaveLength(1);
    expect(swappedJson.movedFrom[0]).toMatchObject({ fromPetId: pet1.id, itemId: "hat_beret" });

    // Legacy PATCH /wearables still works
    const legacyPatch = await wearablesPatch(
      createJsonRequest(
        `http://localhost/api/pets/${pet2.id}/wearables`,
        { nickname: "wear_user", slot: "face", itemId: "glasses_round", moveFromPetId: pet1.id },
        "PATCH"
      ),
      petParams(pet2.id)
    );
    expect(legacyPatch.status).toBe(200);
  });

  it("GET /api/shop and POST /api/shop/buy expose categories, footprints, wallet & readyScope, and minors work unchanged", async () => {
    const { pet2: minorMealPet } = await setupStudioUser("minor_studio", 2011, 800, 4);

    const shopJson = await (
      await shopGet(new Request("http://localhost/api/shop?nickname=minor_studio"))
    ).json();
    expect(shopJson.categories.map((c: { key: string }) => c.key)).toEqual([
      "room_furniture",
      "yard",
      "theme",
      "house_skin",
      "wearable",
    ]);
    expect(shopJson.dailyDeals).toHaveLength(3);
    const sample = shopJson.items.find((i: { id: string }) => i.id === "yard_flower_arch");
    expect(sample).toMatchObject({
      kind: "yard",
      zone: "yard",
      currency: "points",
      ownedCount: 0,
      footprint: { width: 1, depth: 1, w: 1, h: 1 },
    });

    const buyRes = await shopBuyPost(
      createJsonRequest("http://localhost/api/shop/buy", {
        nickname: "minor_studio",
        itemId: "yard_flower_arch",
      })
    );
    expect(buyRes.status).toBe(200);
    const buyJson = await buyRes.json();
    expect(buyJson.wallet).toEqual({ points: 680, clovers: 4 });
    expect(buyJson.readyScope).toBe("yard");
    expect(buyJson.inventoryRow).toMatchObject({
      itemId: "yard_flower_arch",
      ownedQty: 1,
      remainingQty: 1,
    });

    // Minor user can place bought yard prop normally
    const placeRes = await decorPut(
      createJsonRequest(
        `http://localhost/api/pets/${minorMealPet.id}/decor`,
        {
          nickname: "minor_studio",
          scope: "yard",
          items: [{ key: "new:f1", itemId: "yard_flower_arch", x: 1, y: 1, rotation: 0 }],
        },
        "PUT"
      ),
      petParams(minorMealPet.id)
    );
    expect(placeRes.status).toBe(200);

    // Minor meal weight logging guard remains unchanged (blocked for under-19)
    await prisma.mealProfile.create({
      data: { petId: minorMealPet.id, sex: "F", heightCm: 158, activity: 2, mode: "balance" },
    });
    const weightRes = await weightPost(
      createJsonRequest(`http://localhost/api/pets/${minorMealPet.id}/meal/weight`, {
        nickname: "minor_studio",
        kg: 50,
      }),
      petParams(minorMealPet.id)
    );
    expect(weightRes.status).toBe(403);
  });
});
