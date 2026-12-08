/** Keyboard shortcuts for web/PC (responsive spec §3). Pure so the mapping is testable. */

export type ShortcutAction =
  | { kind: "tab"; href: "/home" | "/inbox" | "/records" | "/me" }
  | { kind: "focusChat" }
  | { kind: "togglePanel" }
  | null;

const TAB_KEYS: Record<string, "/home" | "/inbox" | "/records" | "/me"> = {
  "1": "/home",
  "2": "/inbox",
  "3": "/records",
  "4": "/me",
};

/** Returns null while typing in a field or when a modifier is held (browser shortcuts stay intact). */
export function shortcutFor(e: {
  key: string;
  metaKey?: boolean;
  ctrlKey?: boolean;
  altKey?: boolean;
  target?: { tagName?: string; isContentEditable?: boolean } | null;
}): ShortcutAction {
  if (e.metaKey || e.ctrlKey || e.altKey) return null;
  const tag = e.target?.tagName?.toUpperCase();
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || e.target?.isContentEditable) return null;
  if (TAB_KEYS[e.key]) return { kind: "tab", href: TAB_KEYS[e.key] };
  if (e.key === "/") return { kind: "focusChat" };
  if (e.key === "\\" || e.key === "]") return { kind: "togglePanel" };
  return null;
}
