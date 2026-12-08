"use client";

import React, { useEffect, useState } from "react";
import { useSession } from "@/components/shell/AppSession";
import { BottomSheet } from "@/components/shell/BottomSheet";
import { PetAvatar } from "@/components/shell/PetAvatar";
import { useToast } from "@/components/shell/Toast";
import { enablePush } from "@/lib/pwa/push";
import { isStandalone, readPwaEnv, shouldShowPushPrompt } from "@/lib/pwa/installPrompt";

const ASKED = "respec.pushAsked";

/**
 * UX §3: installed app + permission "default" + at least one pet → 2 s after entering the village the
 * pet asks (35% sheet). requestPermission runs only inside the "좋아" tap. Never asks twice.
 */
export function PushSoftAsk() {
  const { nickname, pets } = useSession();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const pet = pets[0] ?? null;

  useEffect(() => {
    if (!nickname || pets.length === 0) return;
    let asked = false;
    try {
      asked = window.localStorage.getItem(ASKED) === "1";
    } catch {
      asked = true;
    }
    if (asked || !isStandalone() || !shouldShowPushPrompt(readPwaEnv())) return;
    const t = window.setTimeout(() => setOpen(true), 2000);
    return () => window.clearTimeout(t);
  }, [nickname, pets.length]);

  const done = () => {
    try {
      window.localStorage.setItem(ASKED, "1");
    } catch {
      // ignore
    }
    setOpen(false);
  };

  if (!pet) return null;

  return (
    <BottomSheet open={open} onClose={done} snaps={[0.35]} ariaLabel="알림 요청">
      <div className="rs-softask">
        <div className="rs-softask__msg">
          <PetAvatar genome={pet.genome} wearables={pet.wearables} category={pet.category} size={44} animate />
          <div className="rs-bubble rs-bubble--pet">
            <span className="rs-pixel">내가 아침이나 점심때 먼저 연락해도 돼?</span>
          </div>
        </div>
        <button
          type="button"
          className="rs-btn rs-btn--primary rs-btn--block"
          disabled={busy}
          onClick={async () => {
            if (!nickname) return;
            setBusy(true);
            try {
              const r = await enablePush(nickname);
              if (r === "subscribed") toast.show(`${pet.name}: 고마워. 밤 11시부터 아침 7시까진 조용히 있을게`, "success");
            } finally {
              setBusy(false);
              done();
            }
          }}
        >
          좋아, 알림 켤게
        </button>
        <button type="button" className="rs-btn rs-btn--ghost rs-btn--block" onClick={done}>
          지금은 괜찮아
        </button>
      </div>
    </BottomSheet>
  );
}
