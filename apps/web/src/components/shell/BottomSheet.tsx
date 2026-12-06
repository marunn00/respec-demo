"use client";

import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Icon } from "./Icon";
import { isSideSheetViewport, resolveInitialSnap, resolveSnapAfterDrag, sheetOffsetPx, springStep } from "./sheetSnap";

export interface BottomSheetProps {
  open: boolean;
  onClose: () => void;
  /** Fractions of the host height, ascending. */
  snaps?: number[];
  initialSnap?: number;
  title?: React.ReactNode;
  /** Replaces the default title row. */
  header?: React.ReactNode;
  footer?: React.ReactNode;
  children?: React.ReactNode;
  ariaLabel?: string;
  className?: string;
  /** Called after the closing animation finished and the sheet unmounted. */
  onExited?: () => void;
  /** Imperative snap (e.g. 92% when the chat input gets focus). Bump `seq` to re-apply. */
  requestSnap?: { snap: number; seq: number } | null;
  /** Visible close button (UX §11.1: every sheet has one). Off when the header brings its own. */
  showClose?: boolean;
}

const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

function prefersReducedMotion() {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

function getHost(): HTMLElement | null {
  if (typeof document === "undefined") return null;
  return document.getElementById("rs-overlay") ?? document.body;
}

/**
 * Draggable bottom sheet with 1–3 snap points, spring motion (stiffness 400, damping 36)
 * and drag-down-to-close. Content can scroll; pulling down from the top of the content drags the sheet.
 */
export function BottomSheet({
  open,
  onClose,
  snaps = [0.6, 0.92],
  initialSnap,
  title,
  header,
  footer,
  children,
  ariaLabel,
  className,
  onExited,
  requestSnap,
  showClose = true,
}: BottomSheetProps) {
  const [mounted, setMounted] = useState(open);
  const [host, setHost] = useState<HTMLElement | null>(null);
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const scrimRef = useRef<HTMLDivElement | null>(null);
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const sorted = [...snaps].sort((a, b) => a - b);
  const maxSnap = sorted[sorted.length - 1];
  const snapRef = useRef<number>(initialSnap ?? sorted[0]);
  const yRef = useRef(0);
  const rafRef = useRef<number | null>(null);
  const hostHRef = useRef(800);
  const onCloseRef = useRef(onClose);
  const onExitedRef = useRef(onExited);
  onCloseRef.current = onClose;
  onExitedRef.current = onExited;

  useEffect(() => setHost(getHost()), []);

  useEffect(() => {
    if (open) setMounted(true);
  }, [open]);

  const sheetH = () => maxSnap * hostHRef.current;

  const apply = useCallback((y: number) => {
    yRef.current = y;
    const el = sheetRef.current;
    if (el) el.style.transform = `translate3d(0, ${y}px, 0)`;
    const scrim = scrimRef.current;
    if (scrim) {
      const h = maxSnap * hostHRef.current;
      const lowestOffset = sheetOffsetPx(sorted[0], maxSnap, hostHRef.current);
      const t = 1 - Math.min(1, Math.max(0, (y - lowestOffset) / Math.max(1, h - lowestOffset)));
      scrim.style.opacity = String(t);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [maxSnap, sorted.join(",")]);

  const animateTo = useCallback(
    (target: number, done?: () => void) => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      if (prefersReducedMotion()) {
        apply(target);
        done?.();
        return;
      }
      let state = { x: yRef.current, v: 0 };
      let last = performance.now();
      const tick = (now: number) => {
        const dt = Math.min(0.032, (now - last) / 1000);
        last = now;
        // two sub-steps for stability at stiffness 400
        state = springStep(state, target, dt / 2);
        state = springStep(state, target, dt / 2);
        apply(state.x);
        if (Math.abs(state.x - target) < 0.4 && Math.abs(state.v) < 4) {
          apply(target);
          rafRef.current = null;
          done?.();
          return;
        }
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    },
    [apply]
  );

  const settleAt = useCallback(
    (snap: number) => {
      snapRef.current = snap;
      const offset = sheetOffsetPx(snap, maxSnap, hostHRef.current);
      sheetRef.current?.style.setProperty("--rest-offset", `${offset}px`);
      animateTo(offset);
    },
    [animateTo, maxSnap]
  );

  // Enter / exit
  useIsoLayoutEffect(() => {
    if (!mounted || !host) return;
    hostHRef.current = host === document.body ? window.innerHeight : host.clientHeight || window.innerHeight;
    if (open) {
      apply(sheetH() + 24);
      snapRef.current = resolveInitialSnap({
        viewportWidth: window.innerWidth,
        snaps: sorted,
        initialSnap,
      });
      settleAt(snapRef.current);
    } else {
      animateTo(sheetH() + 24, () => {
        setMounted(false);
        onExitedRef.current?.();
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, mounted, host]);

  useEffect(() => () => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
  }, []);

  useEffect(() => {
    if (!requestSnap || !open || !mounted) return;
    if (Math.abs(snapRef.current - requestSnap.snap) < 0.001) return;
    settleAt(requestSnap.snap);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestSnap?.seq]);

  // Escape closes, focus moves into sheet, Tab traps inside, close restores focus
  useEffect(() => {
    if (!open) return;
    const prevFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const focusablesSelector =
      'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';

    const getFocusables = () => {
      const sheet = sheetRef.current;
      if (!sheet) return [];
      return Array.from(sheet.querySelectorAll<HTMLElement>(focusablesSelector)).filter(
        (el) => el.offsetParent !== null || el.getClientRects().length > 0
      );
    };

    const rafFocus = requestAnimationFrame(() => {
      const sheet = sheetRef.current;
      if (!sheet) return;
      if (sheet.contains(document.activeElement)) return;
      const auto = sheet.querySelector<HTMLElement>("[data-autofocus]");
      const first = auto ?? getFocusables()[0] ?? sheet;
      first.focus({ preventScroll: true });
    });

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onCloseRef.current();
        return;
      }
      if (e.key !== "Tab") return;
      const sheet = sheetRef.current;
      if (!sheet) return;
      const list = getFocusables();
      if (list.length === 0) {
        e.preventDefault();
        sheet.focus({ preventScroll: true });
        return;
      }
      const first = list[0];
      const last = list[list.length - 1];
      const active = document.activeElement as HTMLElement | null;
      if (e.shiftKey) {
        if (!active || active === first || !sheet.contains(active)) {
          e.preventDefault();
          last.focus({ preventScroll: true });
        }
      } else if (active === last || !sheet.contains(active)) {
        e.preventDefault();
        first.focus({ preventScroll: true });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      cancelAnimationFrame(rafFocus);
      window.removeEventListener("keydown", onKey);
      const sheet = sheetRef.current;
      const focusInsideOrBody =
        !document.activeElement ||
        document.activeElement === document.body ||
        Boolean(sheet && sheet.contains(document.activeElement));
      if (prevFocused && prevFocused.isConnected && focusInsideOrBody) {
        prevFocused.focus({ preventScroll: true });
      }
    };
  }, [open]);

  // Resize keeps the current snap (and switches cleanly to side-panel snap >= 600px)
  useEffect(() => {
    if (!mounted || !host) return;
    const onResize = () => {
      hostHRef.current = host === document.body ? window.innerHeight : host.clientHeight || window.innerHeight;
      if (open) {
        if (isSideSheetViewport(window.innerWidth)) {
          snapRef.current = maxSnap;
        }
        const offset = sheetOffsetPx(snapRef.current, maxSnap, hostHRef.current);
        sheetRef.current?.style.setProperty("--rest-offset", `${offset}px`);
        apply(offset);
      }
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [mounted, host, open, maxSnap, apply]);

  // Drag handling
  const drag = useRef<{
    startY: number;
    baseY: number;
    samples: { t: number; y: number }[];
    active: boolean;
    fromBody: boolean;
    pointerId: number;
  } | null>(null);

  const beginDrag = (e: React.PointerEvent, fromBody: boolean) => {
    if (isSideSheetViewport(window.innerWidth)) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    // controls inside the grab area keep their own taps
    if ((e.target as HTMLElement).closest?.("button, a, input, textarea, select, [data-no-drag]")) return;
    // mouse users scroll the body with the wheel; only the handle drags on desktop
    if (fromBody && e.pointerType === "mouse") return;
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    drag.current = {
      startY: e.clientY,
      baseY: yRef.current,
      samples: [{ t: performance.now(), y: e.clientY }],
      active: !fromBody,
      fromBody,
      pointerId: e.pointerId,
    };
    if (!fromBody) (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
  };

  const moveDrag = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || d.pointerId !== e.pointerId) return;
    const dy = e.clientY - d.startY;
    if (!d.active) {
      const atTop = (bodyRef.current?.scrollTop ?? 0) <= 0;
      if (atTop && dy > 8) {
        d.active = true;
        d.startY = e.clientY;
        (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
      } else {
        if (Math.abs(dy) > 8) drag.current = null;
        return;
      }
    }
    const raw = d.baseY + (e.clientY - d.startY);
    // rubber band above the top snap
    const y = raw < 0 ? raw * 0.25 : raw;
    apply(y);
    d.samples.push({ t: performance.now(), y: e.clientY });
    if (d.samples.length > 6) d.samples.shift();
  };

  const endDrag = (e: React.PointerEvent) => {
    const d = drag.current;
    drag.current = null;
    if (!d || !d.active || d.pointerId !== e.pointerId) return;
    const first = d.samples[0];
    const last = d.samples[d.samples.length - 1];
    const dt = Math.max(1, last.t - first.t);
    const velocity = (last.y - first.y) / dt;
    const result = resolveSnapAfterDrag({
      current: snapRef.current,
      dragPx: yRef.current - d.baseY,
      velocity,
      viewportH: hostHRef.current,
      snaps: sorted,
    });
    if (result === "close") {
      onCloseRef.current();
    } else {
      settleAt(result);
    }
  };

  if (!mounted || !host) return null;

  return createPortal(
    <div className="rs-sheet-layer" role="presentation">
      <div ref={scrimRef} className="rs-sheet-scrim" onClick={() => onCloseRef.current()} />
      <div
        ref={sheetRef}
        role="dialog"
        aria-modal="true"
        tabIndex={-1}
        aria-label={ariaLabel ?? (typeof title === "string" ? title : undefined)}
        className={`rs-sheet ${className ?? ""}`}
        style={{ height: `${maxSnap * 100}%`, transform: `translate3d(0, 120%, 0)` }}
      >
        <div
          className="rs-sheet__grab"
          onPointerDown={(e) => beginDrag(e, false)}
          onPointerMove={moveDrag}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
        >
          <span className="rs-sheet__handle" aria-hidden />
          {showClose ? (
            <button type="button" className="rs-icon-btn rs-sheet__close" aria-label="닫기" onClick={() => onCloseRef.current()}>
              <Icon name="close" size={20} />
            </button>
          ) : null}
          {header ?? (title ? <div className="rs-sheet__title">{title}</div> : null)}
        </div>
        <div
          ref={bodyRef}
          className="rs-sheet__body"
          onPointerDown={(e) => beginDrag(e, true)}
          onPointerMove={moveDrag}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
        >
          {children}
        </div>
        {footer ? <div className="rs-sheet__footer">{footer}</div> : null}
      </div>
    </div>,
    host
  );
}
