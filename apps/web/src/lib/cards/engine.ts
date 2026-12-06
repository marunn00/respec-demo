import type { CollectionKind, Season } from "../contracts";
import { GENERATES } from "../saju/core";
import type {
  ClashCardDto,
  ClashElement,
  ClashEventDto,
  ClashRoundDto,
  ClashSimulationContext,
  ClashSimulationOutput,
} from "./types";

export const CLASH_MAX_DECK_SIZE = 6;
export const CLASH_MAX_PER_ELEMENT = 2;
export const CLASH_ROUNDS = 4;

export const ELEMENT_NAME_KO: Record<ClashElement, string> = {
  wood: "나무(木)",
  fire: "불(火)",
  earth: "흙(土)",
  metal: "쇠(金)",
  water: "물(水)",
};

const ROUND_THEMES = [
  "아침 기운 모으기",
  "한낮 별빛 산책",
  "저녁 호흡 맞추기",
  "밤하늘 별무리 피날레",
] as const;

export const DRAFT_OFFER_POOL: readonly Omit<ClashCardDto, "id" | "source">[] = [
  { key: "offer_sprout", name: "새벽 이슬 잎사귀", element: "wood", baseStars: 2, synergyTag: "saju_harmony", description: "상생 사슬을 여는 맑은 나무 카드" },
  { key: "offer_sunbeam", name: "따스한 햇살 한 줌", element: "fire", baseStars: 2, synergyTag: "weather_sync", description: "화창한 날 반짝이는 불 기운 카드" },
  { key: "offer_hearth", name: "따끈한 뚝배기", element: "earth", baseStars: 2, synergyTag: "meal_balance", description: "균형 잡힌 식단과 어울리는 흙 카드" },
  { key: "offer_windbell", name: "은빛 풍경 소리", element: "metal", baseStars: 2, synergyTag: "saju_harmony", description: "맑은 바람을 부르는 쇠 기운 카드" },
  { key: "offer_raindrop", name: "파란 물방울 병", element: "water", baseStars: 2, synergyTag: "weather_sync", description: "수분과 비 기운을 모으는 물 카드" },
  { key: "offer_lantern", name: "별숲 종이 초롱", element: "fire", baseStars: 3, synergyTag: "saju_harmony", description: "밤 라운드를 밝히는 등불 카드" },
  { key: "offer_bento", name: "제철 반찬 도시락", element: "wood", baseStars: 3, synergyTag: "meal_balance", description: "고른 식사 기록과 호응하는 카드" },
  { key: "offer_compass", name: "황동 나침반", element: "metal", baseStars: 3, synergyTag: "weather_sync", description: "오늘의 하늘과 방향을 맞추는 카드" },
];

export const CLASH_MEMORY_CARD_KEYS = [
  "memory_ipchun_star",
  "memory_rainy_tea",
  "memory_autumn_lantern",
  "memory_full_moon",
] as const;

