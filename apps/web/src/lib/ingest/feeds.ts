import { prisma } from "../db";
import { now } from "../life/clock";
import { ApiError } from "../users";
import { assertPublicHost } from "./netguard";
import { requireOwnedPet, syncIcsText, type SyncResult } from "./sync";

export type FeedDto = {
  id: number;
  petId: number;
  url: string;
  label: string | null;
  lastSyncAt: string | null;
  lastError: string | null;
};

const MAX_BYTES = 2_000_000;

type FeedRow = { id: number; petId: number; url: string; label: string | null; lastSyncAt: Date | null; lastError: string | null };

export function serializeFeed(f: FeedRow): FeedDto {
  return { id: f.id, petId: f.petId, url: f.url, label: f.label, lastSyncAt: f.lastSyncAt?.toISOString() ?? null, lastError: f.lastError };
}

const MAX_REDIRECTS = 3;
const KNOWN_ERRORS = new Set(["feed_blocked", "feed_too_large", "feed_unavailable"]);

export function normalizeFeedUrl(raw: unknown): string {
  if (typeof raw !== "string") throw new ApiError(400, "invalid_feed_url");
  let url: URL;
  try {
    url = new URL(raw.trim().replace(/^webcals?:\/\//i, "https://"));
  } catch {
    throw new ApiError(400, "invalid_feed_url");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new ApiError(400, "invalid_feed_url");
  }
  return url.toString();
}

async function readCapped(res: Response): Promise<string> {
  const declared = Number(res.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > MAX_BYTES) throw new Error("feed_too_large");
  if (!res.body) return "";
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_BYTES) {
      await reader.cancel();
      throw new Error("feed_too_large");
    }
    chunks.push(value);
  }
  return new TextDecoder().decode(Buffer.concat(chunks));
}

async function fetchFeedText(startUrl: string): Promise<string> {
  let url = startUrl;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") throw new Error("feed_blocked");
    await assertPublicHost(parsed.hostname);
    const res = await fetch(url, { headers: { accept: "text/calendar, text/plain" }, redirect: "manual", signal: AbortSignal.timeout(10_000) });
    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get("location");
      await res.body?.cancel();
      if (!location) throw new Error("feed_unavailable");
      url = new URL(location, url).toString();
      continue;
    }
    if (!res.ok) throw new Error("feed_unavailable");
    return readCapped(res);
  }
  throw new Error("feed_unavailable");
}

export async function syncFeedRow(nickname: string, feed: FeedRow & { userId: number }): Promise<SyncResult> {
  try {
    const text = await fetchFeedText(feed.url);
    const sync = await syncIcsText({ userId: feed.userId, nickname, petId: feed.petId, text, kind: "ics_feed" });
    await prisma.calendarFeed.update({ where: { id: feed.id }, data: { lastSyncAt: now(), lastError: null } });
    return sync;
  } catch (err) {
    const code = err instanceof Error && KNOWN_ERRORS.has(err.message) ? err.message : "feed_unavailable";
    await prisma.calendarFeed.update({ where: { id: feed.id }, data: { lastError: code } });
    throw new ApiError(502, "feed_sync_failed");
  }
}

export async function createFeed(
  userId: number,
  nickname: string,
  input: Record<string, unknown>
): Promise<{ feed: FeedDto; sync: SyncResult }> {
  const petId = await requireOwnedPet(userId, input.petId);
  const url = normalizeFeedUrl(input.url);
  const label = typeof input.label === "string" && input.label.trim() ? input.label.trim().slice(0, 60) : null;
  if (await prisma.calendarFeed.findUnique({ where: { userId_url: { userId, url } }, select: { id: true } })) {
    throw new ApiError(409, "feed_exists");
  }
  const row = await prisma.calendarFeed.create({ data: { userId, petId, url, label } });
  let sync: SyncResult = { created: 0, updated: 0, unchanged: 0, contactsCreated: 0, changes: [] };
  try {
    sync = await syncFeedRow(nickname, row);
  } catch (err) {
    if (!(err instanceof ApiError) || err.code !== "feed_sync_failed") throw err;
  }
  const fresh = await prisma.calendarFeed.findUniqueOrThrow({ where: { id: row.id } });
  return { feed: serializeFeed(fresh), sync };
}

export async function listFeeds(userId: number): Promise<FeedDto[]> {
  const rows = await prisma.calendarFeed.findMany({ where: { userId }, orderBy: { id: "asc" } });
  return rows.map(serializeFeed);
}

export async function syncFeedById(userId: number, nickname: string, id: number): Promise<SyncResult> {
  const feed = await prisma.calendarFeed.findFirst({ where: { id, userId } });
  if (!feed) throw new ApiError(404, "feed_not_found");
  return syncFeedRow(nickname, feed);
}
