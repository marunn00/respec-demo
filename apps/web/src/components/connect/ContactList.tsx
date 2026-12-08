"use client";

import React, { useState } from "react";
import { useSession } from "@/components/shell/AppSession";
import { useToast } from "@/components/shell/Toast";
import { ROLE_LABEL, isMailRole } from "@/components/deadlines/deadlineModel";
import { createMailDraft, formatApiError, updateContact, type ContactDto, type ContactRole } from "@/lib/apiClient";

const ROLES = Object.keys(ROLE_LABEL) as ContactRole[];

export function ContactList({ contacts, onChanged }: { contacts: ContactDto[]; onChanged: () => Promise<void> }) {
  const { nickname } = useSession();
  const toast = useToast();
  const [busyId, setBusyId] = useState<number | null>(null);

  const guard = async (id: number, fn: () => Promise<void>) => {
    setBusyId(id);
    try {
      await fn();
    } catch (err) {
      toast.show(formatApiError(err), "error");
    } finally {
      setBusyId(null);
    }
  };

  if (contacts.length === 0) {
    return <p className="rs-help">LMS를 연결하면 과목별 교수님이, 카톡·메일에서는 보낸 사람이 여기에 모여요</p>;
  }

  return (
    <ul className="rs-contacts">
      {contacts.map((c) => (
        <li key={c.id} className="rs-contacts__row">
          <strong className="rs-contacts__name">{c.name}</strong>
          <select
            className="rs-input rs-input--sm"
            aria-label={`${c.name} 역할`}
            value={c.role}
            disabled={busyId === c.id}
            onChange={(e) =>
              guard(c.id, async () => {
                if (!nickname) return;
                await updateContact(nickname, c.id, { role: e.target.value as ContactRole });
                await onChanged();
              })
            }
          >
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {ROLE_LABEL[r]}
              </option>
            ))}
          </select>
          {isMailRole(c.role) ? (
            <button
              type="button"
              className="rs-btn rs-btn--soft rs-btn--sm"
              disabled={busyId === c.id}
              onClick={() =>
                guard(c.id, async () => {
                  if (!nickname) return;
                  const draft = await createMailDraft(nickname, c.id, { purpose: "question" });
                  window.location.href = draft.mailto;
                })
              }
            >
              메일 초안
            </button>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
