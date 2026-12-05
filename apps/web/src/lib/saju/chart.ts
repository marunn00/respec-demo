/** 원국(사주팔자) 전체 화면용 데이터 묶음 — 모든 값은 결정론적 계산 결과. */
import type { FullSajuProfile, PillarDetail } from "@/lib/saju";
import { PILLAR_LABEL_KO, chartPositions, type PillarKey } from "./core";
import { chartRelations, type RelationHit } from "./relations";
import { computeGongmang, computeShinsal, type GongmangResult, type ShinsalHit } from "./shinsal";
import { estimateYongsin, type YongsinEstimate } from "./yongsin";

export interface ChartColumn {
  key: PillarKey;
  label: string;
  known: boolean;
  stem: { char: string; hanja: string; element: string; yinYang: string; tenGod: string } | null;
  branch: {
    char: string;
    hanja: string;
    element: string;
    yinYang: string;
    tenGod: string;
    twelveStage: string;
    hiddenStems: string[];
  } | null;
  stars: string[];
  gongmang: boolean;
}

export interface SajuChartV2 {
  threePillarMode: boolean;
  columns: ChartColumn[];
  elements: FullSajuProfile["elements"];
  missingElements: FullSajuProfile["missingElements"];
  tenGodGroups: FullSajuProfile["tenGodGroups"];
  strength: FullSajuProfile["strength"];
  yongsin: YongsinEstimate;
  relations: RelationHit[];
  shinsal: ShinsalHit[];
  gongmang: GongmangResult;
  dayMaster: FullSajuProfile["dayMasterProfile"];
  zodiacAnimal: string;
  solarDate: string;
  lunarDate: FullSajuProfile["lunarDate"];
  notes: string[];
}

function column(key: PillarKey, p: PillarDetail | null, shinsal: ShinsalHit[], gm: GongmangResult): ChartColumn {
  const label = `${PILLAR_LABEL_KO[key]}주`;
  if (!p) {
    return { key, label, known: false, stem: null, branch: null, stars: [], gongmang: false };
  }
  const prefix = PILLAR_LABEL_KO[key];
  const stars = shinsal
    .filter((s) => s.positions.some((pos) => pos.startsWith(prefix)))
    .map((s) => s.name);
  return {
    key,
    label,
    known: true,
    stem: {
      char: p.stem.char,
      hanja: p.stem.hanja,
      element: p.stem.element,
      yinYang: p.stem.yinYang,
      tenGod: p.stem.tenGod,
    },
    branch: {
      char: p.branch.char,
      hanja: p.branch.hanja,
      element: p.branch.element,
      yinYang: p.branch.yinYang,
      tenGod: p.branch.tenGod,
      twelveStage: p.branch.twelveStage,
      hiddenStems: [...p.branch.hiddenStems],
    },
    stars: Array.from(new Set(stars)),
    gongmang: gm.positions.includes(`${prefix}지`),
  };
}

export function buildChartV2(profile: FullSajuProfile): SajuChartV2 {
  const shinsal = computeShinsal(profile);
  const gongmang = computeGongmang(profile);
  const notes: string[] = [];
  if (profile.timeCorrection) {
    notes.push(
      `입력 ${profile.timeCorrection.inputTime} → 진태양시 ${profile.timeCorrection.correctedTime} (${profile.timeCorrection.sijinName})`
    );
    if (profile.timeCorrection.clockNotice) notes.push(profile.timeCorrection.clockNotice);
  }
  if (profile.solarTermBoundary) notes.push(profile.solarTermBoundary.note);
  if (!profile.hourPillar) notes.push("태어난 시간을 몰라 년·월·일 3주로 풀었어요. 시주 관련 항목은 비워 둬요.");
  return {
    threePillarMode: profile.hourPillar === null,
    // 전통 표기 순서: 시·일·월·년 (오른쪽이 년주)
    columns: [
      column("hour", profile.pillars.hour, shinsal, gongmang),
      column("day", profile.pillars.day, shinsal, gongmang),
      column("month", profile.pillars.month, shinsal, gongmang),
      column("year", profile.pillars.year, shinsal, gongmang),
    ],
    elements: profile.elements,
    missingElements: profile.missingElements,
    tenGodGroups: profile.tenGodGroups,
    strength: profile.strength,
    yongsin: estimateYongsin(profile),
    relations: chartRelations(chartPositions(profile)),
    shinsal,
    gongmang,
    dayMaster: profile.dayMasterProfile,
    zodiacAnimal: profile.zodiacAnimal,
    solarDate: profile.solarDate,
    lunarDate: profile.lunarDate,
    notes,
  };
}
