"use client";

import React, { useEffect, useState } from "react";
import { useToast } from "@/components/shell/Toast";
import {
  formatApiError,
  getStudyProfile,
  saveStudyProfile,
  type StudyProfileDto,
  type StudyProfileViewDto,
} from "@/lib/apiClient";

const DEFAULT: StudyProfileDto = { studyType: "steady", preferredSlot: "evening", blockMinutes: 45, examDates: [], isVacation: false };
const TYPES: [StudyProfileDto["studyType"], string][] = [["crammer", "벼락치기형"], ["steady", "꾸준형"], ["deep_focus", "몰입형"]];
const SLOTS: [StudyProfileDto["preferredSlot"], string][] = [["morning", "오전"], ["afternoon", "오후"], ["evening", "저녁"], ["night", "밤"]];
const BLOCKS: StudyProfileDto["blockMinutes"][] = [25, 45, 60, 90];
const MODE_KO = { exam_crunch: "시험 임박", vacation: "방학", regular: "평소" } as const;

export function StudyProfileSection({ nickname, petId }: { nickname: string; petId: number | null }) {
  const toast = useToast();
  const [profile, setProfile] = useState<StudyProfileDto>(DEFAULT);
  const [view, setView] = useState<StudyProfileViewDto | null>(null);
  const [exam, setExam] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (petId === null) return;
    let live = true;
    getStudyProfile(nickname, petId)
      .then((v) => {
        if (!live) return;
        setView(v);
        setProfile(v.profile ?? DEFAULT);
      })
      .catch((err) => toast.show(formatApiError(err), "error"));
    return () => {
      live = false;
    };
  }, [nickname, petId, toast]);

  const save = async (next: StudyProfileDto) => {
    if (petId === null) return;
    setProfile(next);
    setBusy(true);
    try {
      setView(await saveStudyProfile(nickname, petId, next));
    } catch (err) {
      toast.show(formatApiError(err), "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rs-card rs-connect__sec" aria-label="공부 리듬">
      <h2>공부 리듬</h2>
      <p className="rs-help">시작 시간 추천이 내 리듬에 맞춰져요</p>
      <div className="rs-chips rs-chips--wrap" role="group" aria-label="학습 성향">
        {TYPES.map(([v, label]) => (
          <button key={v} type="button" className={`rs-chip${profile.studyType === v ? " is-on" : ""}`} aria-pressed={profile.studyType === v} disabled={busy} onClick={() => save({ ...profile, studyType: v })}>
            {label}
          </button>
        ))}
      </div>
      <div className="rs-chips rs-chips--wrap" role="group" aria-label="집중 시간대">
        {SLOTS.map(([v, label]) => (
          <button key={v} type="button" className={`rs-chip${profile.preferredSlot === v ? " is-on" : ""}`} aria-pressed={profile.preferredSlot === v} disabled={busy} onClick={() => save({ ...profile, preferredSlot: v })}>
            {label}
          </button>
        ))}
      </div>
      <div className="rs-chips rs-chips--wrap" role="group" aria-label="집중 블록">
        {BLOCKS.map((m) => (
          <button key={m} type="button" className={`rs-chip${profile.blockMinutes === m ? " is-on" : ""}`} aria-pressed={profile.blockMinutes === m} disabled={busy} onClick={() => save({ ...profile, blockMinutes: m })}>
            {m}분
          </button>
        ))}
        <button type="button" className={`rs-chip${profile.isVacation ? " is-on" : ""}`} aria-pressed={profile.isVacation} disabled={busy} onClick={() => save({ ...profile, isVacation: !profile.isVacation })}>
          방학 중
        </button>
      </div>
      <div className="rs-connect__files">
        <input className="rs-input" type="date" aria-label="시험일" value={exam} onChange={(e) => setExam(e.target.value)} />
        <button type="button" className="rs-btn rs-btn--soft" disabled={busy || !exam || profile.examDates.includes(exam)} onClick={() => { void save({ ...profile, examDates: [...profile.examDates, exam].sort() }); setExam(""); }}>
          시험일 추가
        </button>
      </div>
      {profile.examDates.length ? (
        <div className="rs-chips rs-chips--wrap">
          {profile.examDates.map((d) => (
            <button key={d} type="button" className="rs-chip is-on" disabled={busy} aria-label={`${d} 시험일 빼기`} onClick={() => save({ ...profile, examDates: profile.examDates.filter((x) => x !== d) })}>
              {d} ✕
            </button>
          ))}
        </div>
      ) : null}
      {view ? (
        <p className="rs-help">
          지금은 <span className="rs-badge">{MODE_KO[view.mode]}</span> 모드 · 한 번에 {view.recommendedMinutes}분 집중을 추천해요
        </p>
      ) : null}
    </section>
  );
}
