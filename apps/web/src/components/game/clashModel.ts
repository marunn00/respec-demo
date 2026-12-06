import type {
  ClashCardDto,
  ClashCardSource,
  ClashElement,
  ClashEventDto,
  ClashResultDto,
  ClashRoundDto,
  ClashTodayDto,
  RewardDto,
} from "@/lib/contracts";

export const ELEMENT_META: Record<
  ClashElement,
  { label: string; hanja: string; color: string; soft: string }
> = {
  wood: { label: "나무", hanja: "木", color: "#2e7a57", soft: "rgba(46, 122, 87, 0.14)" },
  fire: { label: "불", hanja: "火", color: "#d9633c", soft: "rgba(217, 99, 60, 0.15)" },
  earth: { label: "흙", hanja: "土", color: "#b8842a", soft: "rgba(184, 132, 42, 0.16)" },
  metal: { label: "쇠", hanja: "金", color: "#5e6f88", soft: "rgba(94, 111, 136, 0.16)" },
  water: { label: "물", hanja: "水", color: "#247ea6", soft: "rgba(36, 126, 166, 0.15)" },
};

export const SOURCE_META: Record<ClashCardSource, { label: string; icon: string }> = {
  saju: { label: "사주", icon: "sparkle" },
  meal: { label: "식단", icon: "leaf" },
  weather: { label: "날씨", icon: "sun" },
  collection: { label: "도감", icon: "book" },
  draft: { label: "드래프트", icon: "plus" },
  challenger: { label: "별지기", icon: "moon" },
};

export function countByElement(cards: readonly ClashCardDto[]): Record<ClashElement, number> {
  const counts: Record<ClashElement, number> = {
    wood: 0,
    fire: 0,
    earth: 0,
    metal: 0,
    water: 0,
  };
  for (const c of cards) {
    counts[c.element] = (counts[c.element] ?? 0) + 1;
  }
  return counts;
}

export function maxBenchAllowed(handLength: number, maxDeckSize: number): number {
  // Reserve 1 slot in the final deck for the mandatory draft offer pick.
  return Math.max(0, Math.min(2, maxDeckSize - handLength - 1));
}

export function canSelectOffer(
  hand: readonly ClashCardDto[],
  selectedBench: readonly ClashCardDto[],
  offer: ClashCardDto,
  maxDeckSize: number,
  maxPerElement: number
): { ok: boolean; reason?: string } {
  const deck = [...hand, ...selectedBench, offer];
  if (deck.length > maxDeckSize) {
    return { ok: false, reason: `카드는 최대 ${maxDeckSize}장까지 담을 수 있어요` };
  }
  const counts = countByElement(deck);
  if (counts[offer.element] > maxPerElement) {
    return { ok: false, reason: `${ELEMENT_META[offer.element].label} 기운은 최대 ${maxPerElement}장까지예요` };
  }
  return { ok: true };
}

export function canAddBenchCard(
  hand: readonly ClashCardDto[],
  selectedBench: readonly ClashCardDto[],
  candidate: ClashCardDto,
  offers: readonly ClashCardDto[],
  maxDeckSize: number,
  maxPerElement: number
): { ok: boolean; reason?: string } {
  if (selectedBench.some((b) => b.id === candidate.id || b.key === candidate.key)) {
    return { ok: true };
  }
  const cap = maxBenchAllowed(hand.length, maxDeckSize);
  if (selectedBench.length >= cap) {
    return { ok: false, reason: `동료 카드는 최대 ${cap}장까지 고를 수 있어요` };
  }
  const nextBench = [...selectedBench, candidate];
  const counts = countByElement([...hand, ...nextBench]);
  if (counts[candidate.element] > maxPerElement) {
    return { ok: false, reason: `${ELEMENT_META[candidate.element].label} 기운이 이미 ${maxPerElement}장이에요` };
  }
  if (offers.length > 0 && !offers.some((offer) => canSelectOffer(hand, nextBench, offer, maxDeckSize, maxPerElement).ok)) {
    return { ok: false, reason: "드래프트 카드 1장을 담을 여지를 남겨 두어야 해요" };
  }
  return { ok: true };
}

