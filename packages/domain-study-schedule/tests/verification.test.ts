import { describe, expect, it } from "vitest";
import { PDFDocument, PDFName } from "pdf-lib";
import { validateWebhook, SessionPairer, diffSnapshots, snapshotPdf } from "../src/index";

const secret = "s3cret-token";
const now = Date.UTC(2026, 11, 1, 1, 45);
const auth = `Bearer ${secret}`;
const body = (o: object = {}) => ({ event: "session_start", app: "Goodnotes", ts: now, ...o });

describe("webhook validation", () => {
  it("accepts a valid payload", () => {
    const r = validateWebhook({ authorization: auth, body: body(), secret, nowMs: now });
    expect(r).toEqual({ ok: true, event: { event: "session_start", app: "Goodnotes", ts: now } });
  });
  it("rejects missing, wrong, or non-bearer tokens", () => {
    for (const a of [undefined, "Bearer nope", secret, "Bearer ", `Bearer ${secret}x`]) {
      expect(validateWebhook({ authorization: a, body: body(), secret, nowMs: now })).toEqual({ ok: false, reason: "unauthorized" });
    }
  });
  it("rejects stale and far-future timestamps; accepts the edge", () => {
    const v = (ts: number) => validateWebhook({ authorization: auth, body: body({ ts }), secret, nowMs: now });
    expect(v(now - 5 * 60000)).toMatchObject({ ok: true });
    expect(v(now - 5 * 60000 - 1)).toEqual({ ok: false, reason: "stale" });
    expect(v(now + 5 * 60000 + 1)).toEqual({ ok: false, reason: "stale" });
  });
  it("rejects malformed bodies", () => {
    for (const b of [null, body({ event: "x" }), body({ app: "" }), body({ ts: "nope" })]) {
      expect(validateWebhook({ authorization: auth, body: b, secret, nowMs: now })).toEqual({ ok: false, reason: "invalid_payload" });
    }
  });
});

describe("session pairing", () => {
  const min = 60000;
  it("pairs start/end; 10 minutes is proof, 9 is not", () => {
    const p = new SessionPairer();
    expect(p.ingest({ event: "session_start", app: "G", ts: 0 })).toEqual({ status: "started" });
    const r = p.ingest({ event: "session_end", app: "G", ts: 10 * min });
    expect(r).toMatchObject({ status: "session", session: { minutes: 10, proof: true, key: "G:0:600000" } });
    p.ingest({ event: "session_start", app: "G", ts: 20 * min });
    expect(p.ingest({ event: "session_end", app: "G", ts: 29 * min })).toMatchObject({ session: { minutes: 9, proof: false } });
  });
  it("dedupes repeated events and flags orphan ends", () => {
    const p = new SessionPairer();
    expect(p.ingest({ event: "session_end", app: "G", ts: 5 })).toEqual({ status: "orphan_end" });
    p.ingest({ event: "session_start", app: "G", ts: 100 });
    expect(p.ingest({ event: "session_start", app: "G", ts: 100 })).toEqual({ status: "duplicate" });
    p.ingest({ event: "session_end", app: "G", ts: 100 + 12 * min });
    expect(p.ingest({ event: "session_end", app: "G", ts: 100 + 12 * min })).toEqual({ status: "duplicate" });
  });
});

describe("pdfDiff", () => {
  it("diffs snapshots: changed pages, count change, minutes window", () => {
    const a = { mtimeMs: 0, pageCount: 3, pageHashes: ["a", "b", "c"] };
    const b = { mtimeMs: 25 * 60000, pageCount: 3, pageHashes: ["a", "X", "c"] };
    expect(diffSnapshots(a, b)).toEqual({ changedPages: [2], pageCountChanged: false, minutesWindow: 25, changed: true });
    const c = { mtimeMs: 10 * 60000, pageCount: 4, pageHashes: ["a", "b", "c", "d"] };
    expect(diffSnapshots(a, c)).toMatchObject({ changedPages: [4], pageCountChanged: true });
    expect(diffSnapshots(a, { ...a })).toMatchObject({ changedPages: [], changed: false, minutesWindow: 0 });
  });

  async function make(edit?: (doc: PDFDocument) => void): Promise<Uint8Array> {
    const doc = await PDFDocument.create();
    for (let i = 1; i <= 3; i++) doc.addPage().drawText(`page ${i}`);
    edit?.(doc);
    return doc.save();
  }

  it("snapshotPdf detects only the edited page, annotations included", async () => {
    const s0 = await snapshotPdf(await make(), 1000);
    const same = await snapshotPdf(await make(), 2000);
    expect(s0.pageCount).toBe(3);
    expect(diffSnapshots(s0, same).changedPages).toEqual([]);

    const text = await snapshotPdf(await make((d) => d.getPage(1).drawText("more")), 3000);
    expect(diffSnapshots(s0, text).changedPages).toEqual([2]);

    const annot = await snapshotPdf(
      await make((d) => {
        const ctx = d.context;
        const ref = ctx.register(ctx.obj({ Type: "Annot", Subtype: "Ink" }));
        d.getPage(2).node.set(PDFName.of("Annots"), ctx.obj([ref]));
      }),
      4000,
    );
    expect(diffSnapshots(s0, annot).changedPages).toEqual([3]);
  });
});
