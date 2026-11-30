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
