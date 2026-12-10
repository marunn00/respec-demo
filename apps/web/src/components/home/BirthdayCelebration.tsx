"use client";

import React, { useEffect, useState } from "react";
import { useSession } from "@/components/shell/AppSession";
import { PetAvatar } from "@/components/shell/PetAvatar";
import { haptic } from "@/components/shell/haptics";
import { useVillage } from "./VillageProvider";

/** Pure: is `now` (KST) the user's solar birthday? Lunar birthdays are not converted here. */
export function isBirthdayToday(birthDate: string | null | undefined, calendar: string | null | undefined, now: Date): boolean {
  if (!birthDate || calendar === "lunar") return false;
  const k = new Date(now.getTime() + 9 * 3600_000);
  const md = `${String(k.getUTCMonth() + 1).padStart(2, "0")}-${String(k.getUTCDate()).padStart(2, "0")}`;
  return birthDate.slice(5, 10) === md;
}

const CONFETTI = Array.from({ length: 18 }, (_, i) => i);

/** On the user's birthday the pets throw a small party once (tap anywhere to close). */
export function BirthdayCelebration() {
  const { user, pets, now, ready } = useSession();
  const village = useVillage();
  const [open, setOpen] = useState(false);
  const today = isBirthdayToday(user?.birthDate, user?.birthCalendar, now);
  const year = new Date(now.getTime() + 9 * 3600_000).getUTCFullYear();

  useEffect(() => {
    if (!ready || !today || !pets.length) return;
    const key = `respec.bday.${year}`;
    try {
      if (window.localStorage.getItem(key)) return;
      window.localStorage.setItem(key, "1");
    } catch {
      return;
    }
    setOpen(true);
    haptic("success");
    pets.forEach((p, i) => window.setTimeout(() => village.playReaction(p.id, "happy"), 300 + i * 250));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, today, pets.length, year]);

  if (!open || !user) return null;
  return (
    <div className="rs-bday" role="dialog" aria-modal="true" aria-label="생일 축하" onClick={() => setOpen(false)}>
      <div className="rs-bday__confetti" aria-hidden>
        {CONFETTI.map((i) => (
          <i key={i} style={{ "--i": i } as React.CSSProperties} />
        ))}
      </div>
      <div className="rs-bday__card">
        <div className="rs-bday__pets" aria-hidden>
          {pets.map((p) => (
            <PetAvatar key={p.id} genome={p.genome} wearables={p.wearables} category={p.category} size={72} animate state="happy" tile={false} />
          ))}
        </div>
        <h2>{user.nickname}님, 생일 축하해요!</h2>
        <p>{pets.map((p) => p.name).join(", ")} 모두 오늘을 기다렸어요. 오늘 하루는 마을이 조금 더 반짝여요.</p>
        <button type="button" className="rs-btn rs-btn--primary rs-btn--block" onClick={() => setOpen(false)}>
          고마워!
        </button>
      </div>
    </div>
  );
}
