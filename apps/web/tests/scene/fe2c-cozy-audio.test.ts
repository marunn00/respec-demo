import { describe, it, expect } from "vitest";
import {
  MATERIAL_PLACE_PRESET,
  PENTATONIC_HZ,
  SPECIES_VOICE,
  foleyForItem,
  voiceProfileFor,
} from "@/scene/audio/synthConfig";
import { CozyAudio } from "@/scene/audio/CozyAudio";

interface OscRecord {
  type: OscillatorType;
  startHz: number;
  ramps: number[];
}

function makeFakeWindow() {
  const oscillators: OscRecord[] = [];
  const noises: number[] = [];

  class FakeAudioContext {
    currentTime = 1.0;
    sampleRate = 44100;
    state: AudioContextState = "running";
    destination = {};
    resume() {
      return Promise.resolve();
    }
    close() {
      return Promise.resolve();
    }
    createBuffer(_ch: number, len: number, _rate: number) {
      const data = new Float32Array(len);
      return { getChannelData: () => data } as unknown as AudioBuffer;
    }
    createGain() {
      return {
        gain: {
          value: 0,
          setValueAtTime() {},
          setTargetAtTime() {},
          linearRampToValueAtTime() {},
          exponentialRampToValueAtTime() {},
        },
        connect() {},
      };
    }
    createBiquadFilter() {
      const f = { type: "bandpass" as BiquadFilterType, frequency: { value: 0 }, Q: { value: 1 }, connect() {} };
      return f;
    }
    createOscillator() {
      const rec: OscRecord = { type: "sine", startHz: 0, ramps: [] };
      oscillators.push(rec);
      const node = {
        get type() {
          return rec.type;
        },
        set type(v: OscillatorType) {
          rec.type = v;
        },
        frequency: {
          value: 0,
          setValueAtTime(v: number) {
            rec.startHz = v;
          },
          exponentialRampToValueAtTime(v: number) {
            rec.ramps.push(v);
          },
        },
        connect() {},
        start() {},
        stop() {},
      };
      return node;
    }
    createBufferSource() {
      return {
        buffer: null,
        loop: false,
        connect() {},
        start() {
          noises.push(1);
        },
        stop() {},
      };
    }
  }

  return { FakeAudioContext, oscillators, noises };
}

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
    expect(foleyForItem("yard_lantern")).toBe("stone");
    expect(foleyForItem("yard_mailbox")).toBe("metal");
    expect(foleyForItem("yard_bench")).toBe("wood");
    expect(foleyForItem("yard_flower_arch")).toBe("grass");
    expect(foleyForItem("yard_pinwheel")).toBe("grass");

    // Every placement material preset has distinct start frequency
    const startHzs = new Set(Object.values(MATERIAL_PLACE_PRESET).map((p) => p.startHz));
    expect(startHzs.size).toBe(7);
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
    audio.playPickup();
    audio.playRotate();
    audio.playInvalid();
    audio.playPlace("yard_lantern");
    audio.setAmbience({ rain: 0.7, wind: 20, inRoom: false });
    audio.setEnabled(true);
    audio.unlock();
    audio.playPetVoice("panda");
    audio.setEnabled(false);
    audio.dispose();
    audio.dispose(); // idempotent
  });

  it("synthesizes pickup blip, rotate tick, invalid thud, and distinct per-material placement pops only when unmuted", () => {
    const g = globalThis as { window?: unknown };
    const prevWin = g.window;
    const { FakeAudioContext, oscillators, noises } = makeFakeWindow();
    g.window = { AudioContext: FakeAudioContext };

    const audio = new CozyAudio();
    try {
      // Muted by default: calling studio sounds must not create WebAudio nodes or even instantiate AudioContext
      audio.unlock();
      audio.playPickup();
      audio.playRotate();
      audio.playInvalid();
      audio.playPlace("wood");
      expect(oscillators).toHaveLength(0);
      expect(noises).toHaveLength(0);

      // Unmute -> ambience starts (1 LFO osc + 3 looping noise sources)
      audio.setEnabled(true);
      audio.unlock();
      const baseOscCount = oscillators.length;
      const baseNoiseCount = noises.length;

      audio.playPickup();
      const pickupOsc = oscillators[baseOscCount];
      expect(pickupOsc.startHz).toBe(420);
      expect(pickupOsc.ramps[0]).toBe(660);

      audio.playRotate();
      const rotOsc = oscillators[baseOscCount + 1];
      expect(rotOsc.startHz).toBe(760);
      expect(rotOsc.ramps[0]).toBe(540);

      const beforeInvalidNoise = noises.length;
      audio.playInvalid();
      const invOsc = oscillators[baseOscCount + 2];
      expect(invOsc.startHz).toBe(155);
      expect(invOsc.ramps[0]).toBe(92);
      expect(noises.length).toBeGreaterThan(beforeInvalidNoise);

      // Distinct material placement pops across yard/room catalog items
      const placeStarts: number[] = [];
      for (const itemId of ["yard_bench", "yard_lantern", "crystal_orb", "yard_mailbox", "bed_cozy", "plant_monstera", "water_station"]) {
        const idx = oscillators.length;
        audio.playPlace(itemId);
        placeStarts.push(oscillators[idx].startHz);
      }
      expect(new Set(placeStarts).size).toBe(7);

      // Re-muting stops new sound nodes from spawning
      audio.setEnabled(false);
      const frozenOsc = oscillators.length;
      const frozenNoise = noises.length;
      audio.playPickup();
      audio.playPlace("crystal_orb");
      audio.playRotate();
      audio.playInvalid();
      expect(oscillators.length).toBe(frozenOsc);
      expect(noises.length - frozenNoise).toBe(0);
      void baseNoiseCount;
    } finally {
      audio.dispose();
      g.window = prevWin;
    }
  });
});
