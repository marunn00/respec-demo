"use client";

import React from "react";
import { Icon } from "@/components/shell/Icon";

export interface QuickChip {
  key: string;
  label: string;
  icon?: string;
  onClick: () => void;
  disabled?: boolean;
}

export function QuickChips({ chips }: { chips: QuickChip[] }) {
  if (!chips.length) return null;
  return (
    <div className="rs-chips" role="toolbar" aria-label="빠른 행동">
      {chips.map((c) => (
        <button key={c.key} type="button" className="rs-chip" onClick={c.onClick} disabled={c.disabled}>
          {c.icon ? <Icon name={c.icon} size={16} /> : null}
          {c.label}
        </button>
      ))}
    </div>
  );
}
