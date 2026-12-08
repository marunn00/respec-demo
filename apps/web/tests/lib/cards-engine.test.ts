import { describe, expect, it } from "vitest";
import {
  buildChallengerDeck,
  buildTodayOffers,
  CLASH_MAX_DECK_SIZE,
  CLASH_MAX_PER_ELEMENT,
  CLASH_ROUNDS,
  simulateClashMatch,
  validateDeckSelection,
} from "@/lib/cards/engine";
import type { ClashCardDto } from "@/lib/cards/types";

const SAMPLE_HAND: ClashCardDto[] = [
  { id: "h1", key: "k_wood", name: "청목 기운", element: "wood", baseStars: 3, source: "saju", synergyTag: "saju_harmony", description: "목" },
  { id: "h2", key: "k_fire", name: "따뜻한 밥상", element: "fire", baseStars: 3, source: "meal", synergyTag: "meal_balance", description: "화" },
  { id: "h3", key: "k_water", name: "빗방울 하늘", element: "water", baseStars: 2, source: "weather", synergyTag: "weather_sync", description: "수" },
];

describe("별숲 한판 pure card engine", () => {
  it("is 100% deterministic for the same seed and non-violent across all events", () => {
    const offers = buildTodayOffers("user1:2026-12-06", SAMPLE_HAND);
    expect(offers).toHaveLength(3);

    const bench: ClashCardDto[] = [
      { id: "b1", key: "b_earth", name: "황금 잉어", element: "earth", baseStars: 3, source: "collection", synergyTag: "collection", description: "토" },
    ];
    const sel = validateDeckSelection(SAMPLE_HAND, offers[0], bench);
    expect(sel.ok).toBe(true);
    if (!sel.ok) return;

    const chal = buildChallengerDeck({
      seed: "user1:2026-12-06",
      dayPillar: "경오",
      stemElement: "metal",
      branchElement: "fire",
      season: "winter",
    });

    const run1 = simulateClashMatch({
      seed: "user1:2026-12-06",
      ownerDeck: sel.deck,
      challengerDeck: chal.deck,
      challengerName: chal.challengerName,
      challengerPillar: "경오",
      context: { weatherElement: "water", sajuElement: "wood", mealBalanced: true },
    });
    const run2 = simulateClashMatch({
      seed: "user1:2026-12-06",
      ownerDeck: sel.deck,
      challengerDeck: chal.deck,
      challengerName: chal.challengerName,
      challengerPillar: "경오",
      context: { weatherElement: "water", sajuElement: "wood", mealBalanced: true },
    });

    expect(run1).toEqual(run2);
    expect(run1.rounds).toHaveLength(CLASH_ROUNDS);
    expect(run1.ownerTotal).toBe(run1.rounds.reduce((s, r) => s + r.ownerStars, 0));
    expect(run1.challengerTotal).toBe(run1.rounds.reduce((s, r) => s + r.challengerStars, 0));

    for (const round of run1.rounds) {
      for (const ev of round.events) {
        expect(ev.starsDelta).toBeGreaterThan(0);
        expect(ev.text.length).toBeLessThanOrEqual(30);
        expect(ev.text).not.toMatch(/공격|피해|타격|HP|대미지/);
      }
    }
  });

  it("enforces max 6 cards and max 2 cards per element", () => {
    const doubleWoodHand: ClashCardDto[] = [
      { id: "h1", key: "w1", name: "목1", element: "wood", baseStars: 2, source: "saju", synergyTag: "saju_harmony", description: "" },
      { id: "h2", key: "w2", name: "목2", element: "wood", baseStars: 2, source: "meal", synergyTag: "meal_balance", description: "" },
      { id: "h3", key: "f1", name: "화1", element: "fire", baseStars: 2, source: "weather", synergyTag: "weather_sync", description: "" },
    ];
    const woodOffer: ClashCardDto = {
      id: "o1", key: "w3", name: "목3", element: "wood", baseStars: 2, source: "draft", synergyTag: "saju_harmony", description: "",
    };
    const resOverflow = validateDeckSelection(doubleWoodHand, woodOffer, []);
    expect(resOverflow).toEqual({ ok: false, error: "element_limit_exceeded" });

    const earthOffer: ClashCardDto = {
      id: "o2", key: "e1", name: "토1", element: "earth", baseStars: 2, source: "draft", synergyTag: "meal_balance", description: "",
    };
    const tooManyBench = validateDeckSelection(doubleWoodHand, earthOffer, [
      { id: "b1", key: "m1", name: "금1", element: "metal", baseStars: 2, source: "collection", synergyTag: "collection", description: "" },
      { id: "b2", key: "m2", name: "금2", element: "metal", baseStars: 2, source: "collection", synergyTag: "collection", description: "" },
      { id: "b3", key: "s1", name: "수1", element: "water", baseStars: 2, source: "collection", synergyTag: "collection", description: "" },
    ]);
    expect(tooManyBench).toEqual({ ok: false, error: "too_many_bench_cards" });

    expect(CLASH_MAX_DECK_SIZE).toBe(6);
    expect(CLASH_MAX_PER_ELEMENT).toBe(2);
  });

  it("triggers 상생 chains, weather match, meal balance, and collection synergies", () => {
    // wood -> fire (상생!), weather = water, mealBalanced = true, collection source
    const ownerDeck: ClashCardDto[] = [
      { id: "c1", key: "c_wood", name: "나무", element: "wood", baseStars: 2, source: "saju", synergyTag: "saju_harmony", description: "" },
      { id: "c2", key: "c_fire", name: "불", element: "fire", baseStars: 2, source: "meal", synergyTag: "meal_balance", description: "" },
      { id: "c3", key: "c_water", name: "물", element: "water", baseStars: 2, source: "collection", synergyTag: "weather_sync", description: "" },
    ];
    const chalDeck: ClashCardDto[] = [
      { id: "x1", key: "x_earth", name: "흙", element: "earth", baseStars: 1, source: "challenger", synergyTag: "collection", description: "" },
    ];
    const out = simulateClashMatch({
      seed: "synergy-test",
      ownerDeck,
      challengerDeck: chalDeck,
      challengerName: "도전자",
      challengerPillar: "갑자",
      context: { weatherElement: "water", sajuElement: "wood", mealBalanced: true },
    });

    const allEffects = new Set(out.rounds.flatMap((r) => r.events.filter((e) => e.side === "owner").map((e) => e.effect)));
    expect(allEffects.has("상생 연쇄")).toBe(true);
    expect(allEffects.has("날씨 호응")).toBe(true);
    expect(allEffects.has("식단 균형")).toBe(true);
    expect(allEffects.has("기운 공명")).toBe(true);
    expect(allEffects.has("도감 보물")).toBe(true);
  });
});
