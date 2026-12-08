"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { SajuV2Payload } from "@/lib/saju/view";
import { fetchSajuView, postSajuCompat, SAJU_ERROR_KO, type SajuViewKind } from "./api";
import { parseCompatBirthDate } from "./compatDate";
import { CompatReport } from "./CompatReport";
import { DaewoonTimeline } from "./DaewoonTimeline";
import { SajuChartCard } from "./SajuChartCard";
import { TodayFortuneCard } from "./TodayFortuneCard";
import s from "./saju.module.css";
import { LoadingLine } from "@/components/shell/Skeleton";
import { josa } from "@/components/shell/josa";

export type SajuPanelTab = "today" | "chart" | "daewoon" | "period" | "compat";
type Tab = SajuPanelTab;
/** Short labels for the v3 sheet (오늘 · 원국 · 대운 · 기간 · 궁합). */
const SHELL_TABS: Array<{ id: Tab; label: string }> = [
  { id: "today", label: "오늘" },
  { id: "chart", label: "원국" },
  { id: "daewoon", label: "대운" },
  { id: "period", label: "기간" },
  { id: "compat", label: "궁합" },
];
const TABS: Array<{ id: Tab; label: string }> = [
  { id: "today", label: "오늘의 운세" },
  { id: "chart", label: "내 원국" },
  { id: "daewoon", label: "대운" },
  { id: "period", label: "주간·월간·신년" },
  { id: "compat", label: "궁합" },
];
const AREA_KO: Record<string, string> = { wealth: "재물", love: "연애", study: "학업", health: "건강", social: "대인" };
const GENDER_KEY = "respec.saju.gender";

function readGender(): "M" | "F" | null {
  try {
    const v = window.localStorage.getItem(GENDER_KEY);
    return v === "M" || v === "F" ? v : null;
  } catch {
    return null;
  }
}

function MiniBars({ items, label }: { items: Array<{ key: string; label: string; value: number }>; label: string }) {
  return (
    <ul className={s.bars} aria-label={label}>
      {items.map((it) => (
        <li key={it.key} className={s.barRow}>
          <span>{it.label}</span>
          <span className={s.barTrack} role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={it.value} aria-label={`${it.label} ${it.value}점`}>
            <span className={s.barFill} style={{ width: `${it.value}%`, background: "var(--sj-accent)", display: "block" }} />
          </span>
          <span className={s.barValue}>{it.value}</span>
        </li>
      ))}
    </ul>
  );
}

