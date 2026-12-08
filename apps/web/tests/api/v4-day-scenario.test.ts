import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/push/send", () => ({
  sendPushToUser: vi.fn(async () => ({ sent: 0, removed: 0 })),
}));

import { createJsonRequest, prisma, resetDb } from "../helpers/db";
import { seedDatabase } from "../../prisma/seed";
import { runSqliteTx } from "@/lib/db";
import { kstDateKey, now as clockNow, setDevClock, shiftKstDate } from "@/lib/life/clock";
import { lastDevClockEvaluation } from "@/lib/life/devClockState";
import { onActivityCompleted } from "@/lib/gifts";
import type { UserEvent } from "@/lib/types";
import { POST as devClockPost } from "@/app/api/dev/clock/route";
import { GET as eventsStreamGet } from "@/app/api/events/stream/route";
import { POST as weatherCheckinPost } from "@/app/api/pets/[id]/weather-checkin/route";
import { POST as readingPost } from "@/app/api/pets/[id]/life/reading/route";
import { POST as mealLogPost } from "@/app/api/pets/[id]/meal/logs/route";
import { POST as waterPost } from "@/app/api/pets/[id]/meal/water/route";
import { POST as chatPost } from "@/app/api/pets/[id]/chat/route";
import { GET as giftsGet } from "@/app/api/gifts/route";
import { POST as giftClaimPost } from "@/app/api/gifts/[id]/claim/route";
import { GET as collectiblesGet } from "@/app/api/village/collectibles/route";
import { POST as collectibleCollectPost } from "@/app/api/village/collectibles/collect/route";
import { GET as clashTodayGet } from "@/app/api/clash/today/route";
import { POST as clashPlayPost } from "@/app/api/clash/play/route";
import { GET as ritualsTodayGet } from "@/app/api/rituals/today/route";
import { POST as ritualsWeeklyClaimPost } from "@/app/api/rituals/weekly-claim/route";
import { GET as collectionsGet } from "@/app/api/collections/route";
import { GET as walletGet } from "@/app/api/wallet/route";
import { GET as progressionGet } from "@/app/api/pets/[id]/progression/route";

const petParams = (id: number) => ({ params: Promise.resolve({ id: String(id) }) });
const giftParams = (id: number) => ({ params: Promise.resolve({ id: String(id) }) });

function openSseCollector(nickname: string) {
  const ac = new AbortController();
  const events: UserEvent[] = [];
  let pumpPromise: Promise<void> | null = null;
  let readyPromise: Promise<void> | null = null;

  const start = async () => {
    const res = await eventsStreamGet(
      new Request(`http://localhost/api/events/stream?nickname=${nickname}`, {
        signal: ac.signal,
      })
    );
    expect(res.status).toBe(200);
    const reader = res.body!.getReader();
    const decoder = new TextDecoder();
    let buf = "";

    let resolveReady!: () => void;
    readyPromise = new Promise((r) => {
      resolveReady = r;
    });

    pumpPromise = (async () => {
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buf += decoder.decode(value, { stream: true });
          const frames = buf.split("\n\n");
          buf = frames.pop() ?? "";
          for (const frame of frames) {
            if (frame.includes(": connected")) {
              resolveReady();
              continue;
            }
            const dataLine = frame
              .split("\n")
              .find((l) => l.startsWith("data: "));
            if (dataLine) {
              events.push(JSON.parse(dataLine.slice(6)) as UserEvent);
            }
          }
        }
      } catch {
        // Stream aborted cleanly at teardown
      } finally {
        resolveReady();
      }
    })();

    await readyPromise;
  };

  const stop = async () => {
    await new Promise((r) => setTimeout(r, 20));
    ac.abort();
    if (pumpPromise) await pumpPromise;
  };

  return { start, stop, events };
}

async function advanceDevClock(isoAt: string, nickname = "demo") {
  const res = await devClockPost(
    createJsonRequest("http://localhost/api/dev/clock", { at: isoAt, nickname })
  );
  expect(res.status).toBe(200);
  await lastDevClockEvaluation();
  await new Promise((r) => setTimeout(r, 15));
}

