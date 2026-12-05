import {
  calculateSaju,
  InvalidDateError,
  lunarToSolar,
  OutOfRangeError,
  solarToLunar,
  type SajuResult,
} from "@fullstackfamily/manseryeok";
import {
  ELEMENT_ACTION_TIPS,
  ELEMENT_EASY_LABELS,
  FIVE_ELEMENTS,
  KOREAN_SIJIN_LIST,
  TEN_GOD_DAILY_EASY,
  type BranchCharDetail,
  type CalendarType,
  type CompatibilityResult,
  type DailyFortuneSummary,
  type DayMasterProfile,
  type FiveElement,
  type FiveElementsMap,
  type FullSajuProfile,
  type PillarCharDetail,
  type PillarDetail,
  type SajuInteraction,
  type SajuPillarsDetail,
  type SajuProfile,
  type SajuSolarTermBoundaryInfo,
  type SajuStrengthAnalysis,
  type SajuTimeCorrectionInfo,
  type StrengthBand,
  type TenGodGroup,
  type TenGodGroupsMap,
  type TenGodName,
  type TwelveStageName,
} from "./sajuMeta";
import { ApiError } from "./users";

export * from "./sajuMeta";
import { now as clockNow } from "./life/clock";

export const HEAVENLY_STEMS = [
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

export const HEAVENLY_STEMS_HANJA = [
  "甲",
  "乙",
  "丙",
  "丁",
  "戊",
  "己",
  "庚",
  "辛",
  "壬",
  "癸",
] as const;

export const EARTHLY_BRANCHES = [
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

export const EARTHLY_BRANCHES_HANJA = [
  "子",
  "丑",
  "寅",
  "卯",
  "辰",
  "巳",
  "午",
  "未",
  "申",
  "酉",
  "戌",
  "亥",
] as const;

const ZODIAC_ANIMALS_KO = [
  "쥐띠",
  "소띠",
  "호랑이띠",
  "토끼띠",
  "용띠",
  "뱀띠",
  "말띠",
  "양띠",
  "원숭이띠",
  "닭띠",
  "개띠",
  "돼지띠",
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

/** Classical 지장간 (여기 · 중기 · 본기) per Earthly Branch index (0=자 .. 11=해). */
const HIDDEN_STEMS_BY_BRANCH: readonly (readonly string[])[] = [
  ["임", "계"], // 자
  ["계", "신", "기"], // 축
  ["무", "병", "갑"], // 인
  ["갑", "을"], // 묘
  ["을", "계", "무"], // 진
  ["무", "경", "병"], // 사
  ["병", "기", "정"], // 오
  ["정", "을", "기"], // 미
  ["무", "임", "경"], // 신
  ["경", "신"], // 유
  ["신", "정", "무"], // 술
  ["무", "갑", "임"], // 해
];

const TWELVE_STAGES: readonly TwelveStageName[] = [
  "장생",
  "목욕",
  "관대",
  "건록",
  "제왕",
  "쇠",
  "병",
  "사",
  "묘",
  "절",
  "태",
  "양",
];

/**
 * 12운성 장생 시작 지지 index (연해자평 · 화토동법 · 양순음역 기준):
 * 갑=해(11), 을=오(6), 병·무=인(2), 정·기=유(9), 경=사(5), 신=자(0), 임=신(8), 계=묘(3)
 */
const JANGSAENG_BRANCH_BY_STEM = [11, 6, 2, 9, 2, 9, 5, 0, 8, 3] as const;

const GENERATES: Record<FiveElement, FiveElement> = {
  wood: "fire",
  fire: "earth",
  earth: "metal",
  metal: "water",
  water: "wood",
};

const GENERATED_BY: Record<FiveElement, FiveElement> = {
  wood: "water",
  fire: "wood",
  earth: "fire",
  metal: "earth",
  water: "metal",
};

const CONTROLS: Record<FiveElement, FiveElement> = {
  wood: "earth",
  earth: "water",
  water: "fire",
  fire: "metal",
  metal: "wood",
};

const CONTROLLED_BY: Record<FiveElement, FiveElement> = {
  wood: "metal",
  fire: "water",
  earth: "wood",
  metal: "fire",
  water: "earth",
};

const STEM_HARMONIES: readonly {
  pair: readonly [number, number];
  name: string;
  element: FiveElement;
  meaning: string;
}[] = [
  {
    pair: [0, 5],
    name: "갑기합토(甲己合土)",
    element: "earth",
    meaning: "실용성과 안정적인 결실을 차분히 만들어 가는 조화가 돋보여요.",
  },
  {
    pair: [1, 6],
    name: "을경합금(乙庚合金)",
    element: "metal",
    meaning: "유연한 실행력과 과감한 결단력이 잘 맞물리는 추진력이 있어요.",
  },
  {
    pair: [2, 7],
    name: "병신합수(丙辛合水)",
    element: "water",
    meaning: "감각적인 아이디어와 섬세한 통찰이 지혜롭게 이어지는 편이에요.",
  },
  {
    pair: [3, 8],
    name: "정임합목(丁壬合木)",
    element: "wood",
    meaning: "따뜻한 배려와 포용력 덕분에 좋은 아이디어와 인연이 잘 자라나요.",
  },
  {
    pair: [4, 9],
    name: "무계합화(戊癸合火)",
    element: "fire",
    meaning: "묵직한 중심감과 섬세한 감수성이 만나 따뜻한 열정으로 피어나요.",
  },
];

const BRANCH_HARMONY_PAIRS: readonly {
  pair: readonly [number, number];
  name: string;
  element: FiveElement;
  meaning: string;
}[] = [
  { pair: [0, 1], name: "자축합(子丑合土)", element: "earth", meaning: "주변과 차분하게 마음을 모으고 실속을 쌓는 힘이 좋아요." },
  { pair: [2, 11], name: "인해합(寅亥合木)", element: "wood", meaning: "새로운 시작에 대한 호기심과 함께 성장하는 협력 운이 따릅니다." },
  { pair: [3, 10], name: "묘술합(卯戌合火)", element: "fire", meaning: "좋아하는 일에 창의적으로 몰입하며 따뜻한 파트너십을 잘 만들어요." },
  { pair: [4, 9], name: "진유합(辰酉合金)", element: "metal", meaning: "작은 디테일도 놓치지 않고 정교하게 완성도를 높이는 힘이 돋보여요." },
  { pair: [5, 8], name: "사신합(巳申合水)", element: "water", meaning: "변화하는 상황에서도 기민하게 방향을 찾는 유연한 센스가 있어요." },
  { pair: [6, 7], name: "오미합(午未合火)", element: "fire", meaning: "따뜻한 열정으로 분위기를 밝히면서 내실 있는 결과를 만들어 내요." },
];

const BRANCH_TRINE_GROUPS: readonly {
  branches: readonly [number, number, number];
  wangji: number;
  name: string;
  halfName: string;
  element: FiveElement;
  meaning: string;
}[] = [
  {
    branches: [2, 6, 10],
    wangji: 6,
    name: "인오술 삼합(寅午戌 火局)",
    halfName: "화국(火局) 반합",
    element: "fire",
    meaning: "열정과 표현력, 사람들과 어울리며 밀어붙이는 에너지가 크게 살아납니다.",
  },
  {
    branches: [5, 9, 1],
    wangji: 9,
    name: "사유축 삼합(巳酉丑 金局)",
    halfName: "금국(金局) 반합",
    element: "metal",
    meaning: "원칙과 정리 정돈, 시작한 일을 깔끔한 결실로 마무리하는 힘이 단단합니다.",
  },
  {
    branches: [8, 0, 4],
    wangji: 0,
    name: "신자진 삼합(申子辰 水局)",
    halfName: "수국(水局) 반합",
    element: "water",
    meaning: "상황을 넓게 읽는 유연함과 아이디어 기획 감각이 깊어집니다.",
  },
  {
    branches: [11, 3, 7],
    wangji: 3,
    name: "해묘미 삼합(亥卯未 木局)",
    halfName: "목국(木局) 반합",
    element: "wood",
    meaning: "새로운 시작과 배움, 주변 사람과의 좋은 인연이 자연스럽게 자라납니다.",
  },
];

const BRANCH_CLASH_PAIRS: readonly {
  pair: readonly [number, number];
  name: string;
  meaning: string;
}[] = [
  { pair: [0, 6], name: "자오충(子午沖)", meaning: "열정적으로 몰입할 때와 푹 쉴 때의 온오프를 분명히 하면 훨씬 편안해져요." },
  { pair: [1, 7], name: "축미충(丑未沖)", meaning: "익숙한 방식에 안주하기보다 새로운 시도로 판을 열 때 오히려 운이 트여요." },
  { pair: [2, 8], name: "인신충(寅申沖)", meaning: "이동이나 변화가 잦은 역동적인 기질이라, 다양한 경험을 쌓을수록 빛납니다." },
  { pair: [3, 9], name: "묘유충(卯酉沖)", meaning: "원칙과 디테일에 예민할 수 있지만, 우선순위만 정하면 정교한 결과물을 만들어요." },
  { pair: [4, 10], name: "진술충(辰戌沖)", meaning: "현실 감각과 큰 포부 사이에서 스스로 기준을 다듬으며 방향을 넓혀가는 힘이에요." },
  { pair: [5, 11], name: "사해충(巳亥沖)", meaning: "머릿속 아이디어가 많아 바로 행동으로 옮길 때 실행력과 활력이 크게 살아납니다." },
];

const DAY_MASTER_PROFILES: readonly Omit<DayMasterProfile, "stem" | "hanja" | "element" | "yinYang">[] = [
  {
    title: "우직하게 뻗어 나가는 큰 나무",
    keywords: ["성장", "추진력", "솔직함"],
    description: "스스로 방향을 정하고 곧게 뻗어 나가는 개척가 기질로, 새로운 판을 시작하고 이끄는 힘이 좋습니다.",
  },
  {
    title: "유연하게 피어나는 덩굴과 풀꽃",
    keywords: ["적응력", "섬세함", "끈기"],
    description: "어떤 환경에서도 뿌리를 내리고 사람과 이어지는 유연한 조율가 기질로, 현실 감각과 지속력이 뛰어납니다.",
  },
  {
    title: "온 세상을 밝히는 태양의 빛",
    keywords: ["열정", "표현력", "공정함"],
    description: "주변을 환하게 비추는 밝은 에너지와 솔직한 표현력을 지녔으며, 큰 그림과 사람 마음을 이끄는 힘이 있습니다.",
  },
  {
    title: "어둠을 밝히고 무쇠를 벼리는 등불",
    keywords: ["집중력", "따뜻함", "통찰"],
    description: "한 번 마음을 두면 끝까지 파고드는 집중력과 세심한 배려가 공존하며, 내면의 열기가 오래가는 스타일입니다.",
  },
  {
    title: "넓은 산과 들판 같은 중심",
    keywords: ["신뢰", "포용력", "뚝심"],
    description: "쉽게 흔들리지 않는 묵직한 중심감과 포용력으로 주변에 안정감을 주며, 큰 흐름을 감당하는 힘이 있습니다.",
  },
  {
    title: "생명을 기르는 비옥한 정원의 흙",
    keywords: ["내실", "배려", "실속"],
    description: "조용히 내실을 다지고 재능과 사람을 길러내는 현실적 설계자 기질로, 꾸준한 축적에서 강점을 발휘합니다.",
  },
  {
    title: "단단하게 제련된 원석과 강철",
    keywords: ["결단력", "의리", "실행"],
    description: "분명한 기준과 거침없는 결단력을 갖추었으며, 시련을 겪을수록 더 단단히 벼려지는 실행형 기질입니다.",
  },
  {
    title: "정교하게 세공된 보석과 칼날",
    keywords: ["완성도", "심미안", "자존감"],
    description: "예리한 분별력과 디테일에 강한 완벽주의 기질로, 자신만의 전문성과 세련된 감각을 갈고닦을수록 빛납니다.",
  },
  {
    title: "바다로 흐르는 넓은 강물",
    keywords: ["지혜", "스케일", "유연함"],
    description: "상황을 넓게 읽고 막힌 길도 돌아서 통과하는 지혜와 스케일을 지녔으며, 호기심과 응용력이 풍부합니다.",
  },
  {
    title: "만물을 적시는 맑은 봄비와 샘물",
    keywords: ["직관", "감수성", "회복력"],
    description: "보이지 않는 맥락을 빠르게 읽어내는 직관력과 부드러운 스며듦이 강점이며, 조용하지만 꾸준한 저력이 있습니다.",
  },
];

export interface SajuComputeOptions {
  birthMinute?: number | null;
  calendarType?: CalendarType;
  isLeapMonth?: boolean;
  longitude?: number;
  applyTimeCorrection?: boolean;
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function formatDateYmd(y: number, m: number, d: number): string {
  return `${y}-${pad2(m)}-${pad2(d)}`;
}

function getLocalDateYmd(now = clockNow()): string {
  return formatDateYmd(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

function parseValidatedDateParts(
  raw: string,
  calendarType: CalendarType
): { normalized: string; year: number; month: number; day: number } {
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
    year > 2050 ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31
  ) {
    throw new ApiError(400, "invalid_birthdate");
  }

  if (calendarType === "solar") {
    const check = new Date(Date.UTC(year, month - 1, day));
    if (
      check.getUTCFullYear() !== year ||
      check.getUTCMonth() !== month - 1 ||
      check.getUTCDate() !== day
    ) {
      throw new ApiError(400, "invalid_birthdate");
    }
  } else if (day > 30) {
    throw new ApiError(400, "invalid_lunar_date");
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

function parseValidatedBirthMinute(
  raw: number | null | undefined,
  hour: number | null
): number | null {
  if (hour === null) {
    return null;
  }
  if (raw === undefined || raw === null) {
    return 0;
  }
  if (!Number.isInteger(raw) || raw < 0 || raw > 59) {
    throw new ApiError(400, "invalid_birthminute");
  }
  return raw;
}

function parseCalendarType(raw?: CalendarType): CalendarType {
  if (raw === undefined) return "solar";
  if (raw !== "solar" && raw !== "lunar") {
    throw new ApiError(400, "invalid_calendar_type");
  }
  return raw;
}

function getElementIndex(el: FiveElement): number {
  return FIVE_ELEMENTS.indexOf(el);
}

function getTenGodGroup(tenGod: TenGodName): TenGodGroup {
  switch (tenGod) {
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
    case "편인":
    case "정인":
      return "인성";
  }
}

/** Computes Ten God (십성) of targetStemIdx relative to dayStemIdx. */
export function computeTenGod(dayStemIdx: number, targetStemIdx: number): TenGodName {
  const dayElIdx = getElementIndex(STEM_ELEMENTS[dayStemIdx]);
  const targetElIdx = getElementIndex(STEM_ELEMENTS[targetStemIdx]);
  const sameYinYang = dayStemIdx % 2 === targetStemIdx % 2;
  const rel = ((targetElIdx - dayElIdx) + 5) % 5;

  switch (rel) {
    case 0:
      return sameYinYang ? "비견" : "겁재";
    case 1:
      return sameYinYang ? "식신" : "상관";
    case 2:
      return sameYinYang ? "편재" : "정재";
    case 3:
      return sameYinYang ? "편관" : "정관";
    default:
      return sameYinYang ? "편인" : "정인";
  }
}

/** Computes 12운성 using 연해자평 양순음역 · 화토동법. */
export function computeTwelveStage(dayStemIdx: number, branchIdx: number): TwelveStageName {
  const start = JANGSAENG_BRANCH_BY_STEM[dayStemIdx] ?? 0;
  const isYang = dayStemIdx % 2 === 0;
  const step = isYang
    ? ((branchIdx - start) + 12) % 12
    : ((start - branchIdx) + 12) % 12;
  return TWELVE_STAGES[step] ?? "장생";
}

function buildStemDetail(
  stemChar: string,
  dayStemIdx: number,
  isDayStem: boolean
): PillarCharDetail {
  const stemIdx = HEAVENLY_STEMS.indexOf(stemChar as (typeof HEAVENLY_STEMS)[number]);
  const safeIdx = stemIdx >= 0 ? stemIdx : 0;
  return {
    char: HEAVENLY_STEMS[safeIdx],
    hanja: HEAVENLY_STEMS_HANJA[safeIdx],
    element: STEM_ELEMENTS[safeIdx],
    yinYang: safeIdx % 2 === 0 ? "yang" : "yin",
    tenGod: isDayStem ? "일간" : computeTenGod(dayStemIdx, safeIdx),
  };
}

function buildBranchDetail(
  branchChar: string,
  dayStemIdx: number
): BranchCharDetail {
  const branchIdx = EARTHLY_BRANCHES.indexOf(
    branchChar as (typeof EARTHLY_BRANCHES)[number]
  );
  const safeIdx = branchIdx >= 0 ? branchIdx : 0;
  const hidden = [...(HIDDEN_STEMS_BY_BRANCH[safeIdx] ?? ["계"])];
  const hiddenHanja = hidden.map((s) => {
    const idx = HEAVENLY_STEMS.indexOf(s as (typeof HEAVENLY_STEMS)[number]);
    return HEAVENLY_STEMS_HANJA[idx >= 0 ? idx : 0];
  });
  const mainStem = hidden[hidden.length - 1] ?? "계";
  const mainStemIdx = HEAVENLY_STEMS.indexOf(
    mainStem as (typeof HEAVENLY_STEMS)[number]
  );

  return {
    char: EARTHLY_BRANCHES[safeIdx],
    hanja: EARTHLY_BRANCHES_HANJA[safeIdx],
    element: BRANCH_ELEMENTS[safeIdx],
    yinYang: safeIdx % 2 === 0 ? "yang" : "yin",
    tenGod: computeTenGod(dayStemIdx, mainStemIdx >= 0 ? mainStemIdx : 0),
    mainStem,
    hiddenStems: hidden,
    hiddenStemsHanja: hiddenHanja,
    twelveStage: computeTwelveStage(dayStemIdx, safeIdx),
  };
}

function buildPillarDetail(
  key: PillarDetail["key"],
  label: string,
  pillar: string,
  hanja: string,
  dayStemIdx: number
): PillarDetail {
  return {
    key,
    label,
    pillar,
    hanja,
    stem: buildStemDetail(pillar[0] ?? "갑", dayStemIdx, key === "day"),
    branch: buildBranchDetail(pillar[1] ?? "자", dayStemIdx),
  };
}

function isHelpfulGroup(group: TenGodGroup): boolean {
  return group === "비겁" || group === "인성";
}

function analyzeStrength(
  pillars: SajuPillarsDetail,
  dayStemIdx: number
): SajuStrengthAnalysis {
  const weights: Array<{
    isBranch: boolean;
    stemIdx?: number;
    branchIdx?: number;
    weight: number;
  }> = [
    {
      isBranch: true,
      branchIdx: EARTHLY_BRANCHES.indexOf(
        pillars.month.branch.char as (typeof EARTHLY_BRANCHES)[number]
      ),
      weight: 36,
    },
    {
      isBranch: true,
      branchIdx: EARTHLY_BRANCHES.indexOf(
        pillars.day.branch.char as (typeof EARTHLY_BRANCHES)[number]
      ),
      weight: 16,
    },
    {
      isBranch: false,
      stemIdx: HEAVENLY_STEMS.indexOf(
        pillars.month.stem.char as (typeof HEAVENLY_STEMS)[number]
      ),
      weight: 10,
    },
    {
      isBranch: true,
      branchIdx: EARTHLY_BRANCHES.indexOf(
        pillars.year.branch.char as (typeof EARTHLY_BRANCHES)[number]
      ),
      weight: 10,
    },
    {
      isBranch: false,
      stemIdx: HEAVENLY_STEMS.indexOf(
        pillars.year.stem.char as (typeof HEAVENLY_STEMS)[number]
      ),
      weight: 8,
    },
  ];

  if (pillars.hour) {
    weights.push(
      {
        isBranch: true,
        branchIdx: EARTHLY_BRANCHES.indexOf(
          pillars.hour.branch.char as (typeof EARTHLY_BRANCHES)[number]
        ),
        weight: 12,
      },
      {
        isBranch: false,
        stemIdx: HEAVENLY_STEMS.indexOf(
          pillars.hour.stem.char as (typeof HEAVENLY_STEMS)[number]
        ),
        weight: 8,
      }
    );
  }

  let helpPoints = 0;
  let totalPoints = 0;

  for (const item of weights) {
    totalPoints += item.weight;
    if (!item.isBranch && item.stemIdx !== undefined && item.stemIdx >= 0) {
      const tg = computeTenGod(dayStemIdx, item.stemIdx);
      if (isHelpfulGroup(getTenGodGroup(tg))) {
        helpPoints += item.weight;
      }
      continue;
    }

    if (item.isBranch && item.branchIdx !== undefined && item.branchIdx >= 0) {
      const hidden = HIDDEN_STEMS_BY_BRANCH[item.branchIdx] ?? ["계"];
      const mainChar = hidden[hidden.length - 1];
      const others = hidden.slice(0, -1);
      const mainIdx = HEAVENLY_STEMS.indexOf(
        mainChar as (typeof HEAVENLY_STEMS)[number]
      );
      let branchRatio = 0;
      if (isHelpfulGroup(getTenGodGroup(computeTenGod(dayStemIdx, mainIdx)))) {
        branchRatio += others.length > 0 ? 0.7 : 1.0;
      }
      if (others.length > 0) {
        const eachShare = 0.3 / others.length;
        for (const ch of others) {
          const idx = HEAVENLY_STEMS.indexOf(ch as (typeof HEAVENLY_STEMS)[number]);
          if (isHelpfulGroup(getTenGodGroup(computeTenGod(dayStemIdx, idx)))) {
            branchRatio += eachShare;
          }
        }
      }
      helpPoints += item.weight * branchRatio;
    }
  }

  const score = Math.max(0, Math.min(100, Math.round((helpPoints / Math.max(1, totalPoints)) * 100)));

  let band: StrengthBand;
  if (score >= 62) band = "신강";
  else if (score >= 54) band = "중화신강";
  else if (score >= 46) band = "중화";
  else if (score >= 38) band = "중화신약";
  else band = "신약";

  const deukryeong = isHelpfulGroup(getTenGodGroup(pillars.month.branch.tenGod));
  const deukji = pillars.day.branch.hiddenStems.some((ch) => {
    const idx = HEAVENLY_STEMS.indexOf(ch as (typeof HEAVENLY_STEMS)[number]);
    return isHelpfulGroup(getTenGodGroup(computeTenGod(dayStemIdx, idx)));
  });

  const allOtherTenGods: TenGodName[] = [
    pillars.year.stem.tenGod,
    pillars.year.branch.tenGod,
    pillars.month.stem.tenGod,
    pillars.month.branch.tenGod,
    pillars.day.branch.tenGod,
    ...(pillars.hour ? [pillars.hour.stem.tenGod, pillars.hour.branch.tenGod] : []),
  ];
  const helpCount = allOtherTenGods.filter((t) =>
    isHelpfulGroup(getTenGodGroup(t))
  ).length;
  const deukse = pillars.hour ? helpCount >= 4 : helpCount >= 3;

  const summary =
    band === "신강" || band === "중화신강"
      ? "스스로 방향을 정하고 끝까지 버텨내는 힘이 탄탄한 편이에요. 가진 에너지를 표현하거나 목표 달성에 쓸수록 만족감이 커집니다."
      : band === "중화"
        ? "혼자 몰입할 때와 함께 협업할 때 모두 균형을 잘 잡는 유연한 타입이에요. 상황에 맞춰 속도를 조절하면 안정감이 돋보입니다."
        : "밖으로 에너지를 많이 쓰는 편이라 억지로 밀어붙이기보다 틈틈이 쉬고 주변의 응원을 받을 때 실력이 훨씬 크게 발휘되는 타입이에요.";

  return { score, band, deukryeong, deukji, deukse, summary };
}

function determineYongshinAndHeeshin(params: {
  band: StrengthBand;
  dayMasterElement: FiveElement;
  elements: FiveElementsMap;
  lacking: FiveElement;
}): { yongshin: FiveElement; heeshin: FiveElement } {
  const { band, dayMasterElement, elements, lacking } = params;
  const resourceEl = GENERATED_BY[dayMasterElement];
  const companionEl = dayMasterElement;
  const outputEl = GENERATES[dayMasterElement];
  const wealthEl = CONTROLS[dayMasterElement];
  const officerEl = CONTROLLED_BY[dayMasterElement];

  if (band === "신약" || band === "중화신약") {
    if (elements[companionEl] === 0 && elements[resourceEl] >= 2) {
      return { yongshin: companionEl, heeshin: resourceEl };
    }
    return { yongshin: resourceEl, heeshin: companionEl };
  }

  if (band === "신강" || band === "중화신강") {
    const candidates: FiveElement[] =
      elements[companionEl] >= 3
        ? [outputEl, officerEl, wealthEl]
        : [outputEl, wealthEl, officerEl];
    const sorted = [...candidates].sort(
      (a, b) => elements[a] - elements[b]
    );
    const yongshin = sorted[0];
    const heeshin =
      yongshin === outputEl
        ? wealthEl
        : yongshin === wealthEl
          ? officerEl
          : wealthEl;
    return { yongshin, heeshin };
  }

  const yongshin = lacking;
  const heeshin =
    GENERATED_BY[yongshin] !== yongshin
      ? GENERATED_BY[yongshin]
      : GENERATES[yongshin];
  return { yongshin, heeshin };
}

function detectChartInteractions(pillars: SajuPillarsDetail): SajuInteraction[] {
  const list: PillarDetail[] = [
    pillars.year,
    pillars.month,
    pillars.day,
    ...(pillars.hour ? [pillars.hour] : []),
  ];
  const result: SajuInteraction[] = [];

  // 1. 천간합
  for (let i = 0; i < list.length; i++) {
    const idxA = HEAVENLY_STEMS.indexOf(
      list[i].stem.char as (typeof HEAVENLY_STEMS)[number]
    );
    for (let j = i + 1; j < list.length; j++) {
      const idxB = HEAVENLY_STEMS.indexOf(
        list[j].stem.char as (typeof HEAVENLY_STEMS)[number]
      );
      const match = STEM_HARMONIES.find(
        ({ pair: [p, q] }) => (p === idxA && q === idxB) || (p === idxB && q === idxA)
      );
      if (match) {
        result.push({
          kind: "천간합",
          label: match.name,
          positions: [`${list[i].label.replace("주", "간")}`, `${list[j].label.replace("주", "간")}`],
          resultElement: match.element,
          meaning: match.meaning,
        });
      }
    }
  }

  // 2. 지지육합
  for (let i = 0; i < list.length; i++) {
    const idxA = EARTHLY_BRANCHES.indexOf(
      list[i].branch.char as (typeof EARTHLY_BRANCHES)[number]
    );
    for (let j = i + 1; j < list.length; j++) {
      const idxB = EARTHLY_BRANCHES.indexOf(
        list[j].branch.char as (typeof EARTHLY_BRANCHES)[number]
      );
      const harmony = BRANCH_HARMONY_PAIRS.find(
        ({ pair: [p, q] }) => (p === idxA && q === idxB) || (p === idxB && q === idxA)
      );
      if (harmony) {
        result.push({
          kind: "지지육합",
          label: harmony.name,
          positions: [`${list[i].label.replace("주", "지")}`, `${list[j].label.replace("주", "지")}`],
          resultElement: harmony.element,
          meaning: harmony.meaning,
        });
      }
    }
  }

  // 3. 지지삼합 / 반합
  const branchEntries = list.map((p) => ({
    idx: EARTHLY_BRANCHES.indexOf(
      p.branch.char as (typeof EARTHLY_BRANCHES)[number]
    ),
    pos: `${p.label.replace("주", "지")}`,
    char: p.branch.char,
  }));

  for (const group of BRANCH_TRINE_GROUPS) {
    const matched = group.branches.filter((b) =>
      branchEntries.some((entry) => entry.idx === b)
    );
    if (matched.length === 3) {
      const positions = branchEntries
        .filter((e) => group.branches.includes(e.idx))
        .map((e) => e.pos);
      result.push({
        kind: "지지삼합",
        label: group.name,
        positions,
        resultElement: group.element,
        meaning: group.meaning,
      });
    } else if (matched.length === 2 && matched.includes(group.wangji)) {
      const pairChars = branchEntries
        .filter((e) => matched.includes(e.idx))
        .map((e) => e.char);
      const uniquePair = Array.from(new Set(pairChars)).join("");
      const positions = branchEntries
        .filter((e) => matched.includes(e.idx))
        .map((e) => e.pos);
      result.push({
        kind: "지지반합",
        label: `${uniquePair} ${group.halfName}`,
        positions,
        resultElement: group.element,
        meaning: group.meaning,
      });
    }
  }

  // 4. 지지육충
  for (let i = 0; i < list.length; i++) {
    const idxA = EARTHLY_BRANCHES.indexOf(
      list[i].branch.char as (typeof EARTHLY_BRANCHES)[number]
    );
    for (let j = i + 1; j < list.length; j++) {
      const idxB = EARTHLY_BRANCHES.indexOf(
        list[j].branch.char as (typeof EARTHLY_BRANCHES)[number]
      );
      const clash = BRANCH_CLASH_PAIRS.find(
        ({ pair: [p, q] }) => (p === idxA && q === idxB) || (p === idxB && q === idxA)
      );
      if (clash) {
        result.push({
          kind: "지지육충",
          label: clash.name,
          positions: [`${list[i].label.replace("주", "지")}`, `${list[j].label.replace("주", "지")}`],
          meaning: clash.meaning,
        });
      }
    }
  }

  return result;
}

function buildTimeCorrectionInfo(params: {
  hour: number | null;
  minute: number | null;
  sajuRes: SajuResult;
  solarYear: number;
  solarMonth: number;
  solarDay: number;
  longitude: number;
  applyTimeCorrection: boolean;
}): SajuTimeCorrectionInfo | null {
  const {
    hour,
    minute,
    sajuRes,
    solarYear,
    solarMonth,
    solarDay,
    longitude,
    applyTimeCorrection,
  } = params;
  if (hour === null || minute === null) {
    return null;
  }

  const corrH = sajuRes.correctedTime?.hour ?? hour;
  const corrM = sajuRes.correctedTime?.minute ?? minute;
  const inputTotal = hour * 60 + minute;
  const corrTotal = corrH * 60 + corrM;
  let offsetMinutes = corrTotal - inputTotal;
  if (offsetMinutes > 720) offsetMinutes -= 1440;
  if (offsetMinutes < -720) offsetMinutes += 1440;

  const branchChar = sajuRes.hourPillar?.[1] ?? "자";
  const branchIdx = EARTHLY_BRANCHES.indexOf(
    branchChar as (typeof EARTHLY_BRANCHES)[number]
  );
  const sijin = KOREAN_SIJIN_LIST[branchIdx >= 0 ? branchIdx : 0];

  let clockNotice: string | null = null;
  if (solarYear <= 1961 || solarYear === 1987 || solarYear === 1988) {
    try {
      const fixedProbe = calculateSaju(solarYear, solarMonth, solarDay, hour, minute, {
        longitude,
        applyTimeCorrection,
        clock: "kst-fixed",
      });
      if (fixedProbe.clockNotice) {
        clockNotice = fixedProbe.clockNotice.dst
          ? "당시 한국 서머타임(-60분) 및 진태양시 보정이 자동 반영되었습니다."
          : "당시 한국 법정 표준시(UTC+8:30) 및 진태양시 보정이 자동 반영되었습니다.";
      }
    } catch {
      clockNotice = null;
    }
  }

  return {
    applied: sajuRes.isTimeCorrected,
    offsetMinutes,
    inputTime: `${pad2(hour)}:${pad2(minute)}`,
    correctedTime: `${pad2(corrH)}:${pad2(corrM)}`,
    sijinName: `${sijin.name}(${sijin.hanja})`,
    sijinRange: sijin.rangeKst,
    clockNotice,
  };
}

function buildSolarTermBoundaryInfo(
  sajuRes: SajuResult,
  hasHour: boolean
): SajuSolarTermBoundaryInfo | null {
  const b = sajuRes.sajuBoundary;
  if (!b) return null;
  const atTime = `${formatDateYmd(b.at.year, b.at.month, b.at.day)} ${pad2(b.at.hour)}:${pad2(b.at.minute)}`;
  const targetLabel = b.yearChanges ? "년주·월주" : "월주";
  const note = hasHour
    ? `${atTime} ${b.term.name}(${b.term.hanja}) 절입 시각 기준으로 ${b.chosen === "after" ? "절기 이후" : "절기 이전"} 명식이 반영되었습니다.`
    : `${atTime}에 ${b.term.name}(${b.term.hanja}) 절기가 바뀌므로 태어난 시각에 따라 ${targetLabel}가 달라질 수 있어요 (현재 정오 기준).`;

  return {
    termName: b.term.name,
    termHanja: b.term.hanja,
    transitionTimeKst: atTime,
    yearChanges: b.yearChanges,
    note,
  };
}

/**
 * Computes KASI-verified Korean 만세력 Four Pillars (년주·월주·일주·시주) and full
 * classical 원국 analysis (지장간 · 십성 · 12운성 · 신강신약 · 용신 · 합충)
 * with Solar/Lunar (윤달 포함) & Korean -30분 진태양시/법정시 보정 support.
 */
export function computeFourPillars(
  birthDate: string,
  birthHour?: number | null,
  options?: SajuComputeOptions
): FullSajuProfile {
  const calendarType = parseCalendarType(options?.calendarType);
  const isLeapMonth =
    calendarType === "lunar" ? Boolean(options?.isLeapMonth) : false;
  const { normalized, year, month, day } = parseValidatedDateParts(
    birthDate,
    calendarType
  );
  const hour = parseValidatedBirthHour(birthHour);
  const minute = parseValidatedBirthMinute(options?.birthMinute, hour);
  const longitude = options?.longitude ?? 127.5;
  const applyTimeCorrection = options?.applyTimeCorrection ?? true;

  let solarYear = year;
  let solarMonth = month;
  let solarDay = day;
  let lunarYear = year;
  let lunarMonth = month;
  let lunarDay = day;
  let resolvedLeap = isLeapMonth;

  try {
    if (calendarType === "lunar") {
      const converted = lunarToSolar(year, month, day, isLeapMonth);
      solarYear = converted.solar.year;
      solarMonth = converted.solar.month;
      solarDay = converted.solar.day;
      resolvedLeap = converted.lunar.isLeapMonth;
    } else {
      const converted = solarToLunar(year, month, day);
      lunarYear = converted.lunar.year;
      lunarMonth = converted.lunar.month;
      lunarDay = converted.lunar.day;
      resolvedLeap = converted.lunar.isLeapMonth;
    }
  } catch (err) {
    if (err instanceof InvalidDateError || err instanceof OutOfRangeError) {
      throw new ApiError(
        400,
        calendarType === "lunar"
          ? isLeapMonth
            ? "invalid_lunar_leap_month"
            : "invalid_lunar_date"
          : "invalid_birthdate"
      );
    }
    throw err;
  }

  let sajuRes: SajuResult;
  try {
    sajuRes = calculateSaju(
      solarYear,
      solarMonth,
      solarDay,
      hour !== null ? hour : undefined,
      minute !== null ? minute : undefined,
      {
        longitude,
        applyTimeCorrection,
        clock: "korea-legal",
      }
    );
  } catch (err) {
    if (err instanceof InvalidDateError || err instanceof OutOfRangeError) {
      throw new ApiError(400, "invalid_birthdate");
    }
    throw err;
  }

  const dayMasterChar = sajuRes.dayPillar[0] ?? "갑";
  const dayStemIdx = Math.max(
    0,
    HEAVENLY_STEMS.indexOf(dayMasterChar as (typeof HEAVENLY_STEMS)[number])
  );
  const dayMasterElement = STEM_ELEMENTS[dayStemIdx];

  const pillars: SajuPillarsDetail = {
    year: buildPillarDetail(
      "year",
      "년주",
      sajuRes.yearPillar,
      sajuRes.yearPillarHanja,
      dayStemIdx
    ),
    month: buildPillarDetail(
      "month",
      "월주",
      sajuRes.monthPillar,
      sajuRes.monthPillarHanja,
      dayStemIdx
    ),
    day: buildPillarDetail(
      "day",
      "일주",
      sajuRes.dayPillar,
      sajuRes.dayPillarHanja,
      dayStemIdx
    ),
    hour:
      sajuRes.hourPillar && sajuRes.hourPillarHanja
        ? buildPillarDetail(
            "hour",
            "시주",
            sajuRes.hourPillar,
            sajuRes.hourPillarHanja,
            dayStemIdx
          )
        : null,
  };

  const elements: FiveElementsMap = {
    wood: 0,
    fire: 0,
    earth: 0,
    metal: 0,
    water: 0,
  };
  const tenGodGroups: TenGodGroupsMap = {
    비겁: 0,
    식상: 0,
    재성: 0,
    관성: 0,
    인성: 0,
  };

  const activePillars: PillarDetail[] = [
    pillars.year,
    pillars.month,
    pillars.day,
    ...(pillars.hour ? [pillars.hour] : []),
  ];

  for (const p of activePillars) {
    elements[p.stem.element] += 1;
    elements[p.branch.element] += 1;
    if (p.stem.tenGod !== "일간") {
      tenGodGroups[getTenGodGroup(p.stem.tenGod)] += 1;
    }
    tenGodGroups[getTenGodGroup(p.branch.tenGod)] += 1;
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
  const missingElements = FIVE_ELEMENTS.filter((el) => elements[el] === 0);

  const strength = analyzeStrength(pillars, dayStemIdx);
  const { yongshin, heeshin } = determineYongshinAndHeeshin({
    band: strength.band,
    dayMasterElement,
    elements,
    lacking,
  });
  const interactions = detectChartInteractions(pillars);

  const yearBranchIdx = Math.max(
    0,
    EARTHLY_BRANCHES.indexOf(
      pillars.year.branch.char as (typeof EARTHLY_BRANCHES)[number]
    )
  );
  const zodiacAnimal = ZODIAC_ANIMALS_KO[yearBranchIdx] ?? "용띠";

  const baseDm = DAY_MASTER_PROFILES[dayStemIdx] ?? DAY_MASTER_PROFILES[0];
  const dayMasterProfile: DayMasterProfile = {
    stem: HEAVENLY_STEMS[dayStemIdx],
    hanja: HEAVENLY_STEMS_HANJA[dayStemIdx],
    element: dayMasterElement,
    yinYang: dayStemIdx % 2 === 0 ? "yang" : "yin",
    title: baseDm.title,
    keywords: [...baseDm.keywords],
    description: baseDm.description,
  };

  const timeCorrection = buildTimeCorrectionInfo({
    hour,
    minute,
    sajuRes,
    solarYear,
    solarMonth,
    solarDay,
    longitude,
    applyTimeCorrection,
  });

  const solarTermBoundary = buildSolarTermBoundaryInfo(sajuRes, hour !== null);

  return {
    birthDate: normalized,
    birthHour: hour,
    birthMinute: minute,
    calendarType,
    isLeapMonth,
    solarDate: formatDateYmd(solarYear, solarMonth, solarDay),
    lunarDate: {
      date: formatDateYmd(lunarYear, lunarMonth, lunarDay),
      isLeapMonth: resolvedLeap,
    },
    zodiacAnimal,
    timeCorrection,
    solarTermBoundary,
    yearPillar: sajuRes.yearPillar,
    monthPillar: sajuRes.monthPillar,
    dayPillar: sajuRes.dayPillar,
    hourPillar: sajuRes.hourPillar,
    pillars,
    elements,
    missingElements,
    dominant,
    lacking,
    dayMaster: HEAVENLY_STEMS[dayStemIdx],
    dayMasterElement,
    tenGodGroups,
    strength,
    yongshin,
    heeshin,
    interactions,
    dayMasterProfile,
  };
}

/** Computes today's daily pillar fortune (일진 풀이) relative to a user's Saju chart. */
export function computeDailyFortune(
  saju: SajuProfile,
  dateStr = getLocalDateYmd()
): DailyFortuneSummary {
  const { normalized, year, month, day } = parseValidatedDateParts(
    dateStr,
    "solar"
  );
  const todayRes = calculateSaju(year, month, day, undefined, undefined, {
    clock: "korea-legal",
  });

  const userDayStemChar = saju.dayMaster || saju.dayPillar[0] || "갑";
  const userDayStemIdx = Math.max(
    0,
    HEAVENLY_STEMS.indexOf(userDayStemChar as (typeof HEAVENLY_STEMS)[number])
  );
  const userDayBranchChar = saju.dayPillar[1] ?? "자";
  const userDayBranchIdx = EARTHLY_BRANCHES.indexOf(
    userDayBranchChar as (typeof EARTHLY_BRANCHES)[number]
  );

  const todayStemChar = todayRes.dayPillar[0] ?? "갑";
  const todayStemIdx = Math.max(
    0,
    HEAVENLY_STEMS.indexOf(todayStemChar as (typeof HEAVENLY_STEMS)[number])
  );
  const todayBranchChar = todayRes.dayPillar[1] ?? "자";
  const todayBranchIdx = Math.max(
    0,
    EARTHLY_BRANCHES.indexOf(
      todayBranchChar as (typeof EARTHLY_BRANCHES)[number]
    )
  );

  const todayHidden = HIDDEN_STEMS_BY_BRANCH[todayBranchIdx] ?? ["계"];
  const todayMainStem = todayHidden[todayHidden.length - 1];
  const todayMainStemIdx = Math.max(
    0,
    HEAVENLY_STEMS.indexOf(todayMainStem as (typeof HEAVENLY_STEMS)[number])
  );

  const stemTenGod = computeTenGod(userDayStemIdx, todayStemIdx);
  const branchTenGod = computeTenGod(userDayStemIdx, todayMainStemIdx);
  const twelveStage = computeTwelveStage(userDayStemIdx, todayBranchIdx);

  let dayBranchRelation: string | null = null;
  if (userDayBranchIdx >= 0) {
    const harmony = BRANCH_HARMONY_PAIRS.find(
      ({ pair: [p, q] }) =>
        (p === userDayBranchIdx && q === todayBranchIdx) ||
        (p === todayBranchIdx && q === userDayBranchIdx)
    );
    const clash = BRANCH_CLASH_PAIRS.find(
      ({ pair: [p, q] }) =>
        (p === userDayBranchIdx && q === todayBranchIdx) ||
        (p === todayBranchIdx && q === userDayBranchIdx)
    );
    if (harmony) {
      dayBranchRelation = "대인 호흡이 잘 맞는 날";
    } else if (clash) {
      dayBranchRelation = "일정 변수 챙기기 좋은 날";
    }
  }

  const todayEls = [STEM_ELEMENTS[todayStemIdx], BRANCH_ELEMENTS[todayBranchIdx]];
  const yongshinMatch = Boolean(
    (saju.yongshin && todayEls.includes(saju.yongshin)) ||
      (saju.heeshin && todayEls.includes(saju.heeshin))
  );
  const missingList = saju.missingElements ?? (saju.elements[saju.lacking] === 0 ? [saju.lacking] : []);
  const missingMatch = missingList.some((el) => todayEls.includes(el));

  const group = getTenGodGroup(stemTenGod);
  const themeByGroup: Record<TenGodGroup, string> = {
    비겁: "주도권·함께하는 시너지",
    식상: "표현력·아이디어 실행",
    재성: "성과·차곡차곡 결실",
    관성: "정리·신뢰감 집중",
    인성: "배움·마음 충전",
  };
  const theme = themeByGroup[group];

  const boostEl = saju.yongshin ?? saju.lacking;
  const boostKo = ELEMENT_EASY_LABELS[boostEl];
  const dailyFlow =
    stemTenGod === "일간"
      ? "자기 페이스를 편안하게 지키기 좋은 날"
      : TEN_GOD_DAILY_EASY[stemTenGod];

  const parts: string[] = [`오늘은 ${dailyFlow}이에요.`];

  if (yongshinMatch) {
    parts.push(
      `나를 돕는 ${boostKo} 흐름이 자연스럽게 들어와 미뤄둔 일이나 중요한 결정을 밀고 나가기 좋습니다.`
    );
  } else if (missingMatch) {
    parts.push(
      `평소 부족하기 쉬운 ${missingList.map((e) => ELEMENT_EASY_LABELS[e]).join("·")} 기운이 채워져 컨디션 밸런스가 한결 부드러워집니다.`
    );
  } else {
    parts.push(
      "한 번에 여러 일을 벌리기보다 오늘 꼭 끝내고 싶은 핵심 일 하나만 깔끔하게 마무리해 보세요."
    );
  }

  if (dayBranchRelation === "일정 변수 챙기기 좋은 날") {
    parts.push("약속이나 이동 일정이 바뀔 수 있으니 시간을 조금 넉넉히 잡아두면 든든합니다.");
  } else if (dayBranchRelation === "대인 호흡이 잘 맞는 날") {
    parts.push("주변 사람과의 대화나 협업 호흡이 부드러우니 먼저 안부를 건네봐도 좋아요.");
  }

  parts.push(`오늘 추천 루틴: ${ELEMENT_ACTION_TIPS[boostEl]}.`);

  return {
    date: normalized,
    dayPillar: todayRes.dayPillar,
    dayPillarHanja: todayRes.dayPillarHanja,
    stemTenGod,
    branchTenGod,
    twelveStage,
    dayBranchRelation,
    yongshinMatch,
    missingMatch,
    theme,
    advice: parts.join(" "),
  };
}

function isBranchHarmony(a: number, b: number): boolean {
  return BRANCH_HARMONY_PAIRS.some(
    ({ pair: [x, y] }) => (x === a && y === b) || (x === b && y === a)
  );
}

/**
 * Computes a symmetric, deterministic compatibility score (0..100) and
 * synergy/caution elements + classical reasons between two Saju profiles.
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
  const details: string[] = [];

  // 1. Day Master Five-Element relationship (symmetric)
  const orderedEls =
    getElementIndex(a.dayMasterElement) <= getElementIndex(b.dayMasterElement)
      ? [a.dayMasterElement, b.dayMasterElement]
      : [b.dayMasterElement, a.dayMasterElement];

  if (a.dayMasterElement === b.dayMasterElement) {
    rawScore += 6;
    details.push(
      `성향 공감대: 두 사람 모두 ${ELEMENT_EASY_LABELS[a.dayMasterElement]} 기질을 지녀 가치관과 보폭이 잘 맞습니다.`
    );
  } else if (
    GENERATES[a.dayMasterElement] === b.dayMasterElement ||
    GENERATES[b.dayMasterElement] === a.dayMasterElement
  ) {
    rawScore += 14;
    details.push(
      `타고난 기질 궁합: ${ELEMENT_EASY_LABELS[orderedEls[0]]}과 ${ELEMENT_EASY_LABELS[orderedEls[1]]}처럼 서로의 장점을 자연스럽게 북돋아 주는 조합이에요.`
    );
  } else if (
    CONTROLS[a.dayMasterElement] === b.dayMasterElement ||
    CONTROLS[b.dayMasterElement] === a.dayMasterElement
  ) {
    rawScore -= 6;
    details.push(
      `서로 다른 시각: ${ELEMENT_EASY_LABELS[orderedEls[0]]}·${ELEMENT_EASY_LABELS[orderedEls[1]]} 성향 차이에서 오는 입장 차이를 대화로 풀면 균형이 살아납니다.`
    );
  }

  // 2. Heavenly Stem Harmony (갑기, 을경, 병신, 정임, 무계)
  if (aStemIdx >= 0 && bStemIdx >= 0 && Math.abs(aStemIdx - bStemIdx) === 5) {
    rawScore += 12;
    const stemMatch = STEM_HARMONIES.find(
      ({ pair: [p, q] }) => (p === aStemIdx && q === bStemIdx) || (p === bStemIdx && q === aStemIdx)
    );
    if (stemMatch) {
      details.push("자연스러운 끌림: 처음부터 호흡이 잘 맞고 서로에게 호감을 느끼기 쉬운 조합이에요.");
    }
  }

  // 3. Earthly Branch Harmony / Clash
  if (aBranchIdx >= 0 && bBranchIdx >= 0) {
    if (isBranchHarmony(aBranchIdx, bBranchIdx)) {
      rawScore += 10;
      const harmony = BRANCH_HARMONY_PAIRS.find(
        ({ pair: [p, q] }) =>
          (p === aBranchIdx && q === bBranchIdx) ||
          (p === bBranchIdx && q === aBranchIdx)
      );
      if (harmony) {
        details.push("편안한 생활 리듬: 일상 템포와 속마음이 잘 맞물려 함께 있을수록 마음이 놓여요.");
      }
    } else if (Math.abs(aBranchIdx - bBranchIdx) === 6) {
      rawScore -= 10;
      const clash = BRANCH_CLASH_PAIRS.find(
        ({ pair: [p, q] }) =>
          (p === aBranchIdx && q === bBranchIdx) ||
          (p === bBranchIdx && q === aBranchIdx)
      );
      if (clash) {
        details.push("속도 조율 포인트: 서로 다른 리듬으로 예민해질 때는 한 박자 쉬어가는 대화가 큰 도움이 돼요.");
      }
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

  if (synergyElements.length > 0) {
    details.push(
      `서로 채워주는 힘: ${synergyElements.map((e) => ELEMENT_EASY_LABELS[e]).join("·")} 기운이 서로의 부족한 빈틈을 자연스럽게 메워줍니다.`
    );
  }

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
    details,
  };
}
