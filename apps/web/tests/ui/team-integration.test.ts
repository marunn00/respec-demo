import { describe, expect, it } from "vitest";
import { specialistFor } from "@/components/onboarding/PickTypeStep";
import { categoryForAdopt } from "@/components/onboarding/onboardingMachine";
import { WELCOME_RESIDENTS } from "@/components/onboarding/PixelScenes";
import { tutorialGroup } from "@/components/home/StartTutorial";
import { RECOMMENDED_SPECIES } from "@/lib/contracts";

// Team integration (2026-12-11): Yujin's onboarding now leads to 이수용's study fox and 은지's exercise shiba.
describe("team integration: onboarding meets the study and exercise pets", () => {
  it("routes a written goal to the specialist pet that covers it", () => {
    expect(specialistFor("자격증 공부")).toBe("study");
    expect(specialistFor("토익 900점")).toBe("study");
    expect(specialistFor("매일 30분 걷기")).toBe("exercise");
    expect(specialistFor("주 3회 헬스")).toBe("exercise");
    expect(specialistFor("책 한 권 읽기")).toBeNull();
    expect(specialistFor("일찍 자기")).toBeNull();
  });

  it("adopts the study pet on the goal track with its own category", () => {
    expect(categoryForAdopt("study")).toBe("study");
    expect(categoryForAdopt("exercise")).toBe("exercise");
    expect(categoryForAdopt("goal")).toBe("custom");
    expect(RECOMMENDED_SPECIES.study?.[0]).toBe("fox");
    expect(RECOMMENDED_SPECIES.exercise?.[0]).toBe("shiba");
  });

  it("puts the shiba and the fox on the welcome island with their jobs", () => {
    const roles = WELCOME_RESIDENTS.map((r) => `${r.species}:${r.role}`);
    expect(roles).toContain("shiba:운동");
    expect(roles).toContain("fox:공부");
    expect(WELCOME_RESIDENTS).toHaveLength(6);
    const xs = WELCOME_RESIDENTS.map((r) => r.x);
    expect([...xs].sort((a, b) => a - b)).toEqual(xs);
  });

  it("gives study pets their own start tutorial", () => {
    expect(tutorialGroup("study")).toBe("study");
    expect(tutorialGroup("exercise")).toBe("exercise");
  });
});
