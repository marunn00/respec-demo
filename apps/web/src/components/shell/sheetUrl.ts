/**
 * Sheet ⇄ URL query (UX spec §5.1): `?chat=12`, `?pet=12`, `?today=1`, `?panel=meal&pet=12`, `?install=1`.
 * Opening a sheet pushes one history entry, so browser/Android Back closes the sheet first.
 */
export type SheetKind =
  | "chat"
  | "pet"
  | "today"
  | "panel"
  | "install"
  | "saju"
  | "weather"
  | "collection"
  | "gift"
  | "clash";

/** `?saju=today|chart|daewoon|period|compat[&pet=12]` — the 사주 sheet and its tab. */
export const SAJU_TABS = ["today", "chart", "daewoon", "period", "compat"] as const;
export type SajuTab = (typeof SAJU_TABS)[number];

const SHEET_KEYS = [
  "chat",
  "pet",
  "today",
  "panel",
  "install",
  "saju",
  "weather",
  "collection",
  "gift",
  "clash",
] as const;

export interface SheetState {
  kind: SheetKind;
  petId: number | null;
  panel?: string;
  tab?: SajuTab;
}

export function parseSheetQuery(search: string): SheetState | null {
  const q = new URLSearchParams(search);
  const num = (v: string | null) => {
    const n = Number(v);
    return Number.isInteger(n) && n > 0 ? n : null;
  };
  if (q.has("saju")) {
    const t = q.get("saju");
    const tab = (SAJU_TABS as readonly string[]).includes(t ?? "") ? (t as SajuTab) : "today";
    return { kind: "saju", petId: num(q.get("pet")), tab };
  }
  if (q.has("chat")) return num(q.get("chat")) ? { kind: "chat", petId: num(q.get("chat")) } : null;
  if (q.has("panel")) return { kind: "panel", petId: num(q.get("pet")), panel: q.get("panel") ?? undefined };
  if (q.has("pet")) return num(q.get("pet")) ? { kind: "pet", petId: num(q.get("pet")) } : null;
  if (q.get("today") === "1") return { kind: "today", petId: null };
  if (q.get("install") === "1") return { kind: "install", petId: null };
  if (q.get("weather") === "1") return { kind: "weather", petId: null };
  if (q.get("collection") === "1") return { kind: "collection", petId: null };
  if (q.get("clash") === "1") return { kind: "clash", petId: null };
  if (q.has("gift")) return { kind: "gift", petId: num(q.get("gift")) };
  return null;
}

/** The URL for `href` with any previous sheet query replaced by `state` (or removed when null). */
export function withSheetQuery(href: string, state: SheetState | null): string {
  const url = new URL(href, "http://x");
  for (const k of SHEET_KEYS) url.searchParams.delete(k);
  if (state) {
    if (state.kind === "chat") url.searchParams.set("chat", String(state.petId));
    else if (state.kind === "pet") url.searchParams.set("pet", String(state.petId));
    else if (state.kind === "saju") {
      url.searchParams.set("saju", state.tab ?? "today");
      if (state.petId) url.searchParams.set("pet", String(state.petId));
    } else if (state.kind === "panel") {
      url.searchParams.set("panel", state.panel ?? "");
      if (state.petId) url.searchParams.set("pet", String(state.petId));
    } else url.searchParams.set(state.kind, "1");
  }
  const qs = url.searchParams.toString();
  return `${url.pathname}${qs ? `?${qs}` : ""}${url.hash}`;
}
