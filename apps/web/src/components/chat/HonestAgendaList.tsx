"use client";

import React from "react";
import { useSession } from "@/components/shell/AppSession";
import { Icon } from "@/components/shell/Icon";
import { PetAvatar } from "@/components/shell/PetAvatar";
import { josa } from "@/components/shell/josa";
import {
  SLOT_LABEL,
  agendaTime,
  fallbackLifeState,
  formatKstTime,
  type AgentLifeState,
} from "@/components/home/homeModel";
import { categoryLabel } from "@/components/home/petColors";
import { AGENDA_STATUS_META, resolveAgendaStatus } from "./commitmentModel";
import styles from "./agentUi.module.css";

/** Honest AgendaList: renders AgendaStatus without ever marking missed/skipped/waiting items as done. */
export function HonestAgendaList({
  name,
  state,
  now,
}: {
  name: string;
  state: AgentLifeState | null;
  now: Date;
}) {
  const agenda = state?.agenda ?? [];
  const nextIdx = agenda.findIndex((a) => {
    const st = resolveAgendaStatus(a, now);
    return (st === "planned" || st === "waiting") && agendaTime(a.at, now) >= now.getTime() - 60_000;
  });

  return (
    <section className="rs-agenda" aria-label={`오늘 ${name}의 계획`}>
      <header className="rs-agenda__head">
        <h4>오늘 {name}의 계획</h4>
        {state?.lastAction?.source === "agent" ? <span className="rs-agenda__src">스스로 세운 계획</span> : null}
      </header>
      {agenda.length ? (
        <ol className="rs-agenda__list">
          {agenda.map((a, i) => {
            const st = resolveAgendaStatus(a, now);
            const meta = AGENDA_STATUS_META[st];
            const iconClass =
              st === "done"
                ? styles.agendaIconDone
                : st === "waiting" || i === nextIdx
                  ? styles.agendaIconWaiting
                  : st === "missed"
                    ? styles.agendaIconMissed
                    : st === "skipped"
                      ? styles.agendaIconSkipped
                      : "";
            const toneClass = styles[`tone_${meta.tone}`] ?? styles.tone_neutral;

            return (
              <li
                key={`${a.at}-${i}`}
                className={`${styles.agendaRow} ${st === "done" ? "is-done" : ""} ${i === nextIdx ? "is-next" : ""}`}
              >
                <span className={`${styles.agendaIcon} ${iconClass}`} aria-hidden>
                  {st === "done" ? <Icon name="check" size={12} stroke={3} /> : null}
                  {st === "waiting" ? <Icon name="clock" size={11} stroke={2.4} /> : null}
                  {st === "missed" ? "!" : null}
                  {st === "skipped" ? "–" : null}
                </span>
                <time>{formatKstTime(a.at)}</time>
                <span className="rs-agenda__intent">
                  {a.intent}
                  {a.why ? <small className="rs-agenda__why">왜? {a.why}</small> : null}
                </span>
                {st === "done" || st === "planned" ? null : <span className={`${styles.agendaStatusTag} ${toneClass}`}>{meta.label}</span>}
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="rs-agenda__empty">
          {state?.nextEvent
            ? `${formatKstTime(state.nextEvent.at)}에는 ${josa(SLOT_LABEL[state.nextEvent.slot], "이에요/예요")}. ${josa(name, "은/는")} 하루를 스스로 계획하는 중이에요.`
            : `${josa(name, "이/가")} 오늘 계획을 세우는 중이에요.`}
        </p>
      )}
    </section>
  );
}

/** Honest TodaySheet body used inside SheetsHost so TodaySheet also displays AgendaStatus accurately. */
export function HonestTodaySheetBody({ onPick }: { onPick: (petId: number) => void }) {
  const { pets, lifeStates, now } = useSession();
  return (
    <div className={`rs-today-sheet ${styles.todaySheetBody}`}>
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
                {agenda.slice(0, 4).map((a, i) => {
                  const st = resolveAgendaStatus(a, now);
                  const meta = AGENDA_STATUS_META[st];
                  const toneClass = styles[`tone_${meta.tone}`] ?? styles.tone_neutral;
                  return (
                    <li key={`${a.at}-${i}`} className={`${styles.agendaRow} ${st === "done" ? "is-done" : ""}`}>
                      <span
                        className={`${styles.agendaIcon} ${
                          st === "done"
                            ? styles.agendaIconDone
                            : st === "waiting"
                              ? styles.agendaIconWaiting
                              : st === "missed"
                                ? styles.agendaIconMissed
                                : ""
                        }`}
                        aria-hidden
                      >
                        {st === "done" ? <Icon name="check" size={12} stroke={3} /> : null}
                        {st === "missed" ? "!" : null}
                      </span>
                      <time>{formatKstTime(a.at)}</time>
                      <span className="rs-agenda__intent">
                        {a.intent}
                        {a.why ? <small className="rs-agenda__why">{a.why}</small> : null}
                      </span>
                      {st === "done" || st === "planned" ? null : <span className={`${styles.agendaStatusTag} ${toneClass}`}>{meta.label}</span>}
                    </li>
                  );
                })}
              </ol>
            ) : (
              <p className="rs-agenda__empty">
                {state.nextEvent
                  ? `다음 일과 ${formatKstTime(state.nextEvent.at)} ${SLOT_LABEL[state.nextEvent.slot]}`
                  : `${josa(pet.name, "이/가")} 아침 7시에 오늘 계획을 세울 거예요`}
              </p>
            )}
          </section>
        );
      })}
    </div>
  );
}
