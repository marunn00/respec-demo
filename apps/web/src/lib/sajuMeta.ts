/**
 * Client-safe Saju & Manseryeok metadata, types, and Korean solar-time 시진 helpers.
 * Intentionally has zero server/table imports so client bundles stay small.
 */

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

export const ELEMENT_SHORT_KO: Record<FiveElement, string> = {
  wood: "목",
  fire: "화",
  earth: "토",
  metal: "금",
  water: "수",
};

export const ELEMENT_COLORS: Record<FiveElement, string> = {
  wood: "#5da978",
  fire: "#e57373",
  earth: "#f3c15a",
  metal: "#9fb6d8",
  water: "#6cb4ee",
};

export const ELEMENT_EASY_LABELS: Record<FiveElement, string> = {
  wood: "나무(목)",
  fire: "불(화)",
  earth: "흙(토)",
  metal: "쇠(금)",
  water: "물(수)",
};

export const ELEMENT_TRAIT_HINTS: Record<FiveElement, string> = {
  wood: "성장·배움",
  fire: "열정·표현",
  earth: "안정·루틴",
  metal: "결단·성과",
  water: "유연·휴식",
};

export const ELEMENT_ACTION_TIPS: Record<FiveElement, string> = {
  wood: "아침 산책, 새로운 공부나 기획 메모, 초록빛 식물 가까이 두기",
  fire: "마음 맞는 사람과 수다, 가벼운 유산소 운동, 따뜻한 조명 아래서 생각 표현하기",
  earth: "규칙적인 식사, 책상·일정 정리, 작은 루틴 하나 꾸준히 지키기",
  metal: "우선순위 3개만 추리기, 불필요한 약속 정리, 깔끔하게 마감 짓기",
  water: "따뜻한 물·차 마시기, 15분 멍때리기·휴식, 혼자만의 생각 정리 시간 갖기",
};

export type CalendarType = "solar" | "lunar";
export type YinYang = "yang" | "yin";

export type TenGodName =
  | "일간"
  | "비견"
  | "겁재"
  | "식신"
  | "상관"
  | "편재"
  | "정재"
  | "편관"
  | "정관"
  | "편인"
  | "정인";

export const TEN_GOD_GROUPS = [
  "비겁",
  "식상",
  "재성",
  "관성",
  "인성",
] as const;

export type TenGodGroup = (typeof TEN_GOD_GROUPS)[number];
export type TenGodGroupsMap = Record<TenGodGroup, number>;

export type TwelveStageName =
  | "장생"
  | "목욕"
  | "관대"
  | "건록"
  | "제왕"
  | "쇠"
  | "병"
  | "사"
  | "묘"
  | "절"
  | "태"
  | "양";

export type StrengthBand =
  | "신강"
  | "중화신강"
  | "중화"
  | "중화신약"
  | "신약";

export interface PillarCharDetail {
  char: string;
  hanja: string;
  element: FiveElement;
  yinYang: YinYang;
  tenGod: TenGodName;
}

export interface BranchCharDetail extends PillarCharDetail {
  mainStem: string;
  hiddenStems: string[];
  hiddenStemsHanja: string[];
  twelveStage: TwelveStageName;
}

export interface PillarDetail {
  key: "year" | "month" | "day" | "hour";
  label: string;
  pillar: string;
  hanja: string;
  stem: PillarCharDetail;
  branch: BranchCharDetail;
}

export interface SajuPillarsDetail {
  year: PillarDetail;
  month: PillarDetail;
  day: PillarDetail;
  hour: PillarDetail | null;
}

export interface SajuStrengthAnalysis {
  score: number;
  band: StrengthBand;
  deukryeong: boolean;
  deukji: boolean;
  deukse: boolean;
  summary: string;
}

export interface SajuInteraction {
  kind: "천간합" | "지지육합" | "지지삼합" | "지지반합" | "지지육충";
  label: string;
  positions: string[];
  resultElement?: FiveElement;
  meaning: string;
}

export interface SajuTimeCorrectionInfo {
  applied: boolean;
  offsetMinutes: number;
  inputTime: string;
  correctedTime: string;
  sijinName: string;
  sijinRange: string;
  clockNotice: string | null;
}

export interface SajuSolarTermBoundaryInfo {
  termName: string;
  termHanja: string;
  transitionTimeKst: string;
  yearChanges: boolean;
  note: string;
}

export interface DayMasterProfile {
  stem: string;
  hanja: string;
  element: FiveElement;
  yinYang: YinYang;
  title: string;
  keywords: string[];
  description: string;
}