export interface PlaybackStep {
  index: number;
  kind: "round_start" | "event";
  roundIndex: number;
  round: number;
  theme: string;
  event?: ClashEventDto;
  ownerTotalSoFar: number;
  challengerTotalSoFar: number;
}

export function buildPlaybackSteps(rounds: readonly ClashRoundDto[]): PlaybackStep[] {
  const steps: PlaybackStep[] = [];
  let ownerTotal = 0;
  let challengerTotal = 0;

  rounds.forEach((r, roundIndex) => {
    steps.push({
      index: steps.length,
      kind: "round_start",
      roundIndex,
      round: r.round,
      theme: r.theme,
      ownerTotalSoFar: ownerTotal,
      challengerTotalSoFar: challengerTotal,
    });
    if (r.events.length === 0) {
      ownerTotal += r.ownerStars;
      challengerTotal += r.challengerStars;
      return;
    }
    let roundOwnerApplied = 0;
    let roundChalApplied = 0;
    r.events.forEach((ev, evIdx) => {
      if (ev.side === "owner") {
        ownerTotal += ev.starsDelta;
        roundOwnerApplied += ev.starsDelta;
      } else {
        challengerTotal += ev.starsDelta;
        roundChalApplied += ev.starsDelta;
      }
      // Ensure running tally at end of each round reconciles cleanly with round totals
      if (evIdx === r.events.length - 1) {
        ownerTotal += r.ownerStars - roundOwnerApplied;
        challengerTotal += r.challengerStars - roundChalApplied;
      }
      steps.push({
        index: steps.length,
        kind: "event",
        roundIndex,
        round: r.round,
        theme: r.theme,
        event: ev,
        ownerTotalSoFar: ownerTotal,
        challengerTotalSoFar: challengerTotal,
      });
    });
  });

  return steps;
}

export function cozyOutcomeCopy(outcome: "ahead" | "tied" | "behind"): {
  title: string;
  subtitle: string;
  badge: string;
} {
  if (outcome === "ahead") {
    return {
      title: "별단지가 반짝반짝 찼어요",
      subtitle: "오늘 기운과 카드들이 환하게 어우러졌어요.",
      badge: "오늘의 별지기보다 한 걸음 앞섰어요",
    };
  }
  if (outcome === "tied") {
    return {
      title: "사이좋게 별을 나누어 담았어요",
      subtitle: "오늘 하루가 고르게 균형을 맞췄어요.",
      badge: "별지기와 나란히 별을 모았어요",
    };
  }
  return {
    title: "포근한 한판을 마쳤어요",
    subtitle: "오늘 모은 작은 별도 충분히 반짝여요. 내일 또 만나요.",
    badge: "따뜻한 산책처럼 한판을 마쳤어요",
  };
}

/** Optional pentatonic star pop via fe2c CozyAudio when mounted; honors prefers-reduced-motion. */
export function playClashPop(stepIndex = 0): void {
  if (typeof window === "undefined") return;
  try {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const w = window as unknown as {
      CozyAudio?: { playPop?: (idx?: number) => void; playNote?: (idx?: number) => void };
      __respecCozyAudio?: { playPop?: (idx?: number) => void };
    };
    w.__respecCozyAudio?.playPop?.(stepIndex);
    w.CozyAudio?.playPop?.(stepIndex);
  } catch {
    /* optional sound never blocks playback */
  }
}

