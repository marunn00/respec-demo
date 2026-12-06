"use client";

import React from "react";
import type { ChatRoomHomeDto } from "@/lib/contracts";
import { Icon } from "@/components/shell/Icon";
import { PixelIcon } from "@/components/shell/PixelIcon";
import { pixelIconKey } from "@/components/shell/pixelIcons";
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
            {tool.icon ? (pixelIconKey(tool.icon) ? <PixelIcon name={tool.icon} size={16} /> : <Icon name={tool.icon} size={16} />) : null}
            <span>{tool.label}</span>
          </button>
        );
      })}
    </div>
  );
}
