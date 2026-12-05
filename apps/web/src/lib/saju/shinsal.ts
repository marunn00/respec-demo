/**
 * 신살 · 공망 lookup. Basis per 살 is stated in SHINSAL_BASIS and the research doc §3.
 * 천을귀인 uses the common Korean table (甲戊庚→丑未), which 위키백과 「신살」 and the devcomma
 * 천을귀인 계산기 both list; some lineages differ for 庚/辛 (noted, not implemented).
 */
import type { FullSajuProfile } from "@/lib/saju";
import {
  EARTHLY_BRANCHES,
  PILLAR_LABEL_KO,
  chartPositions,
  pillarIndexOf,
  stemIdx,
  branchIdx,
  type ChartPosition,
  type PillarKey,
} from "./core";
import { branchPairRelations } from "./relations";

export type ShinsalName =
  | "천을귀인"
  | "문창귀인"
  | "도화"
  | "역마"
  | "화개"
  | "양인"
  | "백호"
  | "괴강"
  | "원진"
  | "귀문";

export type ShinsalTone = "gift" | "trait" | "care";

export const SHINSAL_INFO: Record<ShinsalName, { tone: ShinsalTone; basis: string; easy: string }> = {
  천을귀인: { tone: "gift", basis: "일간 기준", easy: "어려울 때 도와주는 사람이 잘 나타나는 별" },
  문창귀인: { tone: "gift", basis: "일간 기준", easy: "배우고 글로 정리하는 감각이 좋은 별" },
  도화: { tone: "trait", basis: "년지·일지 삼합 기준", easy: "사람을 끄는 매력과 표현력이 돋보이는 별" },
  역마: { tone: "trait", basis: "년지·일지 삼합 기준", easy: "움직이고 새 환경에 뛰어들 때 힘이 나는 별" },
  화개: { tone: "trait", basis: "년지·일지 삼합 기준", easy: "혼자 깊이 파고드는 예술·사색 감각의 별" },
  양인: { tone: "trait", basis: "일간(양간) 기준", easy: "한번 정하면 밀어붙이는 강한 추진력의 별" },
  백호: { tone: "care", basis: "기둥(간지) 기준", easy: "에너지가 세서 속도 조절이 중요한 별" },
  괴강: { tone: "trait", basis: "기둥(간지) 기준", easy: "카리스마와 결단력이 강한 별" },
  원진: { tone: "care", basis: "지지 쌍", easy: "가까운 사이일수록 표현을 부드럽게 하면 좋은 별" },
  귀문: { tone: "care", basis: "붙은 지지 쌍", easy: "감수성과 직관이 예민한 별, 충분한 휴식이 힘이 돼요" },
};

/** 일간 → 천을귀인 지지 (甲戊庚 丑未, 乙己 子申, 丙丁 亥酉, 辛 寅午, 壬癸 卯巳). */
export const CHEONEUL: readonly (readonly number[])[] = [
  [1, 7], [0, 8], [11, 9], [11, 9], [1, 7], [0, 8], [1, 7], [2, 6], [3, 5], [3, 5],
];
/** 일간 → 문창귀인 (甲巳 乙午 丙申 丁酉 戊申 己酉 庚亥 辛子 壬寅 癸卯). */
export const MUNCHANG: readonly number[] = [5, 6, 8, 9, 8, 9, 11, 0, 2, 3];
/** 양간 → 양인 (甲卯 丙午 戊午 庚酉 壬子). 음간은 학파 차이가 커서 제외. */
export const YANGIN: Readonly<Record<number, number>> = { 0: 3, 2: 6, 4: 6, 6: 9, 8: 0 };
/** 삼합 그룹 → [도화, 역마, 화개]. 申子辰→酉寅辰, 寅午戌→卯申戌, 巳酉丑→午亥丑, 亥卯未→子巳未 */
function trineStars(b: number): { dohwa: number; yeokma: number; hwagae: number } {
  if ([8, 0, 4].includes(b)) return { dohwa: 9, yeokma: 2, hwagae: 4 };
  if ([2, 6, 10].includes(b)) return { dohwa: 3, yeokma: 8, hwagae: 10 };
  if ([5, 9, 1].includes(b)) return { dohwa: 6, yeokma: 11, hwagae: 1 };
  return { dohwa: 0, yeokma: 5, hwagae: 7 };
}
/** 백호대살 일곱 간지 */
export const BAEKHO = new Set(["갑진", "을미", "병술", "정축", "무진", "임술", "계축"]);
/** 괴강살 네 간지 (일부 학파는 무진·무술 추가) */
export const GOEGANG = new Set(["경진", "경술", "임진", "임술"]);

export interface ShinsalHit {
  name: ShinsalName;
  tone: ShinsalTone;
  /** 예: ["일지"], ["월지","일지"] */
  positions: string[];
  char: string;
  basis: string;
  easy: string;
}

function lbl(key: PillarKey, part: "간" | "지" | "주"): string {
  return `${PILLAR_LABEL_KO[key]}${part}`;
}

