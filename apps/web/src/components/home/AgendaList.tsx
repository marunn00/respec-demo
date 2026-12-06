"use client";

import React from "react";
import { HonestAgendaList } from "@/components/chat/HonestAgendaList";
import type { AgentLifeState } from "./homeModel";

/** "오늘 ○○의 계획" — displays honest AgendaStatus (done/waiting/planned/skipped/missed). */
export function AgendaList({ name, state, now }: { name: string; state: AgentLifeState | null; now: Date }) {
  return <HonestAgendaList name={name} state={state} now={now} />;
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
