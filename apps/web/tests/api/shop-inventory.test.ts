import { describe, it, expect, beforeEach } from "vitest";
import { resetDb, createJsonRequest, prisma } from "../helpers/db";
import { subscribeUserEvents } from "@/lib/events";
import type { UserEvent } from "@/lib/types";

import { POST as enterPost } from "@/app/api/users/enter/route";
import { POST as petsPost, GET as petsGet } from "@/app/api/pets/route";
import { GET as shopGet } from "@/app/api/shop/route";
import { POST as shopBuyPost } from "@/app/api/shop/buy/route";
import { GET as inventoryGet } from "@/app/api/inventory/route";
import { PATCH as wearablesPatch } from "@/app/api/pets/[id]/wearables/route";
import {
  GET as roomGet,
  PATCH as roomPatch,
} from "@/app/api/pets/[id]/room/route";

describe("hybrid shop economy (2-A), wardrobe, and 8x8 room editor API", () => {
  beforeEach(async () => {
    await resetDb();
  });

  async function setupUserWithPoints(nickname: string, points: number) {
    const enterRes = await enterPost(
      createJsonRequest("http://localhost/api/users/enter", {
        nickname,
        birthYear: 1998,
      })
    );
    expect(enterRes.status).toBe(200);
    const { user } = await enterRes.json();
    await prisma.user.update({
      where: { id: user.id },
      data: { points },
    });
    return user;
  }

  async function createPetFor(
    nickname: string,
    name: string,
    category = "study",
    species = "fox"
  ) {
    const res = await petsPost(
      createJsonRequest("http://localhost/api/pets", {
        nickname,
        track: "goal",
        category,
        name,
        species,
      })
    );
    expect(res.status).toBe(201);
    const { pet } = await res.json();
    return pet;
  }

  it("room_theme_is_single_unlock_usable_across_all_pet_rooms", async () => {
    const user = await setupUserWithPoints("themeUser", 500);
    const pet1 = await createPetFor("themeUser", "루미", "study", "fox");
    const pet2 = await createPetFor("themeUser", "모카", "diet", "cat");

    const catalogRes = await shopGet(
      new Request("http://localhost/api/shop?nickname=themeUser")
    );
    expect(catalogRes.status).toBe(200);
    const catalogData = await catalogRes.json();
    expect(catalogData.ok).toBe(true);
    expect(catalogData.items.length).toBeGreaterThan(20);

    // Unowned theme cannot be applied
    const unownedRes = await roomPatch(
      createJsonRequest(
        `http://localhost/api/pets/${pet1.id}/room`,
        {
          nickname: "themeUser",
          action: "set_theme",
          themeId: "theme_observatory",
        },
        "PATCH"
      ),
      { params: Promise.resolve({ id: String(pet1.id) }) }
    );
    expect(unownedRes.status).toBe(403);
    expect((await unownedRes.json()).error).toBe("theme_not_owned");

    // Buy theme_observatory (180P) once
    const buy1 = await shopBuyPost(
      createJsonRequest("http://localhost/api/shop/buy", {
        nickname: "themeUser",
        itemId: "theme_observatory",
      })
    );
    expect(buy1.status).toBe(200);
    const buy1Json = await buy1.json();
    expect(buy1Json.points).toBe(320);
    expect(buy1Json.inventoryItem.quantity).toBe(1);

    // Duplicate room_theme purchase fails with 409 already_owned without charging
    const buy2 = await shopBuyPost(
      createJsonRequest("http://localhost/api/shop/buy", {
        nickname: "themeUser",
        itemId: "theme_observatory",
      })
    );
    expect(buy2.status).toBe(409);
    expect((await buy2.json()).error).toBe("already_owned");

    const dbUser = await prisma.user.findUnique({ where: { id: user.id } });
    expect(dbUser?.points).toBe(320);

    // Apply unlocked theme to both Pet 1 and Pet 2 simultaneously
    const apply1 = await roomPatch(
      createJsonRequest(
        `http://localhost/api/pets/${pet1.id}/room`,
        {
          nickname: "themeUser",
          action: "set_theme",
          themeId: "theme_observatory",
        },
        "PATCH"
      ),
      { params: Promise.resolve({ id: String(pet1.id) }) }
    );
    expect(apply1.status).toBe(200);
    expect((await apply1.json()).room.themeId).toBe("theme_observatory");

    const apply2 = await roomPatch(
      createJsonRequest(
        `http://localhost/api/pets/${pet2.id}/room`,
        {
          nickname: "themeUser",
          action: "set_theme",
          themeId: "theme_observatory",
        },
        "PATCH"
      ),
      { params: Promise.resolve({ id: String(pet2.id) }) }
    );
    expect(apply2.status).toBe(200);
    expect((await apply2.json()).room.themeId).toBe("theme_observatory");

    // Inventory tracks ownedQty=1, usedQty=2, availableQty=1, usedIn both rooms
    const invRes = await inventoryGet(
      new Request("http://localhost/api/inventory?nickname=themeUser")
    );
    expect(invRes.status).toBe(200);
    const invJson = await invRes.json();
    const obs = invJson.items.find(
      (i: { itemId: string }) => i.itemId === "theme_observatory"
    );
    expect(obs).toBeDefined();
    expect(obs.ownedQty).toBe(1);
    expect(obs.usedQty).toBe(2);
    expect(obs.availableQty).toBe(1);
    expect(obs.usedIn).toHaveLength(2);
  });

  it("furniture_and_wearable_are_quantity_based_and_allow_duplicate_buys", async () => {
    await setupUserWithPoints("qtyUser", 500);
    const pet1 = await createPetFor("qtyUser", "루미", "diet", "fox");
    const pet2 = await createPetFor("qtyUser", "모카", "diet", "cat");
    const pet3 = await createPetFor("qtyUser", "노아", "diet", "owl");

    // lamp_desk costs 50P (diet starter room doesn't include lamp_desk)
    const buyLamp1 = await shopBuyPost(
      createJsonRequest("http://localhost/api/shop/buy", {
        nickname: "qtyUser",
        itemId: "lamp_desk",
      })
    );
    expect(buyLamp1.status).toBe(200);
    expect((await buyLamp1.json()).inventoryItem.quantity).toBe(1);

    const buyLamp2 = await shopBuyPost(
      createJsonRequest("http://localhost/api/shop/buy", {
        nickname: "qtyUser",
        itemId: "lamp_desk",
      })
    );
    expect(buyLamp2.status).toBe(200);
    expect((await buyLamp2.json()).inventoryItem.quantity).toBe(2);

    // Place 2 lamps in Pet 1's room at distinct coordinates
    const place1 = await roomPatch(
      createJsonRequest(
        `http://localhost/api/pets/${pet1.id}/room`,
        {
          nickname: "qtyUser",
          action: "place",
          itemId: "lamp_desk",
          x: 0,
          y: 0,
          rotation: 0,
        },
        "PATCH"
      ),
      { params: Promise.resolve({ id: String(pet1.id) }) }
    );
    expect(place1.status).toBe(200);

    const place2 = await roomPatch(
      createJsonRequest(
        `http://localhost/api/pets/${pet1.id}/room`,
        {
          nickname: "qtyUser",
          action: "place",
          itemId: "lamp_desk",
          x: 7,
          y: 0,
          rotation: 90,
        },
        "PATCH"
      ),
      { params: Promise.resolve({ id: String(pet1.id) }) }
    );
    expect(place2.status).toBe(200);

    // 3rd placement fails with 409 insufficient_quantity
    const place3 = await roomPatch(
      createJsonRequest(
        `http://localhost/api/pets/${pet2.id}/room`,
        {
          nickname: "qtyUser",
          action: "place",
          itemId: "lamp_desk",
          x: 4,
          y: 4,
          rotation: 0,
        },
        "PATCH"
      ),
      { params: Promise.resolve({ id: String(pet2.id) }) }
    );
    expect(place3.status).toBe(409);
    expect((await place3.json()).error).toBe("insufficient_quantity");

    // Buy hat_beret (60P) twice and equip on 2 pets; 3rd rejects with 409
    await shopBuyPost(
      createJsonRequest("http://localhost/api/shop/buy", {
        nickname: "qtyUser",
        itemId: "hat_beret",
      })
    );
    await shopBuyPost(
      createJsonRequest("http://localhost/api/shop/buy", {
        nickname: "qtyUser",
        itemId: "hat_beret",
      })
    );

    const eq1 = await wearablesPatch(
      createJsonRequest(
        `http://localhost/api/pets/${pet1.id}/wearables`,
        { nickname: "qtyUser", slot: "head", itemId: "hat_beret" },
        "PATCH"
      ),
      { params: Promise.resolve({ id: String(pet1.id) }) }
    );
    expect(eq1.status).toBe(200);

    const eq2 = await wearablesPatch(
      createJsonRequest(
        `http://localhost/api/pets/${pet2.id}/wearables`,
        { nickname: "qtyUser", slot: "head", itemId: "hat_beret" },
        "PATCH"
      ),
      { params: Promise.resolve({ id: String(pet2.id) }) }
    );
    expect(eq2.status).toBe(200);

    const eq3 = await wearablesPatch(
      createJsonRequest(
        `http://localhost/api/pets/${pet3.id}/wearables`,
        { nickname: "qtyUser", slot: "head", itemId: "hat_beret" },
        "PATCH"
      ),
      { params: Promise.resolve({ id: String(pet3.id) }) }
    );
    expect(eq3.status).toBe(409);
    expect((await eq3.json()).error).toBe("insufficient_quantity");
  });

  it("concurrent_buys_never_make_points_negative", async () => {
    // neon_sign costs 100P; give user 120P so exactly 1 succeeds
    const user = await setupUserWithPoints("raceBuyer", 120);

    const responses = await Promise.all([
      shopBuyPost(
        createJsonRequest("http://localhost/api/shop/buy", {
          nickname: "raceBuyer",
          itemId: "neon_sign",
        })
      ),
      shopBuyPost(
        createJsonRequest("http://localhost/api/shop/buy", {
          nickname: "raceBuyer",
          itemId: "neon_sign",
        })
      ),
      shopBuyPost(
        createJsonRequest("http://localhost/api/shop/buy", {
          nickname: "raceBuyer",
          itemId: "neon_sign",
        })
      ),
    ]);

    const statuses = responses.map((r) => r.status).sort();
    expect(statuses).toEqual([200, 400, 400]);

    const payloads = await Promise.all(responses.map((r) => r.json()));
    const errors = payloads
      .filter((p) => !p.ok)
      .map((p) => p.error);
    expect(errors).toEqual(["insufficient_points", "insufficient_points"]);

    const dbUser = await prisma.user.findUnique({ where: { id: user.id } });
    expect(dbUser?.points).toBe(20);
    expect(dbUser!.points).toBeGreaterThanOrEqual(0);

    const inv = await prisma.inventoryItem.findUnique({
      where: { userId_itemId: { userId: user.id, itemId: "neon_sign" } },
    });
    expect(inv?.quantity).toBe(1);
  });

  it("concurrent_equip_or_place_of_single_quantity_rejects_second_with_409", async () => {
    await setupUserWithPoints("raceEquip", 500);
    const pet1 = await createPetFor("raceEquip", "루미", "study", "fox");
    const pet2 = await createPetFor("raceEquip", "모카", "diet", "cat");

    await shopBuyPost(
      createJsonRequest("http://localhost/api/shop/buy", {
        nickname: "raceEquip",
        itemId: "hat_beret",
      })
    );
    await shopBuyPost(
      createJsonRequest("http://localhost/api/shop/buy", {
        nickname: "raceEquip",
        itemId: "neon_sign",
      })
    );

    // Concurrent wearable equip of 1 hat_beret onto 2 pets
    const wearableResults = await Promise.all([
      wearablesPatch(
        createJsonRequest(
          `http://localhost/api/pets/${pet1.id}/wearables`,
          { nickname: "raceEquip", slot: "head", itemId: "hat_beret" },
          "PATCH"
        ),
        { params: Promise.resolve({ id: String(pet1.id) }) }
      ),
      wearablesPatch(
        createJsonRequest(
          `http://localhost/api/pets/${pet2.id}/wearables`,
          { nickname: "raceEquip", slot: "head", itemId: "hat_beret" },
          "PATCH"
        ),
        { params: Promise.resolve({ id: String(pet2.id) }) }
      ),
    ]);
    expect(wearableResults.map((r) => r.status).sort()).toEqual([200, 409]);

    // Concurrent room placement of 1 neon_sign into 2 rooms
    const roomResults = await Promise.all([
      roomPatch(
        createJsonRequest(
          `http://localhost/api/pets/${pet1.id}/room`,
          {
            nickname: "raceEquip",
            action: "place",
            itemId: "neon_sign",
            x: 0,
            y: 0,
            rotation: 0,
          },
          "PATCH"
        ),
        { params: Promise.resolve({ id: String(pet1.id) }) }
      ),
      roomPatch(
        createJsonRequest(
          `http://localhost/api/pets/${pet2.id}/room`,
          {
            nickname: "raceEquip",
            action: "place",
            itemId: "neon_sign",
            x: 0,
            y: 0,
            rotation: 0,
          },
          "PATCH"
        ),
        { params: Promise.resolve({ id: String(pet2.id) }) }
      ),
    ]);
    expect(roomResults.map((r) => r.status).sort()).toEqual([200, 409]);
  });

  it("recall_and_move_transfers_item_between_pets_or_rooms_atomically", async () => {
    await setupUserWithPoints("mover", 500);
    await setupUserWithPoints("stranger", 500);
    const pet1 = await createPetFor("mover", "루미", "study", "fox");
    const pet2 = await createPetFor("mover", "모카", "diet", "cat");
    const strangerPet = await createPetFor("stranger", "남의펫", "study", "owl");

    const capturedEvents: UserEvent[] = [];
    const unsubscribe = subscribeUserEvents("mover", (ev) => {
      capturedEvents.push(ev);
    });

    try {
      await shopBuyPost(
        createJsonRequest("http://localhost/api/shop/buy", {
          nickname: "mover",
          itemId: "hat_beret",
        })
      );
      await shopBuyPost(
        createJsonRequest("http://localhost/api/shop/buy", {
          nickname: "mover",
          itemId: "neon_sign",
        })
      );

      // Equip hat_beret on pet1, then atomically move to pet2
      await wearablesPatch(
        createJsonRequest(
          `http://localhost/api/pets/${pet1.id}/wearables`,
          { nickname: "mover", slot: "head", itemId: "hat_beret" },
          "PATCH"
        ),
        { params: Promise.resolve({ id: String(pet1.id) }) }
      );

      const moveWearableRes = await wearablesPatch(
        createJsonRequest(
          `http://localhost/api/pets/${pet2.id}/wearables`,
          {
            nickname: "mover",
            slot: "head",
            itemId: "hat_beret",
            moveFromPetId: pet1.id,
          },
          "PATCH"
        ),
        { params: Promise.resolve({ id: String(pet2.id) }) }
      );
      expect(moveWearableRes.status).toBe(200);
      expect((await moveWearableRes.json()).pet.wearables.head).toBe("hat_beret");

      // Cross-user moveFromPetId returns 404
      const badMoveRes = await wearablesPatch(
        createJsonRequest(
          `http://localhost/api/pets/${pet1.id}/wearables`,
          {
            nickname: "mover",
            slot: "head",
            itemId: "hat_beret",
            moveFromPetId: strangerPet.id,
          },
          "PATCH"
        ),
        { params: Promise.resolve({ id: String(pet1.id) }) }
      );
      expect(badMoveRes.status).toBe(404);

      const petsAfterMove = await (
        await petsGet(new Request("http://localhost/api/pets?nickname=mover"))
      ).json();
      const updatedPet1 = petsAfterMove.pets.find((p: { id: number }) => p.id === pet1.id);
      const updatedPet2 = petsAfterMove.pets.find((p: { id: number }) => p.id === pet2.id);
      expect(updatedPet1.wearables.head).toBeNull();
      expect(updatedPet2.wearables.head).toBe("hat_beret");

      // Place neon_sign in pet1's room, then move_place to pet2's room
      await roomPatch(
        createJsonRequest(
          `http://localhost/api/pets/${pet1.id}/room`,
          {
            nickname: "mover",
            action: "place",
            itemId: "neon_sign",
            x: 2,
            y: 2,
            rotation: 0,
          },
          "PATCH"
        ),
        { params: Promise.resolve({ id: String(pet1.id) }) }
      );

      // Cross-user fromPetId in move_place returns 404
      const crossUserMove = await roomPatch(
        createJsonRequest(
          `http://localhost/api/pets/${pet2.id}/room`,
          {
            nickname: "mover",
            action: "move_place",
            fromPetId: strangerPet.id,
            itemId: "lamp_desk",
            x: 4,
            y: 4,
            rotation: 90,
          },
          "PATCH"
        ),
        { params: Promise.resolve({ id: String(pet2.id) }) }
      );
      expect(crossUserMove.status).toBe(404);

      const moveRoomRes = await roomPatch(
        createJsonRequest(
          `http://localhost/api/pets/${pet2.id}/room`,
          {
            nickname: "mover",
            action: "move_place",
            fromPetId: pet1.id,
            itemId: "neon_sign",
            x: 4,
            y: 5,
            rotation: 180,
          },
          "PATCH"
        ),
        { params: Promise.resolve({ id: String(pet2.id) }) }
      );
      expect(moveRoomRes.status).toBe(200);
      const movedRoom = (await moveRoomRes.json()).room;
      const movedSign = movedRoom.furniture.find(
        (f: { itemId: string }) => f.itemId === "neon_sign"
      );
      expect(movedSign).toMatchObject({ x: 4, y: 5, rotation: 180 });

      const pet1Room = await (
        await roomGet(
          new Request(`http://localhost/api/pets/${pet1.id}/room?nickname=mover`),
          { params: Promise.resolve({ id: String(pet1.id) }) }
        )
      ).json();
      expect(
        pet1Room.room.furniture.some(
          (f: { itemId: string }) => f.itemId === "neon_sign"
        )
      ).toBe(false);

      // Recall neon_sign back to shared inventory
      const recallRes = await roomPatch(
        createJsonRequest(
          `http://localhost/api/pets/${pet2.id}/room`,
          {
            nickname: "mover",
            action: "recall",
            itemId: "neon_sign",
          },
          "PATCH"
        ),
        { params: Promise.resolve({ id: String(pet2.id) }) }
      );
      expect(recallRes.status).toBe(200);

      const invAfterRecall = await (
        await inventoryGet(
          new Request("http://localhost/api/inventory?nickname=mover")
        )
      ).json();
      const signInv = invAfterRecall.items.find(
        (i: { itemId: string }) => i.itemId === "neon_sign"
      );
      expect(signInv.ownedQty).toBe(1);
      expect(signInv.usedQty).toBe(0);
      expect(signInv.availableQty).toBe(1);

      expect(capturedEvents.some((e) => e.type === "pet_updated")).toBe(true);
      expect(capturedEvents.some((e) => e.type === "room_updated")).toBe(true);
    } finally {
      unsubscribe();
    }
  });

  it("emits_sse_events_for_both_source_and_target_pets_on_cross_pet_and_cross_room_transfers", async () => {
    await setupUserWithPoints("sseMover", 500);
    const pet1 = await createPetFor("sseMover", "루미", "study", "fox");
    const pet2 = await createPetFor("sseMover", "모카", "diet", "cat");

    await shopBuyPost(
      createJsonRequest("http://localhost/api/shop/buy", {
        nickname: "sseMover",
        itemId: "hat_beret",
      })
    );
    await shopBuyPost(
      createJsonRequest("http://localhost/api/shop/buy", {
        nickname: "sseMover",
        itemId: "neon_sign",
      })
    );

    // Prepare initial wearable on pet1 and initial furniture in pet1's room
    await wearablesPatch(
      createJsonRequest(
        `http://localhost/api/pets/${pet1.id}/wearables`,
        { nickname: "sseMover", slot: "head", itemId: "hat_beret" },
        "PATCH"
      ),
      { params: Promise.resolve({ id: String(pet1.id) }) }
    );
    const placedRes = await roomPatch(
      createJsonRequest(
        `http://localhost/api/pets/${pet1.id}/room`,
        {
          nickname: "sseMover",
          action: "place",
          itemId: "neon_sign",
          x: 2,
          y: 2,
          rotation: 0,
        },
        "PATCH"
      ),
      { params: Promise.resolve({ id: String(pet1.id) }) }
    );
    const placedRoom = (await placedRes.json()).room;
    const placedSign = placedRoom.furniture.find(
      (f: { itemId: string }) => f.itemId === "neon_sign"
    );

    const capturedEvents: UserEvent[] = [];
    const unsubscribe = subscribeUserEvents("sseMover", (ev) => {
      capturedEvents.push(ev);
    });

    try {
      // 1. Cross-pet wearable move: pet1 -> pet2
      const moveWearableRes = await wearablesPatch(
        createJsonRequest(
          `http://localhost/api/pets/${pet2.id}/wearables`,
          {
            nickname: "sseMover",
            slot: "head",
            itemId: "hat_beret",
            moveFromPetId: pet1.id,
          },
          "PATCH"
        ),
        { params: Promise.resolve({ id: String(pet2.id) }) }
      );
      expect(moveWearableRes.status).toBe(200);

      const wearableMoveEvents = capturedEvents.filter(
        (e) => e.type === "pet_updated"
      );
      expect(wearableMoveEvents.some((e) => e.petId === pet2.id)).toBe(true);
      expect(wearableMoveEvents.some((e) => e.petId === pet1.id)).toBe(true);
      expect(
        wearableMoveEvents.find((e) => e.petId === pet2.id)?.payload?.fromPetId
      ).toBe(pet1.id);

      capturedEvents.length = 0;

      // 2. Cross-room move_place: pet1 -> pet2
      const moveRoomRes = await roomPatch(
        createJsonRequest(
          `http://localhost/api/pets/${pet2.id}/room`,
          {
            nickname: "sseMover",
            action: "move_place",
            fromPetId: pet1.id,
            itemId: "neon_sign",
            x: 4,
            y: 5,
            rotation: 90,
          },
          "PATCH"
        ),
        { params: Promise.resolve({ id: String(pet2.id) }) }
      );
      expect(moveRoomRes.status).toBe(200);

      const roomMoveEvents = capturedEvents.filter(
        (e) => e.type === "room_updated"
      );
      expect(roomMoveEvents.some((e) => e.petId === pet2.id)).toBe(true);
      expect(roomMoveEvents.some((e) => e.petId === pet1.id)).toBe(true);
      expect(
        roomMoveEvents.find((e) => e.petId === pet2.id)?.payload?.fromPetId
      ).toBe(pet1.id);

      capturedEvents.length = 0;

      // 3. Cross-room recall via placementId from pet2 while endpoint is pet1
      const crossRecallRes = await roomPatch(
        createJsonRequest(
          `http://localhost/api/pets/${pet1.id}/room`,
          {
            nickname: "sseMover",
            action: "recall",
            placementId: placedSign.id,
          },
          "PATCH"
        ),
        { params: Promise.resolve({ id: String(pet1.id) }) }
      );
      expect(crossRecallRes.status).toBe(200);

      const recallEvents = capturedEvents.filter(
        (e) => e.type === "room_updated"
      );
      expect(recallEvents.some((e) => e.petId === pet1.id)).toBe(true);
      expect(recallEvents.some((e) => e.petId === pet2.id)).toBe(true);
      expect(
        recallEvents.find((e) => e.petId === pet1.id)?.payload?.fromPetId
      ).toBe(pet2.id);
    } finally {
      unsubscribe();
    }
  });

  it("room_placement_validates_8x8_bounds_and_4_way_rotation", async () => {
    await setupUserWithPoints("gridUser", 500);
    const pet = await createPetFor("gridUser", "루미", "study", "fox");

    await shopBuyPost(
      createJsonRequest("http://localhost/api/shop/buy", {
        nickname: "gridUser",
        itemId: "neon_sign",
      })
    );
    await shopBuyPost(
      createJsonRequest("http://localhost/api/shop/buy", {
        nickname: "gridUser",
        itemId: "crystal_orb",
      })
    );

    // Out-of-bounds (8, 0) and (-1, 0) -> 400
    for (const badCoord of [
      { x: 8, y: 0 },
      { x: 0, y: 8 },
      { x: -1, y: 2 },
      { x: 1.5, y: 2 },
    ]) {
      const res = await roomPatch(
        createJsonRequest(
          `http://localhost/api/pets/${pet.id}/room`,
          {
            nickname: "gridUser",
            action: "place",
            itemId: "neon_sign",
            x: badCoord.x,
            y: badCoord.y,
            rotation: 0,
          },
          "PATCH"
        ),
        { params: Promise.resolve({ id: String(pet.id) }) }
      );
      expect(res.status).toBe(400);
    }

    // Invalid rotation 45 -> 400
    const badRot = await roomPatch(
      createJsonRequest(
        `http://localhost/api/pets/${pet.id}/room`,
        {
          nickname: "gridUser",
          action: "place",
          itemId: "neon_sign",
          x: 7,
          y: 7,
          rotation: 45,
        },
        "PATCH"
      ),
      { params: Promise.resolve({ id: String(pet.id) }) }
    );
    expect(badRot.status).toBe(400);

    // Valid (7, 7) with rotation 270 -> 200
    const okPlace = await roomPatch(
      createJsonRequest(
        `http://localhost/api/pets/${pet.id}/room`,
        {
          nickname: "gridUser",
          action: "place",
          itemId: "neon_sign",
          x: 7,
          y: 7,
          rotation: 270,
        },
        "PATCH"
      ),
      { params: Promise.resolve({ id: String(pet.id) }) }
    );
    expect(okPlace.status).toBe(200);
    const placed = (await okPlace.json()).room.furniture.find(
      (f: { itemId: string }) => f.itemId === "neon_sign"
    );
    expect(placed).toMatchObject({ x: 7, y: 7, rotation: 270 });

    // Tile occupied check -> 409 tile_occupied
    const dupTile = await roomPatch(
      createJsonRequest(
        `http://localhost/api/pets/${pet.id}/room`,
        {
          nickname: "gridUser",
          action: "place",
          itemId: "crystal_orb",
          x: 7,
          y: 7,
          rotation: 0,
        },
        "PATCH"
      ),
      { params: Promise.resolve({ id: String(pet.id) }) }
    );
    expect(dupTile.status).toBe(409);
    expect((await dupTile.json()).error).toBe("tile_occupied");

    // Rotate placed item to 90 -> 200
    const rotRes = await roomPatch(
      createJsonRequest(
        `http://localhost/api/pets/${pet.id}/room`,
        {
          nickname: "gridUser",
          action: "rotate",
          placementId: placed.id,
          rotation: 90,
        },
        "PATCH"
      ),
      { params: Promise.resolve({ id: String(pet.id) }) }
    );
    expect(rotRes.status).toBe(200);
    const rotated = (await rotRes.json()).room.furniture.find(
      (f: { id: number }) => f.id === placed.id
    );
    expect(rotated.rotation).toBe(90);

    // Remove placed item -> 200
    const remRes = await roomPatch(
      createJsonRequest(
        `http://localhost/api/pets/${pet.id}/room`,
        {
          nickname: "gridUser",
          action: "remove",
          placementId: placed.id,
        },
        "PATCH"
      ),
      { params: Promise.resolve({ id: String(pet.id) }) }
    );
    expect(remRes.status).toBe(200);
    expect(
      (await remRes.json()).room.furniture.some(
        (f: { id: number }) => f.id === placed.id
      )
    ).toBe(false);
  });
});
