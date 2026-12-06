"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPetSpriteDataUrl } from "@respec/pixel-engine";
import { evolvePet, formatApiError, getPetEvolution } from "@/lib/apiClient";
import type { PetProgressionDto } from "@/lib/contracts";
import type { EvolutionEligibility, EvolutionLogSummary } from "@/lib/evolution";
import type { AnimState } from "@/lib/types";
import { BottomSheet } from "@/components/shell/BottomSheet";
import { useSession } from "@/components/shell/AppSession";
import { Icon } from "@/components/shell/Icon";
import { josa } from "@/components/shell/josa";
import { Skeleton } from "@/components/shell/Skeleton";
import { useToast } from "@/components/shell/Toast";
import { useVillage } from "@/components/home/VillageProvider";
import {
  FORM_STAGES,
  RARITY_KO,
  bondStageTitle,
  formatKstShortDate,
  progressPercent,
} from "./growthModel";
import { fetchPetProgression } from "./v4ProgressionApi";
import styles from "./growthSheet.module.css";

export function GrowthSheet({
  open,
  petId,
  onClose,
}: {
  open: boolean;
  petId: number | null;
  onClose: () => void;
}) {
  const { nickname, pets, refresh } = useSession();
  const village = useVillage();
  const toast = useToast();
  const pet = pets.find((p) => p.id === petId) ?? pets[0] ?? null;

  const [loading, setLoading] = useState(false);
  const [evolving, setEvolving] = useState(false);
  const [anim, setAnim] = useState<AnimState>("idle");
  const [progression, setProgression] = useState<PetProgressionDto | null>(null);
  const [eligibility, setEligibility] = useState<EvolutionEligibility | null>(null);
  const [history, setHistory] = useState<EvolutionLogSummary[]>([]);

  const resolvedPetId = pet?.id ?? null;
  const petRef = useRef(pet);
  petRef.current = pet;
  const loadedPetIdRef = useRef<number | null>(null);
  const reqSeqRef = useRef(0);

  const load = useCallback(async () => {
    const currentPet = petRef.current;
    if (!nickname || !currentPet || !resolvedPetId) return;
    const seq = ++reqSeqRef.current;
    if (loadedPetIdRef.current !== resolvedPetId) {
      setLoading(true);
      setProgression(null);
      setEligibility(null);
      setHistory([]);
    }
    const evoPromise = getPetEvolution(nickname, resolvedPetId)
      .then((evo) => {
        if (reqSeqRef.current !== seq) return;
        setEligibility(evo.eligibility);
        setHistory(evo.evolutionHistory);
      })
      .catch(() => {});

    try {
      const prog = await fetchPetProgression(nickname, currentPet);
      if (reqSeqRef.current !== seq) return;
      loadedPetIdRef.current = resolvedPetId;
      setProgression(prog);
    } finally {
      if (reqSeqRef.current === seq) {
        setLoading(false);
      }
    }
    void evoPromise;
  }, [nickname, resolvedPetId]);

  useEffect(() => {
    if (!open) return;
    setAnim("idle");
    void load();
  }, [open, load]);

  const spriteSrc = useMemo(() => {
    if (!pet) return "";
    return createPetSpriteDataUrl(pet.genome, pet.wearables, anim, 0, 2);
  }, [pet, anim]);

  const handleEvolve = async () => {
    if (!nickname || !pet || !eligibility?.eligible || evolving) return;
    setEvolving(true);
    try {
      const res = await evolvePet(nickname, pet.id);
      setHistory(res.evolutionHistory);
      setAnim("happy");
      village.playReaction(pet.id, "levelup");
      const arch = res.evolutionLog.archetype;
      const ro = josa(arch, "으로/로").slice(arch.length);
      toast.show(`Form ${res.evolutionLog.toStage} "${arch}"${ro} 진화했어요!`, "success");
      await Promise.all([load(), refresh()]);
    } catch (err) {
      toast.show(formatApiError(err), "error");
    } finally {
      setEvolving(false);
    }
  };

  const levelPct = progression
    ? progressPercent(50 - progression.xpToNext, progression.xpToNext)
    : 0;
  const bondPct = progression
    ? progression.bondToNext <= 0
      ? 100
      : progressPercent(30 - progression.bondToNext, progression.bondToNext)
    : 0;

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      snaps={[0.92]}
      title={pet ? `${pet.name}의 성장` : "성장"}
      ariaLabel={pet ? `${pet.name}의 성장` : "성장"}
    >
      {!pet ? (
        <div className={styles.card}>
          <p className={styles.mutedNote}>함께하는 펫을 먼저 선택해 주세요.</p>
        </div>
      ) : (
        <div className={styles.sheet}>
          <div className={styles.hero}>
            <div className={styles.stageBox}>
              <div className={styles.spriteFrame}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={spriteSrc} alt={pet.name} width={76} height={76} className={styles.spriteImg} />
              </div>
              <button
                type="button"
                className={styles.poseBtn}
                onClick={() => setAnim((a) => (a === "idle" ? "happy" : "idle"))}
              >
                {anim === "idle" ? "기쁜 포즈" : "기본 포즈"}
              </button>
            </div>
            <div className={styles.heroMeta}>
              <div className={styles.badges}>
                <span className={styles.badgeAccent}>
                  {FORM_STAGES.find((s) => s.stage === pet.formStage)?.label ?? `Form ${pet.formStage}`}
                </span>
                <span className={styles.badgeBrand}>{RARITY_KO[pet.rarity] ?? pet.rarity}</span>
              </div>
              <h3 className={styles.petName}>
                <span className="rs-pixel">{pet.name}</span> · {pet.archetype}
              </h3>
              <p className={styles.petSub}>
                Lv.{progression?.level ?? pet.level} · 유대 Lv.{progression?.bondLevel ?? 1} · {pet.streak}일 온기
              </p>
            </div>
          </div>

          {loading && !progression ? (
            <div className={styles.sheet}>
              <Skeleton height={88} radius={22} />
              <Skeleton height={88} radius={22} />
            </div>
          ) : (
            <>
              {/* Level & Bond */}
              <div className={styles.card}>
                <div className={styles.meterGroup}>
                  <div className={styles.rowBetween}>
                    <span className={styles.eyebrow}>경험치 · 레벨</span>
                    <strong className={styles.valStrong}>Lv.{progression?.level ?? pet.level}</strong>
                  </div>
                  <div className={styles.track} aria-label="레벨 진행도">
                    <div className={styles.fillBrand} style={{ width: `${levelPct}%` }} />
                  </div>
                  <div className={styles.meterFoot}>
                    <span>{progression?.xp ?? pet.xp} XP</span>
                    <span>다음 레벨까지 {progression?.xpToNext ?? 50} XP</span>
                  </div>
                </div>

                <div className={styles.meterGroup}>
                  <div className={styles.rowBetween}>
                    <span className={styles.eyebrow}>유대감 · {bondStageTitle(progression?.bondLevel ?? 1)}</span>
                    <strong className={styles.valStrong}>Lv.{progression?.bondLevel ?? 1} / 10</strong>
                  </div>
                  <div className={styles.track} aria-label="유대감 진행도">
                    <div className={styles.fillAccent} style={{ width: `${bondPct}%` }} />
                  </div>
                  {progression ? (
                    <div className={styles.meterFoot}>
                      <span>유대 {progression.bondXp}</span>
                      <span>
                        {progression.bondToNext > 0 ? `다음 단계까지 ${progression.bondToNext}` : "최고 유대 단계"}
                      </span>
                    </div>
                  ) : null}
                </div>
              </div>

              {/* Form stages & next-form hint */}
              <div className={styles.card}>
                <div className={styles.rowBetween}>
                  <span className={styles.eyebrow}>성장 단계</span>
                  <span className={styles.eyebrow}>현재 Form {progression?.formStage ?? pet.formStage}</span>
                </div>
                <div className={styles.stages}>
                  {FORM_STAGES.map((st) => {
                    const current = (progression?.formStage ?? pet.formStage) === st.stage;
                    const reached = (progression?.formStage ?? pet.formStage) >= st.stage;
                    return (
                      <div
                        key={st.stage}
                        className={`${styles.stageCard} ${current ? styles.stageCardActive : reached ? styles.stageCardReached : ""}`}
                      >
                        <strong className={styles.stageLabel}>{st.label}</strong>
                        <span className={styles.stageTitle}>{st.title}</span>
                      </div>
                    );
                  })}
                </div>
                {progression?.nextFormHint ? (
                  <div className={styles.hintBox}>
                    <Icon name="sparkle" size={16} />
                    <span>{progression.nextFormHint}</span>
                  </div>
                ) : (
                  <p className={styles.mutedNote}>가장 높은 단계까지 자랐어요.</p>
                )}

                {eligibility?.eligible ? (
                  <button
                    type="button"
                    className="rs-btn rs-btn--primary rs-btn--block"
                    disabled={evolving}
                    onClick={() => void handleEvolve()}
                  >
                    {evolving ? "모습이 변하는 중…" : `Form ${josa(String(eligibility.nextStage), "으로/로")} 진화하기`}
                  </button>
                ) : null}
              </div>

              {/* Recent growth sources */}
              <div className={styles.card}>
                <span className={styles.eyebrow}>최근 성장을 도운 기록</span>
                {progression?.recent?.length ? (
                  <ul className={styles.list}>
                    {progression.recent.map((item, idx) => (
                      <li key={`${item.at}-${idx}`} className={styles.listItem}>
                        <div className={styles.listText}>
                          <strong>{item.label}</strong>
                          <small>{formatKstShortDate(item.at)}</small>
                        </div>
                        <span className={styles.deltaPill}>
                          +{item.xp} XP{item.bondXp > 0 ? ` · 유대 +${item.bondXp}` : ""}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className={styles.mutedNote}>식사·기운·날씨를 함께 챙기면 성장 기록이 여기에 쌓여요.</p>
                )}
              </div>

              {/* Evolution Dex history */}
              {history.length > 0 ? (
                <div className={styles.card}>
                  <span className={styles.eyebrow}>성장 발자취</span>
                  {history.map((log) => (
                    <div key={log.id} className={styles.dexItem}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={createPetSpriteDataUrl(log.genome, { head: null, face: null, back: null }, "idle", 0, 1)}
                        alt={`Form ${log.toStage} ${log.archetype}`}
                        width={48}
                        height={48}
                        className={styles.spriteImg}
                      />
                      <div className={styles.listText}>
                        <strong>
                          Form {log.fromStage} → Form {log.toStage} · {log.archetype}
                        </strong>
                        {log.reason ? <small>{log.reason}</small> : null}
                      </div>
                    </div>
                  ))}
                </div>
              ) : null}
            </>
          )}
        </div>
      )}
    </BottomSheet>
  );
}
