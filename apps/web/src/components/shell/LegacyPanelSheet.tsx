"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import type { MealDraftDto } from "@/lib/apiClient";
import type { TaskSummary } from "@/lib/tasks";
import type { SafetyModalState } from "@/hooks/useGameState";
import type { VfxKind } from "@/scene/petBillboard";
import { EvolutionPanel } from "@/components/panels/EvolutionPanel";
import { GoalPanel } from "@/components/panels/GoalPanel";
import { LifePanel } from "@/components/panels/LifePanel";
import { MealPanel } from "@/components/panels/MealPanel";
import { ShopPanel } from "@/components/panels/ShopPanel";
import { SafetyModal } from "@/components/modals/SafetyModal";
import { useVillage } from "@/components/home/VillageProvider";
import { BottomSheet } from "./BottomSheet";
import { useSession } from "./AppSession";
import { useToast } from "./Toast";
import type { LegacyPanelKind } from "./sheetsContext";

const TITLES: Record<LegacyPanelKind, string> = {
  meal: "식단 자세히",
  life: "사주 · 궁합",
  goal: "할 일 · 목표",
  evolution: "성장 · 진화",
  shop: "꾸미기 · 상점",
};

/**
 * Full-featured v2 panels (meal, saju/compat, tasks + proof, evolution, wardrobe/shop) inside the new shell.
 * They keep every server feature reachable; `.rs-legacy` re-skins them to the v3 tokens.
 */
export function LegacyPanelSheet({
  open,
  kind,
  petId,
  draft,
  onClose,
}: {
  open: boolean;
  kind: LegacyPanelKind | null;
  petId: number | null;
  draft: MealDraftDto | null;
  onClose: () => void;
}) {
  const router = useRouter();
  const { nickname, user, pets, refresh } = useSession();
  const village = useVillage();
  const toast = useToast();
  const [proofTask, setProofTask] = useState<TaskSummary | null>(null);
  const [safety, setSafety] = useState<SafetyModalState | null>(null);
  const [draftState, setDraftState] = useState<MealDraftDto | null>(draft);
  const [seq, setSeq] = useState(0);
  const [selectedId, setSelectedId] = useState<number | null>(petId);

  React.useEffect(() => {
    setSelectedId(petId);
    setDraftState(draft);
  }, [petId, draft, open]);

  const pet = pets.find((p) => p.id === selectedId) ?? null;
  const onRefresh = async () => {
    await refresh();
    setSeq((s) => s + 1);
  };
  const onVfx = (id: number, k: VfxKind) => village.playReaction(id, k === "levelup" || k === "evolve" ? "levelup" : "happy");
  const onBubble = (b: { petName: string; text: string }) => {
    if (b.text) toast.show(`${b.petName}: ${b.text}`);
  };
  const onError = (msg: string) => toast.show(msg, "error");

  if (!nickname) return null;

  return (
    <>
      <BottomSheet
        open={open}
        onClose={onClose}
        snaps={[0.92]}
        title={kind ? TITLES[kind] : ""}
        className="rs-sheet--legacy"
      >
        <div className="rs-legacy">
          {kind === "meal" ? (
            <MealPanel
              key={pet?.id ?? "none"}
              nickname={nickname}
              pet={pet}
              draft={draftState}
              refreshKey={seq}
              onDraftConsumed={() => setDraftState(null)}
              onRefresh={onRefresh}
              onTriggerVfx={onVfx}
              onShowBubble={onBubble}
              onTriggerSafety={setSafety}
              onError={onError}
              onMealServed={() => pet && village.playReaction(pet.id, "eat")}
              onWaterDrunk={() => pet && village.playReaction(pet.id, "drink")}
            />
          ) : null}
          {kind === "life" ? (
            <LifePanel
              key={pet?.id ?? "none"}
              nickname={nickname}
              user={user}
              pet={pet}
              pets={pets}
              refreshKey={seq}
              onSelectPet={setSelectedId}
              onRefresh={onRefresh}
              onTriggerVfx={onVfx}
              onShowBubble={onBubble}
              onError={onError}
            />
          ) : null}
          {kind === "goal" ? (
            <GoalPanel
              key={pet?.id ?? "none"}
              nickname={nickname}
              pet={pet}
              pets={pets}
              proofTask={proofTask}
              refreshKey={seq}
              onProofTaskChange={setProofTask}
              onSelectPet={setSelectedId}
              onRefresh={onRefresh}
              onTriggerVfx={onVfx}
              onShowBubble={onBubble}
              onTriggerSafety={setSafety}
              onError={onError}
            />
          ) : null}
          {kind === "evolution" ? (
            <EvolutionPanel
              key={pet?.id ?? "none"}
              nickname={nickname}
              pet={pet}
              onRefresh={onRefresh}
              onTriggerVfx={onVfx}
              onShowBubble={onBubble}
              onError={onError}
            />
          ) : null}
          {kind === "shop" ? (
            <ShopPanel
              nickname={nickname}
              points={user?.points ?? 0}
              pet={pet}
              editMode={false}
              onEnterRoomEdit={() => router.push(`/hub?nickname=${encodeURIComponent(nickname)}`)}
              onRefresh={onRefresh}
              onTriggerVfx={onVfx}
              onShowBubble={onBubble}
              onError={onError}
            />
          ) : null}
        </div>
      </BottomSheet>
      <div className="rs-legacy">
        <SafetyModal
          open={Boolean(safety?.open)}
          kind={safety?.kind ?? "crisis"}
          message={safety?.message ?? ""}
          onClose={() => setSafety(null)}
        />
      </div>
    </>
  );
}
