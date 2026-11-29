import type { UserEvent } from "./types";

type EventListener = (event: UserEvent) => void;

const globalForEvents = globalThis as unknown as {
  __respecUserEventSubscribers?: Map<string, Set<EventListener>>;
};

const subscribers: Map<string, Set<EventListener>> =
  globalForEvents.__respecUserEventSubscribers ?? new Map();

globalForEvents.__respecUserEventSubscribers = subscribers;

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

export function publishUserEvent(event: UserEvent): void {
  const key = event.nickname.trim();
  const set = subscribers.get(key);
  if (!set || set.size === 0) return;

  for (const listener of [...set]) {
    try {
      listener(event);
    } catch {
      // Isolate broken subscriber callbacks so other listeners still receive events
    }
  }
}
