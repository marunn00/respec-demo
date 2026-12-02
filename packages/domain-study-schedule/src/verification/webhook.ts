import { createHash, timingSafeEqual } from "node:crypto";

export type ShortcutEventName = "session_start" | "session_end";

export interface ShortcutEvent {
  event: ShortcutEventName;
  app: string;
  /** Epoch milliseconds. */
  ts: number;
}

export type WebhookResult =
  | { ok: true; event: ShortcutEvent }
  | { ok: false; reason: "unauthorized" | "invalid_payload" | "stale" };

export const MAX_SKEW_MS = 5 * 60 * 1000;
export const PROOF_MIN = 10;

function tokenMatches(authorization: string | undefined, secret: string): boolean {
  const m = /^Bearer (.+)$/.exec(authorization ?? "");
  const given = createHash("sha256").update(m ? m[1] : "").digest();
  const expected = createHash("sha256").update(secret).digest();
  return timingSafeEqual(given, expected) && m !== null;
}

function parseTs(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string") {
    const t = Date.parse(v);
    return Number.isNaN(t) ? null : t;
  }
  return null;
}

export function validateWebhook(args: {
  authorization: string | undefined;
  body: unknown;
  secret: string;
  nowMs: number;
  maxSkewMs?: number;
}): WebhookResult {
  if (!tokenMatches(args.authorization, args.secret)) return { ok: false, reason: "unauthorized" };
  const b = args.body as Record<string, unknown> | null;
  const ts = parseTs(b?.ts);
  if (
    !b ||
    (b.event !== "session_start" && b.event !== "session_end") ||
    typeof b.app !== "string" ||
    b.app.length === 0 ||
    ts === null
  ) {
    return { ok: false, reason: "invalid_payload" };
  }
  if (Math.abs(args.nowMs - ts) > (args.maxSkewMs ?? MAX_SKEW_MS)) return { ok: false, reason: "stale" };
  return { ok: true, event: { event: b.event, app: b.app, ts } };
}

export interface PairedSession {
  key: string;
  app: string;
  startTs: number;
  endTs: number;
  minutes: number;
  /** A session of at least 10 minutes counts as proof. */
  proof: boolean;
}

export type PairResult =
  | { status: "started" }
  | { status: "session"; session: PairedSession }
  | { status: "duplicate" }
  | { status: "orphan_end" };

export class SessionPairer {
  private open = new Map<string, number>();
  private seen = new Set<string>();

  ingest(e: ShortcutEvent): PairResult {
    const eventKey = `${e.event}:${e.app}:${e.ts}`;
    if (this.seen.has(eventKey)) return { status: "duplicate" };
    this.seen.add(eventKey);

    if (e.event === "session_start") {
      this.open.set(e.app, e.ts);
      return { status: "started" };
    }
    const startTs = this.open.get(e.app);
    if (startTs === undefined || e.ts < startTs) return { status: "orphan_end" };
    this.open.delete(e.app);
    const minutes = Math.floor((e.ts - startTs) / 60000);
    return {
      status: "session",
      session: {
        key: `${e.app}:${startTs}:${e.ts}`,
        app: e.app,
        startTs,
        endTs: e.ts,
        minutes,
        proof: minutes >= PROOF_MIN,
      },
    };
  }
}
