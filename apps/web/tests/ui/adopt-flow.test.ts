import { describe, expect, it } from "vitest";
import {
  allowedMealModes,
  initialOnboarding,
  isMealMinorOnboarding,
  needsBirthday,
  onboardingReducer,
  type OnboardingAction,
  type OnboardingState,
} from "@/components/onboarding/onboardingMachine";
import { SPECIES_COPY, speciesCopy } from "@/components/onboarding/speciesCopy";
import { SPECIES_IDS } from "@/lib/catalog";

const NOW = new Date("2026-12-05T03:00:00.000Z"); // 12:00 KST

function run(state: OnboardingState, ...actions: OnboardingAction[]) {
  return actions.reduce(onboardingReducer, state);
}

describe("onboardingReducer", () => {
  it("existing nickname → returning, no birth year asked", () => {
    const s = run(initialOnboarding(), { type: "set", field: "nickname", value: "demo" }, { type: "submitName" }, { type: "nameChecked", exists: true });
    expect(s.step).toBe("returning");
  });

  it("new nickname needs 2–12 characters, then birth year", () => {
    let s = run(initialOnboarding(), { type: "set", field: "nickname", value: "별" }, { type: "submitName" }, { type: "nameChecked", exists: false });
    expect(s.step).toBe("name");
    expect(s.error).toBe("2자 이상 적어 주세요");
    s = run(s, { type: "set", field: "nickname", value: "  별님  " }, { type: "submitName" }, { type: "nameChecked", exists: false });
    expect(s.step).toBe("village");
    s = run(s, { type: "set", field: "villageName", value: "달빛 마을" }, { type: "submitVillage" });
    expect(s.step).toBe("birth");
    expect(s.villageName).toBe("달빛");
    expect(s.nickname).toBe("별님");
  });

  it("under-14 → age_blocked step (no account)", () => {
    const s = run({ ...initialOnboarding(), step: "birth" }, { type: "set", field: "birthYear", value: "2013" }, { type: "submitBirth", now: NOW });
    expect(s.step).toBe("age_blocked");
  });

  it("처음으로 after age_blocked returns to the welcome step with nickname and year cleared", () => {
    const blocked = run(
      initialOnboarding(),
      { type: "set", field: "nickname", value: "어린이" },
      { type: "submitName" },
      { type: "nameChecked", exists: false },
      { type: "submitVillage" },
      { type: "set", field: "birthYear", value: "2015" },
      { type: "submitBirth", now: NOW }
    );
    expect(blocked.step).toBe("age_blocked");
    const s = run(blocked, { type: "restart" });
    expect(s.step).toBe("name");
    expect(s.nickname).toBe("");
    expect(s.birthYear).toBe("");
    // back does nothing on the blocked screen (no shortcut around it)
    expect(run(blocked, { type: "back" }).step).toBe("age_blocked");
  });

  it("server under_age (403) also lands on age_blocked", () => {
    const s = run({ ...initialOnboarding(), step: "birth" }, { type: "serverError", code: "under_age", message: "x" });
    expect(s.step).toBe("age_blocked");
  });

  it("birth year range error uses the spec copy", () => {
    const s = run({ ...initialOnboarding(), step: "birth" }, { type: "set", field: "birthYear", value: "1800" }, { type: "submitBirth", now: NOW });
    expect(s.error).toBe("1900~2026 사이로 적어 주세요");
  });

  it("meal pet never asks the birthday", () => {
    const s = run(
      initialOnboarding("type", { birthYear: 2000, birthDate: null }),
      { type: "pickType", adopt: "meal" },
      { type: "pickSpecies", species: "panda", defaultName: "콩이" },
      { type: "submitPetName" }
    );
    expect(s.petName).toBe("콩이");
    expect(s.step).toBe("petName");
    expect(needsBirthday(s)).toBe(false);
  });

  it("saju pet without a birth date asks for it after naming", () => {
    const s = run(
      initialOnboarding("type", { birthYear: 2000, birthDate: null }),
      { type: "pickType", adopt: "saju" },
      { type: "pickSpecies", species: "spirit", defaultName: "별이" },
      { type: "submitPetName" }
    );
    expect(s.step).toBe("birthday");
    expect(run(s, { type: "petCreated", petId: 3 }).step).toBe("done");
  });

  it("saju pet with a known birth date skips the birthday step", () => {
    const s = run(
      initialOnboarding("type", { birthYear: 2000, birthDate: "2000-03-15" }),
      { type: "pickType", adopt: "saju" },
      { type: "pickSpecies", species: "owl", defaultName: "부엉" },
      { type: "submitPetName" }
    );
    expect(s.step).toBe("petName");
  });

  it("back keeps typed values", () => {
    const s = run(
      initialOnboarding("type"),
      { type: "pickType", adopt: "meal" },
      { type: "pickSpecies", species: "panda", defaultName: "콩이" },
      { type: "set", field: "petName", value: "보리" },
      { type: "back" }
    );
    expect(s.step).toBe("species");
    expect(run(s, { type: "pickSpecies", species: "panda", defaultName: "콩이" }).petName).toBe("보리");
  });

  it("weather pet: species → location → name; back from name returns to location, then species", () => {
    let s = run(initialOnboarding("type"), { type: "pickType", adopt: "weather" }, { type: "pickSpecies", species: "penguin", defaultName: "콩이" });
    expect(s.step).toBe("location");
    s = run(s, { type: "locationSaved" });
    expect(s.step).toBe("petName");
    s = run(s, { type: "back" });
    expect(s.step).toBe("location");
    expect(run(s, { type: "back" }).step).toBe("species");
    expect(needsBirthday({ type: "weather", userBirthDate: null })).toBe(false);
  });
});

describe("meal minor rules", () => {
  it("meal + minor → modes exclude lose|gain", () => {
    const minor = isMealMinorOnboarding({ userBirthYear: 2008 }, NOW);
    expect(minor).toBe(true);
    expect(allowedMealModes(minor)).toEqual(["balance"]);
    expect(allowedMealModes(false)).toEqual(expect.arrayContaining(["lose", "gain"]));
    expect(isMealMinorOnboarding({ userBirthYear: 2007 }, NOW)).toBe(false);
  });
});

describe("species copy (Appendix A)", () => {
  it("covers all 14 species with a line and a default name", () => {
    for (const id of SPECIES_IDS) {
      expect(SPECIES_COPY[id]?.line).toBeTruthy();
      expect(SPECIES_COPY[id]?.name).toBeTruthy();
    }
    expect(speciesCopy("spirit")).toEqual({ label: "정령", line: "조용히 별을 읽는 친구", name: "별이" });
  });
});
