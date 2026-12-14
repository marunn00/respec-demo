"use client";

import React, { useCallback, useEffect, useState } from "react";
import type { AutonomyLevel, PetPreferencesDto } from "@/lib/contracts";
import { formatApiError } from "@/lib/apiClient";
import { useSession } from "@/components/shell/AppSession";
import { Icon } from "@/components/shell/Icon";
import { josa } from "@/components/shell/josa";
import { PetAvatar } from "@/components/shell/PetAvatar";
import { useToast } from "@/components/shell/Toast";
import { formatKstTime } from "@/components/home/homeModel";
import { AUTONOMY_OPTIONS } from "@/components/chat/commitmentModel";
import {
  fetchPetMemories,
  fetchPetPreferences,
  patchPetPreferences,
  unmutePetIntent,
} from "@/components/chat/v4AgentApi";
import { PetMemorySheet } from "./PetMemorySheet";
import styles from "./meAgent.module.css";

/** 나 › 펫 자율도 · 줄인 연락 · 기억 노트 (Agent Transparency Layer 3). */
export function AgentPreferencesSection({ petId = null }: { petId?: number | null } = {}) {
  const { nickname, pets: allPets } = useSession();
  // inside one pet's sheet only that pet is shown (no pet switcher)
  const pets = petId ? allPets.filter((p) => p.id === petId) : allPets;
  const toast = useToast();
  const [selectedPetId, setSelectedPetId] = useState<number | null>(null);
  const [prefs, setPrefs] = useState<PetPreferencesDto | null>(null);
  const [memoryCount, setMemoryCount] = useState<number | null>(null);
  const [memoryOpen, setMemoryOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (pets.length > 0 && (selectedPetId === null || !pets.some((p) => p.id === selectedPetId))) {
      setSelectedPetId(pets[0].id);
    }
  }, [pets, selectedPetId]);

  const activePet = pets.find((p) => p.id === selectedPetId) ?? pets[0] ?? null;
  const activePetId = activePet?.id ?? null;

  const load = useCallback(async () => {
    if (!nickname || !activePetId) return;
    const [p, m] = await Promise.all([
      fetchPetPreferences(nickname, activePetId),
      fetchPetMemories(nickname, activePetId),
    ]);
    setPrefs(p);
    setMemoryCount(m.length);
  }, [nickname, activePetId]);

  useEffect(() => {
    void load();
    const onChanged = () => void load();
    window.addEventListener("respec:prefs-changed", onChanged);
    return () => window.removeEventListener("respec:prefs-changed", onChanged);
  }, [load]);

  if (!pets.length || !activePet) return null;

  const currentLevel: AutonomyLevel = prefs?.autonomyLevel ?? "balanced";
  const currentOption = AUTONOMY_OPTIONS.find((o) => o.value === currentLevel) ?? AUTONOMY_OPTIONS[1];

  const handleAutonomy = async (level: AutonomyLevel) => {
    if (!nickname || busy || level === currentLevel) return;
    setBusy(true);
    try {
      const next = await patchPetPreferences(nickname, activePet.id, { autonomyLevel: level });
      setPrefs(next);
      const label = AUTONOMY_OPTIONS.find((o) => o.value === level)?.label ?? "";
      const ro = label ? josa(label, "으로/로").slice(label.length) : "로";
      toast.show(`${activePet.name} 연락 빈도를 '${label}'${ro} 바꿨어요`, "success");
    } catch (err) {
      toast.show(formatApiError(err), "error");
    } finally {
      setBusy(false);
    }
  };

  const handleUnmute = async (intent: string, label: string) => {
    if (!nickname || busy) return;
    setBusy(true);
    try {
      const next = await unmutePetIntent(nickname, activePet.id, intent);
      setPrefs(next);
      toast.show(`'${label}' 연락을 다시 받을게요`, "success");
    } catch (err) {
      toast.show(formatApiError(err), "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rs-group" id="agent-control">
      {petId ? null : <h3 className="rs-group__title">펫별 자율도와 기억</h3>}

      {pets.length > 1 ? (
        <div className={styles.petPills} role="tablist" aria-label="펫 선택">
          {pets.map((p) => (
            <button
              key={p.id}
              type="button"
              role="tab"
              aria-selected={p.id === activePet.id}
              className={`${styles.petPill} ${p.id === activePet.id ? styles.petPillActive : ""}`}
              onClick={() => setSelectedPetId(p.id)}
            >
              <PetAvatar genome={p.genome} wearables={p.wearables} category={p.category} size={22} />
              <span className="rs-pixel">{p.name}</span>
            </button>
          ))}
        </div>
      ) : null}

      <div className={styles.autonomyBox}>
        <span className="rs-field__label">{activePet.name}의 먼저 연락 빈도</span>
        <div className={styles.autonomyGrid} role="radiogroup" aria-label={`${activePet.name} 자율도`}>
          {AUTONOMY_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              role="radio"
              aria-checked={currentLevel === opt.value}
              disabled={busy}
              className={`${styles.autonomyBtn} ${currentLevel === opt.value ? styles.autonomyBtnActive : ""}`}
              onClick={() => void handleAutonomy(opt.value)}
            >
              {opt.label}
            </button>
          ))}
        </div>
        <p className={styles.autonomyDesc}>{currentOption.desc}</p>
      </div>

      {prefs && prefs.mutedIntents.length > 0 ? (
        <div className={styles.mutedList} aria-label="줄여 둔 연락 목록">
          <span className="rs-field__label">줄여 둔 연락</span>
          {prefs.mutedIntents.map((m) => (
            <div key={m.intent} className={styles.mutedRow}>
              <div className={styles.mutedInfo}>
                <strong>{m.label}</strong>
                <small>{formatKstTime(m.until)}까지 조용히 해요</small>
              </div>
              <button
                type="button"
                className={styles.undoBtn}
                disabled={busy}
                onClick={() => void handleUnmute(m.intent, m.label)}
              >
                다시 켜기
              </button>
            </div>
          ))}
        </div>
      ) : null}

      <button type="button" className="rs-row" onClick={() => setMemoryOpen(true)}>
        <span className="rs-row__icon">
          <Icon name="list" size={20} />
        </span>
        <span className="rs-row__text">
          <strong>{activePet.name}의 기억 노트</strong>
          <small>나에 대해 기억하고 있는 내용을 보고 고칠 수 있어요</small>
        </span>
        <span className="rs-row__value">{memoryCount === null ? "확인 중" : `${memoryCount}개`}</span>
        <Icon name="chevron" size={16} className="rs-row__chev" />
      </button>

      <PetMemorySheet
        open={memoryOpen}
        pet={activePet}
        onClose={() => setMemoryOpen(false)}
        onChanged={() => void load()}
      />
    </div>
  );
}
