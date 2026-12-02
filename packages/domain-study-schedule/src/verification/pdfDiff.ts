import { createHash } from "node:crypto";
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFRawStream, PDFRef, PDFStream, type PDFContext, type PDFObject } from "pdf-lib";

/** Metadata only: file contents never leave the device. */
export interface PdfSnapshot {
  mtimeMs: number;
  pageCount: number;
  pageHashes: string[];
}

export interface PdfDiff {
  /** 1-based page numbers whose content or annotations changed (including added/removed pages). */
  changedPages: number[];
  pageCountChanged: boolean;
  minutesWindow: number;
  changed: boolean;
}

export function diffSnapshots(prev: PdfSnapshot, next: PdfSnapshot): PdfDiff {
  const n = Math.max(prev.pageHashes.length, next.pageHashes.length);
  const changedPages: number[] = [];
  for (let i = 0; i < n; i++) {
    if (prev.pageHashes[i] !== next.pageHashes[i]) changedPages.push(i + 1);
  }
  return {
    changedPages,
    pageCountChanged: prev.pageCount !== next.pageCount,
    minutesWindow: Math.max(0, Math.round((next.mtimeMs - prev.mtimeMs) / 60000)),
    changed: changedPages.length > 0 || prev.pageCount !== next.pageCount,
  };
}

const SKIP_KEYS = new Set(["P", "Parent"]);

function feed(ctx: PDFContext, obj: PDFObject | undefined, h: ReturnType<typeof createHash>, seen: Set<string>): void {
  if (obj === undefined) return;
  if (obj instanceof PDFRef) {
    const tag = obj.toString();
    if (seen.has(tag)) return;
    seen.add(tag);
    feed(ctx, ctx.lookup(obj), h, seen);
    return;
  }
  if (obj instanceof PDFStream) {
    feed(ctx, obj.dict, h, seen);
    h.update(obj instanceof PDFRawStream ? obj.contents : obj.getContents());
    return;
  }
  if (obj instanceof PDFDict) {
    h.update("<<");
    for (const [k, v] of [...obj.entries()].sort((a, b) => a[0].toString().localeCompare(b[0].toString()))) {
      if (SKIP_KEYS.has(k.decodeText())) continue;
      h.update(k.toString());
      feed(ctx, v, h, seen);
    }
    h.update(">>");
    return;
  }
  if (obj instanceof PDFArray) {
    h.update("[");
    for (let i = 0; i < obj.size(); i++) feed(ctx, obj.get(i), h, seen);
    h.update("]");
    return;
  }
  h.update(obj.toString());
}

export async function snapshotPdf(bytes: Uint8Array, mtimeMs = 0): Promise<PdfSnapshot> {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  const pages = doc.getPages();
  const pageHashes = pages.map((page) => {
    const h = createHash("sha256");
    const ctx = doc.context;
    feed(ctx, page.node.get(PDFName.of("Contents")), h, new Set());
    h.update("|annots|");
    feed(ctx, page.node.get(PDFName.of("Annots")), h, new Set());
    return h.digest("hex");
  });
  return { mtimeMs, pageCount: pages.length, pageHashes };
}
