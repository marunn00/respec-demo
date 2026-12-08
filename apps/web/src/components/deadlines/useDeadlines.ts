"use client";

import { useCallback, useEffect, useState } from "react";
import { getBrief, getDeadlines, setTaskStartAt, snoozeTask, type BriefDto, type DeadlineDto } from "@/lib/apiClient";

export interface DeadlinesState {
  deadlines: DeadlineDto[] | null;
  brief: BriefDto | null;
  error: boolean;
  reload: () => Promise<void>;
  start: (taskId: number, at?: string) => Promise<void>;
  snooze: (taskId: number) => Promise<number>;
}

export function useDeadlines(nickname: string | null): DeadlinesState {
  const [deadlines, setDeadlines] = useState<DeadlineDto[] | null>(null);
  const [brief, setBrief] = useState<BriefDto | null>(null);
  const [error, setError] = useState(false);

  const reload = useCallback(async () => {
    if (!nickname) return;
    const [d, b] = await Promise.allSettled([getDeadlines(nickname, 7), getBrief(nickname)]);
    if (d.status === "fulfilled") {
      setDeadlines(d.value.deadlines);
      setError(false);
    } else {
      setError(true);
    }
    if (b.status === "fulfilled") setBrief(b.value.brief);
  }, [nickname]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const start = useCallback(
    async (taskId: number, at?: string) => {
      if (!nickname) return;
      await setTaskStartAt(nickname, taskId, at ?? new Date().toISOString());
      await reload();
    },
    [nickname, reload]
  );

  const snooze = useCallback(
    async (taskId: number) => {
      if (!nickname) return 0;
      const res = await snoozeTask(nickname, taskId);
      await reload();
      return res.remainingToday;
    },
    [nickname, reload]
  );

  return { deadlines, brief, error, reload, start, snooze };
}
