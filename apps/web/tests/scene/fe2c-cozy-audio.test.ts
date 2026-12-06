import { describe, it, expect } from "vitest";
import { PENTATONIC_HZ, SPECIES_VOICE, foleyForItem, voiceProfileFor } from "@/scene/audio/synthConfig";
import { CozyAudio } from "@/scene/audio/CozyAudio";

const ALL_SPECIES = [
  "panda",
  "deer",
  "penguin",
  "koala",
  "axolotl",
  "fox",
  "cat",
  "redpanda",
  "tiger",
  "puppy",
  "spirit",
  "owl",
  "dragon",
  "shiba",
] as const;

describe("CozyAudio & synthConfig (TDD)", () => {
  it("provides distinct voice profiles for all 14 designer species + fallback", () => {
    const bases = new Set<number>();
    for (const sp of ALL_SPECIES) {
      const v = voiceProfileFor(sp);
      expect(SPECIES_VOICE[sp]).toBeDefined();
      expect(v.baseHz).toBeGreaterThan(150);
      expect(v.baseHz).toBeLessThan(1200);
      expect(v.syllables).toBeGreaterThanOrEqual(2);
      bases.add(v.baseHz);
    }
    expect(bases.size).toBeGreaterThanOrEqual(10);
    expect(voiceProfileFor("unknown_species").baseHz).toBeGreaterThan(200);
  });

  it("PENTATONIC_HZ is strictly ascending and foleyForItem maps catalog items", () => {
    for (let i = 1; i < PENTATONIC_HZ.length; i++) {
      expect(PENTATONIC_HZ[i]).toBeGreaterThan(PENTATONIC_HZ[i - 1]);
    }
    expect(foleyForItem("tea_table")).toBe("wood");
    expect(foleyForItem("crystal_orb")).toBe("ceramic");
    expect(foleyForItem("bed_cozy")).toBe("fabric");
    expect(foleyForItem("water_station")).toBe("water");
    expect(foleyForItem("plant_monstera")).toBe("grass");
  });

  it("CozyAudio starts muted by default and safely no-ops without AudioContext or when muted", () => {
    const audio = new CozyAudio();
    expect(audio.enabled).toBe(false);

    // Must not throw when muted or in Node without AudioContext
    audio.playPetVoice("spirit");
    audio.playPop(0);
    audio.playCollect();
    audio.playCelebrate();
    audio.playFoley("wood");
    audio.setAmbience({ rain: 0.7, wind: 20, inRoom: false });
    audio.setEnabled(true);
    audio.unlock();
    audio.playPetVoice("panda");
    audio.setEnabled(false);
    audio.dispose();
    audio.dispose(); // idempotent
  });
});
