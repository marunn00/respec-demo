import { describe, expect, it } from "vitest";
import { buildTemplateProactiveGreeting } from "@/lib/llm/templates";

describe("proactive greeting follows the pet's category", () => {
  for (const period of ["morning", "day", "sunset", "night"] as const) {
    it(`weather pet never mentions saju (${period})`, () => {
      const text = buildTemplateProactiveGreeting({ petName: "펭이", track: "life", category: "weather", period });
      expect(text).not.toMatch(/사주|기운|운세/);
      expect(text).toMatch(/날씨|하늘|우산/);
    });
    it(`meal pet never mentions saju (${period})`, () => {
      const text = buildTemplateProactiveGreeting({ petName: "콩이", track: "life", category: "meal", period });
      expect(text).not.toMatch(/사주|운세/);
    });
  }
  it("saju pet keeps the saju line with correct josa", () => {
    expect(buildTemplateProactiveGreeting({ petName: "별이", track: "life", category: "saju", period: "day" })).toContain("사주");
    expect(buildTemplateProactiveGreeting({ petName: "구름", track: "life", category: "saju", period: "day" })).toContain("구름이 곁에서");
  });
});
