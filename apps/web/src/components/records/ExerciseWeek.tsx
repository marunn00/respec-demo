"use client";

/**
 * Ported from eunji's exercise-pet prototype (branch eunji, docs/prototypes/exercise-pet).
 * 기록 탭의 운동 칸: 이번 주 링(한 횟수 / 목표 횟수) + 연속 주 + 지난 2주 칸. 연속은 '주'로 센다.
 */
import React, { useEffect, useState } from "react";
import { getExerciseCalendarApi, getExerciseToday, type ExerciseHomeDto } from "@/lib/apiClient";
import type { PetSummary } from "@/lib/pets";
import { useSession } from "@/components/shell/AppSession";
import { useSheets } from "@/components/shell/sheetsContext";
import { Icon } from "@/components/shell/Icon";
import { PetAvatar } from "@/components/shell/PetAvatar";
import { josa } from "@/components/shell/josa";

const DOW = ["월", "화", "수", "목", "금", "토", "일"];

export function ExerciseWeek({ pet }: { pet: PetSummary }) {
  const { nickname, lastEvent } = useSession();
  const sheets = useSheets();
  const [home, setHome] = useState<ExerciseHomeDto | null>(null);
  const [cells, setCells] = useState<{ date: string; state: string; today: boolean; future: boolean }[] | null>(null);
  const tick = lastEvent && lastEvent.type === "pet_progressed" ? lastEvent : null;

  useEffect(() => {
    if (!nickname) return;
    let cancelled = false;
    void getExerciseToday(nickname, pet.id)
      .then(async (r) => {
        if (cancelled) return;
        setHome(r.today);
        if (!r.today.needsSetup) {
          const c = await getExerciseCalendarApi(nickname, pet.id, 2);
          if (!cancelled) setCells(c.calendar.cells);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [nickname, pet.id, tick]);

  if (!home) return null;
  if (home.needsSetup) {
    return (
      <section className="rs-card rs-empty-card">
        <PetAvatar genome={pet.genome} category="exercise" size={56} animate />
        <div>
          <h3>같이 할 운동을 정해 주세요</h3>
          <p>탭 세 번이면 {josa(pet.name, "이/가")} 이번 주 횟수를 같이 세요.</p>
        </div>
        <button type="button" className="rs-btn rs-btn--soft rs-btn--sm" onClick={() => sheets.openPanel("exercise", pet.id)}>
          정하기
        </button>
      </section>
    );
  }
  const w = home.week;
  const pct = w.target > 0 ? Math.min(1, w.done / w.target) : 1;
  const c = 2 * Math.PI * 52;
  return (
    <section className="rs-section">
      <div className="rs-section__head">
        <h2>{josa(pet.name, "와/과")} 운동</h2>
        <button type="button" className="rs-text-btn" onClick={() => sheets.openPanel("exercise", pet.id)}>
          자세히 <Icon name="chevron" size={14} />
        </button>
      </div>
      <div className="rs-ring-card">
        <svg className="rs-ring" viewBox="0 0 120 120" role="img" aria-label={`이번 주 ${w.done}번 / ${w.target}번`}>
          <circle className="rs-ring__track" cx="60" cy="60" r={52} strokeWidth={11} />
          <circle
            className="rs-ring__arc"
            style={{ stroke: "var(--exercise)", opacity: pct > 0 ? 1 : 0 }}
            cx="60"
            cy="60"
            r={52}
            strokeWidth={11}
            strokeDasharray={`${c * pct} ${c}`}
            transform="rotate(-90 60 60)"
          />
        </svg>
        <div className="rs-ring-card__legend">
          <span className="rs-ring-card__status">{w.target === 0 ? "이번 주는 푹 쉬어요" : w.done >= w.target ? "이번 주를 채웠어요" : "이번 주 같이 움직이는 중"}</span>
          <div className="rs-ring-card__row">
            <i style={{ background: "var(--exercise)" }} />
            <span>
              <strong>{w.done}</strong> / {w.target}번{w.sick ? ` · 아파서 ${w.sick}번 줄임` : ""}
            </span>
          </div>
          <div className="rs-ring-card__row">
            <i style={{ background: "color-mix(in srgb, var(--exercise) 40%, transparent)" }} />
            <span>{home.streakWeeks ? <><strong>{home.streakWeeks}</strong>주 연속</> : "연속은 주 단위로 세요"}</span>
          </div>
        </div>
      </div>
      {cells ? (
        <div className="rs-card" style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 5 }} aria-label="최근 2주 운동">
          {DOW.map((d) => (
            <span key={d} style={{ textAlign: "center", fontSize: 11, color: "var(--muted)" }}>
              {d}
            </span>
          ))}
          {cells.map((x) => (
            <span key={x.date} title={x.date} style={{ textAlign: "center", fontSize: 11, color: "var(--muted)" }}>
              <i
                style={{
                  display: "block",
                  height: 22,
                  marginBottom: 2,
                  borderRadius: 6,
                  opacity: x.future ? 0.35 : 1,
                  border: x.today ? "1.5px solid var(--accent, #f3c15a)" : "1.5px solid transparent",
                  background:
                    x.state === "main"
                      ? "var(--exercise)"
                      : x.state === "planB"
                        ? "color-mix(in srgb, var(--exercise) 40%, transparent)"
                        : x.state === "sick"
                          ? "color-mix(in srgb, var(--danger) 45%, transparent)"
                          : "var(--surface-2)",
                }}
              />
              {Number(x.date.slice(8))}
            </span>
          ))}
        </div>
      ) : null}
    </section>
  );
}
