import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createJsonRequest, prisma, resetDb } from "../helpers/db";
import { publishUserEvent } from "@/lib/events";
import { setDevClock } from "@/lib/life/clock";
import { setWeatherProvider } from "@/lib/weather/provider";
import { createOpenMeteoProvider } from "@/lib/weather/openMeteo";
import { cellOf, getWeatherForCell } from "@/lib/weather/service";
import { getDailyDeals } from "@/lib/catalog";
import { POST as enterPost } from "@/app/api/users/enter/route";
import { POST as petsPost } from "@/app/api/pets/route";
import { DELETE as petDelete } from "@/app/api/pets/[id]/route";
import { GET as inventoryGet } from "@/app/api/inventory/route";
import { GET as shopGet } from "@/app/api/shop/route";
import { POST as shopBuyPost } from "@/app/api/shop/buy/route";
import { GET as walletGet } from "@/app/api/wallet/route";
import { GET as streamGet } from "@/app/api/events/stream/route";
import { POST as recognizePost } from "@/app/api/pets/[id]/meal/recognize/route";
import { POST as mealLogsPost } from "@/app/api/pets/[id]/meal/logs/route";
import { DELETE as mealLogDelete } from "@/app/api/pets/[id]/meal/logs/[logId]/route";

beforeEach(async () => {
  await resetDb();
  setWeatherProvider(null);
});

afterEach(() => {
  setDevClock(null);
  setWeatherProvider(null);
});

