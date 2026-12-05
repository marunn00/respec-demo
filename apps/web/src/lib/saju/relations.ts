/**
 * 합충형파해 · 원진 · 귀문 lookup (지지) and 천간합·충.
 * Sources (see research doc §4): 위키백과 「신살」, devcomma 육해 계산기, 김만태(2013) 충·형 논문,
 * 명리 카페 정리 글 교차 확인.
 */
import type { FiveElement } from "@/lib/saju";
import {
  BRANCH_ELEMENT,
  EARTHLY_BRANCHES,
  HEAVENLY_STEMS,
  PILLAR_LABEL_KO,
  type ChartPosition,
  type PillarKey,
} from "./core";

export type RelationKind =
  | "천간합"
  | "천간충"
  | "육합"
  | "삼합"
  | "반합"
  | "육충"
  | "형"
  | "자형"
  | "파"
  | "해"
  | "원진"
  | "귀문";

export type RelationTone = "good" | "caution" | "neutral";

export const RELATION_TONE: Record<RelationKind, RelationTone> = {
  천간합: "good",
  천간충: "caution",
  육합: "good",
  삼합: "good",
  반합: "good",
  육충: "caution",
  형: "caution",
  자형: "caution",
  파: "caution",
  해: "caution",
  원진: "caution",
  귀문: "neutral",
};

/** 앱에서 보여 줄 부드러운 한 줄 뜻 (공포 없는 표현). */
export const RELATION_EASY: Record<RelationKind, string> = {
  천간합: "생각이 잘 맞물려 손발이 맞는 흐름",
  천간충: "의견이 부딪칠 수 있어 한 번 더 조율하면 좋은 흐름",
  육합: "편안하게 어울리고 도움을 주고받는 흐름",
  삼합: "같은 방향으로 힘이 모이는 흐름",
  반합: "같은 방향으로 힘이 반쯤 모이는 흐름",
  육충: "변화와 이동이 생기기 쉬워 여유를 두면 좋은 흐름",
  형: "규칙·약속을 꼼꼼히 챙기면 좋은 흐름",
  자형: "스스로에게 너무 엄격해지지 않게 챙기면 좋은 흐름",
  파: "계획이 조금 바뀔 수 있어 플랜 B가 있으면 좋은 흐름",
  해: "작은 오해가 생기지 않게 말을 분명히 하면 좋은 흐름",
  원진: "괜히 서운해지기 쉬워 표현을 부드럽게 하면 좋은 흐름",
  귀문: "감각이 예민해지는 만큼 쉬는 시간을 챙기면 좋은 흐름",
};

const SIX_COMBINE: ReadonlyArray<readonly [number, number, FiveElement]> = [
  [0, 1, "earth"], [2, 11, "wood"], [3, 10, "fire"], [4, 9, "metal"], [5, 8, "water"], [6, 7, "fire"],
];
export const TRINES: ReadonlyArray<{ members: readonly [number, number, number]; wang: number; element: FiveElement }> = [
  { members: [8, 0, 4], wang: 0, element: "water" }, // 신자진 수국
  { members: [2, 6, 10], wang: 6, element: "fire" }, // 인오술 화국
  { members: [5, 9, 1], wang: 9, element: "metal" }, // 사유축 금국
  { members: [11, 3, 7], wang: 3, element: "wood" }, // 해묘미 목국
];
const PUNISH_PAIRS: ReadonlyArray<readonly [number, number]> = [
  [2, 5], [5, 8], [2, 8], // 인사신 (지세지형)
  [1, 10], [10, 7], [1, 7], // 축술미 (무은지형)
  [0, 3], // 자묘 (무례지형)
];
const SELF_PUNISH = new Set([4, 6, 9, 11]); // 진진·오오·유유·해해
const BREAK_PAIRS: ReadonlyArray<readonly [number, number]> = [
  [0, 9], [3, 6], [2, 11], [5, 8], [4, 1], [10, 7],
];
const HARM_PAIRS: ReadonlyArray<readonly [number, number]> = [
  [0, 7], [1, 6], [2, 5], [3, 4], [8, 11], [9, 10],
];
const WONJIN_PAIRS: ReadonlyArray<readonly [number, number]> = [
  [0, 7], [1, 6], [2, 9], [3, 8], [4, 11], [5, 10],
];
const GWIMUN_PAIRS: ReadonlyArray<readonly [number, number]> = [
  [0, 9], [1, 6], [2, 7], [3, 8], [4, 11], [5, 10],
];
const STEM_CLASH: ReadonlyArray<readonly [number, number]> = [
  [0, 6], [1, 7], [2, 8], [3, 9],
];
const STEM_COMBINE_EL: readonly FiveElement[] = ["earth", "metal", "water", "wood", "fire"];

function hasPair(list: ReadonlyArray<readonly [number, number]>, a: number, b: number): boolean {
  return list.some(([x, y]) => (x === a && y === b) || (x === b && y === a));
}

export interface PairRelation {
  kind: RelationKind;
  element?: FiveElement;
}

