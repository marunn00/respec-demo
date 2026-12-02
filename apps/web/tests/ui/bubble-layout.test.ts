import { describe, it, expect } from "vitest";
import {
  splitBubblePages,
  computeBubblePosition,
  computeHubSafeInsets,
} from "@/components/hud/PetBubble";
import { nextTimeOverrideCycle } from "@/hooks/useClock";

describe("speech bubble pagination and 390px clamping", () => {
  it("splits long Korean replies into <= 2 sentences per page", () => {
    const pages = splitBubblePages(
      "첫 번째 문장이야! 두 번째 문장이지. 세 번째 문장도 있어? 네 번째야!"
    );
    expect(pages.length).toBe(2);
    expect(pages[0]).toContain("두 번째");
    expect(pages[1]).toContain("네 번째");
  });

  it("handles Korean punctuation, ellipses, decimals, and trailing emojis cleanly", () => {
    const pages = splitBubblePages(
      "Lv.4 달성 축하해! 🎉 오늘 1.5시간 집중했구나… 정말 대단해! ✨ 내일도 함께하자."
    );
    expect(pages.length).toBe(2);
    expect(pages[0]).toContain("Lv.4");
    expect(pages[0]).toContain("1.5시간");
    expect(pages[0]).toContain("🎉");
    expect(pages[1]).toContain("내일도");
  });

  it("returns empty array for blank text and single page for short reply", () => {
    expect(splitBubblePages("   ")).toEqual([]);
    expect(splitBubblePages("오늘도 화이팅이야")).toEqual(["오늘도 화이팅이야"]);
  });

  it("clamps bubble inside 390x844 safe HUD bounds even near top/left/right corners", () => {
    const topLeft = computeBubblePosition(
      { x: 18, y: 70 },
      { width: 390, height: 844 },
      { width: 240, height: 96 },
      { top: 72, bottom: 130 }
    );
    expect(topLeft.left).toBeGreaterThanOrEqual(12);
    expect(topLeft.top).toBeGreaterThanOrEqual(72);
    expect(topLeft.placement).toBe("bottom");
    expect(topLeft.tailOffsetX).toBeGreaterThanOrEqual(16);
    expect(topLeft.tailOffsetX).toBeLessThanOrEqual(224);

    const rightEdge = computeBubblePosition(
      { x: 378, y: 420 },
      { width: 390, height: 844 },
      { width: 240, height: 96 },
      { top: 72, bottom: 130 }
    );
    expect(rightEdge.left + 240).toBeLessThanOrEqual(378);
    expect(rightEdge.placement).toBe("top");
    expect(rightEdge.top + 96).toBeLessThanOrEqual(844 - 130);
    expect(rightEdge.tailOffsetX).toBeGreaterThanOrEqual(16);
    expect(rightEdge.tailOffsetX).toBeLessThanOrEqual(224);
  });

  it("clamps bottom placement within safe bottom HUD inset", () => {
    const bottomNear = computeBubblePosition(
      { x: 195, y: 690 },
      { width: 390, height: 844 },
      { width: 240, height: 96 },
      { top: 72, bottom: 130 }
    );
    expect(bottomNear.top).toBeGreaterThanOrEqual(72);
    expect(bottomNear.top + 96).toBeLessThanOrEqual(844 - 130);
  });
});

describe("mobile HUD time-override cycle", () => {
  it("cycles realtime -> morning -> day -> sunset -> night -> realtime", () => {
    const seq = ["realtime", "morning", "day", "sunset", "night"] as const;
    expect(nextTimeOverrideCycle(seq[0])).toBe("morning");
    expect(nextTimeOverrideCycle(seq[1])).toBe("day");
    expect(nextTimeOverrideCycle(seq[2])).toBe("sunset");
    expect(nextTimeOverrideCycle(seq[3])).toBe("night");
    expect(nextTimeOverrideCycle(seq[4])).toBe("realtime");
  });

  it("computes dynamic safeInsets clearing composer, visiting banner, error banner, and room editor", () => {
    const baseMobile = computeHubSafeInsets({
      viewportWidth: 390,
      hasVisitingBanner: false,
      hasErrorBanner: false,
      chatOpen: false,
      editMode: false,
    });
    const chatMobile = computeHubSafeInsets({
      viewportWidth: 390,
      hasVisitingBanner: false,
      hasErrorBanner: false,
      chatOpen: true,
      editMode: false,
    });
    expect(chatMobile.bottom).toBeGreaterThan(baseMobile.bottom + 50);

    const visitingMobile = computeHubSafeInsets({
      viewportWidth: 390,
      hasVisitingBanner: true,
      hasErrorBanner: false,
      chatOpen: false,
      editMode: false,
    });
    expect(visitingMobile.top).toBeGreaterThan(baseMobile.top + 80);

    const editorMobile = computeHubSafeInsets({
      viewportWidth: 390,
      hasVisitingBanner: false,
      hasErrorBanner: false,
      chatOpen: false,
      editMode: true,
    });
    expect(editorMobile.bottom).toBeGreaterThan(baseMobile.bottom + 150);

    const dockedLandscape = computeHubSafeInsets({
      viewportWidth: 1024,
      viewportHeight: 768,
      hasVisitingBanner: false,
      hasErrorBanner: false,
      chatOpen: false,
      editMode: false,
      hasDockedDrawer: true,
    });
    expect(dockedLandscape.right).toBeGreaterThan(380);

    const clampedLeft = computeBubblePosition(
      { x: 512, y: 380 },
      { width: 1024, height: 768 },
      { width: 280, height: 110 },
      dockedLandscape
    );
    expect(clampedLeft.left + 280).toBeLessThanOrEqual(
      1024 - (dockedLandscape.right ?? 12)
    );
  });
});