export interface DailyFortuneSummary {
  date: string;
  dayPillar: string;
  dayPillarHanja: string;
  stemTenGod: TenGodName;
  branchTenGod: TenGodName;
  twelveStage: TwelveStageName;
  dayBranchRelation: string | null;
  yongshinMatch: boolean;
  missingMatch: boolean;
  theme: string;
  advice: string;
}

export interface SajuReportSection {
  title: string;
  badge?: string;
  body: string;
}

export interface SajuReadingReport {
  headline: string;
  sections: SajuReportSection[];
}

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
  birthMinute?: number | null;
  calendarType?: CalendarType;
  isLeapMonth?: boolean;
  solarDate?: string;
  lunarDate?: {
    date: string;
    isLeapMonth: boolean;
  };
  zodiacAnimal?: string;
  timeCorrection?: SajuTimeCorrectionInfo | null;
  solarTermBoundary?: SajuSolarTermBoundaryInfo | null;
  pillars?: SajuPillarsDetail;
  missingElements?: FiveElement[];
  tenGodGroups?: TenGodGroupsMap;
  strength?: SajuStrengthAnalysis;
  yongshin?: FiveElement;
  heeshin?: FiveElement;
  interactions?: SajuInteraction[];
  dayMasterProfile?: DayMasterProfile;
}

export interface FullSajuProfile extends SajuProfile {
  birthMinute: number | null;
  calendarType: CalendarType;
  isLeapMonth: boolean;
  solarDate: string;
  lunarDate: {
    date: string;
    isLeapMonth: boolean;
  };
  zodiacAnimal: string;
  timeCorrection: SajuTimeCorrectionInfo | null;
  solarTermBoundary: SajuSolarTermBoundaryInfo | null;
  pillars: SajuPillarsDetail;
  missingElements: FiveElement[];
  tenGodGroups: TenGodGroupsMap;
  strength: SajuStrengthAnalysis;
  yongshin: FiveElement;
  heeshin: FiveElement;
  interactions: SajuInteraction[];
  dayMasterProfile: DayMasterProfile;
}

export interface CompatibilityResult {
  score: number;
  summaryCode: string;
  synergyElements: FiveElement[];
  cautionElements: FiveElement[];
  details?: string[];
}

export interface KoreanSijinInfo {
  branchIdx: number;
  name: string;
  hanja: string;
  rangeKst: string;
}

/** 12 Korean 시진 windows adjusted for -30 min true solar time (동경 135° → 127.5°). */
export const KOREAN_SIJIN_LIST: readonly KoreanSijinInfo[] = [
  { branchIdx: 0, name: "자시", hanja: "子時", rangeKst: "23:30~01:29" },
  { branchIdx: 1, name: "축시", hanja: "丑時", rangeKst: "01:30~03:29" },
  { branchIdx: 2, name: "인시", hanja: "寅時", rangeKst: "03:30~05:29" },
  { branchIdx: 3, name: "묘시", hanja: "卯時", rangeKst: "05:30~07:29" },
  { branchIdx: 4, name: "진시", hanja: "辰時", rangeKst: "07:30~09:29" },
  { branchIdx: 5, name: "사시", hanja: "巳時", rangeKst: "09:30~11:29" },
  { branchIdx: 6, name: "오시", hanja: "午時", rangeKst: "11:30~13:29" },
  { branchIdx: 7, name: "미시", hanja: "未時", rangeKst: "13:30~15:29" },
  { branchIdx: 8, name: "신시", hanja: "申時", rangeKst: "15:30~17:29" },
  { branchIdx: 9, name: "유시", hanja: "酉時", rangeKst: "17:30~19:29" },
  { branchIdx: 10, name: "술시", hanja: "戌時", rangeKst: "19:30~21:29" },
  { branchIdx: 11, name: "해시", hanja: "亥時", rangeKst: "21:30~23:29" },
];

