/**
 * 궁합 V2 — 앱들이 흔히 쓰는 다섯 축을 점수로 나눠 보여 준다 (대칭, 결정론).
 *  1. 일간 관계 (30): 천간합 30 · 상생 24 · 같은 오행 18 · 상극 10
 *  2. 일지 관계 (25): 육합 25 · 반합 20 · 무관 15 · 형·파·해 9 · 원진/귀문 8 · 충 6 (여러 개면 가장 낮은 값)
 *  3. 오행 보완 (25): 서로의 용신 오행을 상대가 2개 이상 가지면 12.5, 1개면 7
 *  4. 띠(년지) (20): 삼합(반합 포함) 20 · 육합 18 · 무관 13 · 원진 8 · 충 7
 *  5. 주의 (감점 없음, 안내만): 일지·년지 원진/귀문/충/형
 * 점수는 재미·자기이해용이며 관계의 성패를 판단하지 않는다.
 */
import type { FiveElement, FullSajuProfile } from "@/lib/saju";
import { CONTROLS, GENERATES, branchIdx, stemIdx } from "./core";
import { branchPairRelations, stemPairRelations, TRINES, type RelationKind } from "./relations";
import { estimateYongsin } from "./yongsin";

export type CompatAxis = "dayMaster" | "dayBranch" | "elements" | "zodiac";

export interface CompatAxisScore {
  axis: CompatAxis;
  label: string;
  score: number;
  max: number;
  detailKey: string;
}

export interface CompatibilityV2 {
  total: number;
  grade: "찰떡" | "좋음" | "보통" | "노력형";
  breakdown: CompatAxisScore[];
  strengths: string[];
  cautions: string[];
  /** 텍스트 키 → 한국어 문장 (해요체, UI용) */
  text: Record<string, string>;
}

export const COMPAT_TEXT: Record<string, string> = {
  dm_combine: "두 사람의 일간이 천간합이라 처음부터 말이 잘 통하고 끌림이 있어요.",
  dm_generate: "한 사람이 다른 사람을 북돋아 주는 상생 관계라 서로 힘이 되어 줘요.",
  dm_same: "같은 오행이라 가치관과 속도가 비슷해 편안한 친구 같은 사이예요.",
  dm_control: "서로 다른 방식이 부딪칠 수 있지만, 그만큼 배울 점이 많은 조합이에요.",
  db_combine: "일지(생활 자리)가 합이라 함께 있을 때 생활 리듬이 잘 맞아요.",
  db_half: "일지가 반합이라 같은 목표를 향해 힘을 모으기 좋아요.",
  db_neutral: "일지 사이에 큰 당김이나 부딪침이 없어 담백하게 지낼 수 있어요.",
  db_clash: "일지가 충이라 생활 패턴이 달라요. 서로의 일정과 공간을 존중해 주세요.",
  db_wonjin: "일지가 원진이라 사소한 말에 서운해지기 쉬워요. 고마움을 자주 말로 표현해 보세요.",
  db_gwimun: "일지가 귀문이라 둘 다 예민해질 때가 있어요. 쉬는 시간을 따로 챙겨 주세요.",
  db_punish: "일지에 형·파·해가 있어 약속과 규칙을 미리 맞춰 두면 편해져요.",
  el_fill_both: "서로에게 필요한 기운을 상대가 갖고 있어 자연스럽게 빈틈을 채워 줘요.",
  el_fill_one: "한쪽이 다른 쪽에게 필요한 기운을 채워 주는 관계예요.",
  el_none: "필요한 기운이 서로 겹치지 않아, 각자 충전 방법을 존중하면 좋아요.",
  zd_trine: "띠가 삼합이라 함께하면 팀워크가 좋아요.",
  zd_combine: "띠가 육합이라 서로 편하게 기대기 좋아요.",
  zd_neutral: "띠 관계는 무난해요.",
  zd_clash: "띠가 충이라 의견이 갈릴 때 한 박자 쉬고 이야기해 보세요.",
  zd_wonjin: "띠가 원진이라 오해가 생기면 바로 풀고 넘어가는 게 좋아요.",
};

function dmScore(a: FullSajuProfile, b: FullSajuProfile): [number, string] {
  const sa = stemIdx(a.dayMaster);
  const sb = stemIdx(b.dayMaster);
  if (stemPairRelations(sa, sb).some((r) => r.kind === "천간합")) return [30, "dm_combine"];
  const ea = a.dayMasterElement;
  const eb = b.dayMasterElement;
  if (ea === eb) return [18, "dm_same"];
  if (GENERATES[ea] === eb || GENERATES[eb] === ea) return [24, "dm_generate"];
  if (CONTROLS[ea] === eb || CONTROLS[eb] === ea) return [10, "dm_control"];
  return [18, "dm_same"];
}

const DB_SCORE: Partial<Record<RelationKind, [number, string]>> = {
  육합: [25, "db_combine"],
  반합: [20, "db_half"],
  형: [9, "db_punish"],
  자형: [9, "db_punish"],
  파: [9, "db_punish"],
  해: [9, "db_punish"],
  원진: [8, "db_wonjin"],
  귀문: [8, "db_gwimun"],
  육충: [6, "db_clash"],
};

