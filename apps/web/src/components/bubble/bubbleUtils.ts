export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Size {
  width: number;
  height: number;
}

export type BubbleOrientation = "above" | "below" | "left" | "right";
export type BubbleTailStyle = "tail-down" | "tail-up" | "tail-right" | "tail-left";

export interface BubblePlacement {
  top: number;
  left: number;
  orientation: BubbleOrientation;
  tailStyle: BubbleTailStyle;
  tailOffset?: {
    left?: number;
    top?: number;
  };
}

export interface PlaceBubbleOptions {
  topHudHeight?: number;
  bottomHudHeight?: number;
  margin?: number;
  preferSideIfNearRightEdge?: boolean;
}

export const TILEMAP_TOP = 266;
export const TILEMAP_LEFT = 15;
export const TILE_SIZE = 45;
export const PET_SIZE = 48;

/**
 * Computes bounding rect of a pet in room-scene-layer coordinate space (390x844).
 */
export function getPetSceneRect(
  gridX: number,
  gridY: number,
  offsetX: number = 0,
  offsetY: number = 0
): Rect {
  return {
    x: TILEMAP_LEFT + gridX * TILE_SIZE + offsetX,
    y: TILEMAP_TOP + gridY * TILE_SIZE + offsetY,
    width: PET_SIZE,
    height: PET_SIZE,
  };
}

/**
 * Splits text into parts of at most `maxSentences` sentences each.
 * Respects emoji and Korean punctuation.
 */
export function splitBubbleText(text: string, maxSentences: number = 2): string[] {
  if (!text || text.trim().length === 0) {
    return [];
  }

  const trimmed = text.trim();
  // Split on sentence-ending punctuation followed by whitespace
  // Regex matches punctuation (. ! ?) optionally followed by quotes, followed by whitespace
  const rawSentences = trimmed.split(/(?<=[.!?]["'』」]?)\s+/).filter(Boolean);

  if (rawSentences.length <= maxSentences) {
    return [trimmed];
  }

  const parts: string[] = [];
  for (let i = 0; i < rawSentences.length; i += maxSentences) {
    const chunk = rawSentences.slice(i, i + maxSentences).join(" ");
    if (chunk.trim()) {
      parts.push(chunk.trim());
    }
  }

  return parts;
}

/**
 * Calculates optimal speech bubble position and tail orientation
 * so the bubble stays fully inside viewport and outside HUD bars.
 */
export function placeBubble(
  petRect: Rect,
  bubbleSize: Size,
  viewport: Size,
  options: PlaceBubbleOptions = {}
): BubblePlacement {
  const topHudHeight = options.topHudHeight ?? 64;
  const bottomHudHeight = options.bottomHudHeight ?? 140;
  const margin = options.margin ?? 8;

  const petCenterX = petRect.x + petRect.width / 2;
  const petCenterY = petRect.y + petRect.height / 2;

  let orientation: BubbleOrientation = "above";
  let tailStyle: BubbleTailStyle = "tail-down";
  let top = petRect.y - bubbleSize.height - 4;
  let left = petCenterX - bubbleSize.width / 2;

  // Check if placing to the left (pet near right edge)
  const isNearRightEdge = petRect.x + petRect.width > viewport.width - 60;
  const hasVerticalRoomForSide =
    petCenterY - bubbleSize.height / 2 >= topHudHeight &&
    petCenterY + bubbleSize.height / 2 <= viewport.height - bottomHudHeight;

  if (isNearRightEdge && hasVerticalRoomForSide && petRect.x >= bubbleSize.width + margin) {
    orientation = "left";
    tailStyle = "tail-right";
    left = petRect.x - bubbleSize.width - 4;
    top = petCenterY - bubbleSize.height / 2;
  } else if (top < topHudHeight) {
    // Pet is too close to top HUD -> place below pet
    orientation = "below";
    tailStyle = "tail-up";
    top = petRect.y + petRect.height + 4;
  } else if (top + bubbleSize.height > viewport.height - bottomHudHeight) {
    // Pet is close to bottom HUD -> place above
    orientation = "above";
    tailStyle = "tail-down";
    top = petRect.y - bubbleSize.height - 4;
  }

  // Horizontal clamping to keep inside viewport
  const minLeft = margin;
  const maxLeft = Math.max(minLeft, viewport.width - bubbleSize.width - margin);
  left = Math.max(minLeft, Math.min(left, maxLeft));

  // Vertical clamping
  const minTop = topHudHeight;
  const maxTop = Math.max(minTop, viewport.height - bottomHudHeight - bubbleSize.height);
  top = Math.max(minTop, Math.min(top, maxTop));

  // Calculate tail offset
  let tailOffset: { left?: number; top?: number } | undefined;
  if (orientation === "above" || orientation === "below") {
    // Tail points to petCenterX relative to bubble's left
    const relativeX = petCenterX - left;
    const clampedTailX = Math.max(16, Math.min(relativeX, bubbleSize.width - 16));
    tailOffset = { left: clampedTailX };
  } else if (orientation === "left") {
    const relativeY = petCenterY - top;
    const clampedTailY = Math.max(16, Math.min(relativeY, bubbleSize.height - 16));
    tailOffset = { top: clampedTailY };
  }

  return {
    top: Math.round(top),
    left: Math.round(left),
    orientation,
    tailStyle,
    tailOffset,
  };
}

export interface TypewriterState {
  visibleText: string;
  done: boolean;
  index: number;
}

export function createTypewriterState(text: string, prefersReducedMotion: boolean): TypewriterState {
  if (prefersReducedMotion || !text || text.length === 0) {
    return {
      visibleText: text || "",
      done: true,
      index: text ? text.length : 0,
    };
  }
  return {
    visibleText: "",
    done: false,
    index: 0,
  };
}

export function advanceTypewriter(
  state: TypewriterState,
  text: string,
  prefersReducedMotion: boolean
): TypewriterState {
  if (prefersReducedMotion || state.done) {
    return {
      visibleText: text,
      done: true,
      index: text.length,
    };
  }

  const nextIndex = state.index + 1;
  const done = nextIndex >= text.length;
  return {
    visibleText: text.slice(0, nextIndex),
    done,
    index: nextIndex,
  };
}