describe("v4 whole-day demo scenario (07:00 -> 23:30)", () => {
  const prevEnv = {
    DEV_CLOCK: process.env.DEV_CLOCK,
    LLM_SKIP_OLLAMA: process.env.LLM_SKIP_OLLAMA,
    LLM_API_KEY: process.env.LLM_API_KEY,
    LOCAL_LLM_BASE_URL: process.env.LOCAL_LLM_BASE_URL,
  };

  beforeEach(async () => {
    process.env.DEV_CLOCK = "1";
    process.env.LLM_SKIP_OLLAMA = "1";
    delete process.env.LLM_API_KEY;
    delete process.env.LOCAL_LLM_BASE_URL;
    setDevClock(null);
    await resetDb();
    await seedDatabase({ variant: "v3" });
  });

  afterEach(() => {
    setDevClock(null);
    process.env.DEV_CLOCK = prevEnv.DEV_CLOCK;
    process.env.LLM_SKIP_OLLAMA = prevEnv.LLM_SKIP_OLLAMA;
    if (prevEnv.LLM_API_KEY !== undefined) process.env.LLM_API_KEY = prevEnv.LLM_API_KEY;
    else delete process.env.LLM_API_KEY;
    if (prevEnv.LOCAL_LLM_BASE_URL !== undefined) process.env.LOCAL_LLM_BASE_URL = prevEnv.LOCAL_LLM_BASE_URL;
    else delete process.env.LOCAL_LLM_BASE_URL;
  });

  it("drives demo from 07:00 to 23:30 across all HTTP handlers with consistent lamps, warmth, progression, wallet, collections, and SSE", async () => {
    const today = kstDateKey(clockNow());

    const demo = await prisma.user.findUniqueOrThrow({
      where: { nickname: "demo" },
      include: { pets: true },
    });
    const byeol = demo.pets.find((p) => p.name === "별이")!;
    const kong = demo.pets.find((p) => p.name === "콩이")!;
    const gureum = demo.pets.find((p) => p.name === "구름이")!;

    const initialWallet = await (await walletGet(new Request("http://localhost/api/wallet?nickname=demo"))).json();
    const initialCollections = await (await collectionsGet(new Request("http://localhost/api/collections?nickname=demo"))).json();
    const initialGureumProg = (await (await progressionGet(new Request(`http://localhost/api/pets/${gureum.id}/progression?nickname=demo`), petParams(gureum.id))).json()).progression;
    const initialByeolProg = (await (await progressionGet(new Request(`http://localhost/api/pets/${byeol.id}/progression?nickname=demo`), petParams(byeol.id))).json()).progression;
    const initialKongProg = (await (await progressionGet(new Request(`http://localhost/api/pets/${kong.id}/progression?nickname=demo`), petParams(kong.id))).json()).progression;

    let expectedPoints = initialWallet.wallet.points as number;
    let expectedClovers = initialWallet.wallet.clovers as number;
    let expectedByeolXp = initialByeolProg.xp as number;
    let expectedByeolBondXp = initialByeolProg.bondXp as number;
    let expectedKongXp = initialKongProg.xp as number;
    let expectedKongBondXp = initialKongProg.bondXp as number;
    let expectedGureumXp = initialGureumProg.xp as number;
    let expectedGureumBondXp = initialGureumProg.bondXp as number;
    const unlockedItemKeys = new Set<string>(
      (initialCollections.entries as Array<{ kind: string; itemKey: string }>).map(
        (e) => `${e.kind}:${e.itemKey}`
      )
    );

    const sse = openSseCollector("demo");
    await sse.start();

    try {
      // 1. 07:00 KST — Day start: 0 lamps lit today, warmth 6
      await advanceDevClock(`${today}T07:00:00+09:00`);
      const ritual07 = (await (await ritualsTodayGet(new Request("http://localhost/api/rituals/today?nickname=demo"))).json()).ritual;
      expect(ritual07.warmth).toBe(6);
      expect(ritual07.lamps.filter((l: { done: boolean }) => l.done)).toHaveLength(0);

      // 2. 07:30 KST — Weather check-in on 구름이 -> lights "energy" lamp, warmth 6 -> 7
      await advanceDevClock(`${today}T07:30:00+09:00`);
      const countBeforeWeather = sse.events.length;
      const weatherRes = await weatherCheckinPost(
        createJsonRequest(`http://localhost/api/pets/${gureum.id}/weather-checkin`, { nickname: "demo" }),
        petParams(gureum.id)
      );
      expect(weatherRes.status).toBe(200);
      const weatherBody = await weatherRes.json();
      expect(weatherBody.rewarded).toBe(true);
      expect(weatherBody.ritual.warmth).toBe(7);
      expect(weatherBody.ritual.lamps.find((l: { id: string }) => l.id === "energy")?.done).toBe(true);
      expectedPoints += weatherBody.reward.points;
      expectedGureumXp += weatherBody.reward.xp;
      expectedGureumBondXp += weatherBody.reward.bondXp;

      await new Promise((r) => setTimeout(r, 15));
      const weatherEvents = sse.events.slice(countBeforeWeather);
      expect(weatherEvents.filter((e) => e.type === "ritual_updated")).toHaveLength(1);
      expect(weatherEvents.filter((e) => e.type === "pet_progressed")).toHaveLength(1);

      // 3. 08:30 KST — Saju reading on 별이 -> progression on 별이, no duplicate ritual_updated since energy is already lit
      await advanceDevClock(`${today}T08:30:00+09:00`);
      const countBeforeReading = sse.events.length;
      const readingRes = await readingPost(
        createJsonRequest(`http://localhost/api/pets/${byeol.id}/life/reading`, {
          nickname: "demo",
          kind: "saju",
        }),
        petParams(byeol.id)
      );
      expect(readingRes.status).toBe(201);
      const readingBody = await readingRes.json();
      expect(readingBody.rewarded).toBe(true);
      expectedPoints += readingBody.rewardPoints;
      expectedByeolXp += readingBody.rewardXp;
      expectedByeolBondXp += 12;

      await new Promise((r) => setTimeout(r, 15));
      const readingEvents = sse.events.slice(countBeforeReading);
      expect(readingEvents.filter((e) => e.type === "pet_updated")).toHaveLength(1);
      expect(readingEvents.filter((e) => e.type === "pet_progressed")).toHaveLength(1);
      expect(readingEvents.filter((e) => e.type === "ritual_updated")).toHaveLength(0);

      // 4. 12:30 KST — Meal log on 콩이 -> completes daily meal task & lights "meal" lamp
      await advanceDevClock(`${today}T12:30:00+09:00`);
      const countBeforeMeal = sse.events.length;
      const mealRes = await mealLogPost(
        createJsonRequest(`http://localhost/api/pets/${kong.id}/meal/logs`, {
          nickname: "demo",
          meal: {
            slot: "lunch",
            mode: "text",
            items: [{ code: "F01", portion: 1 }],
          },
        }),
        petParams(kong.id)
      );
      expect(mealRes.status).toBe(201);
      const mealBody = await mealRes.json();
      expect(mealBody.result.reward).not.toBeNull();
      expectedPoints += mealBody.result.reward.rewardPoints;
      expectedKongXp += mealBody.result.reward.rewardXp;
      // First meal settles a Task (tasks.ts grants fixed 10 bondXp for task completion)
      expectedKongBondXp += 10;

      await new Promise((r) => setTimeout(r, 15));
      const mealEvents = sse.events.slice(countBeforeMeal);
      expect(mealEvents.filter((e) => e.type === "task_completed")).toHaveLength(1);
      expect(mealEvents.filter((e) => e.type === "meal_logged")).toHaveLength(1);
      expect(mealEvents.filter((e) => e.type === "ritual_updated")).toHaveLength(1);
      expect(mealEvents.filter((e) => e.type === "pet_progressed")).toHaveLength(1);

      // 5. 15:00 KST — Water log on 콩이 -> grants extra progression without re-emitting ritual_updated
      await advanceDevClock(`${today}T15:00:00+09:00`);
      const countBeforeWater = sse.events.length;
      const waterRes = await waterPost(
        createJsonRequest(`http://localhost/api/pets/${kong.id}/meal/water`, {
          nickname: "demo",
          ml: 250,
        }),
        petParams(kong.id)
      );
      expect(waterRes.status).toBe(201);
      expectedKongXp += 6;
      expectedKongBondXp += 6;

      await new Promise((r) => setTimeout(r, 15));
      const waterEvents = sse.events.slice(countBeforeWater);
      expect(waterEvents.filter((e) => e.type === "water_logged")).toHaveLength(1);
      expect(waterEvents.filter((e) => e.type === "pet_progressed")).toHaveLength(1);
      expect(waterEvents.filter((e) => e.type === "ritual_updated")).toHaveLength(0);

      // 6. 17:00 KST — Chat with 별이 -> lights "talk" lamp + progression + SSE via BE-1's persistDialogue hook
      await advanceDevClock(`${today}T17:00:00+09:00`);
      const countBeforeChat = sse.events.length;
      const chatRes = await chatPost(
        createJsonRequest(`http://localhost/api/pets/${byeol.id}/chat`, {
          nickname: "demo",
          message: "오늘 저녁 별 보기 좋을까?",
        }),
        petParams(byeol.id)
      );
      expect(chatRes.status).toBe(200);
      expectedByeolXp += 8;
      expectedByeolBondXp += 8;

      await new Promise((r) => setTimeout(r, 15));
      const chatEvents = sse.events.slice(countBeforeChat);
      expect(chatEvents.filter((e) => e.type === "pet_progressed" && e.payload?.source === "chat")).toHaveLength(1);
      expect(chatEvents.filter((e) => e.type === "ritual_updated")).toHaveLength(1);

      const ritualAllThree = (await (await ritualsTodayGet(new Request("http://localhost/api/rituals/today?nickname=demo"))).json()).ritual;
      expect(ritualAllThree.lamps.every((l: { done: boolean }) => l.done)).toBe(true);
      expect(ritualAllThree.warmth).toBe(7);

      // 7. 18:30 KST — Completed activities created gift(s) automatically (using KST date), capped at DAILY_GIFT_CAP = 2
      await advanceDevClock(`${today}T18:30:00+09:00`);
      const giftsAfterClock = (await (await giftsGet(new Request("http://localhost/api/gifts?nickname=demo"))).json()).gifts as Array<{
        id: number;
        petId: number;
        itemKey: string;
        foundAt: string;
      }>;
      const engineGiftsToday = giftsAfterClock.filter((g) => kstDateKey(new Date(g.foundAt)) === today);
      expect(engineGiftsToday.length).toBeGreaterThanOrEqual(1);
      expect(engineGiftsToday.length).toBeLessThanOrEqual(2);

      // Daily gift cap check (2/day across the user): filling up to 2 succeeds and the next attempt is rejected
      let manualExtraGift = false;
      if (engineGiftsToday.length < 2) {
        const fillRes = await runSqliteTx((tx) =>
          onActivityCompleted(tx, {
            petId: kong.id,
            kind: "garden",
            at: new Date(clockNow().getTime() + 60_000),
          })
        );
        expect(fillRes.giftCreated).toBe(true);
        manualExtraGift = true;
      }
      const capCheckRes = await runSqliteTx((tx) =>
        onActivityCompleted(tx, {
          petId: byeol.id,
          kind: "stargaze",
          at: new Date(clockNow().getTime() + 120_000),
        })
      );
      expect(capCheckRes.giftCreated).toBe(false);

      // Every automatic gift found today fired gift_found exactly once (note manual fill above did not emit SSE)
      await new Promise((r) => setTimeout(r, 15));
      expect(sse.events.filter((e) => e.type === "gift_found")).toHaveLength(engineGiftsToday.length);
      expect(manualExtraGift || engineGiftsToday.length === 2).toBe(true);

      // Daily gift cap stays <= 2 through the end of the day (no duplicate gifts created)

      // 8. 19:00 KST — Claim an engine-created gift from today -> unlocks collection + grants points/clovers/xp/bond
      await advanceDevClock(`${today}T19:00:00+09:00`);
      const pendingGifts = (await (await giftsGet(new Request("http://localhost/api/gifts?nickname=demo"))).json()).gifts as Array<{
        id: number;
        petId: number;
        itemKey: string;
        kind?: string;
        foundAt: string;
      }>;
      const targetGift =
        pendingGifts.find((g) => kstDateKey(new Date(g.foundAt)) === today) ??
        pendingGifts[0];
      expect(targetGift).toBeDefined();
      const countBeforeGiftClaim = sse.events.length;
      const claimRes = await giftClaimPost(
        createJsonRequest(`http://localhost/api/gifts/${targetGift.id}/claim`, { nickname: "demo" }),
        giftParams(targetGift.id)
      );
      expect(claimRes.status).toBe(200);
      const claimBody = await claimRes.json();
      expectedPoints += claimBody.reward.points;
      expectedClovers += claimBody.reward.clovers;
      if (targetGift.petId === kong.id) {
        expectedKongXp += claimBody.reward.xp;
        expectedKongBondXp += claimBody.reward.bondXp;
      } else if (targetGift.petId === byeol.id) {
        expectedByeolXp += claimBody.reward.xp;
        expectedByeolBondXp += claimBody.reward.bondXp;
      } else {
        expectedGureumXp += claimBody.reward.xp;
        expectedGureumBondXp += claimBody.reward.bondXp;
      }
      unlockedItemKeys.add(`${claimBody.entry.kind}:${claimBody.entry.itemKey}`);

      await new Promise((r) => setTimeout(r, 15));
      const giftClaimEvents = sse.events.slice(countBeforeGiftClaim);
      expect(giftClaimEvents.filter((e) => e.type === "pet_progressed")).toHaveLength(1);
      expect(giftClaimEvents.filter((e) => e.type === "collection_unlocked")).toHaveLength(1);

      // 9. 20:00 KST — Collect a world collectible
      await advanceDevClock(`${today}T20:00:00+09:00`);
      const collectiblesBody = await (
        await collectiblesGet(new Request("http://localhost/api/village/collectibles?nickname=demo"))
      ).json();
      expect(collectiblesBody.collectibles).toHaveLength(4);
      const firstCollectible = collectiblesBody.collectibles[0];
      const countBeforeCollect = sse.events.length;
      const collectRes = await collectibleCollectPost(
        createJsonRequest("http://localhost/api/village/collectibles/collect", {
          nickname: "demo",
          collectibleId: firstCollectible.id,
        })
      );
      expect(collectRes.status).toBe(200);
      const collectBody = await collectRes.json();
      expectedPoints += collectBody.reward.points;
      expectedClovers += collectBody.reward.clovers;
      // activePet is 별이
      expectedByeolXp += collectBody.reward.xp;
      expectedByeolBondXp += collectBody.reward.bondXp;
      unlockedItemKeys.add(`${collectBody.entry.kind}:${collectBody.entry.itemKey}`);

      await new Promise((r) => setTimeout(r, 15));
      const collectEvents = sse.events.slice(countBeforeCollect);
      expect(collectEvents.filter((e) => e.type === "pet_progressed")).toHaveLength(1);
      expect(collectEvents.filter((e) => e.type === "collection_unlocked")).toHaveLength(1);

      const collectiblesAfter = await (
        await collectiblesGet(new Request("http://localhost/api/village/collectibles?nickname=demo"))
      ).json();
      expect(collectiblesAfter.collectibles).toHaveLength(3);

      // 10. 21:00 KST — Play 별숲 한판 (daily card clash)
      await advanceDevClock(`${today}T21:00:00+09:00`);
      const clashTodayBody = await (
        await clashTodayGet(new Request("http://localhost/api/clash/today?nickname=demo"))
      ).json();
      expect(clashTodayBody.alreadyPlayed).toBe(false);
      expect(clashTodayBody.offers.length).toBeGreaterThanOrEqual(1);

      // Choose a valid draft + optional bench card respecting maxPerElement <= 2 and deck <= 6
      const elemCounts = new Map<string, number>();
      for (const c of clashTodayBody.hand as Array<{ element: string }>) {
        elemCounts.set(c.element, (elemCounts.get(c.element) ?? 0) + 1);
      }
      const validDraft =
        (clashTodayBody.offers as Array<{ id: string; element: string }>).find(
          (o) => (elemCounts.get(o.element) ?? 0) < clashTodayBody.maxPerElement
        ) ?? clashTodayBody.offers[0];

      const countBeforeClash = sse.events.length;
      const clashPlayRes = await clashPlayPost(
        createJsonRequest("http://localhost/api/clash/play", {
          nickname: "demo",
          draftCardId: validDraft.id,
          benchKeys: [],
        })
      );
      expect(clashPlayRes.status).toBe(200);
      const clashPlayBody = await clashPlayRes.json();
      expect(clashPlayBody.alreadyPlayed).toBe(false);
      expect(clashPlayBody.result.rounds).toHaveLength(4);
      expectedPoints += clashPlayBody.reward.points;
      expectedClovers += clashPlayBody.reward.clovers;
      expectedByeolXp += clashPlayBody.reward.xp;
      expectedByeolBondXp += clashPlayBody.reward.bondXp;
      if (clashPlayBody.result.unlockedCard) {
        unlockedItemKeys.add(
          `${clashPlayBody.result.unlockedCard.kind}:${clashPlayBody.result.unlockedCard.itemKey}`
        );
      }

      await new Promise((r) => setTimeout(r, 15));
      const clashEvents = sse.events.slice(countBeforeClash);
      expect(clashEvents.filter((e) => e.type === "pet_progressed")).toHaveLength(1);
      expect(clashEvents.filter((e) => e.type === "collection_unlocked")).toHaveLength(
        clashPlayBody.result.unlockedCard ? 1 : 0
      );

      // 11. 23:30 KST — Weekly ritual claim on the right day
      await advanceDevClock(`${today}T23:30:00+09:00`);
      const beforeWeekly = (
        await (await ritualsTodayGet(new Request("http://localhost/api/rituals/today?nickname=demo"))).json()
      ).ritual;

      let claimDay = today;
      if (!beforeWeekly.weeklyClaimable) {
        // Running on Mon–Fri: today is not yet the 5th active day of this Mon–Sun week;
        // assert incomplete claim returns 400, then advance consecutive days lighting a lamp each morning until claimable.
        const earlyClaim = await ritualsWeeklyClaimPost(
          createJsonRequest("http://localhost/api/rituals/weekly-claim", { nickname: "demo" })
        );
        expect(earlyClaim.status).toBe(400);

        for (let step = 1; step <= 6; step++) {
          claimDay = shiftKstDate(today, step);
          await advanceDevClock(`${claimDay}T09:00:00+09:00`);
          const wRes = await weatherCheckinPost(
            createJsonRequest(`http://localhost/api/pets/${gureum.id}/weather-checkin`, { nickname: "demo" }),
            petParams(gureum.id)
          );
          expect(wRes.status).toBe(200);
          const wBody = await wRes.json();
          expectedPoints += wBody.reward.points;
          expectedGureumXp += wBody.reward.xp;
          expectedGureumBondXp += wBody.reward.bondXp;
          if (wBody.ritual.weeklyClaimable) break;
        }
      }

      const countBeforeWeekly = sse.events.length;
      const weeklyRes1 = await ritualsWeeklyClaimPost(
        createJsonRequest("http://localhost/api/rituals/weekly-claim", { nickname: "demo" })
      );
      expect(weeklyRes1.status).toBe(200);
      const weeklyBody1 = await weeklyRes1.json();
      expect(weeklyBody1.alreadyClaimed).toBe(false);
      expect(weeklyBody1.reward).toEqual({ points: 50, clovers: 3 });
      expectedPoints += 50;
      expectedClovers += 3;

      const weeklyRes2 = await ritualsWeeklyClaimPost(
        createJsonRequest("http://localhost/api/rituals/weekly-claim", { nickname: "demo" })
      );
      expect(weeklyRes2.status).toBe(200);
      const weeklyBody2 = await weeklyRes2.json();
      expect(weeklyBody2.alreadyClaimed).toBe(true);
      expect(weeklyBody2.reward).toEqual({ points: 0, clovers: 0 });

      await new Promise((r) => setTimeout(r, 15));
      const weeklyEvents = sse.events.slice(countBeforeWeekly);
      expect(weeklyEvents.filter((e) => e.type === "ritual_updated")).toHaveLength(1);

      // Final consistency assertions: wallet, collections, progression across all 3 pets
      const finalWallet = (
        await (await walletGet(new Request("http://localhost/api/wallet?nickname=demo"))).json()
      ).wallet;
      expect(finalWallet.points).toBe(expectedPoints);
      expect(finalWallet.clovers).toBe(expectedClovers);

      const finalCollections = await (
        await collectionsGet(new Request("http://localhost/api/collections?nickname=demo"))
      ).json();
      expect(finalCollections.entries).toHaveLength(unlockedItemKeys.size);

      // Verify SSE lifecycle events were emitted without duplicates across the full day
      const eventTypes = new Set(sse.events.map((e) => e.type));
      expect(eventTypes.has("ritual_updated")).toBe(true);
      expect(eventTypes.has("pet_progressed")).toBe(true);
      expect(eventTypes.has("pet_updated")).toBe(true);
      expect(eventTypes.has("task_completed")).toBe(true);
      expect(eventTypes.has("meal_logged")).toBe(true);
      expect(eventTypes.has("water_logged")).toBe(true);
      expect(eventTypes.has("gift_found")).toBe(true);
      expect(eventTypes.has("collection_unlocked")).toBe(true);
      expect(eventTypes.has("life_state_changed")).toBe(true);

      expect(sse.events.filter((e) => e.type === "ritual_updated")).toHaveLength(4); // energy, meal, talk, weekly-claim
      expect(sse.events.filter((e) => e.type === "gift_found")).toHaveLength(engineGiftsToday.length);
      expect(sse.events.filter((e) => e.type === "task_completed")).toHaveLength(1);
      expect(sse.events.filter((e) => e.type === "meal_logged")).toHaveLength(1);
      expect(sse.events.filter((e) => e.type === "water_logged")).toHaveLength(1);

      expect(await prisma.petGift.count({ where: { userId: demo.id, foundDate: today } })).toBeLessThanOrEqual(2);

      // Reconcile automatic activity XP/Bond earned across the day via activity/engine -> onActivityCompleted
      const dayStart = new Date(`${today}T00:00:00+09:00`);
      const activityLogsToday = await prisma.pointLog.findMany({
        where: {
          userId: demo.id,
          source: "activity",
          reason: { startsWith: "마을 활동" },
          createdAt: { gte: dayStart },
        },
        select: { petId: true, xpDelta: true, bondDelta: true },
      });
      expect(activityLogsToday.length).toBeGreaterThanOrEqual(1);
      for (const l of activityLogsToday) {
        if (l.petId === byeol.id) {
          expectedByeolXp += l.xpDelta;
          expectedByeolBondXp += l.bondDelta;
        } else if (l.petId === kong.id) {
          expectedKongXp += l.xpDelta;
          expectedKongBondXp += l.bondDelta;
        } else if (l.petId === gureum.id) {
          expectedGureumXp += l.xpDelta;
          expectedGureumBondXp += l.bondDelta;
        }
      }

      const finalByeol = (
        await (
          await progressionGet(
            new Request(`http://localhost/api/pets/${byeol.id}/progression?nickname=demo`),
            petParams(byeol.id)
          )
        ).json()
      ).progression;
      const finalKong = (
        await (
          await progressionGet(
            new Request(`http://localhost/api/pets/${kong.id}/progression?nickname=demo`),
            petParams(kong.id)
          )
        ).json()
      ).progression;
      const finalGureum = (
        await (
          await progressionGet(
            new Request(`http://localhost/api/pets/${gureum.id}/progression?nickname=demo`),
            petParams(gureum.id)
          )
        ).json()
      ).progression;

      expect(finalByeol.xp).toBe(expectedByeolXp);
      expect(finalByeol.bondXp).toBe(expectedByeolBondXp);
      expect(finalKong.xp).toBe(expectedKongXp);
      expect(finalKong.bondXp).toBe(expectedKongBondXp);
      expect(finalGureum.xp).toBe(expectedGureumXp);
      expect(finalGureum.bondXp).toBe(expectedGureumBondXp);
    } finally {
      await sse.stop();
    }
  });
});
