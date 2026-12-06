"use client";

import React from "react";
import type { ShopCategoryKey } from "@/lib/decor/types";
import { DecorStudio, openDecorStudio } from "@/components/decor";
import { useSheets } from "@/components/shell/sheetsContext";
import { closeYard } from "./yardStore";

export interface YardEditorProps {
  /** Controlled open override (when omitted, `DecorStudioHost` handles `openYard(petId)`). */
  open?: boolean;
  petId?: number | null;
  onClose?: () => void;
  portal?: boolean;
}

/**
 * Legacy yard editor entry adapter: delegates to the unified v4.1 Decor Studio (`yard` scope).
 */
export function YardEditor(props: YardEditorProps = {}) {
  const sheets = useSheets();
  if (!props.open) return null;
  return (
    <DecorStudio
      open={Boolean(props.open)}
      petId={props.petId ?? null}
      scope="yard"
      onScopeChange={(next) => {
        if (props.petId) openDecorStudio({ petId: props.petId, scope: next });
      }}
      onOpenShop={(petId, _cat: ShopCategoryKey) => {
        sheets.openPanel("shop", petId);
      }}
      onClose={() => {
        if (props.onClose) props.onClose();
        else closeYard();
      }}
    />
  );
}
