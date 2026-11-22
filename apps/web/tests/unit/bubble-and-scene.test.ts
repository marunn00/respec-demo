import { describe, it, expect } from "vitest";
import {
  splitBubbleText,
  placeBubble,
  type Rect,
  type Size,
  createTypewriterState,
  advanceTypewriter,
} from "../../src/components/bubble/bubbleUtils";

describe("splitBubbleText", () => {
  it("splits text so that no part has more than 2 sentences", () => {
    const text =
      "정보처리기사 자격증을 목표로 골랐구나! 이번 시험 꼭 한 번에 합격하자. 평일에 하루 몇 시간 정도 공부에 쓸 수 있어? 네 패턴에 딱 맞는 계획을 짜줄게! 매일 1~2시간 꾸준히 해보자.";
    const parts = splitBubbleText(text);

    expect(parts.length).toBeGreaterThan(1);
    for (const part of parts) {
      // Count sentence endings (. ! ?)
      const sentences = part
        .trim()
        .split(/(?<=[.!?])\s+/)
        .filter(Boolean);
      expect(sentences.length).toBeLessThanOrEqual(2);
    }
  });

  it("handles emoji and 200-character long Korean text without throwing or corrupting", () => {
    const longKorean =
      "네 패턴에 맞춰 '정처기 4주 완성 로드맵'을 정성스럽게 설계했어! 🎉 1주차에는 핵심 이론을 빠르게 정리하고 요약 노트를 만들 거야. 2주차까지는 단원별 기출문제 500제를 모두 풀고 오답을 꼼꼼하게 점검하자! 🔥 3주차에는 최신 3개년 기출문제를 실전처럼 시간 재며 풀고, 4주차에는 CBT 모의고사를 3회 연속 합격점수 받을 때까지 무한 반복해서 반드시 한 번에 합격하도록 도와줄게! 🌟";
    expect(longKorean.length).toBeGreaterThanOrEqual(200);

    const parts = splitBubbleText(longKorean);
    expect(parts.length).toBeGreaterThan(1);

    // Recombined text should preserve words
    const joined = parts.join(" ");
    expect(joined).toContain("정처기 4주 완성 로드맵");
    expect(joined).toContain("🎉");
    expect(joined).toContain("🔥");
    expect(joined).toContain("🌟");

    for (const part of parts) {
      const sentences = part
        .trim()
        .split(/(?<=[.!?])\s+/)
        .filter(Boolean);
      expect(sentences.length).toBeLessThanOrEqual(2);
    }
  });

  it("returns single part if text has 2 or fewer sentences", () => {
    const shortText = "오늘도 정보처리기사 목표 힘내보자! 오늘 할 일이 1개 남았어.";
    const parts = splitBubbleText(shortText);
    expect(parts.length).toBe(1);
    expect(parts[0]).toBe(shortText);
  });
});

describe("placeBubble", () => {
  const viewport: Size = { width: 390, height: 844 };
  const bubbleSize: Size = { width: 250, height: 90 };
  const topHudHeight = 64;
  const bottomHudHeight = 140;

  it("places above the pet in a standard center position", () => {
    const petRect: Rect = { x: 150, y: 350, width: 45, height: 45 };
    const placement = placeBubble(petRect, bubbleSize, viewport, {
      topHudHeight,
      bottomHudHeight,
    });

    expect(placement.orientation).toBe("above");
    expect(placement.tailStyle).toBe("tail-down");
    // Bubble bottom should be above pet top
    expect(placement.top + bubbleSize.height).toBeLessThanOrEqual(petRect.y + 4);
    // Bubble should not collide with top HUD
    expect(placement.top).toBeGreaterThanOrEqual(topHudHeight);
    // Bubble should be inside viewport horizontally
    expect(placement.left).toBeGreaterThanOrEqual(8);
    expect(placement.left + bubbleSize.width).toBeLessThanOrEqual(viewport.width - 8);
  });

  it("places below pet when pet is at top wall to avoid top HUD collision", () => {
    // Pet at y=70, topHud is 64 -> above would be top < 64 (inside HUD)
    const petRect: Rect = { x: 100, y: 70, width: 45, height: 45 };
    const placement = placeBubble(petRect, bubbleSize, viewport, {
      topHudHeight,
      bottomHudHeight,
    });

    expect(placement.orientation).toBe("below");
    expect(placement.tailStyle).toBe("tail-up");
    // Bubble top should be below pet bottom
    expect(placement.top).toBeGreaterThanOrEqual(petRect.y + petRect.height - 4);
    // Must remain outside top HUD
    expect(placement.top).toBeGreaterThanOrEqual(topHudHeight);
    // Inside horizontal viewport
    expect(placement.left).toBeGreaterThanOrEqual(8);
    expect(placement.left + bubbleSize.width).toBeLessThanOrEqual(viewport.width - 8);
  });

  it("adjusts or flips when pet is near right edge to prevent horizontal clipping", () => {
    // Pet at x=340, width=45. Center would be 362.5. Centering 250px bubble would extend to 487 (out of 390!)
    const petRect: Rect = { x: 335, y: 400, width: 45, height: 45 };
    const placement = placeBubble(petRect, bubbleSize, viewport, {
      topHudHeight,
      bottomHudHeight,
    });

    // It should stay inside viewport horizontally
    expect(placement.left).toBeGreaterThanOrEqual(8);
    expect(placement.left + bubbleSize.width).toBeLessThanOrEqual(viewport.width - 8);
    // If placed on the left side of the pet
    if (placement.orientation === "left") {
      expect(placement.tailStyle).toBe("tail-right");
      expect(placement.left + bubbleSize.width).toBeLessThanOrEqual(petRect.x + 4);
    }
  });

  it("places above pet when pet is near bottom HUD", () => {
    // Pet at y=650, bottom HUD starts around 700 (844 - 140 = 704)
    const petRect: Rect = { x: 150, y: 640, width: 45, height: 45 };
    const placement = placeBubble(petRect, bubbleSize, viewport, {
      topHudHeight,
      bottomHudHeight,
    });

    expect(placement.orientation).toBe("above");
    expect(placement.tailStyle).toBe("tail-down");
    expect(placement.top + bubbleSize.height).toBeLessThanOrEqual(petRect.y + 4);
    expect(placement.top).toBeGreaterThanOrEqual(topHudHeight);
  });
});

describe("Typewriter logic", () => {
  it("completes instantly when prefersReducedMotion is true", () => {
    const text = "안녕하세요! 펫과 함께 목표를 달성해봐요.";
    const state = createTypewriterState(text, true);

    expect(state.visibleText).toBe(text);
    expect(state.done).toBe(true);

    const next = advanceTypewriter(state, text, true);
    expect(next.visibleText).toBe(text);
    expect(next.done).toBe(true);
  });

  it("reveals characters step by step when prefersReducedMotion is false", () => {
    const text = "안녕!";
    let state = createTypewriterState(text, false);

    expect(state.visibleText).toBe("");
    expect(state.done).toBe(false);

    state = advanceTypewriter(state, text, false);
    expect(state.visibleText).toBe("안");
    expect(state.done).toBe(false);

    state = advanceTypewriter(state, text, false);
    expect(state.visibleText).toBe("안녕");
    expect(state.done).toBe(false);

    state = advanceTypewriter(state, text, false);
    expect(state.visibleText).toBe("안녕!");
    expect(state.done).toBe(true);
  });
});
