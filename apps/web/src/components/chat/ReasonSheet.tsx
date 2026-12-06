"use client";

import React, { useEffect, useState } from "react";
import type { DecisionReceiptDto } from "@/lib/contracts";
import { formatApiError } from "@/lib/apiClient";
import type { PetSummary } from "@/lib/pets";
import { BottomSheet } from "@/components/shell/BottomSheet";
import { useSession } from "@/components/shell/AppSession";
import { Icon } from "@/components/shell/Icon";
import { Skeleton } from "@/components/shell/Skeleton";
import { useToast } from "@/components/shell/Toast";
import { josa } from "@/components/shell/josa";
import { formatKstTime } from "@/components/home/homeModel";
import { useLifeState } from "@/hooks/useLifeState";
import type { ChatItem } from "./chatModel";
import { RESULT_STATUS_LABEL } from "./commitmentModel";
import { fetchDecisionReceipt, intentLabel, mutePetIntent } from "./v4AgentApi";
import styles from "./agentUi.module.css";

const REDUCE_DURATIONS: { days: 1 | 3 | 7; label: string }[] = [
  { days: 1, label: "오늘만" },
  { days: 3, label: "3일" },
  { days: 7, label: "일주일" },
];

/**
 * ReasonSheet v2 (Agent Transparency Layer 2):
 * renders DecisionReceiptDto (evidence chips, policy badges, result, and 1/3/7 day quiet control).
 */
export function ReasonSheet({
  pet,
  item,
  onClose,
}: {
  pet: PetSummary;
  item: ChatItem | null;
  onClose: () => void;
}) {
  const { nickname, now } = useSession();
  const life = useLifeState(pet.id);
  const toast = useToast();
  const [receipt, setReceipt] = useState<DecisionReceiptDto | null>(null);
  const [loading, setLoading] = useState(false);
  const [days, setDays] = useState<1 | 3 | 7>(3);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!item || !nickname) {
      setReceipt(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setDays(3);
    void fetchDecisionReceipt(nickname, pet, item, life)
      .then((r) => {
        if (!cancelled) setReceipt(r);
      })
      .catch(() => {
        if (!cancelled) setReceipt(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [item, nickname, pet, life]);

  const handleReduce = async () => {
    const targetIntent = receipt?.intent ?? item?.intent;
    if (!nickname || !targetIntent) return;
    setBusy(true);
    try {
      const res = await mutePetIntent(nickname, pet.id, targetIntent, days, now);
      const dayLabel = days === 1 ? "오늘 하루" : days === 3 ? "3일" : "일주일";
      toast.show(
        res.ok
          ? `${dayLabel} 동안 '${intentLabel(targetIntent)}' 연락을 줄일게요`
          : "지금은 줄이기 설정을 바꾸지 못했어요",
        res.ok ? "success" : "error"
      );
      if (res.ok) onClose();
    } catch (err) {
      toast.show(formatApiError(err), "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <BottomSheet
      open={Boolean(item)}
      onClose={onClose}
      snaps={[0.66, 0.92]}
      title={item ? `${josa(pet.name, "이/가")} 연락한 이유` : "연락한 이유"}
      ariaLabel="연락한 이유"
      className="rs-sheet--reason"
    >
      {item ? (
        <div className={styles.reasonWrap}>
          <div className={styles.reasonMetaRow}>
            <span className={`${styles.statusBadge} ${receipt?.source === "agent" ? styles.tone_brand : styles.tone_neutral}`}>
              {(receipt?.source ?? item.reasonSource) === "agent" ? "스스로 세운 계획" : "정해 둔 루틴"}
            </span>
          </div>

          {loading && !receipt ? (
            <div className={styles.reasonWrap}>
              <Skeleton height={48} radius={14} />
              <Skeleton height={80} radius={18} />
            </div>
          ) : (
            <>
              <p className={styles.reasonBody}>{receipt?.reason ?? item.reason}</p>

              {receipt?.evidence?.length ? (
                <section className={styles.block} aria-label="판단 근거">
                  <span className={styles.blockLabel}>살펴본 기록 · 상황</span>
                  <div className={styles.chipList}>
                    {receipt.evidence.map((ev, i) => {
                      const timeLabel = ev.observedAt ? formatKstTime(ev.observedAt) : "";
                      const showTime = timeLabel && !ev.label.includes(timeLabel);
                      return (
                        <span key={`${ev.kind}-${i}`} className={styles.evidenceChip}>
                          {ev.label}
                          {showTime ? ` · ${timeLabel}` : ""}
                        </span>
                      );
                    })}
                  </div>
                </section>
              ) : null}

              {receipt?.policyChecks?.length ? (
                <section className={styles.block} aria-label="안전과 약속 기준">
                  <span className={styles.blockLabel}>지킨 기준</span>
                  <div className={styles.chipList}>
                    {receipt.policyChecks.map((chk, i) => (
                      <span key={i} className={styles.policyBadge}>
                        <Icon name="check" size={12} stroke={2.5} />
                        {chk}
                      </span>
                    ))}
                  </div>
                </section>
              ) : null}

              {!receipt ? (
                <div className={styles.block}>
                  <span className={styles.blockLabel}>상세 판단 영수증</span>
                  <p style={{ margin: 0, fontSize: "var(--fs-13)", color: "var(--muted)" }}>
                    이전 대화 기록이라 상세 근거 영수증이 남아 있지 않아요.
                  </p>
                </div>
              ) : null}

              {receipt ? (
                <div className={styles.block}>
                  <div className={styles.resultRow}>
                    <span>전달 방식</span>
                    <strong>{RESULT_STATUS_LABEL[receipt.result]}</strong>
                  </div>
                  {receipt.nextCheckAt ? (
                    <div className={styles.resultRow}>
                      <span>다음 확인 시각</span>
                      <strong>{formatKstTime(receipt.nextCheckAt)}</strong>
                    </div>
                  ) : null}
                </div>
              ) : null}

              {(receipt?.canReduce ?? Boolean(item.intent)) ? (
                <section className={styles.block} aria-label="비슷한 연락 줄이기">
                  <span className={styles.blockLabel}>비슷한 연락 줄이기 ({intentLabel(receipt?.intent ?? item.intent ?? "")})</span>
                  <div className={styles.durationSeg} role="radiogroup" aria-label="줄일 기간">
                    {REDUCE_DURATIONS.map((d) => (
                      <button
                        key={d.days}
                        type="button"
                        role="radio"
                        aria-checked={days === d.days}
                        className={`${styles.durationBtn} ${days === d.days ? styles.durationBtnActive : ""}`}
                        onClick={() => setDays(d.days)}
                      >
                        {d.label}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    className="rs-btn rs-btn--soft rs-btn--block"
                    disabled={busy}
                    onClick={() => void handleReduce()}
                  >
                    {busy ? "적용하는 중…" : `${REDUCE_DURATIONS.find((d) => d.days === days)?.label} 동안 연락 줄이기`}
                  </button>
                </section>
              ) : null}

              <div className={styles.actions}>
                <button type="button" className="rs-btn rs-btn--primary rs-btn--block" onClick={onClose}>
                  확인
                </button>
              </div>
            </>
          )}
        </div>
      ) : null}
    </BottomSheet>
  );
}
