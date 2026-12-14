"use client";

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  getWeather,
  type WeatherBundle,
  formatApiError,
  getDevClock,
  getInbox,
  getLifeState,
  getPetChat,
  getUserMe,
  markInboxRead,
  setDevClock,
} from "@/lib/apiClient";
import type { DevClockDto, InboxThreadDto } from "@/lib/contracts";
import type { ChatMessageSummary } from "@/lib/llm/agent";
import { createNoticeQueue, dismissActiveNotice, enqueueNotice, type NoticeQueue } from "./noticeQueue";
import type { PetSummary } from "@/lib/pets";
import type { UserEvent } from "@/lib/types";
import type { TodaySummary, UserSummary } from "@/lib/users";
import { useSseSync } from "@/hooks/useSseSync";
import type { AgentLifeState } from "@/components/home/homeModel";
import { buildFallbackThreads, sortThreads, unreadTotal } from "@/components/inbox/inboxModel";

export const NICKNAME_KEY = "respec.nickname";
const LIFE_DEBOUNCE_MS = 600;

export interface InAppNotice {
  seq: number;
  petId: number;
  petName: string;
  text: string;
}

interface SessionValue {
  nickname: string | null;
  ready: boolean;
  user: UserSummary | null;
  pets: PetSummary[];
  today: TodaySummary | null;
  loading: boolean;
  error: string | null;
  lifeStates: Record<number, AgentLifeState | null>;
  threads: InboxThreadDto[];
  unread: number;
  inboxLive: boolean;
  inboxLoaded: boolean;
  devClock: DevClockDto;
  devClockLoaded: boolean;
  /** Current time, following the server dev clock when it is overridden. */
  now: Date;
  notice: InAppNotice | null;
  /** Bumps whenever a pet thread may have new messages (chat views reload). */
  threadSeq: Record<number, number>;
  /** Bumps after a (debounced) life_state_changed for that pet; diary views refetch on it. */
  lifeSeq: Record<number, number>;
  /** Real weather at the user's location (null until loaded or when the server has no weather yet). */
  weather: WeatherBundle | null;
  weatherAvailable: boolean;
  refreshWeather: () => Promise<void>;
  lastEvent: UserEvent | null;
  refresh: () => Promise<void>;
  refreshInbox: () => Promise<void>;
  refreshLife: (petId?: number) => Promise<void>;
  markRead: (petId: number) => Promise<void>;
  setClock: (at: string | null) => Promise<void>;
  dismissNotice: () => void;
  signOut: () => void;
  setActiveThread: (petId: number | null) => void;
}

const SessionContext = createContext<SessionValue | null>(null);

export function useSession(): SessionValue {
  const v = useContext(SessionContext);
  if (!v) throw new Error("useSession outside AppSessionProvider");
  return v;
}

function readLastRead(nickname: string): Record<number, number> {
  try {
    return JSON.parse(window.localStorage.getItem(`respec.lastRead.${nickname}`) ?? "{}");
  } catch {
    return {};
  }
}

function writeLastRead(nickname: string, map: Record<number, number>) {
  try {
    window.localStorage.setItem(`respec.lastRead.${nickname}`, JSON.stringify(map));
  } catch {
    // ignore
  }
}

