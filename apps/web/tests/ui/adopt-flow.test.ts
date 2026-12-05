import { describe, expect, it } from "vitest";
import {
  ageOn,
  allowedMealModes,
  initialOnboarding,
  isMealMinorOnboarding,
  mealProfilePayload,
  onboardingReducer,
  type OnboardingAction,
  type OnboardingState,
} from "@/components/onboarding/onboardingMachine";

const NOW = new Date("2026-12-05T03:00:00.000Z"); // 12:00 KST

function run(state: OnboardingState, ...actions: OnboardingAction[]) {
  return actions.reduce(onboardingReducer, state);
}

describe("onboardingReducer", () => {
  it("name → birth, rejecting an empty name", () => {
    let s = run(initialOnboarding(), { type: "submitName" });
    expect(s.step).toBe("name");
    expect(s.error).toBeTruthy();
    s = run(s, { type: "set", field: "nickname", value: "  별님  " }, { type: "submitName" });
    expect(s.step).toBe("birth");
    expect(s.nickname).toBe("별님");
  });

  it("under-14 → age_blocked step", () => {
    const s = run(
      { ...initialOnboarding(), step: "birth" },
      { type: "set", field: "birthYear", value: "2014" },
      { type: "submitBirth", now: NOW }
    );
    expect(s.step).toBe("age_blocked");
  });

  it("server under_age (403) also lands on age_blocked", () => {
    const s = run({ ...initialOnboarding(), step: "birth" }, { type: "serverError", code: "under_age", message: "x" });
    expect(s.step).toBe("age_blocked");
  });

  it("14+ stays on birth with no error so the page can call the server", () => {
    const s = run(
      { ...initialOnboarding(), step: "birth" },
      { type: "set", field: "birthYear", value: "2010" },
      { type: "submitBirth", now: NOW }
    );
    expect(s.step).toBe("birth");
    expect(s.error).toBeNull();
  });

  it("existing user with pets skips adoption", () => {
    const s = run(initialOnboarding(), { type: "entered", birthYear: 2000, birthDate: null, hasPets: true });
    expect(s.step).toBe("done");
  });

  it("saju adoption skips the meal profile", () => {
    const s = run(
      initialOnboarding("type", { birthYear: 2000, birthDate: null }),
      { type: "pickType", adopt: "saju" },
      { type: "pickSpecies", species: "spirit" },
      { type: "set", field: "petName", value: "별이" },
      { type: "submitPetName" },
      { type: "petCreated", petId: 3 }
    );
    expect(s.step).toBe("build");
    expect(s.createdPetId).toBe(3);
  });

  it("meal adoption goes through the profile step", () => {
    const s = run(
      initialOnboarding("type", { birthYear: 2000, birthDate: null }),
      { type: "pickType", adopt: "meal" },
      { type: "pickSpecies", species: "panda" },
      { type: "petCreated", petId: 4 }
    );
    expect(s.step).toBe("mealProfile");
    expect(run(s, { type: "mealSaved" }).step).toBe("build");
  });

  it("back walks species → type", () => {
    const s = run(initialOnboarding("type"), { type: "pickType", adopt: "meal" }, { type: "back" });
    expect(s.step).toBe("type");
  });
});

describe("meal minor rules", () => {
  it("meal + minor → modes exclude lose|gain", () => {
    const minor = isMealMinorOnboarding({ userBirthYear: 2008, userBirthDate: null }, NOW);
    expect(minor).toBe(true);
    const modes = allowedMealModes(minor);
    expect(modes).not.toContain("lose");
    expect(modes).not.toContain("gain");
    expect(allowedMealModes(false)).toEqual(expect.arrayContaining(["lose", "gain"]));
  });

  it("a minor's payload can never carry lose/gain even if the state was tampered", () => {
    const state: OnboardingState = {
      ...initialOnboarding("type", { birthYear: 2010, birthDate: null }),
      type: "meal",
      meal: { sex: "M", heightCm: "170", activity: 3, mode: "lose" },
    };
    const payload = mealProfilePayload(state, NOW);
    expect(payload).toMatchObject({ mode: "balance", heightCm: 170, showKcal: false });
  });

  it("age uses the birth date when known, otherwise the conservative year", () => {
    expect(ageOn(2007, "2007-12-01", NOW)).toBe(19);
    expect(ageOn(2007, "2007-12-25", NOW)).toBe(18);
    expect(ageOn(2007, null, NOW)).toBe(18);
  });

  it("rejects implausible height", () => {
    const s = { ...initialOnboarding("type", { birthYear: 1995, birthDate: null }), meal: { sex: "F" as const, heightCm: "17", activity: 2 as const, mode: "balance" as const } };
    expect(mealProfilePayload(s, NOW)).toHaveProperty("error");
  });
});
