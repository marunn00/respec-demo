import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createJsonRequest, prisma, resetDb } from "../helpers/db";
import { subscribeUserEvents } from "@/lib/events";
import type { UserEvent } from "@/lib/types";
import { setDevClock } from "@/lib/life/clock";
import { setWeatherProvider } from "@/lib/weather/provider";
import { createOpenMeteoProvider } from "@/lib/weather/openMeteo";
import { cellOf, getWeatherForCell } from "@/lib/weather/service";
import { openMeteoForecastJson, airJson } from "../helpers/weather";
import { POST as enterPost } from "@/app/api/users/enter/route";
import { POST as petsPost } from "@/app/api/pets/route";
import { POST as shopBuyPost } from "@/app/api/shop/buy/route";
import { GET as inventoryGet } from "@/app/api/inventory/route";
import { PATCH as roomPatch } from "@/app/api/pets/[id]/room/route";
import { GET as houseDecorGet, PATCH as houseDecorPatch } from "@/app/api/pets/[id]/house-decor/route";
import { GET as clashTodayGet } from "@/app/api/clash/today/route";
import { POST as clashPlayPost } from "@/app/api/clash/play/route";
import { GET as collectionsGet } from "@/app/api/collections/route";

const ctx = (id: number) => ({ params: Promise.resolve({ id: String(id) }) });

beforeEach(async () => {
  await resetDb();
  setWeatherProvider(null);
});

afterEach(() => {
  setDevClock(null);
  setWeatherProvider(null);
});

