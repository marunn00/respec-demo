"use client";

import React from "react";
import type { ChatSuggestionDto } from "@/lib/contracts";
import { PixelIcon } from "@/components/shell/PixelIcon";
import styles from "./surface.module.css";

const HINTS: [RegExp, string][] = [
  [/우산|비\b|비 와|비 올/, "umbrella"],
  [/입을|옷/, "shirt"],
  [/미세먼지|공기|바람/, "wind"],
  [/내일|주말|모레|날짜|이번 주/, "calendar"],
  [/물/, "water"],
  [/먹|식단|끼니|점심|저녁|아침/, "bowl"],
  [/기록/, "notes"],
  [/조심|주의/, "lightbulb"],
  [/궁합|연애/, "heart"],
  [/자세|풀이/, "book"],
  [/할 일|하나/, "check"],
  [/날씨|하늘/, "partlyCloudy"],
  [/기운|운세|사주/, "crystal"],
];
function hintIcon(label: string): string | null {
  for (const [re, icon] of HINTS) if (re.test(label)) return icon;
  return null;
}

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
          {hintIcon(s.label) ? <PixelIcon name={hintIcon(s.label)} size={12} /> : null}
          {s.label}
        </button>
      ))}
    </div>
  );
}
