import { describe, expect, it } from "vitest";
import { specialistFor } from "@/components/onboarding/PickTypeStep";
import { categoryForAdopt } from "@/components/onboarding/onboardingMachine";
import { WELCOME_RESIDENTS } from "@/components/onboarding/PixelScenes";
import { tutorialGroup } from "@/components/home/StartTutorial";
import { RECOMMENDED_SPECIES } from "@/lib/contracts";

// Team integration (2026-12-11): Yujin's onboarding now leads to 이수용's study fox, 은지's exercise shiba and Anita909's reading rabbit.
describe("team integration: onboarding meets the study, exercise and reading pets", () => {
  it("routes a written goal to the specialist pet that covers it", () => {
    expect(specialistFor("자격증 공부")).toBe("study");
    expect(specialistFor("토익 900점")).toBe("study");
    expect(specialistFor("매일 30분 걷기")).toBe("exercise");
    expect(specialistFor("주 3회 헬스")).toBe("exercise");
    expect(specialistFor("책 한 권 읽기")).toBe("book");
    expect(specialistFor("올해 소설 5권 완독")).toBe("book");
    expect(specialistFor("매일 15분 독서")).toBe("book");
    expect(specialistFor("독서실에서 영어 공부")).toBe("study");
    expect(specialistFor("강아지 산책")).toBe("exercise");
    expect(specialistFor("일찍 자기")).toBeNull();
  });

  it("adopts the study pet on the goal track with its own category", () => {
    expect(categoryForAdopt("study")).toBe("study");
    expect(categoryForAdopt("exercise")).toBe("exercise");
    expect(categoryForAdopt("book")).toBe("book");
    expect(categoryForAdopt("goal")).toBe("custom");
    expect(RECOMMENDED_SPECIES.book?.[0]).toBe("rabbit");
    expect(RECOMMENDED_SPECIES.study?.[0]).toBe("fox");
    expect(RECOMMENDED_SPECIES.exercise?.[0]).toBe("shiba");
  });

  it("puts the shiba, fox and rabbit on the welcome island with their jobs", () => {
    const roles = WELCOME_RESIDENTS.map((r) => `${r.species}:${r.role}`);
    expect(roles).toContain("shiba:운동");
    expect(roles).toContain("fox:공부");
    expect(roles).toContain("rabbit:독서");
    expect(WELCOME_RESIDENTS).toHaveLength(7);
    const xs = WELCOME_RESIDENTS.map((r) => r.x);
    expect([...xs].sort((a, b) => a - b)).toEqual(xs);
  });

  it("gives study pets their own start tutorial", () => {
    expect(tutorialGroup("book")).toBe("book");
    expect(tutorialGroup("study")).toBe("study");
    expect(tutorialGroup("exercise")).toBe("exercise");
  });
});
