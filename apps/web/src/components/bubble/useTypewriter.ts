"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { createTypewriterState, advanceTypewriter } from "./bubbleUtils";

export interface UseTypewriterOptions {
  speedMs?: number;
  prefersReducedMotion?: boolean;
  enabled?: boolean;
  onComplete?: () => void;
}

export function useTypewriter(text: string, options: UseTypewriterOptions = {}) {
  const { speedMs = 26, prefersReducedMotion = false, enabled = true, onComplete } = options;

  const [state, setState] = useState(() => createTypewriterState(text, prefersReducedMotion || !enabled));
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  // Check system prefers-reduced-motion in browser
  const [systemReducedMotion, setSystemReducedMotion] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setSystemReducedMotion(mq.matches);

    const listener = (e: MediaQueryListEvent) => setSystemReducedMotion(e.matches);
    mq.addEventListener?.("change", listener);
    return () => mq.removeEventListener?.("change", listener);
  }, []);

  const shouldSkipMotion = prefersReducedMotion || systemReducedMotion || !enabled;

  // Reset when text changes
  useEffect(() => {
    setState(createTypewriterState(text, shouldSkipMotion));
  }, [text, shouldSkipMotion]);

  // Stepping timer
  useEffect(() => {
    if (state.done || shouldSkipMotion) {
      if (state.done) {
        onCompleteRef.current?.();
      }
      return;
    }

    const timer = setInterval(() => {
      setState((prev) => {
        const next = advanceTypewriter(prev, text, shouldSkipMotion);
        if (next.done && !prev.done) {
          setTimeout(() => onCompleteRef.current?.(), 0);
        }
        return next;
      });
    }, speedMs);

    return () => clearInterval(timer);
  }, [state.done, text, speedMs, shouldSkipMotion]);

  const skip = useCallback(() => {
    setState({
      visibleText: text,
      done: true,
      index: text.length,
    });
    onCompleteRef.current?.();
  }, [text]);

  return {
    visibleText: state.visibleText,
    isTyping: !state.done && enabled,
    isDone: state.done,
    skip,
  };
}
