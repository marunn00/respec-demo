import { describe, it, expect } from "vitest";
import {
  placeBubble,
  getPetSceneRect,
  TILEMAP_TOP,
  TILEMAP_LEFT,
  TILE_SIZE,
  PET_SIZE,
  type Rect,
  type Size,
} from "../../src/components/bubble/bubbleUtils";

describe("placeBubble layout with real room geometry", () => {
  const viewport: Size = { width: 390, height: 844 };
  const bubbleSize: Size = { width: 260, height: 95 };
  const topHudHeight = 64;
  const bottomHudNormal = 135;
  const bottomHudChoiceDock = 220;
  const margin = 8;

  it("verifies real room coordinate constants", () => {
    expect(TILEMAP_TOP).toBe(266);
    expect(TILEMAP_LEFT).toBe(15);
    expect(TILE_SIZE).toBe(45);
    expect(PET_SIZE).toBe(48);

    const centerPet = getPetSceneRect(3, 3);
    expect(centerPet.x).toBe(15 + 3 * 45); // 150
    expect(centerPet.y).toBe(266 + 3 * 45); // 401
    expect(centerPet.width).toBe(48);
    expect(centerPet.height).toBe(48);
  });

  it("places bubble directly above center pet with tail-down pointing at pet head", () => {
    const petRect = getPetSceneRect(3, 3); // x: 150, y: 401
    const placement = placeBubble(petRect, bubbleSize, viewport, {
      topHudHeight,
      bottomHudHeight: bottomHudNormal,
      margin,
    });

    expect(placement.orientation).toBe("above");
    expect(placement.tailStyle).toBe("tail-down");
    // Bubble bottom touches pet top
    expect(placement.top + bubbleSize.height).toBeLessThanOrEqual(petRect.y);
    expect(placement.top).toBe(petRect.y - bubbleSize.height - 4); // 302
    // Must be below TopBar
    expect(placement.top).toBeGreaterThanOrEqual(topHudHeight);
    // Tail offset points to pet horizontal center
    const petCenterX = petRect.x + petRect.width / 2; // 174
    expect(placement.left + (placement.tailOffset?.left ?? 0)).toBe(petCenterX);
  });

  it("flips bubble below pet when pet is at top wall near top HUD", () => {
    const topWallPet: Rect = { x: 150, y: 70, width: 48, height: 48 };
    const placement = placeBubble(topWallPet, bubbleSize, viewport, {
      topHudHeight,
      bottomHudHeight: bottomHudNormal,
      margin,
    });

    expect(placement.orientation).toBe("below");
    expect(placement.tailStyle).toBe("tail-up");
    // Bubble top is below pet bottom
    expect(placement.top).toBeGreaterThanOrEqual(topWallPet.y + topWallPet.height);
    expect(placement.top).toBeGreaterThanOrEqual(topHudHeight);
    expect(placement.left).toBeGreaterThanOrEqual(margin);
    expect(placement.left + bubbleSize.width).toBeLessThanOrEqual(viewport.width - margin);
  });

  it("keeps bubble above pet even at bottom of room with bottom dock open", () => {
    const bottomPet = getPetSceneRect(3, 7); // x: 150, y: 581
    const placement = placeBubble(bottomPet, bubbleSize, viewport, {
      topHudHeight,
      bottomHudHeight: bottomHudChoiceDock,
      margin,
    });

    expect(placement.orientation).toBe("above");
    expect(placement.tailStyle).toBe("tail-down");
    // Bubble bottom stays above pet and above bottom dock
    expect(placement.top + bubbleSize.height).toBeLessThanOrEqual(viewport.height - bottomHudChoiceDock);
    expect(placement.top).toBeGreaterThanOrEqual(topHudHeight);
  });

  it("clamps bubble left when pet is at far left edge and points tail to pet center", () => {
    const leftEdgePet = getPetSceneRect(0, 3); // x: 15, y: 401
    const placement = placeBubble(leftEdgePet, bubbleSize, viewport, {
      topHudHeight,
      bottomHudHeight: bottomHudNormal,
      margin,
    });

    expect(placement.orientation).toBe("above");
    expect(placement.tailStyle).toBe("tail-down");
    expect(placement.left).toBe(margin); // clamped to margin 8
    expect(placement.left + bubbleSize.width).toBeLessThanOrEqual(viewport.width - margin);

    const petCenterX = leftEdgePet.x + leftEdgePet.width / 2; // 15 + 24 = 39
    // Tail offset should be petCenterX - left = 39 - 8 = 31
    expect(placement.tailOffset?.left).toBe(petCenterX - placement.left);
  });

  it("handles pet near far right edge without horizontal clipping", () => {
    const rightEdgePet = getPetSceneRect(7, 3); // x: 330, y: 401
    const placement = placeBubble(rightEdgePet, bubbleSize, viewport, {
      topHudHeight,
      bottomHudHeight: bottomHudNormal,
      margin,
    });

    // Bubble must never overflow viewport
    expect(placement.left).toBeGreaterThanOrEqual(margin);
    expect(placement.left + bubbleSize.width).toBeLessThanOrEqual(viewport.width - margin);
    expect(placement.top).toBeGreaterThanOrEqual(topHudHeight);
    expect(placement.top + bubbleSize.height).toBeLessThanOrEqual(viewport.height - bottomHudNormal);

    if (placement.orientation === "left") {
      expect(placement.tailStyle).toBe("tail-right");
      expect(placement.left + bubbleSize.width).toBeLessThanOrEqual(rightEdgePet.x);
    } else {
      expect(placement.tailStyle).toBe("tail-down");
      const petCenterX = rightEdgePet.x + rightEdgePet.width / 2; // 354
      expect(placement.left + (placement.tailOffset?.left ?? 0)).toBe(petCenterX);
    }
  });
});
