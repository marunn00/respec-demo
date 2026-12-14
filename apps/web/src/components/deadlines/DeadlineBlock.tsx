"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useSession } from "@/components/shell/AppSession";
import { useToast } from "@/components/shell/Toast";
import { Icon } from "@/components/shell/Icon";
import { PetAvatar } from "@/components/shell/PetAvatar";
import { Skeleton } from "@/components/shell/Skeleton";
import { MeetingSheet } from "@/components/meeting/MeetingSheet";
import { createMailDraft, formatApiError, getStartSlots, startFocusSession, type DeadlineDto } from "@/lib/apiClient";
import { deadlineHeadline, formatKstDayTime, isMailRole, roleLabel, timeLeftLabel } from "./deadlineModel";
import type { DeadlinesState } from "./useDeadlines";

const FOCUS_MINUTES = 45;

function DeadlineRow({ d, state }: { d: DeadlineDto; state: DeadlinesState }) {
  const { nickname, pets } = useSession();
  const toast = useToast();
  const pet = pets.find((p) => p.id === d.petId) ?? null;
  const [busy, setBusy] = useState(false);
  const [slots, setSlots] = useState<string[] | null>(null);
  const [picking, setPicking] = useState(false);
  const [meeting, setMeeting] = useState(false);
  const overdue = d.hoursLeft <= 0;

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } catch (err) {
      toast.show(formatApiError(err), "error");
    } finally {
      setBusy(false);
    }
  };

  const togglePick = () =>
    run(async () => {
      if (!picking && !slots && nickname) setSlots((await getStartSlots(nickname, d.taskId)).slots);
      setPicking((v) => !v);
    });

  const focusDone = () =>
    run(async () => {
      if (!nickname) return;
      const { reward } = await startFocusSession(nickname, d.taskId, FOCUS_MINUTES);
      toast.show(`집중 완료! +${reward.points}P · XP +${reward.xp}${reward.warmup ? " (첫 집중 보너스)" : ""}${reward.leveledUp ? " · 레벨 업!" : ""}`, "success");
    });

  const mail = () =>
    run(async () => {
      if (!nickname || !d.contact) return;
      const draft = await createMailDraft(nickname, d.contact.id, { taskId: d.taskId, purpose: "extension" });
      window.location.href = draft.mailto;
    });

  return (
    <li className={`rs-dl__row${d.hoursLeft <= 24 ? " is-soon" : ""}`}>
      <div className="rs-dl__main">
        {pet ? (
          <PetAvatar genome={pet.genome} wearables={pet.wearables} category={pet.category} size={40} />
        ) : (
          <span className="rs-dl__avatar" aria-hidden>
            <Icon name="clock" size={20} />
          </span>
        )}
        <div className="rs-dl__text">
          <strong className="rs-dl__title">{d.title}</strong>
          <span className="rs-dl__meta">
            {d.contact ? `${d.contact.name} ${roleLabel(d.contact.role)}` : "내가 추가"}
            <em className="rs-dl__left">{timeLeftLabel(d.hoursLeft)}</em>
          </span>
        </div>
      </div>
      <div className="rs-dl__actions">
        {overdue ? (
          <span className="rs-badge">마감 지남</span>
        ) : (
          <>
            {d.startAt ? (
              <span className="rs-badge rs-badge--amber">시작 {formatKstDayTime(d.startAt)}</span>
            ) : (
              <button type="button" className="rs-btn rs-btn--primary rs-btn--sm" disabled={busy} onClick={() => run(() => state.start(d.taskId))}>
                시작
              </button>
            )}
            <button type="button" className="rs-btn rs-btn--soft rs-btn--sm" disabled={busy} aria-expanded={picking} onClick={togglePick}>
              시작 시간
            </button>
            <button type="button" className="rs-btn rs-btn--ghost rs-btn--sm" disabled={busy} onClick={focusDone}>
              45분 집중 기록
            </button>
          </>
        )}
        <button type="button" className="rs-btn rs-btn--soft rs-btn--sm" onClick={() => setMeeting(true)}>
          회의 잡기
        </button>
        {d.contact && isMailRole(d.contact.role) ? (
          <button type="button" className="rs-btn rs-btn--ghost rs-btn--sm" disabled={busy} onClick={mail}>
            메일 초안
          </button>
        ) : null}
      </div>
      {picking && !overdue ? (
        <div className="rs-chips rs-chips--wrap rs-dl__slots" role="group" aria-label="추천 시작 시간">
          {slots && slots.length ? (
            slots.map((s) => (
              <button
                key={s}
                type="button"
                className={`rs-chip${d.startAt === s ? " is-on" : ""}`}
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    await state.start(d.taskId, s);
                    setPicking(false);
                  })
                }
              >
                {formatKstDayTime(s)}
              </button>
            ))
          ) : (
            <span className="rs-help">추천할 시간이 없어요</span>
          )}
        </div>
      ) : null}
      {meeting ? <MeetingSheet deadline={d} onClose={() => setMeeting(false)} /> : null}
    </li>
  );
}

/** First block of Home: what is due this week, who handed it over, and how to start. */
export function DeadlineBlock({ state, limit, className }: { state: DeadlinesState; limit?: number; className?: string }) {
  const { deadlines, error, reload } = state;
  const list = deadlines ? (limit ? deadlines.slice(0, limit) : deadlines) : null;

  return (
    <section className={`rs-dl ${className ?? ""}`} aria-label="이번 주 마감">
      <div className="rs-dl__head">
        <h2>{deadlines ? deadlineHeadline(deadlines.length) : "이번 주 마감"}</h2>
        <Link href="/connect" className="rs-text-btn" data-interactive>
          연결 <Icon name="chevron" size={14} />
        </Link>
      </div>
      {error && !deadlines ? (
        <div className="rs-dl__state" role="alert">
          <span>마감을 불러오지 못했어요</span>
          <button type="button" className="rs-btn rs-btn--soft rs-btn--sm" onClick={() => void reload()}>
            다시 시도
          </button>
        </div>
      ) : !list ? (
        <div className="rs-dl__skel" aria-hidden>
          <Skeleton height={56} radius={16} />
          <Skeleton height={56} radius={16} />
        </div>
      ) : list.length === 0 ? (
        <div className="rs-dl__state">
          <span>LMS·카톡·메일을 연결하면 마감을 대신 챙겨 드려요</span>
          <Link href="/connect" className="rs-btn rs-btn--primary rs-btn--sm">
            마감 연결하기
          </Link>
        </div>
      ) : (
        <ul className="rs-dl__list">
          {list.map((d) => (
            <DeadlineRow key={d.taskId} d={d} state={state} />
          ))}
        </ul>
      )}
    </section>
  );
}

export function BriefCard({ state }: { state: DeadlinesState }) {
  const lines = state.brief?.lines ?? [];
  // the brief's own empty line ("오늘과 내일은 급한 마감이 없어…") only repeats the deadline card next to it
  if (!lines.length || (!state.brief?.deadlines?.length && !state.brief?.meetings?.length)) return null;
  return (
    <section className="rs-brief" aria-label="오늘의 브리핑">
      <span className="rs-brief__icon">
        <Icon name="sun" size={18} stroke={2} />
      </span>
      <ul>
        {lines.slice(0, 3).map((l, i) => (
          <li key={i}>{l}</li>
        ))}
      </ul>
    </section>
  );
}