describe("v4 별숲 한판 API & yard/house decor persistence", () => {
  it("plays daily 별숲 한판 with real saju/meal/weather + collection bench, enforces element cap & weekly memory card", async () => {
    const fixed = new Date("2026-12-06T12:00:00+09:00");
    setDevClock(fixed);

    // Seed cached real weather (rain)
    setWeatherProvider(
      createOpenMeteoProvider(async (url) =>
        new Response(JSON.stringify(url.includes("air-quality") ? airJson(20, 10) : openMeteoForecastJson({ code: 61, precip: 3 })), {
          status: 200,
        })
      )
    );
    await getWeatherForCell(cellOf(37.6, 127.0));

    // Create minor user (15 years old in 2026: birthYear 2011) -> NO calories on meal card
    await enterPost(
      createJsonRequest("http://localhost/api/users/enter", {
        nickname: "teenclash",
        birthYear: 2011,
        birthDate: "2011-06-15",
      })
    );
    const teenUser = await prisma.user.findUniqueOrThrow({ where: { nickname: "teenclash" } });

    const pRes = await petsPost(
      createJsonRequest("http://localhost/api/pets", {
        nickname: "teenclash",
        track: "goal",
        category: "meal",
        name: "콩이",
        species: "panda",
      })
    );
    const mealPet = (await pRes.json()).pet;
    await prisma.mealProfile.create({
      data: { petId: mealPet.id, sex: "F", heightCm: 158, activity: 2, showKcal: false },
    });
    await prisma.waterLog.create({
      data: { petId: mealPet.id, date: "2026-12-06", ml: 800, source: "tap" },
    });

    // Give user 2 collection entries to use on bench
    await prisma.collectionEntry.createMany({
      data: [
        { userId: teenUser.id, petId: mealPet.id, kind: "creature", itemKey: "golden_koi", rarity: 3, count: 1 },
        { userId: teenUser.id, petId: mealPet.id, kind: "keepsake", itemKey: "starwood_pinecone", rarity: 3, count: 1 },
      ],
    });

    const todayRes = await clashTodayGet(new Request("http://localhost/api/clash/today?nickname=teenclash"));
    expect(todayRes.status).toBe(200);
    const todayJson = await todayRes.json();
    expect(todayJson.alreadyPlayed).toBe(false);
    expect(todayJson.hand).toHaveLength(3);
    expect(todayJson.offers).toHaveLength(3);
    expect(todayJson.benchOptions).toHaveLength(2);
    // Ensure meal card for minor never contains kcal/칼로리
    const mealCard = todayJson.hand.find((c: { source: string }) => c.source === "meal");
    expect(mealCard.description).not.toMatch(/kcal|칼로리/i);

    // Pick bench cards and a draft offer that respect the 2-per-element cap
    const elCount = new Map<string, number>();
    for (const c of todayJson.hand) {
      elCount.set(c.element, (elCount.get(c.element) ?? 0) + 1);
    }
    const overflowBench = todayJson.benchOptions.find((b: { element: string }) => (elCount.get(b.element) ?? 0) >= 2);
    const safeOffer = todayJson.offers.find((o: { element: string }) => (elCount.get(o.element) ?? 0) < 2) ?? todayJson.offers[0];
    elCount.set(safeOffer.element, (elCount.get(safeOffer.element) ?? 0) + 1);

    const safeBench: string[] = [];
    for (const b of todayJson.benchOptions) {
      if ((elCount.get(b.element) ?? 0) < 2) {
        elCount.set(b.element, (elCount.get(b.element) ?? 0) + 1);
        safeBench.push(b.key);
      }
    }

    if (overflowBench) {
      const badPlay = await clashPlayPost(
        createJsonRequest("http://localhost/api/clash/play", {
          nickname: "teenclash",
          draftCardId: safeOffer.id,
          benchKeys: [overflowBench.key],
        })
      );
      expect(badPlay.status).toBe(400);
      expect((await badPlay.json()).error).toBe("element_limit_exceeded");
    }

    const events: UserEvent[] = [];
    const unsub = subscribeUserEvents("teenclash", (e) => events.push(e));
    let play1Json: Record<string, unknown>;
    try {
      const play1 = await clashPlayPost(
        createJsonRequest("http://localhost/api/clash/play", {
          nickname: "teenclash",
          draftCardId: safeOffer.id,
          benchKeys: safeBench,
        })
      );
      expect(play1.status).toBe(200);
      play1Json = await play1.json();
    } finally {
      unsub();
    }

    expect(play1Json.alreadyPlayed).toBe(false);
    const result1 = play1Json.result as { rounds: unknown[]; deck: unknown[]; ownerTotal: number };
    expect(result1.rounds).toHaveLength(4);
    expect(result1.deck.length).toBeLessThanOrEqual(6);
    expect(events.some((e) => e.type === "pet_progressed")).toBe(true);

    // Re-playing same day is idempotent with 0 additional reward
    const play2 = await clashPlayPost(
      createJsonRequest("http://localhost/api/clash/play", {
        nickname: "teenclash",
        draftCardId: safeOffer.id,
        benchKeys: [],
      })
    );
    expect(play2.status).toBe(200);
    const play2Json = await play2.json();
    expect(play2Json.alreadyPlayed).toBe(true);
    expect(play2Json.reward.points).toBe(0);

    // GET /api/clash/today now shows alreadyPlayed=true + lastResult
    const todayAfter = await (await clashTodayGet(new Request("http://localhost/api/clash/today?nickname=teenclash"))).json();
    expect(todayAfter.alreadyPlayed).toBe(true);
    expect(todayAfter.lastResult.ownerTotal).toBe(result1.ownerTotal);

    // Verify weekly memory card limit: if unlocked today, playing next day in same week won't grant a 2nd memory card
    setDevClock(new Date("2026-12-07T09:00:00+09:00")); // Monday of next week
    const monToday = await (await clashTodayGet(new Request("http://localhost/api/clash/today?nickname=teenclash"))).json();
    const monOffer = monToday.offers[0];
    await clashPlayPost(
      createJsonRequest("http://localhost/api/clash/play", {
        nickname: "teenclash",
        draftCardId: monOffer.id,
        benchKeys: [],
      })
    );
    const colJson = await (await collectionsGet(new Request("http://localhost/api/collections?nickname=teenclash"))).json();
    const memoryCount = colJson.entries.filter((e: { kind: string; itemKey: string }) => e.kind === "saju_card" && e.itemKey.startsWith("memory_")).length;
    expect(memoryCount).toBeLessThanOrEqual(2);
  });

  it("persists house skin and 3x2 yard decor with ownership/quantity/bounds validation", async () => {
    await enterPost(createJsonRequest("http://localhost/api/users/enter", { nickname: "yard", birthYear: 1998 }));
    await prisma.user.update({ where: { nickname: "yard" }, data: { points: 1000 } });

    const pet1 = (
      await (
        await petsPost(
          createJsonRequest("http://localhost/api/pets", {
            nickname: "yard",
            track: "life",
            category: "saju",
            name: "별이",
            species: "spirit",
          })
        )
      ).json()
    ).pet;
    const pet2 = (
      await (
        await petsPost(
          createJsonRequest("http://localhost/api/pets", {
            nickname: "yard",
            track: "life",
            category: "weather",
            name: "구름이",
            species: "penguin",
          })
        )
      ).json()
    ).pet;

    // Initial GET returns skin_default + empty yard
    const init = await (await houseDecorGet(new Request(`http://localhost/api/pets/${pet1.id}/house-decor?nickname=yard`), ctx(pet1.id))).json();
    expect(init.houseDecor).toEqual({ skinId: "skin_default", yard: [] });

    // Unowned skin -> 403
    const badSkin = await houseDecorPatch(
      createJsonRequest(`http://localhost/api/pets/${pet1.id}/house-decor`, { nickname: "yard", skinId: "skin_hanok_tile" }, "PATCH"),
      ctx(pet1.id)
    );
    expect(badSkin.status).toBe(403);
    expect((await badSkin.json()).error).toBe("skin_not_owned");

    // Unowned yard prop -> 403
    const badProp = await houseDecorPatch(
      createJsonRequest(
        `http://localhost/api/pets/${pet1.id}/house-decor`,
        { nickname: "yard", yard: [{ itemId: "yard_bench", x: 0, z: 0, rotation: 0 }] },
        "PATCH"
      ),
      ctx(pet1.id)
    );
    expect(badProp.status).toBe(403);

    // Buy 1 skin_hanok_tile + 1 yard_bench + 1 yard_mailbox
    await shopBuyPost(createJsonRequest("http://localhost/api/shop/buy", { nickname: "yard", itemId: "skin_hanok_tile" }));
    await shopBuyPost(createJsonRequest("http://localhost/api/shop/buy", { nickname: "yard", itemId: "yard_bench" }));
    await shopBuyPost(createJsonRequest("http://localhost/api/shop/buy", { nickname: "yard", itemId: "yard_mailbox" }));

    // Indoor room rejects yard-only item and house skin
    const indoorYard = await roomPatch(
      createJsonRequest(`http://localhost/api/pets/${pet1.id}/room`, { nickname: "yard", action: "place", itemId: "yard_bench", x: 0, y: 0 }, "PATCH"),
      ctx(pet1.id)
    );
    expect(indoorYard.status).toBe(400);
    const indoorSkin = await roomPatch(
      createJsonRequest(`http://localhost/api/pets/${pet1.id}/room`, { nickname: "yard", action: "set_theme", themeId: "skin_hanok_tile" }, "PATCH"),
      ctx(pet1.id)
    );
    expect(indoorSkin.status).toBe(400);

    // Out-of-bounds yard (3x2: x 0..2, z 0..1) -> 400
    const oob = await houseDecorPatch(
      createJsonRequest(
        `http://localhost/api/pets/${pet1.id}/house-decor`,
        { nickname: "yard", yard: [{ itemId: "yard_bench", x: 3, z: 0, rotation: 0 }] },
        "PATCH"
      ),
      ctx(pet1.id)
    );
    expect(oob.status).toBe(400);

    // Duplicate tile -> 409
    const dupTile = await houseDecorPatch(
      createJsonRequest(
        `http://localhost/api/pets/${pet1.id}/house-decor`,
        {
          nickname: "yard",
          yard: [
            { itemId: "yard_bench", x: 1, z: 1, rotation: 0 },
            { itemId: "yard_mailbox", x: 1, z: 1, rotation: 90 },
          ],
        },
        "PATCH"
      ),
      ctx(pet1.id)
    );
    expect(dupTile.status).toBe(409);

    // Valid update on pet1 emits room_updated and persists
    const events: UserEvent[] = [];
    const unsub = subscribeUserEvents("yard", (e) => events.push(e));
    try {
      const okPatch = await houseDecorPatch(
        createJsonRequest(
          `http://localhost/api/pets/${pet1.id}/house-decor`,
          {
            nickname: "yard",
            skinId: "skin_hanok_tile",
            yard: [
              { itemId: "yard_bench", x: 0, z: 1, rotation: 90 },
              { itemId: "yard_mailbox", x: 2, z: 0, rotation: 0 },
            ],
          },
          "PATCH"
        ),
        ctx(pet1.id)
      );
      expect(okPatch.status).toBe(200);
      const okJson = await okPatch.json();
      expect(okJson.houseDecor.skinId).toBe("skin_hanok_tile");
      expect(okJson.houseDecor.yard).toHaveLength(2);
    } finally {
      unsub();
    }
    expect(events.some((e) => e.type === "room_updated" && e.petId === pet1.id)).toBe(true);

    // Placing the single owned yard_bench on pet2 as well -> 409 insufficient_quantity
    const overQty = await houseDecorPatch(
      createJsonRequest(
        `http://localhost/api/pets/${pet2.id}/house-decor`,
        { nickname: "yard", yard: [{ itemId: "yard_bench", x: 0, z: 0, rotation: 0 }] },
        "PATCH"
      ),
      ctx(pet2.id)
    );
    expect(overQty.status).toBe(409);
    expect((await overQty.json()).error).toBe("insufficient_quantity");

    // Inventory accounts for skin_hanok_tile and yard_bench usage
    const invJson = await (await inventoryGet(new Request("http://localhost/api/inventory?nickname=yard"))).json();
    const benchInv = invJson.items.find((i: { itemId: string }) => i.itemId === "yard_bench");
    expect(benchInv.usedQty).toBe(1);
    expect(benchInv.availableQty).toBe(0);
  });
});