export function createMockClashToday(now: Date = new Date()): ClashTodayDto {
  const date = new Date(now.getTime() + 9 * 3600_000).toISOString().slice(0, 10);
  const hand: ClashCardDto[] = [
    {
      id: "hand:saju",
      key: "hand_saju_wood",
      name: "아침 기운 잎사귀",
      element: "wood",
      baseStars: 3,
      source: "saju",
      synergyTag: "saju_harmony",
      description: "오늘의 흐름을 열어 주는 카드",
    },
    {
      id: "hand:meal",
      key: "hand_meal_earth",
      name: "따뜻한 한 끼",
      element: "earth",
      baseStars: 2,
      source: "meal",
      synergyTag: "meal_balance",
      description: "든든하게 균형을 잡아 주는 카드",
    },
    {
      id: "hand:weather",
      key: "hand_weather_water",
      name: "맑은 하늘 물병",
      element: "water",
      baseStars: 2,
      source: "weather",
      synergyTag: "weather_sync",
      description: "오늘 날씨 기운을 모으는 카드",
    },
  ];
  const offers: ClashCardDto[] = [
    {
      id: "offer:offer_sunbeam",
      key: "offer_sunbeam",
      name: "따스한 햇살 한 줌",
      element: "fire",
      baseStars: 2,
      source: "draft",
      synergyTag: "weather_sync",
      description: "화창한 날 반짝이는 불 기운 카드",
    },
    {
      id: "offer:offer_windbell",
      key: "offer_windbell",
      name: "은빛 풍경 소리",
      element: "metal",
      baseStars: 2,
      source: "draft",
      synergyTag: "saju_harmony",
      description: "맑은 바람을 부르는 쇠 기운 카드",
    },
    {
      id: "offer:offer_sprout",
      key: "offer_sprout",
      name: "새벽 이슬 잎사귀",
      element: "wood",
      baseStars: 2,
      source: "draft",
      synergyTag: "saju_harmony",
      description: "상생 사슬을 여는 맑은 나무 카드",
    },
  ];
  return {
    date,
    hand,
    offers,
    benchOptions: [],
    maxDeckSize: 6,
    maxPerElement: 2,
    alreadyPlayed: false,
    lastResult: null,
    challengerPreview: {
      name: "오늘의 일진 · 갑자 별지기",
      pillar: "갑자",
      element: "wood",
    },
  };
}

export function simulateMockClashResult(
  today: ClashTodayDto,
  draftCardId: string,
  benchKeys: readonly string[]
): { alreadyPlayed: boolean; result: ClashResultDto; reward: RewardDto } {
  const chosenOffer = today.offers.find((o) => o.id === draftCardId || o.key === draftCardId) ?? today.offers[0];
  const chosenBench = today.benchOptions.filter((b) => benchKeys.includes(b.id) || benchKeys.includes(b.key));
  const deck = [...today.hand, chosenOffer, ...chosenBench];
  const rounds: ClashRoundDto[] = [
    {
      round: 1,
      theme: "아침 기운 모으기",
      ownerStars: 3,
      challengerStars: 2,
      events: [
        {
          cardKey: deck[0]?.key ?? "hand_saju",
          cardName: deck[0]?.name ?? "아침 기운",
          side: "owner",
          effect: "synergy",
          starsDelta: 3,
          text: "기분 좋은 시작이 별을 불렀어요",
        },
      ],
    },
    {
      round: 2,
      theme: "한낮 별빛 산책",
      ownerStars: 3,
      challengerStars: 3,
      events: [
        {
          cardKey: chosenOffer.key,
          cardName: chosenOffer.name,
          side: "owner",
          effect: "draft",
          starsDelta: 3,
          text: "고른 카드가 조화를 이뤘어요",
        },
      ],
    },
    {
      round: 3,
      theme: "저녁 호흡 맞추기",
      ownerStars: 2,
      challengerStars: 2,
      events: [
        {
          cardKey: deck[1]?.key ?? "hand_meal",
          cardName: deck[1]?.name ?? "따뜻한 한 끼",
          side: "owner",
          effect: "balance",
          starsDelta: 2,
          text: "잔잔한 호흡으로 별을 보탰어요",
        },
      ],
    },
    {
      round: 4,
      theme: "밤하늘 별무리 피날레",
      ownerStars: 3,
      challengerStars: 2,
      events: [
        {
          cardKey: deck[2]?.key ?? "hand_weather",
          cardName: deck[2]?.name ?? "하늘 물병",
          side: "owner",
          effect: "finale",
          starsDelta: 3,
          text: "마지막 별빛이 단지에 담겼어요",
        },
      ],
    },
  ];
  const reward: RewardDto = { points: 25, clovers: 1, xp: 15, bondXp: 10 };
  const result: ClashResultDto = {
    date: today.date,
    seed: `mock:${today.date}`,
    challengerName: today.challengerPreview.name,
    challengerPillar: today.challengerPreview.pillar,
    deck,
    challengerDeck: [],
    rounds,
    ownerTotal: 11,
    challengerTotal: 9,
    outcome: "ahead",
    reward,
    unlockedCard: null,
  };
  return { alreadyPlayed: false, result, reward };
}
