/**
 * 용신 추정 (단순화 모델). 실제 감명의 격국·통관·병약 용신은 다루지 않는다.
 *
 * 1) 억부(扶抑) 우선: saju.ts analyzeStrength 점수(월지 36·일지 16·… 가중, 0~100)로 신강/신약.
 *    - 신약: 일간을 약하게 만든 주범에 따라
 *        관살 과다 → 인성(살인상생), 식상 과다 → 인성(인극식), 재성 과다 → 비겁(비겁극재).
 *    - 신강: 일간을 강하게 만든 쪽에 따라
 *        인성 과다 → 재성(재극인), 비겁 과다 → 관성(관극비), 둘 다 비슷 → 식상(설기).
 *    - 중화(46~53): 원국에서 가장 적은 오행을 보충하는 쪽으로 두고 신뢰도 낮음.
 * 2) 조후(調候) 보조: 여름(巳午未월) 물 0~1개 + 화·토 합 ≥4 → 수(水),
 *    겨울(亥子丑월) 불 0~1개 + 수·금 합 ≥4 → 화(火). 이 극단 조건이면 조후를 우선으로 채택.
 * 희신 = 용신을 생하는 오행, 기신 = 용신을 극하는 오행, 구신 = 기신을 생하는 오행.
 */
import type { FiveElement, FullSajuProfile, TenGodGroup } from "@/lib/saju";
import {
  CONTROLLED_BY,
  GENERATED_BY,
  branchIdx,
  elementForGroup,
} from "./core";

export interface YongsinEstimate {
  yongsin: FiveElement;
  heesin: FiveElement;
  gisin: FiveElement;
  gusin: FiveElement;
  method: "억부" | "조후";
  /** 0..1 */
  confidence: number;
  confidenceLabel: "높음" | "보통" | "낮음";
  strengthScore: number;
  strengthBand: string;
  /** 조후로 본 보조 오행 (억부가 채택된 경우에도 계절 보정 참고용) */
  johuHint: FiveElement | null;
  reasons: string[];
}

const EL_KO: Record<FiveElement, string> = {
  wood: "목", fire: "화", earth: "토", metal: "금", water: "수",
};

export function estimateYongsin(profile: FullSajuProfile): YongsinEstimate {
  const dm = profile.dayMasterElement;
  const score = profile.strength.score;
  const band = profile.strength.band;
  const g = profile.tenGodGroups;
  const el = profile.elements;
  const reasons: string[] = [];

  reasons.push(`일간 ${profile.dayMaster}(${EL_KO[dm]}) 세력 점수 ${score}점 → ${band}`);

  let yong: FiveElement;
  let groupPick: TenGodGroup | null = null;
  if (score < 46) {
    const drains: Array<[TenGodGroup, number]> = [
      ["관성", g["관성"]],
      ["식상", g["식상"]],
      ["재성", g["재성"]],
    ];
    drains.sort((a, b) => b[1] - a[1]);
    const culprit = drains[0][0];
    groupPick = culprit === "재성" ? "비겁" : "인성";
    reasons.push(
      `신약: 가장 힘을 빼는 쪽이 ${culprit}(${drains[0][1]}개) → ${groupPick}으로 일간을 돕는다`
    );
  } else if (score >= 54) {
    const helpers: Array<[TenGodGroup, number]> = [
      ["인성", g["인성"]],
      ["비겁", g["비겁"]],
    ];
    if (Math.abs(helpers[0][1] - helpers[1][1]) <= 0) {
      groupPick = "식상";
      reasons.push(`신강: 인성·비겁이 비슷(${g["인성"]}:${g["비겁"]}) → 식상으로 힘을 흘려보낸다`);
    } else if (helpers[0][1] > helpers[1][1]) {
      groupPick = "재성";
      reasons.push(`신강: 인성 과다(${g["인성"]}개) → 재성이 인성을 눌러 균형`);
    } else {
      groupPick = "관성";
      reasons.push(`신강: 비겁 과다(${g["비겁"]}개) → 관성이 비겁을 다스려 균형`);
    }
  }

  if (groupPick) {
    yong = elementForGroup(dm, groupPick);
  } else {
    const order: FiveElement[] = ["wood", "fire", "earth", "metal", "water"];
    yong = [...order].sort((a, b) => el[a] - el[b] || order.indexOf(a) - order.indexOf(b))[0];
    reasons.push(`중화: 원국에서 가장 적은 ${EL_KO[yong]} 기운을 보충하는 쪽으로 본다`);
  }

  // 조후
  const mb = branchIdx(profile.monthPillar[1] ?? "");
  const summer = [5, 6, 7].includes(mb);
  const winter = [11, 0, 1].includes(mb);
  let johuHint: FiveElement | null = null;
  let johuExtreme = false;
  if (summer && el.water <= 1) {
    johuHint = "water";
    johuExtreme = el.fire + el.earth >= 4 && el.water === 0;
  } else if (winter && el.fire <= 1) {
    johuHint = "fire";
    johuExtreme = el.water + el.metal >= 4 && el.fire === 0;
  }

  let method: "억부" | "조후" = "억부";
  if (johuHint && johuExtreme && johuHint !== yong) {
    method = "조후";
    reasons.push(
      `조후: ${summer ? "여름" : "겨울"} 태생에 ${summer ? "물" : "불"}이 없어 기후 균형이 먼저 → ${EL_KO[johuHint]}`
    );
    yong = johuHint;
  } else if (johuHint) {
    reasons.push(`조후 참고: ${summer ? "여름" : "겨울"} 태생이라 ${EL_KO[johuHint]} 기운이 있으면 편안해진다`);
  }

  const heesin = GENERATED_BY[yong];
  const gisin = CONTROLLED_BY[yong];
  const gusin = GENERATED_BY[gisin];

  let confidence: number;
  if (method === "조후") confidence = 0.6;
  else if (!groupPick) confidence = 0.35;
  else confidence = Math.min(0.9, 0.45 + Math.abs(score - 50) / 40);
  if (profile.hourPillar === null) {
    confidence -= 0.1;
    reasons.push("태어난 시간을 몰라 3주(년·월·일)만으로 판단해 신뢰도를 낮췄다");
  }
  confidence = Math.max(0.2, Math.round(confidence * 100) / 100);
  const confidenceLabel = confidence >= 0.7 ? "높음" : confidence >= 0.5 ? "보통" : "낮음";

  return {
    yongsin: yong,
    heesin,
    gisin,
    gusin,
    method,
    confidence,
    confidenceLabel,
    strengthScore: score,
    strengthBand: band,
    johuHint,
    reasons,
  };
}
