import type { UserEvent } from "./types";

export interface BufferedUserEvent {
  id: number;
  event: UserEvent;
}

type EventListener = (event: UserEvent, eventId?: number) => void;

const MAX_EVENT_BUFFER = 50;

const globalForEvents = globalThis as unknown as {
  __respecUserEventSubscribers?: Map<string, Set<EventListener>>;
  __respecUserEventBuffers?: Map<string, BufferedUserEvent[]>;
  __respecUserEventSeq?: number;
};

const subscribers: Map<string, Set<EventListener>> =
  globalForEvents.__respecUserEventSubscribers ?? new Map();
const buffers: Map<string, BufferedUserEvent[]> =
  globalForEvents.__respecUserEventBuffers ?? new Map();

globalForEvents.__respecUserEventSubscribers = subscribers;
globalForEvents.__respecUserEventBuffers = buffers;
if (typeof globalForEvents.__respecUserEventSeq !== "number") {
  globalForEvents.__respecUserEventSeq = 0;
}

function nextEventId(): number {
  globalForEvents.__respecUserEventSeq = (globalForEvents.__respecUserEventSeq ?? 0) + 1;
  return globalForEvents.__respecUserEventSeq;
}

export function subscribeUserEvents(
  nickname: string,
  listener: EventListener
): () => void {
  const key = nickname.trim();
  let set = subscribers.get(key);
  if (!set) {
    set = new Set();
    subscribers.set(key, set);
  }
  set.add(listener);

  return () => {
    const current = subscribers.get(key);
    if (!current) return;
    current.delete(listener);
    if (current.size === 0) {
      subscribers.delete(key);
    }
  };
}

/** Returns buffered events for `nickname` with `id > sinceId`, oldest first. */
export function getBufferedEventsSince(
  nickname: string,
  sinceId: number
): BufferedUserEvent[] {
  const key = nickname.trim();
  const list = buffers.get(key);
  if (!list || list.length === 0) return [];
  return list.filter((item) => item.id > sinceId);
}

export function publishUserEvent(event: UserEvent): number {
  const key = event.nickname.trim();
  const eventId = nextEventId();

  let list = buffers.get(key);
  if (!list) {
    list = [];
    buffers.set(key, list);
  }
  list.push({ id: eventId, event });
  if (list.length > MAX_EVENT_BUFFER) {
    list.splice(0, list.length - MAX_EVENT_BUFFER);
  }

  const set = subscribers.get(key);
  if (!set || set.size === 0) return eventId;

  for (const listener of [...set]) {
    try {
      listener(event, eventId);
    } catch {
      // Isolate broken subscriber callbacks so other listeners still receive events
    }
  }
  return eventId;
}