/** Branch-target 신살 a given branch would trigger for this 원국 (운에서 들어오는 글자 판정에도 사용). */
export function branchStarsFor(profile: FullSajuProfile, b: number): ShinsalName[] {
  const dm = stemIdx(profile.dayMaster);
  const yb = branchIdx(profile.yearPillar[1] ?? "");
  const db = branchIdx(profile.dayPillar[1] ?? "");
  const out: ShinsalName[] = [];
  if (CHEONEUL[dm]?.includes(b)) out.push("천을귀인");
  if (MUNCHANG[dm] === b) out.push("문창귀인");
  const ys = trineStars(yb);
  const ds = trineStars(db);
  if (ys.dohwa === b || ds.dohwa === b) out.push("도화");
  if (ys.yeokma === b || ds.yeokma === b) out.push("역마");
  if (ys.hwagae === b || ds.hwagae === b) out.push("화개");
  if (YANGIN[dm] === b) out.push("양인");
  return out;
}

export function computeShinsal(profile: FullSajuProfile): ShinsalHit[] {
  const pos = chartPositions(profile);
  const hits: ShinsalHit[] = [];
  const push = (name: ShinsalName, positions: string[], char: string) => {
    const info = SHINSAL_INFO[name];
    const existing = hits.find((h) => h.name === name && h.char === char);
    if (existing) {
      for (const p of positions) if (!existing.positions.includes(p)) existing.positions.push(p);
      return;
    }
    hits.push({ name, tone: info.tone, positions, char, basis: info.basis, easy: info.easy });
  };

  for (const p of pos) {
    // 일지 자체는 일간과 같은 기둥이라 귀인 판정에서 빼지 않는다(앱 관례: 네 지지 모두 표시).
    // 단 도화·역마·화개는 기준 지지 자신은 제외한다.
    const stars = branchStarsFor(profile, p.branch);
    for (const s of stars) {
      if ((s === "도화" || s === "역마" || s === "화개") && isOnlySelfBasis(profile, p, s)) continue;
      push(s, [lbl(p.key, "지")], EARTHLY_BRANCHES[p.branch]);
    }
    const pillar = pillarText(profile, p.key);
    if (pillar && BAEKHO.has(pillar)) push("백호", [lbl(p.key, "주")], pillar);
    if (pillar && GOEGANG.has(pillar)) push("괴강", [lbl(p.key, "주")], pillar);
  }

  for (let i = 0; i < pos.length; i++) {
    for (let j = i + 1; j < pos.length; j++) {
      const rels = branchPairRelations(pos[i].branch, pos[j].branch).map((r) => r.kind);
      const chars = `${EARTHLY_BRANCHES[pos[i].branch]}${EARTHLY_BRANCHES[pos[j].branch]}`;
      if (rels.includes("원진")) push("원진", [lbl(pos[i].key, "지"), lbl(pos[j].key, "지")], chars);
      const adjacent = Math.abs(ORDER[pos[i].key] - ORDER[pos[j].key]) === 1;
      if (rels.includes("귀문") && adjacent) push("귀문", [lbl(pos[i].key, "지"), lbl(pos[j].key, "지")], chars);
    }
  }
  return hits;
}

const ORDER: Record<PillarKey, number> = { year: 0, month: 1, day: 2, hour: 3 };

function pillarText(profile: FullSajuProfile, key: PillarKey): string | null {
  if (key === "year") return profile.yearPillar;
  if (key === "month") return profile.monthPillar;
  if (key === "day") return profile.dayPillar;
  return profile.hourPillar;
}

/** 도화·역마·화개가 오직 '자기 자신을 기준으로 한' 판정에서만 나왔는지. */
function isOnlySelfBasis(profile: FullSajuProfile, p: ChartPosition, s: ShinsalName): boolean {
  const yb = branchIdx(profile.yearPillar[1] ?? "");
  const db = branchIdx(profile.dayPillar[1] ?? "");
  const pick = (b: number) => {
    const t = trineStars(b);
    return s === "도화" ? t.dohwa : s === "역마" ? t.yeokma : t.hwagae;
  };
  const fromYear = pick(yb) === p.branch && p.key !== "year";
  const fromDay = pick(db) === p.branch && p.key !== "day";
  return !fromYear && !fromDay;
}

export interface GongmangResult {
  /** 순 이름, 예: "갑자순" */
  sun: string;
  branches: [string, string];
  branchIdx: [number, number];
  /** 원국에서 공망에 든 자리 (일지는 기준이라 제외) */
  positions: string[];
}

/** 순중공망 (일주 기준): 갑자순 술해, 갑술순 신유, 갑신순 오미, 갑오순 진사, 갑진순 인묘, 갑인순 자축 */
export function gongmangOf(pillar: string): { sun: string; branchIdx: [number, number] } {
  const n = pillarIndexOf(pillar);
  const start = n - (n % 10);
  const startBranch = start % 12;
  const a = (startBranch + 10) % 12;
  const b = (startBranch + 11) % 12;
  return { sun: `갑${EARTHLY_BRANCHES[startBranch]}순`, branchIdx: [a, b] };
}

export function computeGongmang(profile: FullSajuProfile): GongmangResult {
  const g = gongmangOf(profile.dayPillar);
  const positions = chartPositions(profile)
    .filter((p) => p.key !== "day" && g.branchIdx.includes(p.branch))
    .map((p) => lbl(p.key, "지"));
  return {
    sun: g.sun,
    branches: [EARTHLY_BRANCHES[g.branchIdx[0]], EARTHLY_BRANCHES[g.branchIdx[1]]],
    branchIdx: g.branchIdx,
    positions,
  };
}
