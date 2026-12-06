"use client";

import React, { useCallback, useEffect, useState } from "react";
import type { CommitmentDto } from "@/lib/contracts";
import type { PetSummary } from "@/lib/pets";
import { useSession } from "@/components/shell/AppSession";
import { useSheets } from "@/components/shell/sheetsContext";
import { Icon } from "@/components/shell/Icon";
import { PetAvatar } from "@/components/shell/PetAvatar";
import { useToast } from "@/components/shell/Toast";
import { useLifeState } from "@/hooks/useLifeState";
import { Meter } from "@/components/home/AgendaList";
import { ActivityNow, DiaryFeed, NeedsBars } from "@/components/home/LifeWidgets";
import { isMealCategory, isSajuCategory, statusLine } from "@/components/home/homeModel";
import { categoryColor, categoryLabel } from "@/components/home/petColors";
import { recordPanelFor, useDesktopToggle } from "@/components/home/PetQuickActions";
import { useVillage } from "@/components/home/VillageProvider";
import { CommitmentCard } from "./CommitmentCard";
import { HonestAgendaList } from "./HonestAgendaList";
import { actOnCommitment, fetchPetCommitments } from "./v4AgentApi";
import styles from "./agentUi.module.css";

/** Enhanced Pet Quick View with honest AgendaStatus, Commitments UI, and native sheets. */
export function PetQuickView({ pet, onDone }: { pet: PetSummary; onDone: () => void }) {
  const sheets = useSheets();
  const village = useVillage();
  const toast = useToast();
  const { nickname, now } = useSession();
  const life = useLifeState(pet.id);
  const { toggle, busyId } = useDesktopToggle();
  const [commitments, setCommitments] = useState<CommitmentDto[]>([]);

  const meal = isMealCategory(pet.category);
  const saju = isSajuCategory(pet.category);

  const loadCommitments = useCallback(async () => {
    if (!nickname) return;
    const list = await fetchPetCommitments(nickname, pet.id, pet.category);
    setCommitments(list);
  }, [nickname, pet.id, pet.category]);

  useEffect(() => {
    void loadCommitments();
    const onChanged = (e: Event) => {
      const detail = (e as CustomEvent<{ petId?: number }>).detail;
      if (!detail?.petId || detail.petId === pet.id) void loadCommitments();
    };
    window.addEventListener("respec:commitments-changed", onChanged);
    return () => window.removeEventListener("respec:commitments-changed", onChanged);
  }, [loadCommitments, pet.id]);

  const handleCommitmentAction = async (commitmentId: number, action: "accept" | "snooze" | "cancel") => {
    if (!nickname) return;
    await actOnCommitment(nickname, pet.id, commitmentId, action, pet.category);
    await loadCommitments();
    toast.show(
      action === "accept"
        ? "약속을 수락했어요"
        : action === "snooze"
          ? "확인 시각을 조금 미뤘어요"
          : "약속을 취소했어요",
      "success"
    );
  };

  return (
    <div className="rs-quick">
      <div className="rs-quick__hero">
        <PetAvatar genome={pet.genome} wearables={pet.wearables} category={pet.category} size={64} animate />
        <div className="rs-quick__id">
          <h3>
            <span className="rs-pixel">{pet.name}</span>
            <small style={{ color: categoryColor(pet.category) }}>{categoryLabel(pet.category)}</small>
            <em>Lv.{pet.level}</em>
          </h3>
          <span className="rs-quick__status">{statusLine(pet.name, life)}</span>
        </div>
      </div>

      <ActivityNow activity={life?.activity} now={now} />

      {life?.needs ? (
        <NeedsBars needs={life.needs} />
      ) : (
        <div className="rs-quick__meters">
          <Meter label="기분" value={life?.mood ?? 60} tone="accent" />
          <Meter label="에너지" value={life?.energy ?? 60} tone="brand" />
        </div>
      )}

      {commitments.length > 0 ? (
        <section className={styles.commitmentSection} aria-label={`${pet.name}와 맺은 약속`}>
          <div className={styles.commitmentHead}>
            <h4>함께 지키는 약속</h4>
          </div>
          {commitments.map((c) => (
            <CommitmentCard key={c.id} commitment={c} onAction={handleCommitmentAction} />
          ))}
        </section>
      ) : null}

      <HonestAgendaList name={pet.name} state={life} now={now} />
      <DiaryFeed petId={pet.id} petName={pet.name} now={now} />

      <div className="rs-quick__secondary">
        {village.roomPetId === pet.id ? null : (
          <button
            type="button"
            className="rs-btn rs-btn--outline"
            onClick={() => {
              onDone();
              void village.enterRoom(pet.id, categoryColor(pet.category));
            }}
          >
            <Icon name="door" size={18} /> 방 가기
          </button>
        )}
        <button
          type="button"
          className={`rs-btn rs-btn--outline ${pet.isOnDesktop ? "is-on" : ""}`}
          disabled={busyId === pet.id}
          onClick={() => void toggle(pet)}
        >
          <Icon name="desktop" size={18} /> {pet.isOnDesktop ? "PC에 나와 있어요" : "PC로 꺼내기"}
        </button>
      </div>

      <div className="rs-quick__links">
        <button type="button" className="rs-text-btn" onClick={() => sheets.openPanel("evolution", pet.id)}>
          성장 기록 <Icon name="chevron" size={14} />
        </button>
        <button
          type="button"
          className="rs-text-btn"
          onClick={() =>
            saju
              ? sheets.openSaju(pet.id, "today")
              : pet.category === "weather"
                ? sheets.openWeather()
                : sheets.openPanel(recordPanelFor(pet), pet.id)
          }
        >
          {meal ? "식단 자세히" : saju ? "사주 자세히" : pet.category === "weather" ? "날씨 자세히" : "할 일 자세히"}{" "}
          <Icon name="chevron" size={14} />
        </button>
      </div>
    </div>
  );
}
