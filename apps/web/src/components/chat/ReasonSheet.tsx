"use client";

import React, { useState } from "react";
import { formatApiError, quietPetIntent } from "@/lib/apiClient";
import type { PetSummary } from "@/lib/pets";
import { BottomSheet } from "@/components/shell/BottomSheet";
import { useSession } from "@/components/shell/AppSession";
import { useToast } from "@/components/shell/Toast";
import { josa } from "@/components/shell/josa";
import { useLifeState } from "@/hooks/useLifeState";
import type { ChatItem } from "./chatModel";

const DAILY_LIMIT = 4;

/**
 * H5 이유 시트 (UX §4.3): why the pet reached out, today's contact count, and "이런 연락 줄이기"
 * (mutes that intent for 3 days through POST /api/pets/[id]/quiet). Stacks on top of the chat sheet.
 */
export function ReasonSheet({ pet, item, onClose }: { pet: PetSummary; item: ChatItem | null; onClose: () => void }) {
  const { nickname } = useSession();
  const life = useLifeState(pet.id);
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const canQuiet = Boolean(item?.intent);

  return (
    <BottomSheet open={Boolean(item)} onClose={onClose} snaps={[0.35, 0.6]} ariaLabel="연락한 이유" className="rs-sheet--reason">
      {item ? (
        <div className="rs-reason">
          <h3>{josa(pet.name, "이/가")} 연락한 이유</h3>
          <p className="rs-reason__body">{item.reason}</p>
          <p className="rs-reason__meta">
            {item.reasonSource === "agent" ? "스스로 세운 계획이에요" : "정해 둔 약속에 따라 연락했어요"}
            {life ? ` · 오늘 연락 ${Math.min(life.contactsToday, DAILY_LIMIT)}/${DAILY_LIMIT}번` : ""}
          </p>
          <div className="rs-reason__actions">
            {canQuiet ? (
              <button
                type="button"
                className="rs-btn rs-btn--soft rs-btn--block"
                disabled={busy}
                onClick={async () => {
                  if (!nickname || !item.intent) return;
                  setBusy(true);
                  try {
                    const ok = await quietPetIntent(nickname, pet.id, item.intent, 3);
                    toast.show(ok ? "3일 동안 이런 연락을 줄일게요" : "지금은 줄일 수 없어요. 잠시 뒤 다시 시도해 주세요", ok ? "success" : "error");
                    if (ok) onClose();
                  } catch (err) {
                    toast.show(formatApiError(err), "error");
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                {busy ? "줄이는 중…" : "이런 연락 줄이기"}
              </button>
            ) : null}
            <button type="button" className="rs-btn rs-btn--primary rs-btn--block" onClick={onClose}>
              괜찮아
            </button>
          </div>
        </div>
      ) : null}
    </BottomSheet>
  );
}
