"use client";

import React from "react";
import { useSession } from "@/components/shell/AppSession";
import { PetAvatar } from "@/components/shell/PetAvatar";
import { josa } from "@/components/shell/josa";
import { Icon } from "@/components/shell/Icon";
import { fallbackLifeState, formatKstTime, SLOT_LABEL } from "./homeModel";
import { categoryLabel } from "./petColors";
import { RitualCard } from "@/components/game/RitualCard";

/** H4 오늘 시트: daily rituals + every pet's plan for today, grouped by pet. */
export function TodaySheetBody({ onPick }: { onPick: (petId: number) => void }) {
  const { pets, lifeStates, now } = useSession();
  return (
    <div className="rs-today-sheet">
      <RitualCard compact />
      {pets.map((pet) => {
        const state = lifeStates[pet.id] ?? fallbackLifeState(pet, now);
        const agenda = state.agenda ?? [];
        return (
          <section key={pet.id} className="rs-today-sheet__pet">
            <button type="button" className="rs-today-sheet__head" onClick={() => onPick(pet.id)}>
              <PetAvatar genome={pet.genome} wearables={pet.wearables} category={pet.category} size={36} />
              <strong className="rs-pixel">{pet.name}</strong>
              <small>{categoryLabel(pet.category)}</small>
              <Icon name="chevron" size={16} className="rs-row__chev" />
            </button>
            {agenda.length ? (
              <ol className="rs-agenda__list">
                {agenda.slice(0, 4).map((a, i) => (
                  <li key={`${a.at}-${i}`} className={a.done ? "is-done" : ""}>
                    <span className="rs-agenda__check" aria-hidden>
                      {a.done ? <Icon name="check" size={12} stroke={3} /> : null}
                    </span>
                    <time>{formatKstTime(a.at)}</time>
                    <span className="rs-agenda__intent">
                      {a.intent}
                      {a.why ? <small className="rs-agenda__why">{a.why}</small> : null}
                    </span>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="rs-agenda__empty">
                {state.nextEvent
                  ? `다음 일과 · ${formatKstTime(state.nextEvent.at)} ${SLOT_LABEL[state.nextEvent.slot]}`
                  : `${josa(pet.name, "이/가")} 아침 7시에 오늘 계획을 세울 거예요`}
              </p>
            )}
          </section>
        );
      })}
    </div>
  );
}
