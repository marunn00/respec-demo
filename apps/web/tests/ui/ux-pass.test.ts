import { describe, it, expect } from "vitest";
import { buildRadioItems } from "@/components/home/radioModel";
import { edgeMarker } from "@/components/home/PetLocator";
import { mergeLocalItems, type ChatItem } from "@/components/chat/chatModel";

const now = new Date("2026-12-10T01:00:00Z"); // 10:00 KST

describe("별숲 라디오", () => {
  it("interleaves pets and mixes activity, last word and diary", () => {
    const items = buildRadioItems({
      pets: [
        { id: 1, name: "콩이" },
        { id: 2, name: "별이" },
      ],
      lifeStates: {
        1: { activity: { label: "텃밭 가꾸는 중", endsAt: "2026-12-10T02:00:00Z", thought: "상추가 컸네" } } as never,
        2: { activity: { label: "산책하는 중", endsAt: "2026-12-10T02:00:00Z" } } as never,
      },
      threads: [
        { petId: 1, petName: "콩이", species: "panda", formStage: 1, category: "meal", unread: 0,
          lastMessage: { id: 9, content: "점심 잘 먹었네", isProactive: true, createdAt: "2026-12-10T00:30:00Z" } },
      ] as never,
      diary: { 2: [{ id: 3, at: "2026-12-10T00:10:00Z", kind: "stroll", text: "별이가 호숫가를 걸었어" }] as never },
      now,
    });
    expect(items.map((i) => i.petId).slice(0, 2)).toEqual([1, 2]);
    expect(items[0].text).toBe("콩이 “상추가 컸네”");
    expect(items.some((i) => i.kind === "message" && i.text === "콩이: 점심 잘 먹었네")).toBe(true);
    expect(items.some((i) => i.kind === "diary" && i.text.includes("호숫가"))).toBe(true);
  });
});

describe("off-screen pet marker", () => {
  const box = { left: 0, top: 100, right: 390, bottom: 600 };
  it("ignores pets on screen or just under the chrome", () => {
    expect(edgeMarker(200, 300, box)).toBeNull();
    expect(edgeMarker(-10, 300, box)).toBeNull();
  });
  it("pins a far-away pet to the nearest edge, pointing at it", () => {
    const m = edgeMarker(-400, 350, box)!;
    expect(m.x).toBeCloseTo(30);
    expect(Math.abs(m.angle)).toBeGreaterThan(3);
  });
});

describe("chat history reload", () => {
  it("keeps a local-only user line (held back before meal setup)", () => {
    const local: ChatItem = { key: "u1", role: "user", text: "점심에 김밥", createdAt: "2026-12-10T01:00:00Z", isProactive: false, local: true };
    expect(mergeLocalItems([], [local]).map((i) => i.text)).toEqual(["점심에 김밥"]);
  });
});

import { lampsForPets } from "@/components/game/gameModel";
import { isBirthdayToday } from "@/components/home/BirthdayCelebration";
import { faceWindow, opaqueBounds } from "@/scene/village/houseSigns";
import { validateVillageName } from "@/lib/users";
import { initialOnboarding, onboardingReducer } from "@/components/onboarding/onboardingMachine";

describe("2026-12-10 round 2", () => {
  it("only shows lamps the user's pets can light", () => {
    const lamps = [{ id: "energy" }, { id: "meal" }, { id: "talk" }];
    expect(lampsForPets(lamps, ["meal"]).map((l) => l.id)).toEqual(["meal", "talk"]);
    expect(lampsForPets(lamps, ["weather"]).map((l) => l.id)).toEqual(["energy", "talk"]);
  });

  it("knows a solar birthday in KST and leaves lunar ones alone", () => {
    const at = new Date("2026-12-09T16:00:00Z"); // 12-10 01:00 KST
    expect(isBirthdayToday("2000-12-10", "solar", at)).toBe(true);
    expect(isBirthdayToday("2000-12-10", "lunar", at)).toBe(false);
    expect(isBirthdayToday("2000-12-09", "solar", at)).toBe(false);
  });

  it("crops the top of a sprite for the house sign", () => {
    const rgba = new Uint8ClampedArray(64 * 64 * 4);
    for (let y = 10; y < 60; y++) for (let x = 20; x < 44; x++) rgba[(y * 64 + x) * 4 + 3] = 255;
    const b = opaqueBounds(rgba)!;
    expect(b).toEqual({ x0: 20, y0: 10, x1: 43, y1: 59 });
    expect(faceWindow(b, 30)).toEqual({ sx: 17, sy: 9 });
  });

  it("village names: trims 마을, limits length, null resets", () => {
    expect(validateVillageName("  달빛 마을 ")).toBe("달빛");
    expect(validateVillageName("")).toBeNull();
    expect(() => validateVillageName("아주아주아주긴마을이름입니다")).toThrow();
  });

  it("a written goal moves on to the species step; an empty one asks again", () => {
    const s0 = { ...initialOnboarding("type"), step: "type" as const };
    expect(onboardingReducer(s0, { type: "pickType", adopt: "goal", goalTitle: "  " }).error).toBeTruthy();
    const s1 = onboardingReducer(s0, { type: "pickType", adopt: "goal", goalTitle: "매일 30분 걷기" });
    expect(s1.step).toBe("species");
    expect(s1.goalTitle).toBe("매일 30분 걷기");
  });
});

import { decorForLevel, buildVillageLayout } from "@/scene/village/layout";
import { villageLevel, villageScore } from "@/components/home/villageGrowth";
import { tutorialGroup } from "@/components/home/StartTutorial";

describe("2026-12-10 round 3", () => {
  it("a new village starts sparse and fills in by level", () => {
    const pets = [{ id: 1, name: "콩", species: "panda", formStage: 1, category: "meal", location: "home", routineSlot: "home", hasUnread: false }] as never;
    const l0 = buildVillageLayout(pets, 0);
    const l4 = buildVillageLayout(pets, 4);
    expect(l0.decor.length).toBeLessThan(l4.decor.length);
    expect(l0.decor.some((d) => d.kind === "fountain")).toBe(false);
    expect(l0.decor.some((d) => d.kind === "notice")).toBe(l4.decor.some((d) => d.kind === "notice"));
    expect(decorForLevel(l4.decor, 4).length).toBe(l4.decor.length);
  });
  it("growth score: day one is level 0, more pets and days grow it", () => {
    const now = new Date("2026-12-10T03:00:00Z");
    expect(villageLevel(villageScore({ createdAt: now.toISOString(), pets: [{ level: 1 }], now }))).toBe(0);
    expect(villageLevel(villageScore({ createdAt: "2026-11-20T00:00:00Z", pets: [{ level: 2 }, { level: 1 }], now }))).toBeGreaterThanOrEqual(2);
  });
  it("tutorial groups by kind", () => {
    expect(tutorialGroup("diet")).toBe("meal");
    expect(tutorialGroup("compat")).toBe("saju");
    expect(tutorialGroup("custom")).toBe("goal");
  });
});
