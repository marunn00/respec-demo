"use client";

import React from "react";
import type { MealDraftDto } from "@/lib/apiClient";
import { GoalSheet } from "@/components/growth/GoalSheet";
import { GrowthSheet } from "@/components/growth/GrowthSheet";
import { MealSheet } from "@/components/meal/MealSheet";
import { ExerciseSheet } from "@/components/exercise/ExerciseSheet";
import { ReadingSheet } from "@/components/reading/ReadingSheet";
import { StudySheet } from "@/components/study/StudySheet";
import { ShopSheet } from "@/components/room/ShopSheet";
import { SajuSheet } from "@/components/saju/SajuSheet";
import type { LegacyPanelKind } from "./sheetsContext";

/**
 * Deprecated compatibility shim — SheetsHost now mounts native Sea-Glass sheets directly.
 * Kept solely so external imports never crash while retiring the legacy `.rs-legacy` wrapper.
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
  if (!open || !kind) return null;
  if (kind === "meal") return <MealSheet open={open} petId={petId} draft={draft} onClose={onClose} />;
  if (kind === "exercise") return <ExerciseSheet open={open} petId={petId} onClose={onClose} />;
  if (kind === "book") return <ReadingSheet open={open} petId={petId} onClose={onClose} />;
  if (kind === "study") return <StudySheet open={open} petId={petId} onClose={onClose} />;
  if (kind === "evolution") return <GrowthSheet open={open} petId={petId} onClose={onClose} />;
  if (kind === "shop") return <ShopSheet open={open} petId={petId} onClose={onClose} />;
  if (kind === "goal") return <GoalSheet open={open} petId={petId} onClose={onClose} />;
  return <SajuSheet open={open} petId={petId} tab="today" onTab={() => undefined} onClose={onClose} />;
}
