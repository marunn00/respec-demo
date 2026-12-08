import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createJsonRequest, prisma, resetDb } from "../helpers/db";
import { subscribeUserEvents } from "@/lib/events";
import type { UserEvent } from "@/lib/types";
import { setDevClock } from "@/lib/life/clock";
import { onActivityCompleted } from "@/lib/gifts";
import { POST as enterPost } from "@/app/api/users/enter/route";
import { POST as petsPost } from "@/app/api/pets/route";
import { GET as seasonGet } from "@/app/api/season/now/route";
import { GET as collectionsGet } from "@/app/api/collections/route";
import { GET as giftsGet } from "@/app/api/gifts/route";
import { POST as giftClaimPost } from "@/app/api/gifts/[id]/claim/route";
import { GET as collectiblesGet } from "@/app/api/village/collectibles/route";
import { POST as collectiblesCollectPost } from "@/app/api/village/collectibles/collect/route";

beforeEach(async () => {
  await resetDb();
});

afterEach(() => {
  setDevClock(null);
});

describe("v4 season, collections, gifts & world collectibles", () => {
  it("resolves 24 solar terms and Korean holidays deterministically", async () => {
    const q = (iso: string) => `http://localhost/api/season/now?at=${encodeURIComponent(iso)}`;
    const spring = await (await seasonGet(new Request(q("2026-03-21T12:00:00+09:00")))).json();
    expect(spring.season.season).toBe("spring");
    expect(spring.season.solarTerm.name).toBe("춘분");

    const seollal = await (await seasonGet(new Request(q("2026-02-17T12:00:00+09:00")))).json();
    expect(seollal.season.holiday?.key).toBe("seollal");
    expect(seollal.season.festivalId).toBe("seollal_kite");

    const chuseok = await (await seasonGet(new Request(q("2026-09-25T12:00:00+09:00")))).json();
    expect(chuseok.season.season).toBe("autumn");
    expect(chuseok.season.holiday?.key).toBe("chuseok");
    expect(chuseok.season.festivalId).toBe("chuseok_lanterns");

    const dongji = await (await seasonGet(new Request(q("2026-12-22T12:00:00+09:00")))).json();
    expect(dongji.season.season).toBe("winter");
    expect(dongji.season.solarTerm.name).toBe("동지");
    expect(dongji.season.festivalId).toBe("dongji_patjuk");
  });

  it("onActivityCompleted creates capped PetGifts (2/day) and claiming unlocks collections & grants rewards", async () => {
    const day1 = new Date("2026-12-06T10:00:00+09:00");
    setDevClock(day1);
    await enterPost(createJsonRequest("http://localhost/api/users/enter", { nickname: "col", birthYear: 1998 }));
    const pRes = await petsPost(
      createJsonRequest("http://localhost/api/pets", {
        nickname: "col",
        track: "life",
        category: "saju",
        name: "별이",
        species: "spirit",
      })
    );
    const pet = (await pRes.json()).pet;

    const gifts: number[] = [];
    await prisma.$transaction(async (tx) => {
      const r1 = await onActivityCompleted(tx, { petId: pet.id, kind: "fish", at: day1 });
      const r2 = await onActivityCompleted(tx, { petId: pet.id, kind: "stargaze", at: new Date(day1.getTime() + 60_000) });
      const r3 = await onActivityCompleted(tx, { petId: pet.id, kind: "stroll", at: new Date(day1.getTime() + 120_000) });
      expect(r1.giftCreated).toBe(true);
      expect(r2.giftCreated).toBe(true);
      expect(r3.giftCreated).toBe(false); // 2/day cap enforced
      gifts.push(r1.gift!.id, r2.gift!.id);
    });

    const pending = await (await giftsGet(new Request("http://localhost/api/gifts?nickname=col"))).json();
    expect(pending.gifts).toHaveLength(2);

    const events: UserEvent[] = [];
    const unsub = subscribeUserEvents("col", (e) => events.push(e));
    try {
      const claimRes = await giftClaimPost(
        createJsonRequest(`http://localhost/api/gifts/${gifts[0]}/claim`, { nickname: "col" }),
        { params: Promise.resolve({ id: String(gifts[0]) }) }
      );
      expect(claimRes.status).toBe(200);
      const claimJson = await claimRes.json();
      expect(claimJson.entry.count).toBe(1);
      expect(claimJson.reward.points).toBeGreaterThanOrEqual(10);

      // Duplicate claim rejected
      const dupRes = await giftClaimPost(
        createJsonRequest(`http://localhost/api/gifts/${gifts[0]}/claim`, { nickname: "col" }),
        { params: Promise.resolve({ id: String(gifts[0]) }) }
      );
      expect(dupRes.status).toBe(409);
    } finally {
      unsub();
    }

    expect(events.some((e) => e.type === "collection_unlocked")).toBe(true);
    expect(events.some((e) => e.type === "pet_progressed")).toBe(true);

    // Collections API lists discovered entry and shrinks catalog hints
    const colJson = await (await collectionsGet(new Request("http://localhost/api/collections?nickname=col"))).json();
    expect(colJson.entries).toHaveLength(1);
    expect(colJson.catalog.some((c: { itemKey: string }) => c.itemKey === colJson.entries[0].itemKey)).toBe(false);

    // Expired gifts (after 3 days) are filtered out and return 410 on claim
    setDevClock(new Date("2026-12-10T10:00:00+09:00"));
    const afterExpiry = await (await giftsGet(new Request("http://localhost/api/gifts?nickname=col"))).json();
    expect(afterExpiry.gifts).toHaveLength(0);
    const expClaim = await giftClaimPost(
      createJsonRequest(`http://localhost/api/gifts/${gifts[1]}/claim`, { nickname: "col" }),
      { params: Promise.resolve({ id: String(gifts[1]) }) }
    );
    expect(expClaim.status).toBe(410);
  });

  it("spawns daily village collectibles on island tiles and collects them into collections", async () => {
    setDevClock(new Date("2026-12-06T11:00:00+09:00"));
    await enterPost(createJsonRequest("http://localhost/api/users/enter", { nickname: "island", birthYear: 1998 }));
    await petsPost(
      createJsonRequest("http://localhost/api/pets", {
        nickname: "island",
        track: "goal",
        category: "meal",
        name: "콩이",
        species: "panda",
      })
    );

    const list1 = await (await collectiblesGet(new Request("http://localhost/api/village/collectibles?nickname=island"))).json();
    expect(list1.collectibles).toHaveLength(4);
    const target = list1.collectibles[0];
    expect(typeof target.tileX).toBe("number");
    expect(typeof target.tileZ).toBe("number");

    const collectRes = await collectiblesCollectPost(
      createJsonRequest("http://localhost/api/village/collectibles/collect", {
        nickname: "island",
        collectibleId: target.id,
      })
    );
    expect(collectRes.status).toBe(200);
    const cJson = await collectRes.json();
    expect(cJson.collectibleId).toBe(target.id);
    expect(cJson.reward.points).toBe(10);

    // Remaining list has 3
    const list2 = await (await collectiblesGet(new Request("http://localhost/api/village/collectibles?nickname=island"))).json();
    expect(list2.collectibles).toHaveLength(3);

    // Re-collecting returns 409
    const dup = await collectiblesCollectPost(
      createJsonRequest("http://localhost/api/village/collectibles/collect", {
        nickname: "island",
        collectibleId: target.id,
      })
    );
    expect(dup.status).toBe(409);
  });
});
