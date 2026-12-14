"use client";

import React, { useEffect, useRef } from "react";
import { useSession } from "@/components/shell/AppSession";
import { Icon } from "@/components/shell/Icon";
import { InboxList } from "@/components/inbox/InboxList";
import { PushPromptCard } from "@/components/inbox/PushPromptCard";
import { ThreadPane } from "@/components/inbox/ThreadPane";
import { sortThreads } from "@/components/inbox/inboxModel";
import { useMedia, WIDE_INBOX_QUERY } from "@/hooks/useMedia";

let savedScroll = 0; // UX §5.2: keep the list position for the session

export default function InboxPage() {
  const { threads, pets } = useSession();
  const wide = useMedia(WIDE_INBOX_QUERY);
  const scroller = useRef<HTMLDivElement | null>(null);
  const first = sortThreads(threads).find((t) => t.lastMessage)?.petId ?? pets[0]?.id ?? null;

  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollTop = savedScroll;
    return () => {
      savedScroll = el?.scrollTop ?? 0;
    };
  }, []);

  const list = (
    <div className="rs-scroll" ref={scroller}>
      <header className="rs-page-head">
        <h1>소식</h1>
      </header>
      <PushPromptCard />
      <InboxList activeId={wide ? first : null} />
    </div>
  );

  if (!wide) return list;

  return (
    <div className="rs-split">
      <aside className="rs-split__list" aria-label="소식">
        {list}
      </aside>
      <section className="rs-split__thread">
        {first ? (
          <ThreadPane petId={first} showBack={false} />
        ) : (
          <div className="rs-empty rs-split__empty">
            <span className="rs-empty__icon">
              <Icon name="chat" size={28} />
            </span>
            <h3>대화를 고르면 여기에 열려요</h3>
          </div>
        )}
      </section>
    </div>
  );
}
