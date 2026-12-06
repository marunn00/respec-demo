import { describe, it, expect } from "vitest";
import type { VillagePetInput } from "@/lib/contracts";
import {
  computeBubbleClampShift,
  resolveChatPairs,
  safeRoofAnchor,
  sanitizePetLine,
  selectActiveSpeaker,
} from "@/scene/village/activities";

function makePet(id: number, over: Partial<VillagePetInput> = {}): VillagePetInput {
  return {
    id,
    name: `펫${id}`,
    species: "panda",
    formStage: 1,
    category: "meal",
    location: "plaza",
    routineSlot: "morning",
    hasUnread: false,
    ...over,
  };
}

describe("pet ping-pong dialogue & bubble clamping (TDD)", () => {
  it("resolveChatPairs pairs outdoor chat_friend/visit_friend pets and skips indoor/solo pets", () => {
    const p1 = makePet(1, { activity: { kind: "chat_friend", spot: "plaza_fountain", withPetId: 2, dialogueLine: "오늘 날씨 좋다" } });
    const p2 = makePet(2, { activity: { kind: "chat_friend", spot: "plaza_fountain", withPetId: 1, dialogueLine: "그러게 산책하자" } });
    const p3 = makePet(3, { activity: { kind: "sleep", spot: "room:bed" } });
    const p4 = makePet(4, { activity: { kind: "fish", spot: "pier" } });

    const pairs = resolveChatPairs([p1, p2, p3, p4]);
    expect(pairs).toHaveLength(1);
    expect(pairs[0].a.id).toBe(1);
    expect(pairs[0].b.id).toBe(2);

    // Indoor chat attempt is ignored
    const indoor = makePet(5, { activity: { kind: "chat_friend", spot: "room:center", withPetId: 6 } });
    const indoor2 = makePet(6, { activity: { kind: "chat_friend", spot: "plaza_fountain", withPetId: 5 } });
    expect(resolveChatPairs([indoor, indoor2])).toHaveLength(0);
  });

  it("selectActiveSpeaker strictly alternates A -> pause -> B -> pause (never both)", () => {
    const p1 = makePet(1, { activity: { kind: "chat_friend", spot: "plaza_fountain", withPetId: 2, dialogueLine: "안녕!" } });
    const p2 = makePet(2, { activity: { kind: "chat_friend", spot: "plaza_fountain", withPetId: 1, dialogueLine: "반가워!" } });
    const [pair] = resolveChatPairs([p1, p2]);

    const s0 = selectActiveSpeaker(pair, 0.5);
    const gap1 = selectActiveSpeaker(pair, 3.4);
    const s1 = selectActiveSpeaker(pair, 4.2);
    const gap2 = selectActiveSpeaker(pair, 7.2);
    const s2 = selectActiveSpeaker(pair, 8.0);

    expect(s0?.id).toBe(1);
    expect(gap1).toBeNull();
    expect(s1?.id).toBe(2);
    expect(gap2).toBeNull();
    expect(s2?.id).toBe(1);
  });

  it("sanitizePetLine removes emoji and enforces 20-char 반말 limit", () => {
    expect(sanitizePetLine("오늘 정말 신난다!! ✨😊", "안녕")).toBe("오늘 정말 신난다!!");
    expect(sanitizePetLine("가나다라마바사아자차카타파하가나다라마바사", "안녕").length).toBeLessThanOrEqual(20);
    expect(sanitizePetLine("😊🌟", "잘 지냈어?")).toBe("잘 지냈어?");
  });

  it("computeBubbleClampShift clamps bubbles inside viewport + insets", () => {
    const vp = { width: 390, height: 844 };
    const insets = { top: 68, right: 12, bottom: 96, left: 12 };

    // Inside bounds -> no shift
    expect(computeBubbleClampShift({ left: 100, right: 220, top: 200, bottom: 230 }, vp, insets, 8)).toEqual({ dx: 0, dy: 0 });

    // Left overflow
    const leftClip = computeBubbleClampShift({ left: -24, right: 96, top: 200, bottom: 230 }, vp, insets, 8);
    expect(leftClip.dx).toBe(44); // -24 + 44 = 20 (= insets.left 12 + margin 8)
    expect(leftClip.dy).toBe(0);

    // Right overflow
    const rightClip = computeBubbleClampShift({ left: 310, right: 410, top: 200, bottom: 230 }, vp, insets, 8);
    expect(rightClip.dx).toBe(-40); // 410 - 40 = 370 (= 390 - 12 - 8)

    // Top inset overflow (under HomeHeader)
    const topClip = computeBubbleClampShift({ left: 100, right: 200, top: 40, bottom: 70 }, vp, insets, 8);
    expect(topClip.dy).toBe(36); // 40 + 36 = 76 (= 68 + 8)
  });

  it("safeRoofAnchor avoids the kitchen chimney at (+0.93, -0.45)", () => {
    const center = { x: 0, y: 0, z: -8 };
    const anchor = safeRoofAnchor(center, "kitchen");
    const chimney = { x: center.x + 0.93, z: center.z - 0.45 };
    const distXZ = Math.hypot(anchor.x - chimney.x, anchor.z - chimney.z);
    expect(anchor.x).toBeLessThan(center.x - 0.5);
    expect(distXZ).toBeGreaterThan(1.5);
  });
});
