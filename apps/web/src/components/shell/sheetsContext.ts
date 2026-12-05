"use client";

import { createContext, useContext } from "react";
import type { MealDraftDto } from "@/lib/apiClient";

export type LegacyPanelKind = "meal" | "life" | "goal" | "evolution" | "shop";
export type ChatAutoAction = "camera" | "saju" | null;

export interface ConfirmOptions {
  title: string;
  body?: string;
  confirmLabel: string;
  cancelLabel?: string;
  /** Optional third choice (e.g. "저장 안 함"). Resolves "alt". */
  altLabel?: string;
  tone?: "primary" | "danger";
}

export interface SheetsApi {
  openChat: (petId: number, opts?: { action?: ChatAutoAction }) => void;
  /** H2 빠른 보기 */
  openPet: (petId: number) => void;
  /** H4 오늘 시트 */
  openToday: () => void;
  openPanel: (kind: LegacyPanelKind, petId: number | null, opts?: { draft?: MealDraftDto | null }) => void;
  openInstall: () => void;
  confirm: (opts: ConfirmOptions) => Promise<"confirm" | "alt" | "cancel">;
  closeAll: () => void;
}

export const SheetsContext = createContext<SheetsApi>({
  openChat: () => {},
  openPet: () => {},
  openToday: () => {},
  openPanel: () => {},
  openInstall: () => {},
  confirm: async () => "cancel",
  closeAll: () => {},
});

export function useSheets() {
  return useContext(SheetsContext);
}
