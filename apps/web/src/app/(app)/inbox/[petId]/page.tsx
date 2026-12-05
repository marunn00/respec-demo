"use client";

import React from "react";
import { useParams } from "next/navigation";
import { InboxList } from "@/components/inbox/InboxList";
import { ThreadPane } from "@/components/inbox/ThreadPane";
import { useMedia, WIDE_INBOX_QUERY } from "@/hooks/useMedia";

export default function ThreadPage() {
  const params = useParams<{ petId: string }>();
  const petId = Number(params?.petId);
  const wide = useMedia(WIDE_INBOX_QUERY);

  if (wide) {
    return (
      <div className="rs-split">
        <aside className="rs-split__list rs-scroll" aria-label="소식">
          <header className="rs-page-head">
            <h1>소식</h1>
          </header>
          <InboxList activeId={petId} />
        </aside>
        <section className="rs-split__thread">
          <ThreadPane petId={petId} showBack={false} />
        </section>
      </div>
    );
  }
  return <ThreadPane petId={petId} showBack />;
}
