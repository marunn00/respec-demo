import { describe, expect, it } from "vitest";
import { PET_VOICE_RULE, tamePetText } from "@/lib/llm/voice";

describe("tamePetText", () => {
  it("drops stock filler sentences when other text remains", () => {
    expect(tamePetText("별이는 항상 네 편이야! 남은 건 빨래야.")).toBe("남은 건 빨래야.");
    expect(tamePetText("오늘도 화이팅! 점심 사진 보내 줄래?")).toBe("점심 사진 보내 줄래?");
  });
  it("keeps the text if it is only filler", () => {
    expect(tamePetText("항상 네 편이야!")).toBe("항상 네 편이야!");
  });
  it("keeps at most one exclamation mark", () => {
    expect(tamePetText("좋아!! 같이 가자! 우산 챙겨!")).toBe("좋아! 같이 가자. 우산 챙겨.");
  });
  it("the shared rule bans the stock words", () => {
    expect(PET_VOICE_RULE).toContain("상투어");
  });
});
