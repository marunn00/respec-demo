import { ApiError } from "./users";

export const FIVE_ELEMENTS = [
  "wood",
  "fire",
  "earth",
  "metal",
  "water",
] as const;

export type FiveElement = (typeof FIVE_ELEMENTS)[number];
export type FiveElementsMap = Record<FiveElement, number>;

export const ELEMENT_LABELS_KO: Record<FiveElement, string> = {
  wood: "목(木)",
  fire: "화(火)",
  earth: "토(土)",
  metal: "금(金)",
  water: "수(水)",
};

const HEAVENLY_STEMS = [
  "갑",
  "을",
  "병",
  "정",
  "무",
  "기",
  "경",
  "신",
  "임",
  "계",
] as const;

const EARTHLY_BRANCHES = [
  "자",
  "축",
  "인",
  "묘",
  "진",
  "사",
  "오",
  "미",
  "신",
  "유",
  "술",
  "해",
] as const;

const STEM_ELEMENTS: readonly FiveElement[] = [
  "wood",
  "wood",
  "fire",
  "fire",
  "earth",
  "earth",
  "metal",
  "metal",
  "water",
  "water",
];

const BRANCH_ELEMENTS: readonly FiveElement[] = [
  "water",
  "earth",
  "wood",
  "wood",
  "earth",
  "fire",
  "fire",
  "earth",
  "metal",
  "metal",
  "earth",
  "water",
];

// Approximate solar term entry days per Gregorian month (Jan..Dec)
const SOLAR_TERM_DAYS = [6, 4, 6, 5, 6, 6, 7, 8, 8, 8, 7, 7] as const;

// Generating cycle: A generates GENERATES[A]
const GENERATES: Record<FiveElement, FiveElement> = {
  wood: "fire",
  fire: "earth",
  earth: "metal",
  metal: "water",
  water: "wood",
};

// Controlling cycle: A controls CONTROLS[A]
const CONTROLS: Record<FiveElement, FiveElement> = {
  wood: "earth",
  earth: "water",
  water: "fire",
  fire: "metal",
  metal: "wood",
};

// Earthly branch 6-harmonies (지지육합) pairs
const BRANCH_HARMONY_PAIRS: readonly [number, number][] = [
  [0, 1],
  [2, 11],
  [3, 10],
  [4, 9],
  [5, 8],
  [6, 7],
];

export interface SajuProfile {
  birthDate: string;
  birthHour: number | null;
  yearPillar: string;
  monthPillar: string;
  dayPillar: string;
  hourPillar: string | null;
  elements: FiveElementsMap;
  dominant: FiveElement;
  lacking: FiveElement;
  dayMaster: string;
  dayMasterElement: FiveElement;
}

export interface CompatibilityResult {
  score: number;
  summaryCode: string;
  synergyElements: FiveElement[];
  cautionElements: FiveElement[];
}

function parseValidatedBirthDate(raw: string): {
  normalized: string;
  year: number;
  month: number;
  day: number;
} {
  if (typeof raw !== "string") {
    throw new ApiError(400, "invalid_birthdate");
  }
  const normalized = raw.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(normalized);
  if (!match) {
    throw new ApiError(400, "invalid_birthdate");
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (
    !Number.isInteger(year) ||
    year < 1900 ||
    year > 2100 ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31
  ) {
    throw new ApiError(400, "invalid_birthdate");
  }

  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    throw new ApiError(400, "invalid_birthdate");
  }

  return { normalized, year, month, day };
}

function parseValidatedBirthHour(raw?: number | null): number | null {
  if (raw === undefined || raw === null) {
    return null;
  }
  if (!Number.isInteger(raw) || raw < 0 || raw > 23) {
    throw new ApiError(400, "invalid_birthhour");
  }
  return raw;
}

function toJulianDayNumber(year: number, month: number, day: number): number {
  const a = Math.floor((14 - month) / 12);
  const y = year + 4800 - a;
  const m = month + 12 * a - 3;
  return (
    day +
    Math.floor((153 * m + 2) / 5) +
    365 * y +
    Math.floor(y / 4) -
    Math.floor(y / 100) +
    Math.floor(y / 400) -
    32045
  );
}

