import { describe, expect, it } from "vitest";
import { decayNeeds, DEFAULT_NEEDS } from "@/lib/life/activity/needs";

describe("needs decay is gentle (no-guilt: pets never look neglected after time away)", () => {
  it("a long absence counts as at most 6 hours of decay", () => {
    const sixH = decayNeeds(DEFAULT_NEEDS, 6 * 3600_000, "daydream");
    const twoDays = decayNeeds(DEFAULT_NEEDS, 48 * 3600_000, "daydream");
    expect(twoDays).toEqual(sixH);
  });
  it("passive decay never pushes a need below 20", () => {
    const low = { hunger: 22, energy: 21, fun: 25, social: 30 };
    const after = decayNeeds(low, 6 * 3600_000, "daydream");
    for (const v of Object.values(after)) expect(v).toBeGreaterThanOrEqual(20);
  });
  it("needs already below the floor are not raised by decay", () => {
    const after = decayNeeds({ hunger: 10, energy: 10, fun: 10, social: 10 }, 3600_000, "daydream");
    expect(after.fun).toBe(10);
  });
});