export function AppSessionProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [nickname, setNickname] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<UserSummary | null>(null);
  const [pets, setPets] = useState<PetSummary[]>([]);
  const [today, setToday] = useState<TodaySummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lifeStates, setLifeStates] = useState<Record<number, AgentLifeState | null>>({});
  const [threads, setThreads] = useState<InboxThreadDto[]>([]);
  const [inboxLive, setInboxLive] = useState(false);
  const [inboxLoaded, setInboxLoaded] = useState(false);
  const [devClock, setDevClockState] = useState<DevClockDto>({ at: new Date().toISOString(), overridden: false, enabled: false });
  const [devClockLoaded, setDevClockLoaded] = useState(false);
  const [clockFetchedAt, setClockFetchedAt] = useState(() => Date.now());
  const [tick, setTick] = useState(() => Date.now());
  const [noticeQueue, setNoticeQueue] = useState<NoticeQueue<InAppNotice>>(() => createNoticeQueue());
  const notice = noticeQueue.active;
  const [threadSeq, setThreadSeq] = useState<Record<number, number>>({});
  const [lifeSeq, setLifeSeq] = useState<Record<number, number>>({});
  const [weather, setWeather] = useState<WeatherBundle | null>(null);
  const [weatherAvailable, setWeatherAvailable] = useState(true);
  const [lastEvent, setLastEvent] = useState<UserEvent | null>(null);
  const petsRef = useRef<PetSummary[]>([]);
  const activeThreadRef = useRef<number | null>(null);
  const noticeSeq = useRef(0);

  // Resolve the signed-in nickname (query ?nickname= wins, then storage).
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    let nick = params.get("nickname")?.trim() || null;
    try {
      if (nick) window.localStorage.setItem(NICKNAME_KEY, nick);
      else nick = window.localStorage.getItem(NICKNAME_KEY)?.trim() || null;
    } catch {
      // ignore
    }
    if (!nick) {
      router.replace("/");
      return;
    }
    setNickname(nick);
    setReady(true);
  }, [router]);

  useEffect(() => {
    const id = window.setInterval(() => setTick(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const now = useMemo(() => {
    if (!devClock.overridden) return new Date(tick);
    return new Date(new Date(devClock.at).getTime() + (tick - clockFetchedAt));
  }, [devClock, tick, clockFetchedAt]);

  const refreshLife = useCallback(
    async (petId?: number) => {
      if (!nickname) return;
      const ids = petId ? [petId] : petsRef.current.map((p) => p.id);
      const results = await Promise.all(
        ids.map(async (id) => {
          try {
            return [id, (await getLifeState(nickname, id)) as AgentLifeState | null] as const;
          } catch {
            return [id, null] as const;
          }
        })
      );
      setLifeStates((prev) => {
        const next = { ...prev };
        for (const [id, s] of results) next[id] = s;
        return next;
      });
    },
    [nickname]
  );

  const refreshInbox = useCallback(async () => {
    if (!nickname) return;
    try {
      const live = await getInbox(nickname);
      if (live) {
        setInboxLive(true);
        setThreads(sortThreads(live.threads));
      } else {
        setInboxLive(false);
        const petList = petsRef.current;
        const histories = await Promise.all(
          petList.map(async (p) => {
            try {
              return [p.id, (await getPetChat(nickname, p.id)).messages] as const;
            } catch {
              return [p.id, []] as const;
            }
          })
        );
        const byPet: Record<number, ChatMessageSummary[]> = Object.fromEntries(histories);
        const lastRead = readLastRead(nickname);
        // First run: treat existing history as read so the badge only counts new messages.
        let changed = false;
        for (const p of petList) {
          if (lastRead[p.id] === undefined) {
            const msgs = byPet[p.id] ?? [];
            const lastPetMsg = msgs.filter((m) => m.role !== "user" && !m.isProactive).pop();
            lastRead[p.id] = lastPetMsg?.id ?? 0;
            changed = true;
          }
        }
        if (changed) writeLastRead(nickname, lastRead);
        setThreads(sortThreads(buildFallbackThreads(petList, byPet, lastRead)));
      }
    } catch {
      // keep previous threads
    } finally {
      setInboxLoaded(true);
    }
  }, [nickname]);

  const refresh = useCallback(async () => {
    if (!nickname) return;
    try {
      const res = await getUserMe(nickname);
      setUser(res.user);
      setPets(res.pets);
      petsRef.current = res.pets;
      setToday(res.todaySummary);
      setError(null);
    } catch (err) {
      setError(formatApiError(err));
      if ((err as { code?: string }).code === "user_not_found") {
        try {
          window.localStorage.removeItem(NICKNAME_KEY);
        } catch {
          // ignore
        }
        router.replace("/");
      }
    } finally {
      setLoading(false);
    }
  }, [nickname, router]);

  // Initial load
  useEffect(() => {
    if (!nickname) return;
    let cancelled = false;
    (async () => {
      await refresh();
      if (cancelled) return;
      await Promise.all([refreshInbox(), refreshLife()]);
    })();
    getDevClock()
      .then((c) => {
        if (cancelled) return;
        setDevClockState(c);
        setClockFetchedAt(Date.now());
        setDevClockLoaded(true);
      })
      .catch(() => {
        if (!cancelled) setDevClockLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [nickname, refresh, refreshInbox, refreshLife]);

  // Poll life-state + inbox lightly (SSE covers most changes).
  useEffect(() => {
    if (!nickname) return;
    const id = window.setInterval(() => {
      void refreshLife();
      void refreshInbox();
    }, 60_000);
    return () => window.clearInterval(id);
  }, [nickname, refreshLife, refreshInbox]);

  const refreshWeather = useCallback(async () => {
    if (!nickname) return;
    try {
      const w = await getWeather(nickname);
      if (w === null) {
        setWeatherAvailable(false);
        return;
      }
      setWeatherAvailable(true);
      setWeather(w);
    } catch {
      // keep the last good weather
    }
  }, [nickname]);

  // weather: on load and every 10 minutes (SSE weather_updated also refreshes)
  useEffect(() => {
    if (!nickname) return;
    void refreshWeather();
    const id = window.setInterval(() => void refreshWeather(), 10 * 60_000);
    return () => window.clearInterval(id);
  }, [nickname, refreshWeather]);

  const bumpThread = (petId: number) => setThreadSeq((prev) => ({ ...prev, [petId]: (prev[petId] ?? 0) + 1 }));

  const lifeTimers = useRef<Record<number, number>>({});
  const scheduleLife = useCallback(
    (petId: number) => {
      window.clearTimeout(lifeTimers.current[petId]);
      lifeTimers.current[petId] = window.setTimeout(() => {
        void refreshLife(petId);
        setLifeSeq((prev) => ({ ...prev, [petId]: (prev[petId] ?? 0) + 1 }));
      }, LIFE_DEBOUNCE_MS);
    },
    [refreshLife]
  );
  useEffect(() => {
    const timers = lifeTimers.current;
    return () => Object.values(timers).forEach((t) => window.clearTimeout(t));
  }, []);

  const onEvent = useCallback(
    (event: UserEvent) => {
      setLastEvent(event);
      if (event.type === "weather_updated") {
        void refreshWeather();
        return;
      }
      switch (event.type) {
        case "proactive_message":
        case "inbox_updated": {
          void refreshInbox();
          if (event.petId) bumpThread(event.petId);
          if (event.type === "proactive_message" && event.petId && activeThreadRef.current !== event.petId) {
            const pet = petsRef.current.find((p) => p.id === event.petId);
            const payload = (event.payload ?? {}) as Record<string, unknown>;
            const text =
              (typeof payload.reply === "string" && payload.reply) ||
              (typeof payload.content === "string" && payload.content) ||
              (typeof (payload.message as { content?: string } | undefined)?.content === "string" &&
                (payload.message as { content: string }).content) ||
              "새 소식이 왔어요";
            noticeSeq.current += 1;
            const seq = noticeSeq.current;
            const petId = event.petId;
            setNoticeQueue((prev) =>
              enqueueNotice(prev, { seq, petId, petName: pet?.name ?? "펫", text })
            );
          }
          break;
        }
        case "life_state_changed":
          // activities change often: coalesce bursts per pet into one fetch
          if (event.petId) scheduleLife(event.petId);
          else void refreshLife();
          break;
        case "reading_logged":
        case "meal_logged":
        case "water_logged":
        case "task_completed":
        case "pet_evolved":
        case "pet_updated":
        case "desktop_toggled":
        case "room_updated":
          void refresh();
          if (event.petId) void refreshLife(event.petId);
          break;
      }
    },
    [refresh, refreshInbox, refreshLife, scheduleLife, refreshWeather]
  );

  useSseSync(nickname, onEvent);

  // Service worker → page navigation on notification click.
  useEffect(() => {
    if (typeof navigator === "undefined" || !navigator.serviceWorker) return;
    const onMsg = (e: MessageEvent) => {
      if (e.data?.type === "navigate" && typeof e.data.url === "string") router.push(e.data.url);
    };
    navigator.serviceWorker.addEventListener("message", onMsg);
    return () => navigator.serviceWorker.removeEventListener("message", onMsg);
  }, [router]);

  const markRead = useCallback(
    async (petId: number) => {
      if (!nickname) return;
      setThreads((prev) => prev.map((t) => (t.petId === petId ? { ...t, unread: 0 } : t)));
      const t = threads.find((x) => x.petId === petId);
      const map = readLastRead(nickname);
      map[petId] = Math.max(map[petId] ?? 0, t?.lastMessage?.id ?? 0);
      writeLastRead(nickname, map);
      try {
        await markInboxRead(nickname, petId);
      } catch {
        // local marker already applied
      }
    },
    [nickname, threads]
  );

  const setClock = useCallback(
    async (at: string | null) => {
      const c = await setDevClock(at, nickname ?? undefined);
      setDevClockState(c);
      setClockFetchedAt(Date.now());
      setTick(Date.now());
      // the server evaluates rules right away; pick up what it produced
      window.setTimeout(() => {
        void refreshInbox();
        void refreshLife();
      }, 600);
    },
    [refreshInbox, refreshLife, nickname]
  );

  const signOut = useCallback(() => {
    try {
      window.localStorage.removeItem(NICKNAME_KEY);
    } catch {
      // ignore
    }
    router.replace("/");
  }, [router]);

  const value: SessionValue = {
    nickname,
    ready,
    user,
    pets,
    today,
    loading,
    error,
    lifeStates,
    threads,
    unread: unreadTotal(threads),
    inboxLive,
    inboxLoaded,
    devClock,
    devClockLoaded,
    now,
    notice,
    threadSeq,
    lifeSeq,
    weather,
    weatherAvailable,
    refreshWeather,
    lastEvent,
    refresh,
    refreshInbox,
    refreshLife,
    markRead,
    setClock,
    dismissNotice: () => setNoticeQueue((prev) => dismissActiveNotice(prev)),
    signOut,
    setActiveThread: (petId) => {
      activeThreadRef.current = petId;
    },
  };

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

/** The user's village name ("별숲" until they name it). Labels read "{name} 도감", "{name} 라디오"… */
export function useVillageName(): string {
  const { user } = useSession();
  return user?.villageName?.trim() || "별숲";
}
