"use client";

import React, { useState } from "react";
import type { CommitmentDto } from "@/lib/contracts";
import { Icon } from "@/components/shell/Icon";
import { formatKstTime } from "@/components/home/homeModel";
import { COMMITMENT_STATUS_META } from "./commitmentModel";
import styles from "./agentUi.module.css";

export function CommitmentCard({
  commitment,
  onAction,
}: {
  commitment: CommitmentDto;
  onAction: (commitmentId: number, action: "accept" | "snooze" | "cancel") => Promise<void>;
}) {
  const [busy, setBusy] = useState<"accept" | "snooze" | "cancel" | null>(null);
  const meta = COMMITMENT_STATUS_META[commitment.status];
  const toneClass = styles[`tone_${meta.tone}`] ?? styles.tone_neutral;

  const canAccept = commitment.status === "proposed";
  const canSnoozeOrCancel =
    commitment.status === "proposed" ||
    commitment.status === "accepted" ||
    commitment.status === "running" ||
    commitment.status === "waiting";

  const run = async (action: "accept" | "snooze" | "cancel") => {
    setBusy(action);
    try {
      await onAction(commitment.id, action);
    } finally {
      setBusy(null);
    }
  };

  return (
    <article className={styles.commitmentCard} aria-label={`약속: ${commitment.title}`}>
      <div className={styles.commitmentTop}>
        <div>
          <h5 className={styles.commitmentTitle}>{commitment.title}</h5>
          {commitment.goal ? <p className={styles.commitmentGoal}>{commitment.goal}</p> : null}
        </div>
        <span className={`${styles.statusBadge} ${toneClass}`}>
          {meta.honestDone ? <Icon name="check" size={12} stroke={2.5} /> : null}
          {meta.label}
        </span>
      </div>

      <div className={styles.commitmentMeta}>
        {commitment.progress ? (
          <span>
            진행 {commitment.progress.done}/{commitment.progress.target}
          </span>
        ) : null}
        {commitment.nextCheckAt && !meta.honestDone && canSnoozeOrCancel ? (
          <span>다음 확인 {formatKstTime(commitment.nextCheckAt)}</span>
        ) : null}
      </div>

      {commitment.status === "succeeded" && commitment.evidence ? (
        <div className={styles.evidenceBox}>
          <Icon name="check" size={13} stroke={2.4} />
          <span>확인 근거: {commitment.evidence}</span>
        </div>
      ) : null}

      {canAccept || canSnoozeOrCancel ? (
        <div className={styles.commitmentActions}>
          {canAccept ? (
            <button
              type="button"
              className={`${styles.actionBtn} ${styles.actionBtnPrimary}`}
              disabled={busy !== null}
              onClick={() => void run("accept")}
            >
              {busy === "accept" ? "수락 중…" : "약속하기"}
            </button>
          ) : null}
          {canSnoozeOrCancel ? (
            <>
              <button
                type="button"
                className={styles.actionBtn}
                disabled={busy !== null}
                onClick={() => void run("snooze")}
              >
                {busy === "snooze" ? "미루는 중…" : "조금 미루기"}
              </button>
              <button
                type="button"
                className={styles.actionBtn}
                disabled={busy !== null}
                onClick={() => void run("cancel")}
              >
                {busy === "cancel" ? "취소 중…" : "취소"}
              </button>
            </>
          ) : null}
        </div>
      ) : null}
    </article>
  );
}
