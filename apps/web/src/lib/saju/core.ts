/**
 * Shared 명리 primitives for the v3 사주 engine (lib/saju/*).
 * Index conventions: stems 0=갑..9=계, branches 0=자..11=해, 60갑자 0=갑자..59=계해.
 * Tables cross-checked in docs/superpowers/specs/2026-12-05-saju-research.md.
 */
import {
  computeTenGod,
  computeTwelveStage,
  EARTHLY_BRANCHES,
  EARTHLY_BRANCHES_HANJA,
  HEAVENLY_STEMS,
  HEAVENLY_STEMS_HANJA,
  type FiveElement,
  type FullSajuProfile,
  type TenGodGroup,
  type TenGodName,
  type TwelveStageName,
} from "@/lib/saju";

export { computeTenGod, computeTwelveStage, HEAVENLY_STEMS, EARTHLY_BRANCHES };

export type PillarKey = "year" | "month" | "day" | "hour";
export const PILLAR_KEYS: readonly PillarKey[] = ["year", "month", "day", "hour"];
export const PILLAR_LABEL_KO: Record<PillarKey, string> = {
  year: "년",
  month: "월",
  day: "일",
  hour: "시",
};

export const STEM_ELEMENT: readonly FiveElement[] = [
  "wood", "wood", "fire", "fire", "earth", "earth", "metal", "metal", "water", "water",
];
export const BRANCH_ELEMENT: readonly FiveElement[] = [
  "water", "earth", "wood", "wood", "earth", "fire", "fire", "earth", "metal", "metal", "earth", "water",
];

/** 지장간 (여기·중기·본기), 본기가 마지막. saju.ts와 같은 표. */
export const HIDDEN_STEMS: readonly (readonly string[])[] = [
  ["임", "계"], ["계", "신", "기"], ["무", "병", "갑"], ["갑", "을"],
  ["을", "계", "무"], ["무", "경", "병"], ["병", "기", "정"], ["정", "을", "기"],
  ["무", "임", "경"], ["경", "신"], ["신", "정", "무"], ["무", "갑", "임"],
];

export const ZODIAC_KO = [
  "쥐", "소", "호랑이", "토끼", "용", "뱀", "말", "양", "원숭이", "닭", "개", "돼지",
] as const;

export const GENERATES: Record<FiveElement, FiveElement> = {
  wood: "fire", fire: "earth", earth: "metal", metal: "water", water: "wood",
};
export const GENERATED_BY: Record<FiveElement, FiveElement> = {
  wood: "water", fire: "wood", earth: "fire", metal: "earth", water: "metal",
};
export const CONTROLS: Record<FiveElement, FiveElement> = {
  wood: "earth", earth: "water", water: "fire", fire: "metal", metal: "wood",
};
export const CONTROLLED_BY: Record<FiveElement, FiveElement> = {
  wood: "metal", fire: "water", earth: "wood", metal: "fire", water: "earth",
};

export function stemIdx(ch: string): number {
  return HEAVENLY_STEMS.indexOf(ch as (typeof HEAVENLY_STEMS)[number]);
}
export function branchIdx(ch: string): number {
  return EARTHLY_BRANCHES.indexOf(ch as (typeof EARTHLY_BRANCHES)[number]);
}

/** 60갑자 index from stem/branch index (−1 if parity mismatch). */
export function sexagenaryIndex(s: number, b: number): number {
  for (let k = 0; k < 6; k++) {
    const n = s + 10 * k;
    if (n % 12 === b) return n;
  }
  return -1;
}

export function pillarFromIndex(n: number): { stem: number; branch: number; ko: string; hanja: string } {
  const i = ((n % 60) + 60) % 60;
  const s = i % 10;
  const b = i % 12;
  return {
    stem: s,
    branch: b,
    ko: `${HEAVENLY_STEMS[s]}${EARTHLY_BRANCHES[b]}`,
    hanja: `${HEAVENLY_STEMS_HANJA[s]}${EARTHLY_BRANCHES_HANJA[b]}`,
  };
}

export function pillarIndexOf(pillar: string): number {
  return sexagenaryIndex(stemIdx(pillar[0] ?? ""), branchIdx(pillar[1] ?? ""));
}

export function tenGodGroupOf(tg: TenGodName): TenGodGroup {
  switch (tg) {
    case "일간":
    case "비견":
    case "겁재":
      return "비겁";
    case "식신":
    case "상관":
      return "식상";
    case "편재":
    case "정재":
      return "재성";
    case "편관":
    case "정관":
      return "관성";
    default:
      return "인성";
  }
}

/** 일간 오행 기준으로 십성 그룹 → 오행. */
export function elementForGroup(dm: FiveElement, group: TenGodGroup): FiveElement {
  switch (group) {
    case "비겁":
      return dm;
    case "식상":
      return GENERATES[dm];
    case "재성":
      return CONTROLS[dm];
    case "관성":
      return CONTROLLED_BY[dm];
    default:
      return GENERATED_BY[dm];
  }
}

export function groupForElement(dm: FiveElement, el: FiveElement): TenGodGroup {
  if (el === dm) return "비겁";
  if (GENERATES[dm] === el) return "식상";
  if (CONTROLS[dm] === el) return "재성";
  if (CONTROLLED_BY[dm] === el) return "관성";
  return "인성";
}

export interface ChartPosition {
  key: PillarKey;
  stem: number;
  branch: number;
}

/** 원국의 기둥 목록 (시주 모르면 3주). */
export function chartPositions(profile: FullSajuProfile): ChartPosition[] {
  const out: ChartPosition[] = [];
  const src: Array<[PillarKey, string | null]> = [
    ["year", profile.yearPillar],
    ["month", profile.monthPillar],
    ["day", profile.dayPillar],
    ["hour", profile.hourPillar],
  ];
  for (const [key, p] of src) {
    if (!p) continue;
    out.push({ key, stem: stemIdx(p[0] ?? ""), branch: branchIdx(p[1] ?? "") });
  }
  return out;
}

export interface GanzhiReading {
  pillar: string;
  hanja: string;
  stemTenGod: TenGodName;
  branchTenGod: TenGodName;
  twelveStage: TwelveStageName;
  stemElement: FiveElement;
  branchElement: FiveElement;
}

/** 운(대운·세운·월운·일진) 한 기둥을 일간 기준으로 읽는다. */
export function readGanzhi(dayStem: number, s: number, b: number): GanzhiReading {
  const main = HIDDEN_STEMS[b][HIDDEN_STEMS[b].length - 1];
  const n = sexagenaryIndex(s, b);
  const p = pillarFromIndex(n);
  return {
    pillar: p.ko,
    hanja: p.hanja,
    stemTenGod: computeTenGod(dayStem, s),
    branchTenGod: computeTenGod(dayStem, stemIdx(main)),
    twelveStage: computeTwelveStage(dayStem, b),
    stemElement: STEM_ELEMENT[s],
    branchElement: BRANCH_ELEMENT[b],
  };
}

/** 문자열 seed → 결정론적 32bit 해시 (행운 숫자 등 결정론적 선택용). */
export function hashSeed(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}
