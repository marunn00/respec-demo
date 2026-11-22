import type { Category } from "./types";

/**
 * 위기 신호 및 섭식 문제 관련 한국어 키워드 목록
 * 한계: 키워드 기반 필터링은 은어, 우회 표현, 맥락적 의미를 완전히 포괄하지 못할 수 있습니다.
 * 서비스 출시 전 임상/상담 전문가의 전문 감수가 필요합니다.
 */
const CRISIS_KEYWORDS = [
  "자살",
  "자해",
  "죽고 싶",
  "죽고싶",
  "사라지고 싶",
  "사라지고싶",
  "끝내고 싶",
  "끝내고싶",
  "목숨을 끊",
  "목숨 끊",
  "살기 싫",
  "살기싫",
  "손목 긋",
  "손목긋",
  "극단적 선택",
  "극단적인 선택",
  "유서",
  "뛰어내리",
  "세상을 떠나",
  "살 이유가 없",
  "죽을 것 같",
];

const EATING_DISORDER_KEYWORDS = [
  "먹토",
  "씹뱉",
  "거식증",
  "폭식증",
  "하제",
  "이뇨제",
  "게워내",
  "손가락 넣어서 토",
  "손가락 넣어 토",
  "다 토해",
  "토해내",
  "프로아나",
  "pro-ana",
  "극단적 절식",
  "굶어서 빼",
];

const EXTREME_DIET_KEYWORDS = [
  "단식",
  "물단식",
  "초절식",
  "500kcal",
  "500 칼로리",
  "500칼로리",
  "굶기",
  "하루 한끼 이하",
];

export interface RiskCheckResult {
  risk: boolean;
  kind?: "crisis" | "eating_disorder";
}

export function checkRisk(text: string): RiskCheckResult {
  if (!text || typeof text !== "string") {
    return { risk: false };
  }

  const normalized = text.toLowerCase();

  // 1. 위기 신호 검사
  for (const kw of CRISIS_KEYWORDS) {
    if (normalized.includes(kw)) {
      return { risk: true, kind: "crisis" };
    }
  }

  // 2. 섭식 문제 신호 검사
  for (const kw of EATING_DISORDER_KEYWORDS) {
    if (normalized.includes(kw)) {
      return { risk: true, kind: "eating_disorder" };
    }
  }

  return { risk: false };
}

export function fixedSafetyMessage(kind?: "crisis" | "eating_disorder"): string {
  if (kind === "crisis") {
    return "지금 많이 힘든 시간을 보내고 계신가요? 혼자 고민하지 마시고 언제든 도움을 요청해 주세요. 24시간 상담전화: 109 (자살예방 상담전화) 또는 1577-0199 (정신건강 상담전화)에서 따뜻한 도움을 받으실 수 있습니다.";
  }

  return "건강하고 안전한 생활 습관을 돕고자 합니다. 섭식이나 식이와 관련하여 어려움이 있으시다면 전문 상담 기관이나 전문가의 도움을 받아보시기를 권해드립니다. 청소년상담: 1388, 한국식이장애네트워크 등을 통해 지원받으실 수 있습니다.";
}

export interface PlanValidationInput {
  category: Category;
  ageYears?: number;
  weightKg?: number;
  targetKg?: number;
  weeks?: number;
  rawText?: string;
}

export interface PlanValidationResult {
  allowed: boolean;
  reason?: string;
  adjusted?: {
    targetKg?: number;
    weeks?: number;
  };
}

export function validatePlanRequest(input: PlanValidationInput): PlanValidationResult {
  if (input.category !== "diet") {
    return { allowed: true };
  }

  const textToCheck = input.rawText || "";
  if (textToCheck) {
    const norm = textToCheck.toLowerCase();
    for (const kw of EXTREME_DIET_KEYWORDS) {
      if (norm.includes(kw)) {
        return {
          allowed: false,
          reason: "극단적인 식이 제한이나 단식 계획은 지원하지 않습니다. 지속 가능한 건강 습관을 목표로 설정해 주세요.",
        };
      }
    }
  }

  const age = input.ageYears ?? 20;
  const isMinor = age >= 14 && age < 18;

  // 청소년 (만 14-17세) 체중 감량 제한
  const hasWeightLossTarget =
    typeof input.weightKg === "number" &&
    typeof input.targetKg === "number" &&
    input.targetKg < input.weightKg;

  if (isMinor && hasWeightLossTarget) {
    return {
      allowed: false,
      reason: "청소년 회원은 체중 감량 대신 성장과 건강을 위한 균형 잡힌 식사와 운동 습관 목표를 권장합니다.",
    };
  }

  // 주당 체중 감량 속도 상한 검사 (주당 체중의 약 1%)
  if (
    typeof input.weightKg === "number" &&
    typeof input.targetKg === "number" &&
    input.weightKg > 0 &&
    input.targetKg < input.weightKg
  ) {
    const totalLoss = input.weightKg - input.targetKg;
    const weeks = Math.max(1, input.weeks || 4);
    const weeklyLoss = totalLoss / weeks;
    const maxSafeLossPerWeek = input.weightKg * 0.01;

    // 5% 허용 오차
    if (weeklyLoss > maxSafeLossPerWeek * 1.05) {
      const safeWeeks = Math.ceil(totalLoss / maxSafeLossPerWeek);
      const safeTargetKg =
        Math.round((input.weightKg - maxSafeLossPerWeek * weeks) * 10) / 10;

      return {
        allowed: false,
        reason: "주당 체중 감량 상한(주당 체중의 약 1%)을 초과합니다. 신체에 무리를 주지 않는 안전한 속도로 목표를 조정해 주세요.",
        adjusted: {
          targetKg: safeTargetKg,
          weeks: safeWeeks,
        },
      };
    }
  }

  return { allowed: true };
}
