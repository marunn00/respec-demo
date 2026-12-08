"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { formatApiError, getPublicPoll, submitPublicPoll, type PublicPollDto } from "@/lib/apiClient";
import { formatKstDay, formatKstHm } from "@/components/deadlines/deadlineModel";

const storeKey = (token: string) => `respec.meet.${token}`;

function readStored(token: string): { name: string; editSecret?: string } | null {
  try {
    return JSON.parse(window.localStorage.getItem(storeKey(token)) ?? "null");
  } catch {
    return null;
  }
}

function groupByDay(slots: string[]): { day: string; slots: string[] }[] {
  const groups = new Map<string, string[]>();
  for (const s of slots) {
    const day = formatKstDay(s);
    groups.set(day, [...(groups.get(day) ?? []), s]);
  }
  return [...groups].map(([day, list]) => ({ day, slots: list }));
}

export default function MeetPage() {
  const params = useParams<{ token: string }>();
  const token = params.token;
  const [poll, setPoll] = useState<PublicPollDto | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [free, setFree] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const load = () => {
    setLoadError(null);
    getPublicPoll(token)
      .then(setPoll)
      .catch((err) => setLoadError(formatApiError(err)));
  };
  useEffect(load, [token]);
  useEffect(() => {
    const saved = readStored(token);
    if (saved?.name) setName(saved.name);
  }, [token]);

  const days = useMemo(() => (poll ? groupByDay(poll.slots) : []), [poll]);

  const toggle = (s: string) =>
    setFree((prev) => {
      const next = new Set(prev);
      if (next.has(s)) next.delete(s);
      else next.add(s);
      return next;
    });

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const trimmed = name.trim();
      const saved = readStored(token);
      const res = await submitPublicPoll(
        token,
        trimmed,
        poll ? poll.slots.filter((s) => free.has(s)) : [],
        saved?.name === trimmed ? saved.editSecret : undefined
      );
      try {
        window.localStorage.setItem(storeKey(token), JSON.stringify({ name: trimmed, editSecret: res.editSecret }));
      } catch {
        // the secret only enables editing later
      }
      setDone(true);
    } catch (err) {
      setError(formatApiError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="rs-meetpage">
      <div className="rs-meetpage__inner">
        {loadError ? (
          <div className="rs-empty" role="alert">
            <h3>투표를 열 수 없어요</h3>
            <p>{loadError}</p>
            <button type="button" className="rs-btn rs-btn--soft" onClick={load}>
              다시 시도
            </button>
          </div>
        ) : !poll ? (
          <p className="rs-loading-line" role="status">불러오는 중…</p>
        ) : done ? (
          <div className="rs-empty">
            <h3>고마워요! 시간을 전했어요</h3>
            <p>회의 시간이 정해지면 팀원이 알려 줄 거예요</p>
          </div>
        ) : poll.status === "confirmed" ? (
          <div className="rs-empty">
            <h3>이미 회의 시간이 정해졌어요</h3>
          </div>
        ) : (
          <>
            <header className="rs-meetpage__head">
              <h1>{poll.title}</h1>
              <p>가능한 {poll.durationMin}분 시간을 눌러 주세요. 로그인은 필요 없어요</p>
              {poll.responders.length || poll.appUsers ? (
                <small>
                  응답: {[...poll.responders, ...(poll.appUsers ? [`앱 사용자 ${poll.appUsers}명`] : [])].join(", ")}
                </small>
              ) : null}
            </header>
            <label className="rs-field">
              <span className="rs-field__label">내 이름</span>
              <input className="rs-input" value={name} maxLength={20} onChange={(e) => setName(e.target.value)} placeholder="예: 민준" />
            </label>
            {days.length === 0 ? <p className="rs-help">고를 수 있는 시간이 없어요</p> : null}
            {days.map((g) => (
              <section key={g.day} className="rs-meetpage__day" aria-label={g.day}>
                <h2>{g.day}</h2>
                <div className="rs-meetpage__grid">
                  {g.slots.map((s) => (
                    <button
                      key={s}
                      type="button"
                      className={`rs-meetpage__cell${free.has(s) ? " is-on" : ""}`}
                      aria-pressed={free.has(s)}
                      onClick={() => toggle(s)}
                    >
                      {formatKstHm(s)}
                    </button>
                  ))}
                </div>
              </section>
            ))}
            {error ? <p className="rs-help is-error" role="alert">{error}</p> : null}
            <button type="button" className="rs-btn rs-btn--primary rs-btn--block" disabled={busy || !name.trim()} onClick={submit}>
              {busy ? "보내는 중…" : free.size ? `가능한 시간 ${free.size}칸 보내기` : "가능한 시간 없음으로 보내기"}
            </button>
          </>
        )}
        <Link href="/" className="rs-meetpage__cta">
          내 펫 받기
        </Link>
      </div>
    </main>
  );
}
