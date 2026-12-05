"use client";

import { createContext, useContext } from "react";
import type { MealDraftDto } from "@/lib/apiClient";

export type LegacyPanelKind = "meal" | "life" | "goal" | "evolution" | "shop";

export interface SheetsApi {
  openChat: (petId: number, opts?: { camera?: boolean }) => void;
  openPet: (petId: number) => void;
  openPanel: (kind: LegacyPanelKind, petId: number | null, opts?: { draft?: MealDraftDto | null }) => void;
  openInstall: () => void;
  closeAll: () => void;
}

export const SheetsContext = createContext<SheetsApi>({
  openChat: () => {},
  openPet: () => {},
  openPanel: () => {},
  openInstall: () => {},
  closeAll: () => {},
});

export function useSheets() {
  return useContext(SheetsContext);
}
