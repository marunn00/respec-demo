import { describe, expect, it } from "vitest";
import {
  AMBIENT_SCRIPTS,
  buildCrossDomainBridge,
  buildDisambiguationChips,
  selectAmbientOpening,
} from "../src";

describe("dialogue-director Animal Crossing ambient engine", () => {
  it("contains 21 scripts across dog (7), cat (7), and study (7)", () => {
    expect(AMBIENT_SCRIPTS.length).toBe(21);
    expect(AMBIENT_SCRIPTS.filter((s) => s.species === "dog").length).toBe(7);
    expect(AMBIENT_SCRIPTS.filter((s) => s.species === "cat").length).toBe(7);
    expect(AMBIENT_SCRIPTS.filter((s) => s.domain === "study").length).toBe(7);
  });

  it("hides unverified draft_medical scripts by default and shows winter dog diet only when allowed", () => {
    const winterEvening = new Date("2026-12-01T19:00:00+09:00");
    const safeTurn = selectAmbientOpening(
      {
        nickname: "maru",
        petSpecies: "dog",
        petRealName: "보리",
        now: winterEvening,
        allowUnverifiedMedical: false,
      },
      [],
      { preferredDomain: "pet" }
    );
    expect(safeTurn.reviewStatus).not.toBe("draft_medical");
    expect(safeTurn.openingText).toContain("보리");
    expect(safeTurn.chips.length).toBeGreaterThanOrEqual(3);

    const vetUnlocked = selectAmbientOpening(
      {
        nickname: "maru",
        petSpecies: "dog",
        petRealName: "보리",
        now: winterEvening,
        recentMood: "tired",
        allowUnverifiedMedical: true,
      },
      [],
      { preferredDomain: "pet" }
    );
    expect(vetUnlocked.scriptId).toBe("dog_winter_diet_hydration");
    expect(vetUnlocked.openingText).toContain("겨울");
    expect(vetUnlocked.chips.some((c) => c.intentId === "hlt_appetite_energy")).toBe(true);
  });

  it("enforces 7-day cooldown so the same greeting does not repeat back-to-back", () => {
    const now = new Date("2026-12-01T19:30:00+09:00");
    const first = selectAmbientOpening(
      { nickname: "maru", petSpecies: "cat", petRealName: "모찌", now },
      [],
      { preferredDomain: "pet" }
    );
    const second = selectAmbientOpening(
      { nickname: "maru", petSpecies: "cat", petRealName: "모찌", now },
      [{ scriptId: first.scriptId, shownAt: new Date("2026-11-30T19:30:00+09:00") }],
      { preferredDomain: "pet" }
    );
    expect(second.scriptId).not.toBe(first.scriptId);
  });

  it("builds cross-domain bridges between pet care and study sessions", () => {
    const now = new Date("2026-12-01T20:00:00+09:00");
    const afterWalk = buildCrossDomainBridge(
      { kind: "pet_walk", minutes: 20 },
      { nickname: "maru", petSpecies: "dog", petRealName: "보리", favoriteSubject: "수학", now }
    );
    expect(afterWalk?.domain).toBe("study");
    expect(afterWalk?.openingText).toContain("수학");

    const afterStudy = buildCrossDomainBridge(
      { kind: "study_session", minutes: 45, subject: "수학" },
      { nickname: "maru", petSpecies: "cat", petRealName: "모찌", favoriteSubject: "수학", now }
    );
    expect(afterStudy?.domain).toBe("pet");
    expect(afterStudy?.openingText).toContain("모찌");
  });

  it("returns 2-button disambiguation chips for empirically confused intent pairs", () => {
    const pair = buildDisambiguationChips("tnd_too_heavy", "sch_conflict");
    expect(pair).not.toBeNull();
    expect(pair?.options.length).toBe(2);
    expect(pair?.options.map((o) => o.intentId).sort()).toEqual([
      "sch_conflict",
      "tnd_too_heavy",
    ]);
  });
});