export function hashClashSeed(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function createClashRng(seed: string): () => number {
  let a = hashClashSeed(seed) || 1;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const KIND_DEFAULT_ELEMENT: Record<CollectionKind, ClashElement> = {
  creature: "water",
  constellation: "fire",
  seasonal: "wood",
  food: "earth",
  keepsake: "metal",
  saju_card: "wood",
};

const SAJU_ITEM_ELEMENT: Record<string, ClashElement> = {
  element_wood: "wood",
  element_fire: "fire",
  element_earth: "earth",
  element_metal: "metal",
  element_water: "water",
  memory_ipchun_star: "wood",
  memory_rainy_tea: "water",
  memory_autumn_lantern: "fire",
  memory_full_moon: "metal",
};

export function collectionEntryToClashCard(entry: {
  kind: CollectionKind;
  itemKey: string;
  name: string;
  rarity: 1 | 2 | 3;
}): ClashCardDto {
  const element = SAJU_ITEM_ELEMENT[entry.itemKey] ?? KIND_DEFAULT_ELEMENT[entry.kind] ?? "earth";
  const baseStars = entry.rarity >= 3 ? 3 : 2;
  const synergyTag =
    entry.kind === "food"
      ? "meal_balance"
      : entry.kind === "constellation" || entry.kind === "saju_card"
        ? "saju_harmony"
        : "collection";
  return {
    id: `bench:${entry.kind}:${entry.itemKey}`,
    key: `${entry.kind}:${entry.itemKey}`,
    name: entry.name,
    element,
    baseStars,
    source: "collection",
    synergyTag,
    description: `도감 ${ELEMENT_NAME_KO[element]} 동료 카드`,
  };
}

/** Generates 3 diverse daily draft offers such that at least 2 fit under the 2-per-element cap. */
export function buildTodayOffers(seed: string, hand: ClashCardDto[]): ClashCardDto[] {
  const rng = createClashRng(`${seed}:offers`);
  const handCounts = new Map<ClashElement, number>();
  for (const c of hand) {
    handCounts.set(c.element, (handCounts.get(c.element) ?? 0) + 1);
  }
  const eligible = DRAFT_OFFER_POOL.filter(
    (c) => (handCounts.get(c.element) ?? 0) < CLASH_MAX_PER_ELEMENT
  );
  const pool = [...(eligible.length >= 3 ? eligible : DRAFT_OFFER_POOL)];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const picked: typeof pool = [];
  const seenElements = new Set<ClashElement>();
  for (const item of pool) {
    if (picked.length >= 3) break;
    if (!seenElements.has(item.element)) {
      seenElements.add(item.element);
      picked.push(item);
    }
  }
  for (const item of pool) {
    if (picked.length >= 3) break;
    if (!picked.some((p) => p.key === item.key)) picked.push(item);
  }

  return picked.map((p) => ({
    ...p,
    id: `offer:${p.key}`,
    source: "draft" as const,
  }));
}

export function buildChallengerDeck(opts: {
  seed: string;
  dayPillar: string;
  stemElement: ClashElement;
  branchElement: ClashElement;
  season: Season;
}): { challengerName: string; deck: ClashCardDto[] } {
  const seasonEl: Record<Season, ClashElement> = {
    spring: "wood",
    summer: "fire",
    autumn: "metal",
    winter: "water",
  };
  const thirdEl = GENERATES[opts.stemElement];
  const fourthEl = seasonEl[opts.season];
  const fifthEl = GENERATES[opts.branchElement];

  const deck: ClashCardDto[] = [
    {
      id: "challenger:1",
      key: `day_stem_${opts.stemElement}`,
      name: `${opts.dayPillar} 천간 별빛`,
      element: opts.stemElement,
      baseStars: 3,
      source: "challenger",
      synergyTag: "saju_harmony",
      description: "오늘 일진의 하늘 기운",
    },
    {
      id: "challenger:2",
      key: `day_branch_${opts.branchElement}`,
      name: `${opts.dayPillar} 지지 숲`,
      element: opts.branchElement,
      baseStars: 2,
      source: "challenger",
      synergyTag: "saju_harmony",
      description: "오늘 일진의 땅 기운",
    },
    {
      id: "challenger:3",
      key: `day_chain_${thirdEl}`,
      name: `이어지는 ${ELEMENT_NAME_KO[thirdEl]}`,
      element: thirdEl,
      baseStars: 2,
      source: "challenger",
      synergyTag: "saju_harmony",
      description: "상생으로 피어난 기운",
    },
    {
      id: "challenger:4",
      key: `day_season_${fourthEl}`,
      name: "절기 바람지기",
      element: fourthEl,
      baseStars: 2,
      source: "challenger",
      synergyTag: "weather_sync",
      description: "계절의 흐름을 타는 카드",
    },
    {
      id: "challenger:5",
      key: `day_echo_${fifthEl}`,
      name: "별숲 달빛 메아리",
      element: fifthEl,
      baseStars: 2,
      source: "challenger",
      synergyTag: "collection",
      description: "섬의 저녁 별무리 카드",
    },
  ];

  return {
    challengerName: `오늘의 일진 · ${opts.dayPillar} 별지기`,
    deck,
  };
}

export function validateDeckSelection(
  hand: ClashCardDto[],
  draftCard: ClashCardDto,
  benchCards: ClashCardDto[]
): { ok: true; deck: ClashCardDto[] } | { ok: false; error: string } {
  if (benchCards.length > 2) {
    return { ok: false, error: "too_many_bench_cards" };
  }
  const deck = [...hand, draftCard, ...benchCards];
  if (deck.length > CLASH_MAX_DECK_SIZE) {
    return { ok: false, error: "deck_too_large" };
  }
  const counts = new Map<ClashElement, number>();
  for (const card of deck) {
    const next = (counts.get(card.element) ?? 0) + 1;
    if (next > CLASH_MAX_PER_ELEMENT) {
      return { ok: false, error: "element_limit_exceeded" };
    }
    counts.set(card.element, next);
  }
  return { ok: true, deck };
}

function shuffleWithRng<T>(items: readonly T[], rng: () => number): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function evaluatePairEvents(
  pair: [ClashCardDto, ClashCardDto],
  side: "owner" | "challenger",
  context: ClashSimulationContext,
  challengerElement: ClashElement
): { stars: number; events: ClashEventDto[] } {
  const [a, b] = pair;
  const events: ClashEventDto[] = [];
  let stars = 0;

  for (const card of [a, b]) {
    stars += card.baseStars;
    events.push({
      cardKey: card.key,
      cardName: card.name,
      side,
      effect: "기본 별 수집",
      starsDelta: card.baseStars,
      text: `${card.name} 별 +${card.baseStars}`.slice(0, 30),
    });

    if (card.element === context.weatherElement) {
      stars += 2;
      events.push({
        cardKey: card.key,
        cardName: card.name,
        side,
        effect: "날씨 호응",
        starsDelta: 2,
        text: "오늘 날씨랑 기운이 딱 맞아!".slice(0, 30),
      });
    }

    if (side === "owner" && card.synergyTag === "meal_balance" && context.mealBalanced) {
      stars += 2;
      events.push({
        cardKey: card.key,
        cardName: card.name,
        side,
        effect: "식단 균형",
        starsDelta: 2,
        text: "든든한 한 끼가 힘이 됐어".slice(0, 30),
      });
    }

    const harmonyTarget = side === "owner" ? context.sajuElement : challengerElement;
    if (card.element === harmonyTarget && card.synergyTag === "saju_harmony") {
      stars += 1;
      events.push({
        cardKey: card.key,
        cardName: card.name,
        side,
        effect: "기운 공명",
        starsDelta: 1,
        text: "오늘의 오행과 반짝 공명해".slice(0, 30),
      });
    }

    if (side === "owner" && card.source === "collection") {
      stars += 1;
      events.push({
        cardKey: card.key,
        cardName: card.name,
        side,
        effect: "도감 보물",
        starsDelta: 1,
        text: "소중한 수집품이 빛을 보태".slice(0, 30),
      });
    }
  }

  // Generating (상생) chain between the two cards in this round
  if (GENERATES[a.element] === b.element || GENERATES[b.element] === a.element) {
    stars += 2;
    events.push({
      cardKey: a.key,
      cardName: a.name,
      side,
      effect: "상생 연쇄",
      starsDelta: 2,
      text: "두 기운이 상생으로 이어졌어".slice(0, 30),
    });
  }

  return { stars, events };
}

/**
 * Pure, deterministic 4-round cozy star-gathering simulation.
 * Same inputs + seed always produce identical rounds, events, and totals.
 */
export function simulateClashMatch(input: {
  seed: string;
  ownerDeck: ClashCardDto[];
  challengerDeck: ClashCardDto[];
  challengerName: string;
  challengerPillar: string;
  context: ClashSimulationContext;
}): ClashSimulationOutput {
  const rng = createClashRng(input.seed);
  const ownerOrder = shuffleWithRng(input.ownerDeck, rng);
  const chalOrder = shuffleWithRng(input.challengerDeck, rng);
  const challengerMainEl = input.challengerDeck[0]?.element ?? input.context.sajuElement;

  const rounds: ClashRoundDto[] = [];
  let ownerTotal = 0;
  let challengerTotal = 0;

  for (let r = 0; r < CLASH_ROUNDS; r++) {
    const o1 = ownerOrder[(r * 2) % ownerOrder.length];
    const o2 = ownerOrder[(r * 2 + 1) % ownerOrder.length];
    const c1 = chalOrder[(r * 2) % chalOrder.length];
    const c2 = chalOrder[(r * 2 + 1) % chalOrder.length];

    const ownerRes = evaluatePairEvents([o1, o2], "owner", input.context, challengerMainEl);
    const chalRes = evaluatePairEvents([c1, c2], "challenger", input.context, challengerMainEl);

    ownerTotal += ownerRes.stars;
    challengerTotal += chalRes.stars;

    rounds.push({
      round: r + 1,
      theme: ROUND_THEMES[r],
      ownerStars: ownerRes.stars,
      challengerStars: chalRes.stars,
      events: [...ownerRes.events, ...chalRes.events],
    });
  }

  const outcome =
    ownerTotal > challengerTotal
      ? "ahead"
      : ownerTotal === challengerTotal
        ? "tied"
        : "behind";

  return {
    seed: input.seed,
    challengerName: input.challengerName,
    challengerPillar: input.challengerPillar,
    rounds,
    ownerTotal,
    challengerTotal,
    outcome,
  };
}
