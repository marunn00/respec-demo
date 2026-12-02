"use client";

import { useEffect, useRef, useState } from "react";
import type { UserEvent } from "@/lib/types";

export function useSseSync(
  nickname: string | null,
  onEvent: (event: UserEvent) => void
) {
  const [connected, setConnected] = useState(false);
  const onEventRef = useRef(onEvent);

  useEffect(() => {
    onEventRef.current = onEvent;
  }, [onEvent]);

  useEffect(() => {
    if (!nickname || typeof EventSource === "undefined") {
      setConnected(false);
      return;
    }

    const url = `/api/events/stream?nickname=${encodeURIComponent(nickname)}`;
    const es = new EventSource(url);

    es.onopen = () => {
      setConnected(true);
    };

    es.onmessage = (msg) => {
      try {
        const parsed = JSON.parse(msg.data) as UserEvent;
        if (parsed && typeof parsed.type === "string") {
          onEventRef.current(parsed);
        }
      } catch {
        // Ignore malformed SSE chunks
      }
    };

    es.onerror = () => {
      setConnected(false);
    };

    return () => {
      setConnected(false);
      es.close();
    };
  }, [nickname]);

  return { connected };
}