/** 두 지지 사이의 모든 관계 (한 쌍이 여러 관계를 동시에 가질 수 있다: 예 인해 = 육합+파). */
export function branchPairRelations(a: number, b: number): PairRelation[] {
  const out: PairRelation[] = [];
  if (a < 0 || b < 0) return out;
  const comb = SIX_COMBINE.find(([x, y]) => (x === a && y === b) || (x === b && y === a));
  if (comb) out.push({ kind: "육합", element: comb[2] });
  for (const t of TRINES) {
    if (a !== b && t.members.includes(a) && t.members.includes(b) && (a === t.wang || b === t.wang)) {
      out.push({ kind: "반합", element: t.element });
    }
  }
  if (Math.abs(a - b) === 6) out.push({ kind: "육충" });
  if (hasPair(PUNISH_PAIRS, a, b)) out.push({ kind: "형" });
  if (a === b && SELF_PUNISH.has(a)) out.push({ kind: "자형" });
  if (hasPair(BREAK_PAIRS, a, b)) out.push({ kind: "파" });
  if (hasPair(HARM_PAIRS, a, b)) out.push({ kind: "해" });
  if (hasPair(WONJIN_PAIRS, a, b)) out.push({ kind: "원진" });
  if (hasPair(GWIMUN_PAIRS, a, b)) out.push({ kind: "귀문" });
  return out;
}

export function stemPairRelations(a: number, b: number): PairRelation[] {
  if (a < 0 || b < 0) return [];
  if (Math.abs(a - b) === 5) {
    return [{ kind: "천간합", element: STEM_COMBINE_EL[Math.min(a, b)] }];
  }
  if (hasPair(STEM_CLASH, a, b)) return [{ kind: "천간충" }];
  return [];
}

export interface RelationHit {
  kind: RelationKind;
  tone: RelationTone;
  /** 예: "일지", "월지", "운" */
  positions: string[];
  chars: string;
  element?: FiveElement;
  easy: string;
}

function posLabel(key: PillarKey, part: "간" | "지"): string {
  return `${PILLAR_LABEL_KO[key]}${part}`;
}

/** 원국 내부 관계 (천간 합충 + 지지 합충형파해·원진·귀문 + 삼합). */
export function chartRelations(positions: ChartPosition[]): RelationHit[] {
  const hits: RelationHit[] = [];
  for (let i = 0; i < positions.length; i++) {
    for (let j = i + 1; j < positions.length; j++) {
      const A = positions[i];
      const B = positions[j];
      for (const r of stemPairRelations(A.stem, B.stem)) {
        hits.push({
          kind: r.kind,
          tone: RELATION_TONE[r.kind],
          positions: [posLabel(A.key, "간"), posLabel(B.key, "간")],
          chars: `${HEAVENLY_STEMS[A.stem]}${HEAVENLY_STEMS[B.stem]}`,
          element: r.element,
          easy: RELATION_EASY[r.kind],
        });
      }
      for (const r of branchPairRelations(A.branch, B.branch)) {
        // 귀문은 서로 붙어 있는 기둥(년-월, 월-일, 일-시)일 때만 본다 (위키백과 신살: 월-일·일-시).
        if (r.kind === "귀문" && Math.abs(PILLAR_ORDER[A.key] - PILLAR_ORDER[B.key]) !== 1) continue;
        hits.push({
          kind: r.kind,
          tone: RELATION_TONE[r.kind],
          positions: [posLabel(A.key, "지"), posLabel(B.key, "지")],
          chars: `${EARTHLY_BRANCHES[A.branch]}${EARTHLY_BRANCHES[B.branch]}`,
          element: r.element,
          easy: RELATION_EASY[r.kind],
        });
      }
    }
  }
  // 삼합 완성 (세 글자 모두)
  for (const t of TRINES) {
    const members = positions.filter((p) => t.members.includes(p.branch));
    const distinct = new Set(members.map((m) => m.branch));
    if (distinct.size === 3) {
      hits.push({
        kind: "삼합",
        tone: "good",
        positions: members.map((m) => posLabel(m.key, "지")),
        chars: t.members.map((m) => EARTHLY_BRANCHES[m]).join(""),
        element: t.element,
        easy: RELATION_EASY["삼합"],
      });
    }
  }
  return hits;
}

const PILLAR_ORDER: Record<PillarKey, number> = { year: 0, month: 1, day: 2, hour: 3 };

/** 들어오는 운(대운·세운·월운·일진) 한 기둥과 원국 사이의 관계. */
export function incomingRelations(
  positions: ChartPosition[],
  stem: number,
  branch: number
): RelationHit[] {
  const hits: RelationHit[] = [];
  for (const p of positions) {
    for (const r of stemPairRelations(stem, p.stem)) {
      hits.push({
        kind: r.kind,
        tone: RELATION_TONE[r.kind],
        positions: ["운", posLabel(p.key, "간")],
        chars: `${HEAVENLY_STEMS[stem]}${HEAVENLY_STEMS[p.stem]}`,
        element: r.element,
        easy: RELATION_EASY[r.kind],
      });
    }
    for (const r of branchPairRelations(branch, p.branch)) {
      hits.push({
        kind: r.kind,
        tone: RELATION_TONE[r.kind],
        positions: ["운", posLabel(p.key, "지")],
        chars: `${EARTHLY_BRANCHES[branch]}${EARTHLY_BRANCHES[p.branch]}`,
        element: r.element,
        easy: RELATION_EASY[r.kind],
      });
    }
  }
  // 운이 들어와 삼합 완성 (원국에 나머지 두 글자가 있을 때)
  for (const t of TRINES) {
    if (!t.members.includes(branch)) continue;
    const others = t.members.filter((m) => m !== branch);
    const found = others.map((o) => positions.find((p) => p.branch === o));
    if (found.every(Boolean)) {
      hits.push({
        kind: "삼합",
        tone: "good",
        positions: ["운", ...found.map((f) => posLabel(f!.key, "지"))],
        chars: t.members.map((m) => EARTHLY_BRANCHES[m]).join(""),
        element: t.element,
        easy: RELATION_EASY["삼합"],
      });
    }
  }
  return hits;
}

export function branchElement(b: number): FiveElement {
  return BRANCH_ELEMENT[b];
}
