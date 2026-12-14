"use client";

import React from "react";
import type { ChatRoomHomeDto } from "@/lib/contracts";
import { Icon } from "@/components/shell/Icon";
import { PixelIcon } from "@/components/shell/PixelIcon";
import { pixelIconKey } from "@/components/shell/pixelIcons";

/** Tool icons by tool id (the server's generic keys would give two tools the same icon). */
const TOOL_ICON: Record<string, string> = {
  saju_date: "calendar", saju_week: "calendarWeeks", saju_compat: "heart", saju_worry: "lightbulb",
  meal_photo: "camera", meal_quick: "plus", meal_water: "water", meal_suggest: "bowl",
  exercise_certify: "camera", exercise_planb: "zap", exercise_sick: "heart", exercise_plan: "calendarWeeks",
  weather_outing: "clock", weather_forecast: "partlyCloudy", weather_city: "mapPin", weather_air: "wind",
  reading_today: "book",
  study_today: "book", study_ten: "hourglass", study_teach: "lightbulb", study_review: "notes",
};
import styles from "./room.module.css";

export type RoomToolItem = ChatRoomHomeDto["tools"][number];

/** Horizontal scrollable pet-specific tool strip pinned right above the composer. */
export function ToolTray({
  tools,
  activeToolId,
  disabled = false,
  onSelect,
}: {
  tools: RoomToolItem[];
  activeToolId: string | null;
  disabled?: boolean;
  onSelect: (tool: RoomToolItem) => void;
}) {
  if (!tools.length) return null;
  return (
    <div className={styles.toolTray} role="toolbar" aria-label="전용 도구">
      {tools.map((tool) => {
        const isActive = Boolean(tool.surface && activeToolId === tool.id);
        return (
          <button
            key={tool.id}
            type="button"
            className={`${styles.toolBtn} ${isActive ? styles.toolBtnActive : ""}`}
            aria-pressed={tool.surface ? isActive : undefined}
            disabled={disabled}
            onClick={() => onSelect(tool)}
          >
            {(() => {
              const icon = TOOL_ICON[tool.id] ?? tool.icon;
              if (!icon) return null;
              return pixelIconKey(icon) ? <PixelIcon name={icon} size={16} /> : <Icon name={icon as never} size={16} />;
            })()}
            <span>{tool.label}</span>
          </button>
        );
      })}
    </div>
  );
}
