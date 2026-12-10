"use client";

/**
 * Ported from LeesuY008(이수용)'s study-pet MVP (branch LEESUYONG, study-pet/apps/web/src/components/Teacher.tsx).
 * 미니 선생님 모드: 마일스톤 하나, 질문 하나. 펫이 학생, 내가 선생님.
 * Their <dialog> becomes an in-sheet modal panel (the bottom sheet already owns the top layer).
 */
import React, { useEffect, useRef, useState } from "react";
import {
  formatApiError,
  studyTeacherAnswer,
  studyTeacherObjection,
  studyTeacherStart,
  type StudySourceDto,
  type StudyTeacherJudgeDto,
} from "@/lib/apiClient";
import type { PetSummary } from "@/lib/pets";
import { PetAvatar } from "@/components/shell/PetAvatar";
import { JudgeBadge } from "./JudgeBadge";
import { VERDICT, moodToAnim } from "./studyModel";
import styles from "./studySheet.module.css";

const VERDICT_CLASS = {
  correct: styles.verdictCorrect,
  partial: styles.verdictPartial,
  wrong: styles.verdictWrong,
  unsure: styles.verdictUnsure,
} as const;

export function StudyTeacher({
  nickname,
  pet,
  stage,
  sessionId,
  onClose,
}: {
  nickname: string;
  pet: PetSummary;
  stage: number;
  sessionId: number;
  onClose: () => void;
}) {
  const [q, setQ] = useState<{ question: string; unitTitle: string | null; source: StudySourceDto } | null>(null);
  const [answer, setAnswer] = useState("");
  const [result, setResult] = useState<StudyTeacherJudgeDto | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [objected, setObjected] = useState(false);
  const panelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    panelRef.current?.focus();
    setBusy(true);
    studyTeacherStart(nickname, pet.id, sessionId)
      .then(setQ)
      .catch((e) => setErr(formatApiError(e) || "질문을 만들지 못했어요."))
      .finally(() => setBusy(false));
  }, [nickname, pet.id, sessionId]);

  const submit = async () => {
    setBusy(true);
    setErr(null);
    try {
      setResult(await studyTeacherAnswer(nickname, pet.id, sessionId, answer.trim()));
    } catch (e) {
      setErr(formatApiError(e) || "확인하지 못했어요.");
    } finally {
      setBusy(false);
    }
  };

  const object = async () => {
    try {
      await studyTeacherObjection(nickname, pet.id, sessionId);
      setObjected(true);
    } catch (e) {
      setErr(formatApiError(e) || "이의를 남기지 못했어요.");
    }
  };

  const shown = result ? (objected ? "unsure" : result.verdict) : null;
  const mood = shown ? VERDICT[shown].mood : busy ? "thinking" : "curious";

  return (
    <div
      ref={panelRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-labelledby="study-teacher-title"
      className={styles.teacher}
      onKeyDown={(e) => {
        if (e.key === "Escape") onClose();
      }}
    >
      <div className={styles.cardHeader}>
        <h3 id="study-teacher-title" className={styles.title}>
          미니 선생님 모드
        </h3>
        <button type="button" className="rs-btn rs-btn--ghost rs-btn--sm" onClick={onClose}>
          닫기
        </button>
      </div>
      <div className={styles.petRow}>
        <PetAvatar genome={pet.genome} wearables={pet.wearables} formStage={stage} category="study" size={72} state={moodToAnim(mood)} animate alt={`${pet.name}(학생)`} />
        <div>
          {q ? (
            <div className={styles.speech}>
              <p>{q.question}</p>
              <JudgeBadge source={q.source} />
            </div>
          ) : busy ? (
            <p className={styles.mutedNote}>펫이 질문을 만드는 중…</p>
          ) : null}
        </div>
      </div>

      {q && !result ? (
        <>
          <label className={styles.fieldLabel}>
            선생님(나)의 설명
            <textarea className={styles.input} rows={4} maxLength={600} value={answer} onChange={(e) => setAnswer(e.target.value)} />
          </label>
          <button type="button" className="rs-btn rs-btn--primary" disabled={busy || !answer.trim()} onClick={() => void submit()}>
            {busy ? "펫이 듣는 중…" : "가르쳐 주기"}
          </button>
        </>
      ) : null}

      {result && shown ? (
        <div className={styles.diag}>
          <p className={`${styles.verdict} ${VERDICT_CLASS[shown]}`}>판정: {VERDICT[shown].label}</p>
          <JudgeBadge source={result.source} />
          <p className={styles.mutedNote} style={{ color: "var(--ink)" }}>{result.reply}</p>
          {result.missing ? <p className={styles.mutedNote}>빠진 핵심: {result.missing}</p> : null}
          {result.correction ? <p className={styles.mutedNote}>바른 설명: {result.correction}</p> : null}
          {result.verdict === "partial" || result.verdict === "wrong" || result.verdict === "unsure" ? (
            <p className={styles.mutedNote}>다시 볼 곳: {result.unitTitle} 단원</p>
          ) : null}
          {!objected && result.verdict !== "unsure" ? (
            <button type="button" className="rs-btn rs-btn--ghost rs-btn--sm" onClick={() => void object()}>
              이의 있어요
            </button>
          ) : null}
          {objected ? <p className={styles.mutedNote}>&quot;확인 필요&quot;로 바꿨어요. 점수에는 넣지 않아요.</p> : null}
        </div>
      ) : null}

      {err ? (
        <p className={styles.errorNote} role="alert">
          {err}
        </p>
      ) : null}
    </div>
  );
}
