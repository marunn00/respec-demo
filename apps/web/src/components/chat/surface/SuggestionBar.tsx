"use client";

import React from "react";
import type { ChatSuggestionDto } from "@/lib/contracts";
import styles from "./surface.module.css";


/** Contextual follow-up chips shown right below the last pet message. */
export function SuggestionBar({
  suggestions,
  disabled = false,
  onSelect,
}: {
  suggestions: ChatSuggestionDto[];
  disabled?: boolean;
  onSelect: (suggestion: ChatSuggestionDto) => void;
}) {
  if (!suggestions.length) return null;
  return (
    <div className={styles.suggestionsWrap} role="group" aria-label="이어서 물어보기">
      {suggestions.map((s, idx) => (
        <button
          key={`${s.label}-${s.action.name}-${idx}`}
          type="button"
          className={styles.suggestionBtn}
          disabled={disabled}
          onClick={() => onSelect(s)}
        >
          {s.label}
        </button>
      ))}
    </div>
  );
}
