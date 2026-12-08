"use client";

import { useEffect, useState } from "react";

/** matchMedia as state (false during SSR / first paint). */
export function useMedia(query: string): boolean {
  const [matches, setMatches] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const update = () => setMatches(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, [query]);
  return matches;
}

export const DESKTOP_QUERY = "(min-width: 1024px)";
export const WIDE_INBOX_QUERY = "(min-width: 1180px)";
