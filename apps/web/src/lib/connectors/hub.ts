import { prisma } from "../db";
import { createFeed, normalizeFeedUrl, type FeedDto } from "../ingest/feeds";
import { ingestMail, type DraftDto } from "../ingest/drafts";
import type { SyncResult } from "../ingest/sync";
import { parseTimetableText, type TimetableBlock } from "../timetable/parse";

const PROBE_TIMEOUT_MS = 500;
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1"]);

export interface ConnectorStatus {
  runtimeMode: "local" | "cloud";
  lms: { feedCount: number; lastSyncAt: string | null };
  calendar: { active: boolean };
  timetable: { blockCount: number; subjectCount: number };
  weather: { locationSet: boolean; locationName: string | null };
  /** null = not probed (cloud/production), boolean = probe result. */
  local: { activityWatch: boolean | null; anki: boolean | null };
}

type FetchLike = (url: string, init?: RequestInit) => Promise<{ ok: boolean }>;

async function probe(fetchImpl: FetchLike, url: string, init?: RequestInit): Promise<boolean> {
  try {
    return (await fetchImpl(url, { ...init, signal: AbortSignal.timeout(PROBE_TIMEOUT_MS) })).ok;
  } catch {
    return false;
  }
}

export async function getConnectorStatus(
  userId: number,
  opts: { host: string; fetchImpl?: FetchLike }
): Promise<ConnectorStatus> {
  const runtimeMode = LOCAL_HOSTS.has(opts.host) && process.env.NODE_ENV !== "production" ? "local" : "cloud";
  const [user, feeds, exportRow, blocks] = await Promise.all([
    prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { locationName: true } }),
    prisma.calendarFeed.findMany({ where: { userId }, select: { lastSyncAt: true } }),
    prisma.calendarExport.findUnique({ where: { userId }, select: { userId: true } }),
    prisma.classBlock.findMany({ where: { userId }, select: { subject: true } }),
  ]);
  const syncs = feeds.map(f => f.lastSyncAt).filter((d): d is Date => d !== null).map(d => d.getTime());
  let local: ConnectorStatus["local"] = { activityWatch: null, anki: null };
  if (runtimeMode === "local") {
    const f = opts.fetchImpl ?? (fetch as FetchLike);
    const [activityWatch, anki] = await Promise.all([
      probe(f, "http://127.0.0.1:5600/api/0/info"),
      probe(f, "http://127.0.0.1:8765", { method: "POST", body: JSON.stringify({ action: "version", version: 6 }) }),
    ]);
    local = { activityWatch, anki };
  }
  return {
    runtimeMode,
    lms: { feedCount: feeds.length, lastSyncAt: syncs.length ? new Date(Math.max(...syncs)).toISOString() : null },
    calendar: { active: exportRow !== null },
    timetable: { blockCount: blocks.length, subjectCount: new Set(blocks.map(b => b.subject)).size },
    weather: { locationSet: Boolean(user.locationName), locationName: user.locationName || null },
    local,
  };
}

const FEED_URL_RE = /^(?:webcals?:\/\/\S+|https?:\/\/\S+?\.ics(?:[?#]\S*)?)$/i;

export type CaptureKind = "feed_url" | "timetable" | "deadline_text";

export function classifyCapture(text: string): CaptureKind {
  if (FEED_URL_RE.test(text.trim())) return "feed_url";
  if (parseTimetableText(text).blocks.length > 0) return "timetable";
  return "deadline_text";
}

export type CaptureResult =
  | { kind: "feed_url"; feed: FeedDto; sync: SyncResult }
  | { kind: "timetable"; blocks: TimetableBlock[]; rejected: string[] }
  | { kind: "deadline_text"; drafts: DraftDto[] };

export async function captureText(userId: number, nickname: string, petId: number, text: string): Promise<CaptureResult> {
  const kind = classifyCapture(text);
  if (kind === "feed_url") {
    const url = normalizeFeedUrl(text.trim());
    return { kind, ...(await createFeed(userId, nickname, { petId, url })) };
  }
  if (kind === "timetable") {
    const { blocks, rejected } = parseTimetableText(text);
    return { kind, blocks, rejected };
  }
  return { kind, drafts: await ingestMail(userId, petId, text) };
}
