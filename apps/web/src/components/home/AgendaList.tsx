"use client";

import React from "react";
import { Icon } from "@/components/shell/Icon";
import { josa } from "@/components/shell/josa";
import { agendaTime, formatKstTime, SLOT_LABEL, type AgentLifeState } from "./homeModel";

/** "오늘 ○○의 계획" — the pet's own plan for the day (spec §10.3). Falls back to its routine. */
export function AgendaList({ name, state, now }: { name: string; state: AgentLifeState | null; now: Date }) {
  const agenda = state?.agenda ?? [];
  const nextIdx = agenda.findIndex((a) => !a.done && agendaTime(a.at, now) >= now.getTime() - 60_000);

  return (
    <section className="rs-agenda" aria-label={`오늘 ${name}의 계획`}>
      <header className="rs-agenda__head">
        <h4>오늘 {name}의 계획</h4>
        {state?.lastAction ? (
          <span className="rs-agenda__src">{state.lastAction.source === "agent" ? "스스로 세운 계획" : "기본 일과"}</span>
        ) : null}
      </header>
      {agenda.length ? (
        <ol className="rs-agenda__list">
          {agenda.map((a, i) => (
            <li key={`${a.at}-${i}`} className={`${a.done ? "is-done" : ""} ${i === nextIdx ? "is-next" : ""}`}>
              <span className="rs-agenda__check" aria-hidden>
                {a.done ? <Icon name="check" size={12} stroke={3} /> : null}
              </span>
              <time>{formatKstTime(a.at)}</time>
              <span className="rs-agenda__intent">
                {a.intent}
                {a.why ? <small className="rs-agenda__why">왜? {a.why}</small> : null}
              </span>
              {a.done ? <span className="sr-only">완료</span> : null}
            </li>
          ))}
        </ol>
      ) : (
        <p className="rs-agenda__empty">
          {state?.nextEvent
            ? `${formatKstTime(state.nextEvent.at)}에 ${SLOT_LABEL[state.nextEvent.slot]} 시간이에요. ${josa(name, "은/는")} 하루를 스스로 계획하는 중이에요.`
            : `${josa(name, "이/가")} 오늘 계획을 세우는 중이에요.`}
        </p>
      )}
    </section>
  );
}

export function Meter({ label, value, tone }: { label: string; value: number; tone: "brand" | "accent" }) {
  const v = Math.max(0, Math.min(100, Math.round(value)));
  return (
    <div className="rs-meter">
      <span className="rs-meter__label">{label}</span>
      <span className="rs-meter__track" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={v} aria-label={label}>
        <span className={`rs-meter__fill rs-meter__fill--${tone}`} style={{ width: `${v}%` }} />
      </span>
      <span className="rs-meter__num">{v}</span>
    </div>
  );
}
