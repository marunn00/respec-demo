"use client";

import { useEffect, useState } from "react";
import { getPetDiary } from "@/lib/apiClient";
import type { PetDiaryEntryDto } from "@/lib/contracts";
import { useSession } from "@/components/shell/AppSession";

export type DiaryState =
  | { status: "loading" }
  | { status: "unavailable" } // server has no diary yet → hide the section
  | { status: "ready"; entries: PetDiaryEntryDto[] };

/** Pet diary, refetched whenever that pet's life state changes (SSE, debounced in the session). */
export function useDiary(petId: number | null | undefined, limit = 20): DiaryState {
  const { nickname, lifeSeq } = useSession();
  const [state, setState] = useState<DiaryState>({ status: "loading" });
  const seq = petId ? (lifeSeq[petId] ?? 0) : 0;

  useEffect(() => {
    if (!nickname || !petId) return;
    let cancelled = false;
    getPetDiary(nickname, petId, limit)
      .then((entries) => {
        if (cancelled) return;
        setState(entries === null ? { status: "unavailable" } : { status: "ready", entries });
      })
      .catch(() => {
        if (!cancelled) setState((s) => (s.status === "ready" ? s : { status: "unavailable" }));
      });
    return () => {
      cancelled = true;
    };
  }, [nickname, petId, limit, seq]);

  return state;
}