export interface KoreanSolarTimePreview {
  correctedTime: string;
  sijinName: string;
  sijinHanja: string;
  sijinRange: string;
  isYajasi: boolean;
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

/** Previews KST -30 min solar time & 시진 for instant form feedback without server tables. */
export const TEN_GOD_GROUP_EASY: Record<
  TenGodGroup,
  { label: string; hint: string }
> = {
  비겁: { label: "주도력", hint: "독립심·자기 중심" },
  식상: { label: "표현력", hint: "아이디어·실행" },
  재성: { label: "성과력", hint: "현실감각·결과" },
  관성: { label: "책임감", hint: "규칙·신뢰" },
  인성: { label: "배움·회복", hint: "이해력·충전" },
};

export const STRENGTH_EASY_LABELS: Record<StrengthBand, string> = {
  신강: "스스로 이끄는 주도형",
  중화신강: "추진력 탄탄한 균형형",
  중화: "유연한 밸런스형",
  중화신약: "섬세한 협업·균형형",
  신약: "충전이 중요한 회복 중시형",
};

export const TEN_GOD_DAILY_EASY: Record<Exclude<TenGodName, "일간">, string> = {
  비견: "내 페이스를 지키며 소신 있게 움직이면 집중력이 살아나는 날",
  겁재: "혼자보다 주변 사람과 경쟁·협업할 때 의욕이 부쩍 커지는 날",
  식신: "마음이 편안해지고 좋아하는 취미나 꾸준한 몰입이 잘 풀리는 날",
  상관: "번뜩이는 아이디어와 표현력이 살아나니 머릿속 생각을 말이나 글로 꺼내기 좋은 날",
  편재: "시야가 넓어지고 새로운 기회나 사람과의 연결이 반갑게 다가오는 날",
  정재: "꼼꼼한 계획과 성실함이 눈에 보이는 결과로 차곡차곡 쌓이는 알찬 날",
  편관: "압박이 느껴져도 뚝심 있게 돌파해 내며 한 단계 성장하기 좋은 날",
  정관: "약속과 규칙이 깔끔하게 지켜지고 주변의 신뢰를 얻기 쉬운 안정적인 날",
  편인: "남다른 직관과 번뜩이는 통찰이 스쳐 지나가니 아이디어 메모가 유용한 날",
  정인: "배움과 독서, 충분한 휴식이 마음의 중심을 단단하게 채워주는 날",
};

export const TEN_GOD_LOVE_EASY: Record<Exclude<TenGodName, "일간">, string> = {
  비견: "서로의 독립적인 시간을 존중하면서도 나란히 같은 방향을 걸을 때 가장 편안함을 느껴요.",
  겁재: "솔직하고 에너지가 넘쳐서 함께 액티비티나 새로운 도전을 즐길 때 애정이 깊어져요.",
  식신: "맛있는 걸 나누고 소소한 일상을 다정하게 챙겨주는 따뜻한 연애 스타일이에요.",
  상관: "센스 있는 대화와 섬세한 감정 교감을 중시하며, 먼저 다정하게 분위기를 이끌어요.",
  편재: "유쾌하고 센스 있는 배려로 상대를 편하게 해 주며, 함께 재미있는 경험을 쌓는 걸 좋아해요.",
  정재: "진중하고 한결같은 태도로 신뢰를 쌓아가며, 현실적인 안정감을 소중히 여겨요.",
  편관: "한번 마음을 열면 듬직하게 상대를 지키려 하고, 강단 있는 매력에 끌리는 편이에요.",
  정관: "예의와 배려가 몸에 배어 있어 서로 믿고 의지할 수 있는 반듯한 관계를 선호해요.",
  편인: "겉으로 요란하지 않아도 깊은 속마음과 취향이 통하는 사람에게 강하게 마음을 열어요.",
  정인: "포근한 공감과 다정한 응원을 주고받을 때 가장 큰 안정감과 행복을 느껴요.",
};

export function previewKoreanSolarTime(
  hour: number | null,
  minute: number | null = 0
): KoreanSolarTimePreview | null {
  if (hour === null || !Number.isInteger(hour) || hour < 0 || hour > 23) {
    return null;
  }
  const safeMin = minute === null || minute === undefined ? 0 : minute;
  if (!Number.isInteger(safeMin) || safeMin < 0 || safeMin > 59) {
    return null;
  }

  const inputTotal = hour * 60 + safeMin;
  const corrTotal = ((inputTotal - 30) + 1440) % 1440;
  const corrHour = Math.floor(corrTotal / 60);
  const corrMin = corrTotal % 60;
  const branchIdx = Math.floor(((corrHour + 1) % 24) / 2);
  const sijin = KOREAN_SIJIN_LIST[branchIdx] ?? KOREAN_SIJIN_LIST[0];

  return {
    correctedTime: `${pad2(corrHour)}:${pad2(corrMin)}`,
    sijinName: sijin.name,
    sijinHanja: sijin.hanja,
    sijinRange: sijin.rangeKst,
    isYajasi: inputTotal >= 23 * 60 + 30,
  };
}