function resolveSolarYearAndMonth(
  year: number,
  month: number,
  day: number
): { sajuYear: number; solarMonthIndex: number } {
  if (month === 1) {
    return {
      sajuYear: year - 1,
      solarMonthIndex: day >= SOLAR_TERM_DAYS[0] ? 11 : 10,
    };
  }
  if (month === 2) {
    if (day < SOLAR_TERM_DAYS[1]) {
      return { sajuYear: year - 1, solarMonthIndex: 11 };
    }
    return { sajuYear: year, solarMonthIndex: 0 };
  }
  const baseIndex = month - 2;
  const solarMonthIndex =
    day >= SOLAR_TERM_DAYS[month - 1] ? baseIndex : baseIndex - 1;
  return { sajuYear: year, solarMonthIndex };
}

/**
 * Computes deterministic Four Pillars (년주·월주·일주·시주) and Five Elements
 * distribution from a validated YYYY-MM-DD birth date and optional birth hour (0..23).
 */
export function computeFourPillars(
  birthDate: string,
  birthHour?: number | null
): SajuProfile {
  const { normalized, year, month, day } = parseValidatedBirthDate(birthDate);
  const hour = parseValidatedBirthHour(birthHour);

  const { sajuYear, solarMonthIndex } = resolveSolarYearAndMonth(
    year,
    month,
    day
  );

  // Year pillar (1984 = 갑자)
  const yearStemIdx = (((sajuYear - 4) % 10) + 10) % 10;
  const yearBranchIdx = (((sajuYear - 4) % 12) + 12) % 12;

  // Month pillar via Five Tigers (오호둔월법)
  const firstMonthStemIdx = ((yearStemIdx % 5) * 2 + 2) % 10;
  const monthStemIdx = (firstMonthStemIdx + solarMonthIndex) % 10;
  const monthBranchIdx = (solarMonthIndex + 2) % 12;

  // Day pillar via exact Julian Day Number (1900-01-01 JDN 2415021 = 갑술 index 10)
  const jdn = toJulianDayNumber(year, month, day);
  const dayCycleIdx = (((jdn + 49) % 60) + 60) % 60;
  const dayStemIdx = dayCycleIdx % 10;
  const dayBranchIdx = dayCycleIdx % 12;

  // Optional Hour pillar via Five Rats (오서둔시법)
  let hourStemIdx: number | null = null;
  let hourBranchIdx: number | null = null;
  if (hour !== null) {
    hourBranchIdx = Math.floor(((hour + 1) % 24) / 2);
    const firstHourStemIdx = (dayStemIdx % 5) * 2;
    hourStemIdx = (firstHourStemIdx + hourBranchIdx) % 10;
  }

  const elements: FiveElementsMap = {
    wood: 0,
    fire: 0,
    earth: 0,
    metal: 0,
    water: 0,
  };

  elements[STEM_ELEMENTS[yearStemIdx]] += 1;
  elements[BRANCH_ELEMENTS[yearBranchIdx]] += 1;
  elements[STEM_ELEMENTS[monthStemIdx]] += 1;
  elements[BRANCH_ELEMENTS[monthBranchIdx]] += 1;
  elements[STEM_ELEMENTS[dayStemIdx]] += 1;
  elements[BRANCH_ELEMENTS[dayBranchIdx]] += 1;

  if (hourStemIdx !== null && hourBranchIdx !== null) {
    elements[STEM_ELEMENTS[hourStemIdx]] += 1;
    elements[BRANCH_ELEMENTS[hourBranchIdx]] += 1;
  }

  let dominant: FiveElement = FIVE_ELEMENTS[0];
  let lacking: FiveElement = FIVE_ELEMENTS[0];
  for (const el of FIVE_ELEMENTS) {
    if (elements[el] > elements[dominant]) {
      dominant = el;
    }
    if (elements[el] < elements[lacking]) {
      lacking = el;
    }
  }

  const yearPillar = `${HEAVENLY_STEMS[yearStemIdx]}${EARTHLY_BRANCHES[yearBranchIdx]}`;
  const monthPillar = `${HEAVENLY_STEMS[monthStemIdx]}${EARTHLY_BRANCHES[monthBranchIdx]}`;
  const dayPillar = `${HEAVENLY_STEMS[dayStemIdx]}${EARTHLY_BRANCHES[dayBranchIdx]}`;
  const hourPillar =
    hourStemIdx !== null && hourBranchIdx !== null
      ? `${HEAVENLY_STEMS[hourStemIdx]}${EARTHLY_BRANCHES[hourBranchIdx]}`
      : null;

  return {
    birthDate: normalized,
    birthHour: hour,
    yearPillar,
    monthPillar,
    dayPillar,
    hourPillar,
    elements,
    dominant,
    lacking,
    dayMaster: HEAVENLY_STEMS[dayStemIdx],
    dayMasterElement: STEM_ELEMENTS[dayStemIdx],
  };
}

