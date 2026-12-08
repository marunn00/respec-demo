"use client";

import React from "react";
import type { ChatActionDto, ChatSurfaceDto } from "@/lib/contracts";
import { Icon } from "@/components/shell/Icon";
import { PixelIcon } from "@/components/shell/PixelIcon";
import { SurfaceRenderer, type SurfaceActionPayload } from "./surface/SurfaceRenderer";
import { extractBoardSummary, type RoomThemeMeta } from "./surface/roomTheme";
import styles from "./room.module.css";

/**
 * Pinned collapsible "오늘" dashboard tile rendered at the top of each pet's chat room.
 * Remembers collapsed state per pet cleanly without pretending to be a chat bubble.
 */
export function ChatRoomBoard({
  themeMeta,
  board,
  loading,
  error,
  collapsed,
  pending,
  nickname,
  petId,
  previewMode,
  onToggleCollapse,
  onRetry,
  onAction,
}: {
  themeMeta: RoomThemeMeta;
  board: ChatSurfaceDto | null;
  loading: boolean;
  error: string | null;
  collapsed: boolean;
  pending?: boolean;
  nickname?: string | null;
  petId?: number;
  previewMode?: boolean;
  onToggleCollapse: () => void;
  onRetry: () => void;
  onAction: (action: ChatActionDto, payload: SurfaceActionPayload) => void;
}) {
  const summary = extractBoardSummary(board);
  const badgeIcon =
    themeMeta.theme === "saju"
      ? "crystal"
      : themeMeta.theme === "weather"
        ? "umbrella"
        : themeMeta.theme === "meal"
          ? "bowl"
          : "star";

  return (
    <section
      className={styles.boardDock}
      data-collapsed={collapsed ? "true" : "false"}
      aria-label={themeMeta.boardTitle}
    >
      <button
        type="button"
        className={styles.boardHeader}
        aria-expanded={!collapsed}
        onClick={onToggleCollapse}
      >
        <span className={styles.boardTitleGroup}>
          <span className={styles.boardBadge}>
            <PixelIcon name={badgeIcon} size={12} />
            {themeMeta.boardTitle}
          </span>
          {collapsed && summary ? (
            <span className={styles.boardSummary}>{summary}</span>
          ) : null}
        </span>
        <Icon name="chevron" size={16} className={styles.boardChevron} />
      </button>

      <div className={styles.boardCollapse} aria-hidden={collapsed || undefined}>
        <div className={styles.boardInner}>
          {loading && !board ? (
            <div className={styles.boardSkeleton} aria-label="오늘 소식 불러오는 중" />
          ) : error && !board ? (
            <div className={styles.boardError} role="alert">
              <span>오늘 판을 불러오지 못했어요</span>
              <button type="button" className={styles.boardRetry} onClick={onRetry}>
                다시 불러오기
              </button>
            </div>
          ) : board ? (
            <SurfaceRenderer
              surface={board}
              pending={pending}
              nickname={nickname}
              petId={petId}
              previewMode={previewMode}
              variant="board"
              onAction={onAction}
            />
          ) : null}
        </div>
      </div>
    </section>
  );
}
