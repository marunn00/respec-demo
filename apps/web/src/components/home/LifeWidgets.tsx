"use client";

import React from "react";
import type { PetActivityDto, PetNeedsDto } from "@/lib/contracts";
import { Skeleton } from "@/components/shell/Skeleton";
import { josa } from "@/components/shell/josa";
import { useDiary } from "@/hooks/useDiary";
import { activityLine, diaryTime, needBars, todaysDiary } from "./lifeModel";

/** "지금 하는 일" row: label + time left. Renders nothing when there is no live activity. */
export function ActivityNow({ activity, now }: { activity: PetActivityDto | null | undefined; now: Date }) {
  const line = activityLine(activity, now);
  if (!line) return null;
  return (
    <div className="rs-activity" aria-live="polite">
      <span className="rs-activity__kicker">지금 하는 일</span>
      <span className="rs-activity__label">
        <i className="rs-activity__pulse" aria-hidden />
        {line.label}
        {line.left ? <em> · {line.left}</em> : null}
      </span>
      {activity?.thought ? <span className="rs-activity__thought rs-pixel">“{activity.thought}”</span> : null}
    </div>
  );
}

/** Compact needs: 배부름 · 기운 · 재미 · 어울림. Low values are shown softly, never as alarms. */
export function NeedsBars({ needs }: { needs: PetNeedsDto | null | undefined }) {
  const bars = needBars(needs);
  if (!bars) return null;
  return (
    <div className="rs-needs" role="list" aria-label="펫의 상태">
      {bars.map((b) => (
        <div key={b.key} className={`rs-need ${b.soft ? "is-soft" : ""}`} role="listitem" aria-label={`${b.label} ${b.value}`}>
          <span className="rs-need__label">{b.label}</span>
          <span className="rs-need__track">
            <span className={`rs-need__fill rs-need__fill--${b.key}`} style={{ width: `${b.value}%` }} />
          </span>
        </div>
      ))}
    </div>
  );
}

/** "오늘 ○○의 하루": today's diary, newest first. Hidden entirely until the diary endpoint exists. */
export function DiaryFeed({ petId, petName, now, max = 6 }: { petId: number; petName: string; now: Date; max?: number }) {
  const diary = useDiary(petId);
  if (diary.status === "unavailable") return null;
  return (
    <section className="rs-diary" aria-label={`오늘 ${petName}의 하루`}>
      <h4>오늘 {petName}의 하루</h4>
      {diary.status === "loading" ? (
        <div className="rs-diary__skel">
          <Skeleton width="80%" height={13} />
          <Skeleton width="64%" height={13} />
          <Skeleton width="72%" height={13} />
        </div>
      ) : (
        (() => {
          const entries = todaysDiary(diary.entries, now).slice(0, max);
          if (!entries.length) {
            return <p className="rs-diary__empty">{josa(petName, "은/는")} 오늘 아직 조용히 지내고 있어요</p>;
          }
          return (
            <ol className="rs-diary__list">
              {entries.map((e) => (
                <li key={e.id}>
                  <time>{diaryTime(e.at)}</time>
                  <span>{e.text}</span>
                </li>
              ))}
            </ol>
          );
        })()
      )}
    </section>
  );
}