export function SajuProPanel({
  nickname,
  petId,
  petName,
  initialTab = "today",
  tab: controlledTab,
  onTabChange,
  defaultGender = null,
  onGenderChosen,
  shell = false,
}: {
  nickname: string;
  petId: number;
  petName?: string;
  initialTab?: Tab;
  /** Controlled tab (v3 sheet keeps it in the URL). */
  tab?: Tab;
  onTabChange?: (tab: Tab) => void;
  /** From the user profile (User.gender). */
  defaultGender?: "M" | "F" | null;
  /** Called when the viewer picks a gender in the 대운 tab (the shell saves it to the profile). */
  onGenderChosen?: (g: "M" | "F") => void;
  /** v3 app-shell styling (sticky short tabs, sea-glass cards). */
  shell?: boolean;
}) {
  const [innerTab, setInnerTab] = useState<Tab>(initialTab);
  const tab = controlledTab ?? innerTab;
  const setTab = (t: Tab) => {
    setInnerTab(t);
    onTabChange?.(t);
  };
  const [views, setViews] = useState<Partial<Record<SajuViewKind, SajuV2Payload>>>({});
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [localGender, setGender] = useState<"M" | "F" | null>(null);
  const gender = localGender ?? defaultGender;
  const [compat, setCompat] = useState<SajuV2Payload | null>(null);
  const [target, setTarget] = useState({ name: "", date: "", hour: "" });

  // Legacy /hub panel remembers the choice per browser; the v3 sheet uses the profile (User.gender).
  useEffect(() => {
    if (!shell) setGender(readGender());
  }, [shell]);

  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, [nickname, petId]);

  const load = useCallback(
    async (kind: SajuViewKind, params: Record<string, string | number | undefined> = {}) => {
      setLoading(true);
      setError(null);
      try {
        if (kind === "today") {
          const fast = await fetchSajuView(nickname, petId, "today", params);
          if (!mountedRef.current) return;
          setViews((prev) => ({ ...prev, today: fast }));
          setLoading(false);
          void fetchSajuView(nickname, petId, "today", { narrate: 1, ...params })
            .then((rich) => {
              if (mountedRef.current) setViews((prev) => ({ ...prev, today: rich }));
            })
            .catch(() => {
              /* keep fast reading if Raon narration is slow/unavailable */
            });
          return;
        }
        const v = await fetchSajuView(nickname, petId, kind, params);
        if (!mountedRef.current) return;
        setViews((prev) => ({ ...prev, [kind]: v }));
      } catch (e) {
        if (!mountedRef.current) return;
        const code = e instanceof Error ? e.message : "error";
        setError(SAJU_ERROR_KO[code] ?? "사주를 불러오지 못했어요. 생일 정보를 확인해 주세요.");
      } finally {
        if (mountedRef.current) setLoading(false);
      }
    },
    [nickname, petId]
  );

  useEffect(() => {
    if (tab === "today" && !views.today) void load("today");
    if (tab === "chart" && !views.chart) void load("chart");
    if (tab === "daewoon" && gender && (!views.daewoon || views.daewoon.daewoon?.gender !== gender)) {
      void load("daewoon", { gender });
    }
    if (tab === "period" && !views.week) {
      void load("week");
      void load("month");
      void load("newyear");
    }
  }, [tab, gender, views, load]);

  const chooseGender = (g: "M" | "F") => {
    setGender(g);
    onGenderChosen?.(g);
    try {
      window.localStorage.setItem(GENDER_KEY, g);
    } catch {
      /* per-viewer convenience only */
    }
  };

  const submitCompat = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseCompatBirthDate(target.date);
    if (!parsed.ok) {
      setError(parsed.error);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const v = await postSajuCompat(nickname, petId, {
        targetName: target.name || undefined,
        targetBirthDate: parsed.iso,
        targetBirthHour: target.hour === "" ? null : Number(target.hour),
        narrate: true,
      });
      setCompat(v);
    } catch (err) {
      const code = err instanceof Error ? err.message : "error";
      setError(SAJU_ERROR_KO[code] ?? "궁합을 계산하지 못했어요.");
    } finally {
      setLoading(false);
    }
  };

  const week = views.week?.week;
  const month = views.month?.month;
  const newyear = views.newyear?.newyear;

  return (
    <div className={`${s.root} ${shell ? s.shell : ""}`}>
      <div className={s.tabs} role="tablist" aria-label="사주 메뉴">
        {(shell ? SHELL_TABS : TABS).map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            className={s.tab}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {error ? (
        <p className={s.muted} role="alert">
          {error}
        </p>
      ) : null}

      {tab === "today" ? (
        views.today?.today ? (
          <TodayFortuneCard today={views.today.today} petName={petName} petLine={views.today.narrative.text} />
        ) : (
          <>
            <LoadingLine text={`${josa(petName ?? "사주 펫", "이/가")} 기운을 읽는 중이에요`} />
            <div className={s.skeleton} aria-hidden />
          </>
        )
      ) : null}

      {tab === "chart" ? (
        views.chart ? (
          <>
            <SajuChartCard chart={views.chart.chart} />
            <p className={s.petSay}>
              <b>{petName ?? "사주 펫"}</b>
              {views.chart.narrative.text}
            </p>
          </>
        ) : (
          <>
            <LoadingLine text={`${josa(petName ?? "사주 펫", "이/가")} 기운을 읽는 중이에요`} />
            <div className={s.skeleton} aria-hidden />
          </>
        )
      ) : null}

      {tab === "daewoon" ? (
        <>
          {defaultGender && !localGender ? null : (
          <div className={s.card}>
            <div className={s.cardHead}>
              <p className={s.muted}>
                {defaultGender || localGender
                  ? "대운 방향 기준이에요. 나 탭 생일 정보에서도 바꿀 수 있어요."
                  : "대운은 성별에 따라 흐르는 방향이 달라요. 한 번만 골라 주세요."}
              </p>
              <div className={s.segment} role="group" aria-label="성별">
                <button type="button" aria-pressed={gender === "F"} onClick={() => chooseGender("F")}>
                  여
                </button>
                <button type="button" aria-pressed={gender === "M"} onClick={() => chooseGender("M")}>
                  남
                </button>
              </div>
            </div>
          </div>
          )}
          {gender && views.daewoon?.daewoon && views.daewoon.daewoon.gender === gender ? (
            <DaewoonTimeline daewoon={views.daewoon.daewoon} petLine={views.daewoon.narrative.text} />
          ) : gender ? (
            <>
            <LoadingLine text={`${josa(petName ?? "사주 펫", "이/가")} 기운을 읽는 중이에요`} />
            <div className={s.skeleton} aria-hidden />
          </>
          ) : null}
        </>
      ) : null}

      {tab === "period" ? (
        <div className={s.grid2}>
          <section className={s.card}>
            <p className={s.eyebrow}>이번 주</p>
            {week ? (
              <>
                <h3 className={s.title}>
                  주간 총운 {week.overall} · 최고의 날 {week.bestDay.date.slice(5)}
                </h3>
                <MiniBars
                  label="요일별 총운"
                  items={week.days.map((d) => ({ key: d.date, label: `${d.date.slice(5)} ${d.pillar}`, value: d.overall }))}
                />
              </>
            ) : (
              <div className={s.skeleton} />
            )}
          </section>
          <section className={s.card}>
            <p className={s.eyebrow}>이번 달</p>
            {month ? (
              <>
                <h3 className={s.title}>
                  {month.month}월 · {month.luck.pillar} 월운 · {month.overall}
                </h3>
                <MiniBars
                  label="이번 달 분야별"
                  items={Object.entries(month.scores).map(([k, v]) => ({ key: k, label: AREA_KO[k] ?? k, value: v }))}
                />
                <p className={s.muted}>좋은 날: {month.bestDays.map((d) => d.date.slice(5)).join(", ")}</p>
              </>
            ) : (
              <div className={s.skeleton} />
            )}
          </section>
          <section className={s.card}>
            <p className={s.eyebrow}>신년 운세</p>
            {newyear ? (
              <>
                <h3 className={s.title}>
                  {newyear.year}년 · {newyear.luck.pillar} 세운 · {newyear.overall}
                </h3>
                <MiniBars
                  label="월별 흐름"
                  items={newyear.months.map((m) => ({ key: String(m.month), label: `${m.month}월 ${m.pillar}`, value: m.overall }))}
                />
              </>
            ) : (
              <div className={s.skeleton} />
            )}
          </section>
        </div>
      ) : null}

      {tab === "compat" ? (
        <>
          <form className={`${s.card} ${s.form}`} onSubmit={submitCompat}>
            <label>
              이름(선택)
              <input className={s.input} value={target.name} maxLength={20} onChange={(e) => setTarget({ ...target, name: e.target.value })} />
            </label>
            <label>
              생년월일
              <input
                type="date"
                className={s.input}
                min="1900-01-01"
                max={new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10)}
                required
                value={target.date}
                onChange={(e) => setTarget({ ...target, date: e.target.value })}
              />
            </label>
            <label>
              태어난 시(모르면 비움)
              <select className={s.input} value={target.hour} onChange={(e) => setTarget({ ...target, hour: e.target.value })}>
                <option value="">모름</option>
                {Array.from({ length: 24 }, (_, h) => (
                  <option key={h} value={h}>
                    {h}시
                  </option>
                ))}
              </select>
            </label>
            <div style={{ display: "flex", alignItems: "end" }}>
              <button className={`${s.btn} ${s.full}`} style={{ width: "100%" }} type="submit" disabled={loading}>
                {loading ? "계산 중…" : "궁합 보기"}
              </button>
            </div>
          </form>
          {compat?.compat ? (
            <CompatReport compat={compat.compat} targetName={target.name || null} petLine={compat.narrative.text} />
          ) : null}
        </>
      ) : null}
    </div>
  );
}
