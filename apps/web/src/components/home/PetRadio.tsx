"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useSession, useVillageName } from "@/components/shell/AppSession";
import { useSheets } from "@/components/shell/sheetsContext";
import { PetAvatar } from "@/components/shell/PetAvatar";
import { getPetDiary } from "@/lib/apiClient";
import type { PetDiaryEntryDto } from "@/lib/contracts";
import { buildRadioItems, type RadioItem } from "./radioModel";
import { isBirthdayToday } from "./BirthdayCelebration";

const PX_PER_SEC = 46;

function useReducedMotion(): boolean {
  const [rm, setRm] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (!mq) return;
    const on = () => setRm(mq.matches);
    on();
    mq.addEventListener?.("change", on);
    return () => mq.removeEventListener?.("change", on);
  }, []);
  return rm;
}

/**
 * 별숲 라디오: the pets' news drifting across the top of the screen like a radio ticker.
 * Shown where the side panel's news is not on screen (phones and tablets on 마을, or the panel folded).
 */
export function PetRadio({ className }: { className?: string }) {
  const village = useVillageName();
  const { nickname, user, pets, lifeStates, threads, now, lifeSeq } = useSession();
  const sheets = useSheets();
  const reduced = useReducedMotion();
  const [diary, setDiary] = useState<Record<number, PetDiaryEntryDto[] | null>>({});

  const lifeSeqKey = JSON.stringify(lifeSeq);
  useEffect(() => {
    if (!nickname || !pets.length) return;
    let cancelled = false;
    Promise.all(pets.map(async (p) => [p.id, await getPetDiary(nickname, p.id, 2).catch(() => null)] as const)).then((rows) => {
      if (!cancelled) setDiary(Object.fromEntries(rows));
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nickname, pets.length, lifeSeqKey]);

  // re-read the minute, not every second tick, so the ticker does not restart constantly
  const minute = Math.floor(now.getTime() / 60_000);
  const items = useMemo(
    () =>
      buildRadioItems({
        pets,
        lifeStates,
        threads,
        diary,
        now: new Date(minute * 60_000),
        birthdayOf: isBirthdayToday(user?.birthDate, user?.birthCalendar, new Date(minute * 60_000)) ? user?.nickname : null,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pets, lifeStates, threads, diary, minute, user?.birthDate, user?.birthCalendar, user?.nickname]
  );

  const [idx, setIdx] = useState(0);
  useEffect(() => {
    if (!reduced || items.length < 2) return;
    const id = window.setInterval(() => setIdx((i) => (i + 1) % items.length), 5000);
    return () => window.clearInterval(id);
  }, [reduced, items.length]);

  if (!items.length) return null;

  const chars = items.reduce((n, it) => n + it.text.length, 0);
  const seconds = Math.max(18, Math.round((chars * 13 + items.length * 60) / PX_PER_SEC));
  const label = items.map((i) => i.text).join(". ");

  const entry = (it: RadioItem, copy: number) => {
    const pet = pets.find((p) => p.id === it.petId);
    return (
      <button
        key={`${copy}-${it.key}`}
        type="button"
        className={`rs-radio__item is-${it.kind}`}
        tabIndex={copy === 0 ? 0 : -1}
        aria-hidden={copy === 0 ? undefined : true}
        onClick={() => (it.kind === "message" ? sheets.openChat(it.petId) : sheets.openPet(it.petId))}
      >
        {pet ? (
          <PetAvatar genome={pet.genome} wearables={pet.wearables} category={pet.category} size={20} tile={false} />
        ) : null}
        <span>{it.text}</span>
      </button>
    );
  };

  return (
    <aside className={`rs-radio ${className ?? ""}`} aria-label={`${village} 라디오: 펫 근황`} data-interactive>
      <span className="rs-radio__label" aria-hidden>
        <i className="rs-radio__dot" />
        <span className="rs-pixel">{village} 라디오</span>
      </span>
      <div className="rs-radio__window">
        {reduced ? (
          <div className="rs-radio__still" key={items[idx % items.length].key}>
            {entry(items[idx % items.length], 0)}
          </div>
        ) : (
          <div
            className="rs-radio__track"
            style={{ "--radio-dur": `${seconds}s` } as React.CSSProperties}
            title={label}
          >
            <div className="rs-radio__run">{items.map((it) => entry(it, 0))}</div>
            <div className="rs-radio__run" aria-hidden>
              {items.map((it) => entry(it, 1))}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
