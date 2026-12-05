/**
 * Native View Transitions for client-side navigation (responsive spec §4).
 * `navigate()` starts a transition, triggers the route change, and lets the transition capture the new
 * state once the shell reports the pathname changed (or after a short timeout). No-op fallback when the
 * API is missing or the user prefers reduced motion.
 */
type DocWithVT = Document & {
  startViewTransition?: (cb: () => Promise<void> | void) => { finished: Promise<void> };
};

let pending: (() => void) | null = null;

/** Call from the shell whenever the pathname changes. */
export function settleViewTransition() {
  pending?.();
  pending = null;
}

export function canViewTransition(): boolean {
  if (typeof document === "undefined") return false;
  const d = document as DocWithVT;
  if (typeof d.startViewTransition !== "function") return false;
  return !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

export function navigate(go: () => void, kind: "tab" | "forward" | "back" = "tab") {
  if (!canViewTransition()) {
    go();
    return;
  }
  document.documentElement.dataset.vt = kind;
  const d = document as DocWithVT;
  const t = d.startViewTransition!(
    () =>
      new Promise<void>((resolve) => {
        pending = resolve;
        go();
        window.setTimeout(() => {
          if (pending === resolve) settleViewTransition();
        }, 450);
      })
  );
  t.finished.finally(() => {
    delete document.documentElement.dataset.vt;
  });
}

/** Plain left-clicks only; Cmd/Ctrl/middle clicks keep the browser's behaviour. */
export function isPlainClick(e: { button: number; metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey: boolean }) {
  return e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;
}
