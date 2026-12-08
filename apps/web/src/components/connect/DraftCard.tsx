"use client";

import React, { useState } from "react";
import { useSession } from "@/components/shell/AppSession";
import { useToast } from "@/components/shell/Toast";
import { fromKstInput, toKstInput } from "@/components/deadlines/deadlineModel";
import { ApiClientError, acceptDraft, dismissDraft, formatApiError, type ContactDto, type DraftDto } from "@/lib/apiClient";

export function DraftCard({ draft, contacts, onChanged }: { draft: DraftDto; contacts: ContactDto[]; onChanged: () => Promise<void> }) {
  const { nickname } = useSession();
  const toast = useToast();
  const [title, setTitle] = useState(draft.title);
  const [due, setDue] = useState(toKstInput(draft.dueAt));
  const [contactId, setContactId] = useState<number | "">(draft.contactId ?? "");
  const [busy, setBusy] = useState(false);

  const act = async (kind: "accept" | "dismiss") => {
    if (!nickname) return;
    setBusy(true);
    try {
      if (kind === "accept") {
        await acceptDraft(nickname, draft.id, {
          title: title.trim() || undefined,
          dueAt: fromKstInput(due) ?? undefined,
          contactId: contactId === "" ? undefined : contactId,
        });
        toast.show("내 마감에 추가했어요", "success");
      } else {
        await dismissDraft(nickname, draft.id);
      }
      await onChanged();
    } catch (err) {
      toast.show(formatApiError(err), "error");
      setBusy(false);
      if (err instanceof ApiClientError && (err.status === 404 || err.status === 409)) await onChanged();
    }
  };

  return (
    <article className="rs-draft">
      <blockquote className="rs-draft__quote">
        “{draft.quote}”<small>{draft.source === "kakao" ? "카톡" : "메일"}</small>
      </blockquote>
      <label className="rs-field">
        <span className="rs-field__label">할 일</span>
        <input className="rs-input rs-input--sm" value={title} onChange={(e) => setTitle(e.target.value)} />
      </label>
      <div className="rs-draft__row">
        <label className="rs-field">
          <span className="rs-field__label">마감</span>
          <input className="rs-input rs-input--sm" type="datetime-local" value={due} onChange={(e) => setDue(e.target.value)} />
        </label>
        <label className="rs-field">
          <span className="rs-field__label">준 사람</span>
          <select
            className="rs-input rs-input--sm"
            value={contactId}
            onChange={(e) => setContactId(e.target.value ? Number(e.target.value) : "")}
          >
            <option value="">{draft.contactName ?? "선택 안 함"}</option>
            {contacts.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="rs-draft__actions">
        <button type="button" className="rs-btn rs-btn--primary rs-btn--sm" disabled={busy || !title.trim() || !due} onClick={() => act("accept")}>
          추가
        </button>
        <button type="button" className="rs-btn rs-btn--ghost rs-btn--sm" disabled={busy} onClick={() => act("dismiss")}>
          무시
        </button>
      </div>
    </article>
  );
}
