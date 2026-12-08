import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const synced: number[] = [];
vi.mock("@/lib/ingest/feeds", () => ({
  syncFeedRow: vi.fn(async (_nickname: string, feed: { id: number; url: string }) => {
    synced.push(feed.id);
    if (feed.url.includes("bad")) throw new Error("feed_sync_failed");
    const { prisma: db } = await import("@/lib/db");
    const { now: clockNow } = await import("@/lib/life/clock");
    await db.calendarFeed.update({ where: { id: feed.id }, data: { lastSyncAt: clockNow() } });
    return { created: 0, updated: 0, unchanged: 0, contactsCreated: 0, changes: [] };
  }),
}));

import { prisma, resetDb } from "../helpers/db";
import { runLifeTick } from "@/lib/life/engine";
import { now, setDevClock } from "@/lib/life/clock";

const kst = (date: string, hhmm: string) => new Date(`${date}T${hhmm}:00+09:00`);

beforeEach(async () => {
  await resetDb();
  synced.length = 0;
});
afterEach(() => setDevClock(null));

describe("calendar feed re-sync in the life tick", () => {
  it("re-syncs only feeds older than 6h, survives a failing feed, and does not retry it next minute", async () => {
    const user = await prisma.user.create({ data: { nickname: "feeder", birthYear: 2000 } });
    const pet = await prisma.pet.create({ data: { userId: user.id, track: "goal", category: "goal", name: "콩", species: "panda", genomeJson: "{}" } });
    const mk = (url: string, lastSyncAt: Date | null) => prisma.calendarFeed.create({ data: { userId: user.id, petId: pet.id, url, lastSyncAt } });
    const never = await mk("https://a.example/1.ics", null);
    const stale = await mk("https://a.example/2.ics", kst("2026-12-08", "03:00"));
    const fresh = await mk("https://a.example/3.ics", kst("2026-12-08", "08:00"));
    const bad = await mk("https://a.example/bad.ics", null);

    setDevClock(kst("2026-12-08", "10:00"));
    await runLifeTick(now(), { useLlm: false });
    expect(synced.sort()).toEqual([never.id, stale.id, bad.id].sort());
    expect(synced).not.toContain(fresh.id);

    synced.length = 0;
    setDevClock(kst("2026-12-08", "10:01"));
    await runLifeTick(now(), { useLlm: false });
    expect(synced).toEqual([]);
  });
});
