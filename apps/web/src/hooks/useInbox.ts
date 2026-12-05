"use client";

import { useSession } from "@/components/shell/AppSession";

export function useInbox() {
  const { threads, unread, inboxLive, inboxLoaded, refreshInbox, markRead } = useSession();
  return { threads, unread, live: inboxLive, loaded: inboxLoaded, refresh: refreshInbox, markRead };
}
