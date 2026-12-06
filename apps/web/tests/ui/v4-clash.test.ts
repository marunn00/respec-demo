import { describe, expect, it, vi } from "vitest";
import type { ClashCardDto, ClashRoundDto } from "@/lib/contracts";
import { parseSheetQuery, withSheetQuery } from "@/components/shell/sheetUrl";
import {
  buildPlaybackSteps,
  canAddBenchCard,
  canSelectOffer,
  cozyOutcomeCopy,
  maxBenchAllowed,
} from "@/components/game/clashModel";
import { fetchClashToday, playClash } from "@/components/game/gameApi";

function card(id: string, element: ClashCardDto["element"], source: ClashCardDto["source"] = "collection"): ClashCardDto {
  return {
    id,
    key: id,
    name: `카드 ${id}`,
    element,
    baseStars: 2,
    source,
    synergyTag: "saju_harmony",
    description: "테스트 카드",
  };
}

describe("v4 별숲 한판 URL & deck rules", () => {
  it("supports ?clash=1 in sheetUrl helpers", () => {
    expect(parseSheetQuery("?clash=1")).toEqual({ kind: "clash", petId: null });
    expect(withSheetQuery("/home", { kind: "clash", petId: null })).toBe("/home?clash=1");
  });

  it("caps bench size leaving space for 1 draft offer within maxDeckSize", () => {
    expect(maxBenchAllowed(3, 6)).toBe(2);
    expect(maxBenchAllowed(4, 6)).toBe(1);
    expect(maxBenchAllowed(5, 6)).toBe(0);
    expect(maxBenchAllowed(6, 6)).toBe(0);
  });

  it("enforces maxPerElement and ensures at least one offer stays eligible", () => {
    const hand = [card("h1", "wood", "saju"), card("h2", "fire", "meal"), card("h3", "earth", "weather")];
    const offers = [
      card("o1", "wood", "draft"),
      card("o2", "fire", "draft"),
      card("o3", "water", "draft"),
    ];

    // Adding a wood bench card brings wood count to 2 (maxPerElement), blocking o1 but leaving o2/o3 open.
    const benchWood = card("b1", "wood");
    expect(canAddBenchCard(hand, [], benchWood, offers, 6, 2).ok).toBe(true);

    // Adding a second wood bench card exceeds maxPerElement=2.
    expect(canAddBenchCard(hand, [benchWood], card("b2", "wood"), offers, 6, 2).ok).toBe(false);

    // Selecting o1 when wood already has 2 is disallowed.
    expect(canSelectOffer(hand, [benchWood], offers[0], 6, 2).ok).toBe(false);
    expect(canSelectOffer(hand, [benchWood], offers[2], 6, 2).ok).toBe(true);
  });

  it("flattens 4 rounds cleanly for auto-run playback and sums running stars", () => {
    const rounds: ClashRoundDto[] = [
      {
        round: 1,
        theme: "아침 기운 모으기",
        ownerStars: 3,
        challengerStars: 2,
        events: [
          { cardKey: "k1", cardName: "햇살", side: "owner", effect: "synergy", starsDelta: 3, text: "아침 빛이 모였어요" },
          { cardKey: "c1", cardName: "별빛", side: "challenger", effect: "base", starsDelta: 2, text: "상대 별빛이 반짝여요" },
        ],
      },
      {
        round: 2,
        theme: "한낮 별빛 산책",
        ownerStars: 2,
        challengerStars: 3,
        events: [
          { cardKey: "c2", cardName: "구름", side: "challenger", effect: "base", starsDelta: 3, text: "별지기가 별을 담았어요" },
        ],
      },
    ];

    const steps = buildPlaybackSteps(rounds);
    expect(steps.filter((s) => s.kind === "round_start")).toHaveLength(2);
    const last = steps[steps.length - 1];
    expect(last.ownerTotalSoFar).toBe(5);
    expect(last.challengerTotalSoFar).toBe(5);
  });

  it("renders warm non-punitive outcome copy across ahead/tied/behind", () => {
    for (const outcome of ["ahead", "tied", "behind"] as const) {
      const copy = cozyOutcomeCopy(outcome);
      expect(copy.title.length).toBeGreaterThan(0);
      expect(copy.title + copy.subtitle).not.toMatch(/패배|실패|망|lose|defeat/i);
    }
  });
});

describe("v4 clash API graceful fallback", () => {
  it("falls back to mock ClashTodayDto and play result on HTTP 404", async () => {
    const orig = globalThis.fetch;
    globalThis.fetch = vi.fn().mockResolvedValue(new Response(null, { status: 404 })) as typeof fetch;
    try {
      const today = await fetchClashToday("demo");
      expect(today.hand.length).toBeGreaterThan(0);
      expect(today.offers).toHaveLength(3);

      const played = await playClash("demo", {
        draftCardId: today.offers[0].id,
        benchKeys: [],
      });
      expect(played.result.rounds).toHaveLength(4);
      expect(["ahead", "tied", "behind"]).toContain(played.result.outcome);
    } finally {
      globalThis.fetch = orig;
    }
  });
});

import { buildHomeModel } from "@/components/home/homeModel";
import { genomeFromInput, wearablesFromInput } from "@/scene/village/villagePets";
import type { PetSummary } from "@/lib/pets";

describe("v4 village appearance parity", () => {
  it("forwards genome paletteId/rarity/traits, wearables, and bondLevel into VillagePetInput", () => {
    const pet: PetSummary = {
      id: 7,
      userId: 1,
      track: "life",
      category: "saju",
      name: "별이",
      species: "spirit",
      formStage: 2,
      rarity: "shiny",
      archetype: "stargazer",
      genome: {
        species: "spirit",
        formStage: 2,
        paletteId: "aurora",
        rarity: "shiny",
        traits: {
          headGear: "halo_crown",
          tailBack: "ribbon_2",
          auraWing: "wing_2",
          eyes: "mystic",
          effect: "starlight",
        },
        archetype: "stargazer",
      },
      wearables: { head: "hat_beret", face: "glasses_round", back: "cape_star" },
      xp: 120,
      level: 4,
      bondLevel: 7,
      streak: 3,
      mood: "calm",
      isOnDesktop: false,
      lastProactiveAt: null,
      room: null,
      createdAt: "2026-12-01T00:00:00.000Z",
      updatedAt: "2026-12-01T00:00:00.000Z",
    };

    const home = buildHomeModel({
      pets: [pet],
      lifeStates: {},
      threads: [],
      now: new Date("2026-12-06T03:00:00.000Z"),
    });
    const vp = home.villagePets[0];
    expect(vp.bondLevel).toBe(7);
    expect(vp.wearables).toEqual({
      head: "hat_beret",
      face: "glasses_round",
      back: "cape_star",
    });
    expect(vp.genome?.paletteId).toBe("aurora");
    expect(vp.genome?.rarity).toBe("shiny");

    const parsedGenome = genomeFromInput(vp);
    const parsedWearables = wearablesFromInput(vp);
    expect(parsedGenome.paletteId).toBe("aurora");
    expect(parsedGenome.traits.headGear).toBe("halo_crown");
    expect(parsedGenome.traits.tailBack).toBe("ribbon_2");
    expect(parsedGenome.traits.effect).toBe("starlight");
    expect(parsedWearables).toEqual({
      head: "hat_beret",
      face: "glasses_round",
      back: "cape_star",
    });
  });
});