function dayBranchScore(a: FullSajuProfile, b: FullSajuProfile): { score: number; key: string; kinds: RelationKind[] } {
  const rels = branchPairRelations(branchIdx(a.dayPillar[1] ?? ""), branchIdx(b.dayPillar[1] ?? "")).map((r) => r.kind);
  if (rels.length === 0) return { score: 15, key: "db_neutral", kinds: [] };
  // 좋은 관계가 있으면 그 값, 아니면 가장 낮은 주의 값
  const good = rels.filter((k) => k === "육합" || k === "반합").map((k) => DB_SCORE[k]!);
  const bad = rels.filter((k) => DB_SCORE[k] && k !== "육합" && k !== "반합").map((k) => DB_SCORE[k]!);
  if (good.length > 0) {
    const best = good.sort((x, y) => y[0] - x[0])[0];
    const penalty = bad.length > 0 ? 4 : 0;
    return { score: best[0] - penalty, key: best[1], kinds: rels };
  }
  if (bad.length > 0) {
    const worst = bad.sort((x, y) => x[0] - y[0])[0];
    return { score: worst[0], key: worst[1], kinds: rels };
  }
  return { score: 15, key: "db_neutral", kinds: rels };
}

function zodiacScore(a: FullSajuProfile, b: FullSajuProfile): { score: number; key: string; kinds: RelationKind[] } {
  const ya = branchIdx(a.yearPillar[1] ?? "");
  const yb = branchIdx(b.yearPillar[1] ?? "");
  const rels = branchPairRelations(ya, yb).map((r) => r.kind);
  const sameTrine = ya !== yb && TRINES.some((t) => t.members.includes(ya) && t.members.includes(yb));
  if (sameTrine) return { score: 20, key: "zd_trine", kinds: rels };
  if (rels.includes("육합")) return { score: 18, key: "zd_combine", kinds: rels };
  if (rels.includes("육충")) return { score: 7, key: "zd_clash", kinds: rels };
  if (rels.includes("원진")) return { score: 8, key: "zd_wonjin", kinds: rels };
  return { score: 13, key: "zd_neutral", kinds: rels };
}

function elementScore(a: FullSajuProfile, b: FullSajuProfile): { score: number; key: string; fills: FiveElement[] } {
  const ya = estimateYongsin(a).yongsin;
  const yb = estimateYongsin(b).yongsin;
  const part = (count: number) => (count >= 2 ? 12.5 : count === 1 ? 7 : 0);
  const sa = part(b.elements[ya]);
  const sb = part(a.elements[yb]);
  const fills: FiveElement[] = [];
  if (sa > 0) fills.push(ya);
  if (sb > 0 && !fills.includes(yb)) fills.push(yb);
  const key = sa > 0 && sb > 0 ? "el_fill_both" : sa > 0 || sb > 0 ? "el_fill_one" : "el_none";
  return { score: Math.round(sa + sb), key, fills };
}

export function computeCompatibilityV2(a: FullSajuProfile, b: FullSajuProfile): CompatibilityV2 {
  // Symmetry: order the pair canonically so (a,b) and (b,a) produce identical output.
  const [p, q] = canonical(a, b);
  const [dm, dmKey] = dmScore(p, q);
  const db = dayBranchScore(p, q);
  const el = elementScore(p, q);
  const zd = zodiacScore(p, q);

  const breakdown: CompatAxisScore[] = [
    { axis: "dayMaster", label: "일간 관계", score: dm, max: 30, detailKey: dmKey },
    { axis: "dayBranch", label: "일지 합충", score: db.score, max: 25, detailKey: db.key },
    { axis: "elements", label: "오행 보완", score: el.score, max: 25, detailKey: el.key },
    { axis: "zodiac", label: "띠 궁합", score: zd.score, max: 20, detailKey: zd.key },
  ];
  const total = Math.max(0, Math.min(100, breakdown.reduce((s, x) => s + x.score, 0)));
  const strengths: string[] = [];
  const cautions: string[] = [];
  for (const x of breakdown) {
    if (x.score / x.max >= 0.7) strengths.push(x.detailKey);
    else if (x.score / x.max < 0.45) cautions.push(x.detailKey);
  }
  // 원진·귀문은 점수와 무관하게 주의 안내
  for (const k of db.kinds) {
    if (k === "원진" && !cautions.includes("db_wonjin")) cautions.push("db_wonjin");
    if (k === "귀문" && !cautions.includes("db_gwimun")) cautions.push("db_gwimun");
  }
  if (zd.kinds.includes("원진") && !cautions.includes("zd_wonjin")) cautions.push("zd_wonjin");
  if (strengths.length === 0) strengths.push(dmKey);

  const grade: CompatibilityV2["grade"] = total >= 80 ? "찰떡" : total >= 65 ? "좋음" : total >= 50 ? "보통" : "노력형";
  const text: Record<string, string> = {};
  for (const k of [...strengths, ...cautions]) text[k] = COMPAT_TEXT[k] ?? k;
  return { total, grade, breakdown, strengths, cautions, text };
}

function canonical(a: FullSajuProfile, b: FullSajuProfile): [FullSajuProfile, FullSajuProfile] {
  const ka = `${a.yearPillar}${a.monthPillar}${a.dayPillar}${a.hourPillar ?? ""}${a.birthDate}`;
  const kb = `${b.yearPillar}${b.monthPillar}${b.dayPillar}${b.hourPillar ?? ""}${b.birthDate}`;
  return ka <= kb ? [a, b] : [b, a];
}