describe("v4 economy & infra hardening", () => {
  it("prevents starter furniture/theme duplication across adopt/delete while keeping bought items", async () => {
    await enterPost(createJsonRequest("http://localhost/api/users/enter", { nickname: "eco", birthYear: 1998 }));
    const user = await prisma.user.findUniqueOrThrow({ where: { nickname: "eco" } });
    await prisma.user.update({ where: { id: user.id }, data: { points: 500, clovers: 6 } });

    // Buy a furniture item and a clover wearable
    const buyBought = await shopBuyPost(
      createJsonRequest("http://localhost/api/shop/buy", { nickname: "eco", itemId: "herb_rack" })
    );
    expect(buyBought.status).toBe(200);

    const buyClover = await shopBuyPost(
      createJsonRequest("http://localhost/api/shop/buy", { nickname: "eco", itemId: "clover_crown_leaf" })
    );
    expect(buyClover.status).toBe(200);
    expect((await buyClover.json()).clovers).toBe(2);

    // Adopt weather pet and delete it twice -> starter items must not accumulate
    for (let i = 0; i < 2; i++) {
      const pRes = await petsPost(
        createJsonRequest("http://localhost/api/pets", {
          nickname: "eco",
          track: "life",
          category: "weather",
          name: `펭귄${i}`,
          species: "penguin",
        })
      );
      const petId = (await pRes.json()).pet.id;
      const dRes = await petDelete(
        new Request(`http://localhost/api/pets/${petId}?nickname=eco`, { method: "DELETE" }),
        { params: Promise.resolve({ id: String(petId) }) }
      );
      expect(dRes.status).toBe(200);
    }

    const inv = await (await inventoryGet(new Request("http://localhost/api/inventory?nickname=eco"))).json();
    const itemIds = inv.items.map((i: { itemId: string }) => i.itemId).sort();
    expect(itemIds).toEqual(["clover_crown_leaf", "herb_rack"]);

    // Wallet endpoint returns points + clovers
    const walletJson = await (await walletGet(new Request("http://localhost/api/wallet?nickname=eco"))).json();
    expect(walletJson.wallet).toEqual({ points: 425, clovers: 2 });
  });

  it("supports daily deal rotation discount once per day and rejects insufficient clovers", async () => {
    setDevClock(new Date("2026-12-06T12:00:00+09:00"));
    await enterPost(createJsonRequest("http://localhost/api/users/enter", { nickname: "dealuser", birthYear: 1998 }));
    await prisma.user.update({ where: { nickname: "dealuser" }, data: { points: 1000, clovers: 1 } });

    const shopJson = await (await shopGet(new Request("http://localhost/api/shop?nickname=dealuser"))).json();
    expect(shopJson.dailyDeals).toHaveLength(3);
    const deal = getDailyDeals(new Date("2026-12-06T12:00:00+09:00"))[0];

    const buyDeal = await shopBuyPost(
      createJsonRequest("http://localhost/api/shop/buy", {
        nickname: "dealuser",
        itemId: deal.itemId,
        deal: true,
      })
    );
    expect(buyDeal.status).toBe(200);
    const buyDealJson = await buyDeal.json();
    expect(buyDealJson.paidPrice).toBe(deal.salePrice);

    const repeatDeal = await shopBuyPost(
      createJsonRequest("http://localhost/api/shop/buy", {
        nickname: "dealuser",
        itemId: deal.itemId,
        deal: true,
      })
    );
    expect(repeatDeal.status).toBe(409);

    const noClovers = await shopBuyPost(
      createJsonRequest("http://localhost/api/shop/buy", {
        nickname: "dealuser",
        itemId: "clover_rain_cape",
      })
    );
    expect(noClovers.status).toBe(400);
    expect((await noClovers.json()).error).toBe("insufficient_clovers");
  });

  it("replays buffered SSE events via ?since= and Last-Event-ID", async () => {
    const firstId = publishUserEvent({
      type: "pet_progressed",
      nickname: "sse_replay",
      petId: 1,
      payload: { xpDelta: 10 },
      ts: new Date().toISOString(),
    });
    publishUserEvent({
      type: "ritual_updated",
      nickname: "sse_replay",
      payload: { warmth: 2 },
      ts: new Date().toISOString(),
    });

    const ac = new AbortController();
    const res = await streamGet(
      new Request(`http://localhost/api/events/stream?nickname=sse_replay&since=${firstId}`, {
        signal: ac.signal,
      })
    );
    const reader = res.body!.getReader();
    const dec = new TextDecoder();
    const c1 = dec.decode((await reader.read()).value);
    expect(c1).toContain(": connected");
    const c2 = dec.decode((await reader.read()).value);
    expect(c2).toContain('"type":"ritual_updated"');
    expect(c2).not.toContain('"type":"pet_progressed"');
    ac.abort();
  });

  it("applies dev-clock to updatedAt, weather backoff after failure, 400 on malformed multipart, and meal DELETE", async () => {
    const fixed = new Date("2026-12-06T14:20:00+09:00");
    setDevClock(fixed);
    await enterPost(createJsonRequest("http://localhost/api/users/enter", { nickname: "infra", birthYear: 1998 }));
    const pRes = await petsPost(
      createJsonRequest("http://localhost/api/pets", {
        nickname: "infra",
        track: "goal",
        category: "meal",
        name: "콩이",
        species: "panda",
      })
    );
    const pet = (await pRes.json()).pet;
    await prisma.mealProfile.create({
      data: { petId: pet.id, sex: "F", heightCm: 160, activity: 2 },
    });
    const petRow = await prisma.pet.findUniqueOrThrow({ where: { id: pet.id } });
    expect(Math.abs(petRow.updatedAt.getTime() - fixed.getTime())).toBeLessThan(5000);

    // Malformed multipart -> 400 invalid_form_data (not 500)
    const badForm = await recognizePost(
      new Request(`http://localhost/api/pets/${pet.id}/meal/recognize`, {
        method: "POST",
        headers: { "content-type": "multipart/form-data; boundary=broken" },
        body: "not-valid-multipart",
      }),
      { params: Promise.resolve({ id: String(pet.id) }) }
    );
    expect(badForm.status).toBe(400);
    expect((await badForm.json()).error).toBe("invalid_form_data");

    // Meal log + delete route coverage
    const logRes = await mealLogsPost(
      createJsonRequest(`http://localhost/api/pets/${pet.id}/meal/logs`, {
        nickname: "infra",
        meal: { slot: "lunch", items: [{ code: "F01", portion: 1 }] },
      }),
      { params: Promise.resolve({ id: String(pet.id) }) }
    );
    expect(logRes.status).toBe(201);
    const logId = (await logRes.json()).result.log.id;
    const delRes = await mealLogDelete(
      new Request(`http://localhost/api/pets/${pet.id}/meal/logs/${logId}?nickname=infra`, { method: "DELETE" }),
      { params: Promise.resolve({ id: String(pet.id), logId: String(logId) }) }
    );
    expect(delRes.status).toBe(200);
    expect((await delRes.json()).deletedLogId).toBe(logId);

    // Weather backoff avoids repeated network hits after failure
    const fetchMock = vi.fn(async () => {
      throw new Error("down");
    });
    setWeatherProvider(createOpenMeteoProvider(fetchMock));
    await getWeatherForCell(cellOf(37.6, 127.0));
    await getWeatherForCell(cellOf(37.6, 127.0));
    expect(fetchMock).toHaveBeenCalledTimes(2); // 1st call hits forecast + air, 2nd call hits backoff
  });
});