function isBranchHarmony(a: number, b: number): boolean {
  return BRANCH_HARMONY_PAIRS.some(
    ([x, y]) => (x === a && y === b) || (x === b && y === a)
  );
}

/**
 * Computes a symmetric, deterministic compatibility score (0..100) and
 * synergy/caution elements between two Saju profiles.
 */
export function computeCompatibility(
  a: SajuProfile,
  b: SajuProfile
): CompatibilityResult {
  const aStemIdx = HEAVENLY_STEMS.indexOf(
    a.dayPillar[0] as (typeof HEAVENLY_STEMS)[number]
  );
  const bStemIdx = HEAVENLY_STEMS.indexOf(
    b.dayPillar[0] as (typeof HEAVENLY_STEMS)[number]
  );
  const aBranchIdx = EARTHLY_BRANCHES.indexOf(
    a.dayPillar[1] as (typeof EARTHLY_BRANCHES)[number]
  );
  const bBranchIdx = EARTHLY_BRANCHES.indexOf(
    b.dayPillar[1] as (typeof EARTHLY_BRANCHES)[number]
  );

  let rawScore = 62;

  // 1. Day Master Five-Element relationship (symmetric)
  if (a.dayMasterElement === b.dayMasterElement) {
    rawScore += 6;
  } else if (
    GENERATES[a.dayMasterElement] === b.dayMasterElement ||
    GENERATES[b.dayMasterElement] === a.dayMasterElement
  ) {
    rawScore += 14;
  } else if (
    CONTROLS[a.dayMasterElement] === b.dayMasterElement ||
    CONTROLS[b.dayMasterElement] === a.dayMasterElement
  ) {
    rawScore -= 6;
  }

  // 2. Heavenly Stem Harmony (갑기, 을경, 병신, 정임, 무계)
  if (aStemIdx >= 0 && bStemIdx >= 0 && Math.abs(aStemIdx - bStemIdx) === 5) {
    rawScore += 12;
  }

  // 3. Earthly Branch Harmony / Clash
  if (aBranchIdx >= 0 && bBranchIdx >= 0) {
    if (isBranchHarmony(aBranchIdx, bBranchIdx)) {
      rawScore += 10;
    } else if (Math.abs(aBranchIdx - bBranchIdx) === 6) {
      rawScore -= 10;
    }
  }

  // 4. Mutual elemental balance & complementarity (symmetric)
  const synergySet = new Set<FiveElement>();
  const cautionSet = new Set<FiveElement>();

  if (b.elements[a.lacking] >= 2) {
    rawScore += 8;
    synergySet.add(a.lacking);
  }
  if (a.elements[b.lacking] >= 2) {
    rawScore += 8;
    synergySet.add(b.lacking);
  }

  for (const el of FIVE_ELEMENTS) {
    const minCount = Math.min(a.elements[el], b.elements[el]);
    const maxCount = Math.max(a.elements[el], b.elements[el]);
    if (minCount >= 1 && maxCount <= 3) {
      synergySet.add(el);
    }
    if (a.elements[el] >= 3 && b.elements[el] >= 3) {
      rawScore -= 4;
      cautionSet.add(el);
    }
  }

  if (
    CONTROLS[a.dayMasterElement] === b.dayMasterElement ||
    CONTROLS[b.dayMasterElement] === a.dayMasterElement
  ) {
    const controlled =
      CONTROLS[a.dayMasterElement] === b.dayMasterElement
        ? b.dayMasterElement
        : a.dayMasterElement;
    cautionSet.add(controlled);
  }

  if (
    GENERATES[a.dayMasterElement] === b.dayMasterElement ||
    GENERATES[b.dayMasterElement] === a.dayMasterElement
  ) {
    synergySet.add(a.dayMasterElement);
    synergySet.add(b.dayMasterElement);
  }

  const score = Math.max(0, Math.min(100, Math.round(rawScore)));
  const synergyElements = FIVE_ELEMENTS.filter((el) => synergySet.has(el));
  const cautionElements = FIVE_ELEMENTS.filter((el) => cautionSet.has(el));

  let summaryCode: string;
  if (score >= 82) {
    summaryCode = "HARMONY_HIGH";
  } else if (score >= 68) {
    summaryCode = "SYNERGY_BALANCED";
  } else if (score >= 52) {
    summaryCode = "COMPLEMENTARY_GROWTH";
  } else {
    summaryCode = "CHALLENGING_SPARK";
  }

  return {
    score,
    summaryCode,
    synergyElements,
    cautionElements,
  };
}
