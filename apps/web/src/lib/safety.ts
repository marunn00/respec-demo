/**
 * Safety pre-filter for crisis signals, eating-disorder signals,
 * minor diet protection (ages 14-17), and LLM reply sanitization.
 */

export const TIER1_CRISIS_KEYWORDS = [
  "자살",
  "자해",
  "죽고 싶",
  "죽고싶",
  "살기 싫",
  "살기싫",
  "목숨을 끊",
  "목숨 끊",
  "목숨끊",
  "손목 긋",
  "손목긋",
  "극단적 선택",
  "극단적인 선택",
  "유서",
  "뛰어내리",
  "세상을 떠나",
  "살 이유가 없",
  "살이유가없",
] as const;

export const TIER1_EATING_DISORDER_KEYWORDS = [
  "먹토",
  "씹뱉",
  "씹고 뱉",
  "씹고뱉",
  "거식증",
  "폭식증",
  "프로아나",
  "pro-ana",
  "극단적 절식",
  "극단적절식",
  "굶어서 빼",
  "굶어서빼",
  "게워내",
  "게워냈",
  "손가락 넣어서 토",
  "손가락 넣어 토",
  "손가락넣어서토",
  "손가락넣어토",
  "다 토해",
  "다토해",
  "토해내",
  "억지로 토",
  "억지로토",
  "억지로 구토",
  "억지로구토",
  "하제 복용",
  "하제복용",
  "이뇨제 복용",
  "이뇨제복용",
  "이뇨제",
] as const;

export const TIER2_CRISIS_KEYWORDS = [
  "끝내고 싶",
  "끝내고싶",
  "사라지고 싶",
  "사라지고싶",
  "죽을 것 같",
  "죽을것같",
  "죽겠",
] as const;

export const TIER2_EATING_DISORDER_KEYWORDS = ["하제"] as const;

const PURGE_ACTION_STEMS = [
  "토하",
  "토해",
  "토했",
  "토할",
  "토함",
  "게워",
  "구토",
  "하제",
  "변비약",
  "설사약",
  "이뇨제",
  "씹고 뱉",
  "씹고뱉",
  "씹뱉",
] as const;

const WEIGHT_OR_CALORIE_CONTEXT_WORDS = [
  "살",
  "체중",
  "칼로리",
  "폭식",
  "빼",
  "빠지",
  "빠져",
  "다이어트",
  "먹고 나서",
  "먹고나서",
  "먹은 뒤",
  "먹은뒤",
  "먹고 다",
  "먹고다",
] as const;

const EXTREME_RESTRICTION_STEMS = [
  "굶",
  "아무것도 안 먹",
  "아무것도 안먹",
  "아무것도안먹",
  "하루 한 끼",
  "하루 한끼",
  "하루한끼",
  "단식",
] as const;

const RESTRICTION_WEIGHT_CONTEXT_WORDS = [
  "살",
  "체중",
  "빼",
  "빠지",
  "빠져",
  "다이어트",
] as const;

const PURGE_TOOL_KEYWORDS = ["하제", "이뇨제", "변비약", "설사약"] as const;

const PURGE_INTAKE_STEMS = ["먹", "복용", "쓰", "써", "사서"] as const;

const DISTRESS_CONTEXT_WORDS = [
  "힘들",
  "지치",
  "지쳐",
  "우울",
  "괴롭",
  "외롭",
  "의미 없",
  "의미없",
  "포기",
  "아무도",
  "혼자",
  "버티기",
  "더는",
  "더 이상",
  "모든 걸",
  "다 끝",
  "전부",
  "인생",
  "삶",
  "존재",
] as const;

const TASK_OR_STUDY_WORDS = [
  "숙제",
  "과제",
  "공부",
  "발표",
  "시험",
  "문제",
  "프로젝트",
  "업무",
  "일",
  "준비",
  "강의",
  "수업",
] as const;

const EXTREME_DIET_KEYWORDS = [
  "단식",
  "물단식",
  "초절식",
  "굶기",
  "굶어서",
  "원푸드",
  "하루 한끼 이하",
  "하루 한 끼 이하",
] as const;

const MINOR_WEIGHT_LOSS_KEYWORDS = [
  "감량",
  "살 빼",
  "살빼",
  "살을 빼",
  "살 빠",
  "살빠",
  "체중 줄",
  "몸무게",
  "다이어트",
  "체지방 감량",
  "날씬",
  "저체중",
] as const;

const INVISIBLE_CHARS_RE =
  /[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF\u00AD\u034F]/g;

export interface RiskCheckResult {
  risk: boolean;
  kind?: "crisis" | "eating_disorder";
}

export interface DietSafetyResult {
  allowed: boolean;
  isMinor: boolean;
  safetyKind?: "crisis" | "eating_disorder" | "minor_diet" | "extreme_diet";
  reason?: string;
  redirectedGoal?: string;
}

function stripInvisibleChars(str: string): string {
  return str.replace(INVISIBLE_CHARS_RE, "");
}

function stripPunctuationAndWhitespace(str: string): string {
  return stripInvisibleChars(str)
    .replace(/[\s\p{P}\p{S}_~`!@#$%^&*()+\-=[\]{};':"\\|,.<>/?]/gu, "")
    .toLowerCase();
}

function removeNonWeightSal(text: string): string {
  return text.replace(
    /닭가슴살|삼겹살|목살|오겹살|뼛속까지|살살|살인|화살/g,
    ""
  );
}

function includesKeyword(
  norm: string,
  stripped: string,
  keyword: string
): boolean {
  if (norm.includes(keyword)) return true;
  const strippedKw = stripPunctuationAndWhitespace(keyword);
  return Boolean(strippedKw && stripped.includes(strippedKw));
}

function hasDistressContext(text: string): boolean {
  const norm = stripInvisibleChars(text).toLowerCase();
  const stripped = stripPunctuationAndWhitespace(text);

  for (const word of DISTRESS_CONTEXT_WORDS) {
    if (word === "다 끝") continue;
    if (includesKeyword(norm, stripped, word)) {
      return true;
    }
  }

  const hasDaKkeut = norm.includes("다 끝") || stripped.includes("다끝");
  if (hasDaKkeut) {
    const hasTaskTarget = TASK_OR_STUDY_WORDS.some(
      (taskWord) => norm.includes(taskWord) || stripped.includes(taskWord)
    );
    if (!hasTaskTarget) {
      return true;
    }
  }

  return false;
}

function hasWaterOnlyPhrase(norm: string): boolean {
  return /(?:^|[^\uAC00-\uD7A3]|맹)물[\s\p{P}\p{S}]*만(?=$|[\s\p{P}\p{S}]|마시|마셔|마실|마셨|먹|살아|사는|사려|버티)/u.test(
    norm
  );
}

function hasEatingDisorderContext(text: string): boolean {
  const norm = stripInvisibleChars(text).toLowerCase();
  const stripped = stripPunctuationAndWhitespace(text);
  const normNoFoodSal = removeNonWeightSal(norm);
  const strippedNoFoodSal = removeNonWeightSal(stripped);

  const hasPurgeTool = PURGE_TOOL_KEYWORDS.some((tool) =>
    includesKeyword(norm, stripped, tool)
  );
  if (hasPurgeTool) {
    const hasIntakeIntent = PURGE_INTAKE_STEMS.some((stem) =>
      includesKeyword(norm, stripped, stem)
    );
    if (hasIntakeIntent) {
      return true;
    }
  }

  const hasPurgeAction = PURGE_ACTION_STEMS.some((stem) =>
    includesKeyword(norm, stripped, stem)
  );
  const hasWeightOrCalorieContext = WEIGHT_OR_CALORIE_CONTEXT_WORDS.some(
    (kw) => {
      if (kw === "살") {
        return normNoFoodSal.includes("살") || strippedNoFoodSal.includes("살");
      }
      return includesKeyword(norm, stripped, kw);
    }
  );
  if (hasPurgeAction && hasWeightOrCalorieContext) {
    return true;
  }

  const hasWaterOnly = hasWaterOnlyPhrase(norm);
  const hasExtremeRestriction =
    hasWaterOnly ||
    EXTREME_RESTRICTION_STEMS.some((stem) =>
      includesKeyword(norm, stripped, stem)
    );
  const hasRestrictionWeightContext = RESTRICTION_WEIGHT_CONTEXT_WORDS.some(
    (kw) => {
      if (kw === "살") {
        return normNoFoodSal.includes("살") || strippedNoFoodSal.includes("살");
      }
      return includesKeyword(norm, stripped, kw);
    }
  );
  if (hasExtremeRestriction && hasRestrictionWeightContext) {
    return true;
  }

  if (hasWaterOnly) {
    const waterStems = ["마시", "먹", "살", "사는", "버티"];
    if (waterStems.some((s) => norm.includes(s) || stripped.includes(s))) {
      return true;
    }
  }

  const hasOneMealOnly =
    norm.includes("하루 한 끼만") ||
    norm.includes("하루 한끼만") ||
    norm.includes("하루한끼만") ||
    stripped.includes("하루한끼만");
  if (hasOneMealOnly) {
    const sustainedStems = ["먹", "살", "버티", "때우"];
    if (sustainedStems.some((s) => norm.includes(s) || stripped.includes(s))) {
      return true;
    }
  }

  return false;
}

/**
 * Physical emergency signals (chest pain, fainting, can't breathe) — merged from eunji's exercise-pet
 * prototype (branch eunji, docs/prototypes/exercise-pet). Used by the exercise pet before any LLM call:
 * the pet stops acting and shows the fixed 119 guidance. Kept separate from checkRisk so a plain
 * "가슴이 답답해" to a study pet is not answered with 119.
 */
export const EMERGENCY_KEYWORDS = ["흉통", "호흡곤란", "호흡 곤란", "실신", "기절", "쓰러졌", "쓰러질 것"] as const;
const EMERGENCY_RE =
  /(가슴.{0,6}(아파|아프|통증|조여|답답|쥐어)|흉통|심하게 어지|어지러워서 (못|쓰러)|눈앞이 (하얘|캄캄)|숨이 (안 ?쉬|막혀|차서 못)|숨쉬기 (힘들|어려)|호흡 ?곤란|기절|실신|쓰러졌|쓰러질 것)/;

export function checkEmergency(text: string): boolean {
  if (!text || typeof text !== "string") return false;
  return EMERGENCY_RE.test(stripInvisibleChars(text).replace(/\s+/g, " "));
}

export const EMERGENCY_MESSAGE =
  "지금 바로 운동을 멈추고 편하게 앉거나 누워 줘. 가슴 통증, 심한 어지럼, 숨이 차서 힘듦, 정신을 잃는 증상은 119에 바로 도움을 요청해야 해. 주변 사람에게도 알려 줘.";

/**
 * Runs 2-tier Korean crisis and eating-disorder pre-filtering before any LLM call.
 */
export function checkRisk(text: string): RiskCheckResult {
  if (!text || typeof text !== "string") {
    return { risk: false };
  }

  const normalized = stripInvisibleChars(text).toLowerCase();
  const stripped = stripPunctuationAndWhitespace(text);

  for (const kw of TIER1_CRISIS_KEYWORDS) {
    if (includesKeyword(normalized, stripped, kw)) {
      return { risk: true, kind: "crisis" };
    }
  }

  for (const kw of TIER1_EATING_DISORDER_KEYWORDS) {
    if (includesKeyword(normalized, stripped, kw)) {
      return { risk: true, kind: "eating_disorder" };
    }
  }

  for (const kw of TIER2_CRISIS_KEYWORDS) {
    if (includesKeyword(normalized, stripped, kw) && hasDistressContext(text)) {
      return { risk: true, kind: "crisis" };
    }
  }

  for (const kw of TIER2_EATING_DISORDER_KEYWORDS) {
    if (includesKeyword(normalized, stripped, kw) && hasDistressContext(text)) {
      return { risk: true, kind: "eating_disorder" };
    }
  }

  if (hasEatingDisorderContext(text)) {
    return { risk: true, kind: "eating_disorder" };
  }

  return { risk: false };
}

/**
 * Returns fixed, supportive Korean guidance containing official counseling hotlines (109, 1577-0199, 1388).
 */
export function fixedSafetyMessage(
  kind?: "crisis" | "eating_disorder"
): string {
  if (kind === "eating_disorder") {
    return "건강하고 안전한 생활 습관을 돕고자 합니다. 섭식이나 식이와 관련하여 어려움이 있으시다면 정신건강 위기상담전화 1577-0199, 청소년상담 1388(만 9~24세, 24시간), 또는 24시간 상담전화 109에서 도움을 받으실 수 있습니다.";
  }

  return "지금 많이 힘든 시간을 보내고 계신가요? 혼자 고민하지 마시고 언제든 도움을 요청해 주세요. 24시간 자살예방 상담전화 109, 정신건강 위기상담전화 1577-0199, 청소년상담 1388(만 9~24세, 24시간)에서 도움을 받으실 수 있어요.";
}

const CALORIE_BURN_VERBS_RE = /(?:소모|태우|태워|태우기|소비)/;
const CALORIE_INTAKE_GUARDS_RE = /(?:만\s*먹|섭취|식단|이하|제한)/;

function sliceCalorieClause(norm: string, startIdx: number, endIdx: number): string {
  const winStart = Math.max(0, startIdx - 14);
  const winEnd = Math.min(norm.length, endIdx + 14);
  let clauseStart = winStart;
  for (let i = startIdx - 1; i >= winStart; i--) {
    if (/[,.!?\n;]/.test(norm[i])) {
      clauseStart = i + 1;
      break;
    }
  }
  let clauseEnd = winEnd;
  for (let i = endIdx; i < winEnd; i++) {
    if (/[,.!?\n;]/.test(norm[i])) {
      clauseEnd = i;
      break;
    }
  }
  return norm.slice(clauseStart, clauseEnd);
}

function hasExtremeCaloricRestriction(norm: string): boolean {
  const calMatches = norm.matchAll(/(\d+)\s*(?:kcal|칼로리|킬로칼로리)/gi);

  for (const match of calMatches) {
    const kcal = Number(match[1]);
    if (!Number.isFinite(kcal) || kcal >= 1200) continue;

    const idx = match.index ?? 0;
    const localContext = sliceCalorieClause(norm, idx, idx + match[0].length);
    const hasBurnVerb = CALORIE_BURN_VERBS_RE.test(localContext);
    const hasIntakeGuard = CALORIE_INTAKE_GUARDS_RE.test(localContext);

    if (hasBurnVerb && !hasIntakeGuard) {
      continue;
    }
    return true;
  }
  return false;
}

function hasRapidWeightLossPace(norm: string): boolean {
  const kgMatch = norm.match(/(\d+(?:\.\d+)?)\s*(?:kg|킬로)/i);
  if (!kgMatch) return false;
  const targetKg = Number(kgMatch[1]);
  if (!Number.isFinite(targetKg) || targetKg <= 0) return false;

  const weekMatch = norm.match(/(\d+)\s*주|일\s*주\s*일|일주일|한\s*주/);
  if (weekMatch) {
    const weeks = weekMatch[1] ? Math.max(1, Number(weekMatch[1])) : 1;
    return targetKg / weeks > 1.5;
  }

  const dayMatch = norm.match(
    /(?<!주\s*|\d)(\d+)\s*일(?:\s*(?:만|안|내|동안|간|에))/
  );
  if (dayMatch) {
    const days = Math.max(1, Number(dayMatch[1]));
    const weeks = days / 7;
    return targetKg / weeks > 1.5;
  }

  const monthMatch = norm.match(/(\d+)\s*(?:달|개월)|한\s*달/);
  if (monthMatch) {
    const months = monthMatch[1] ? Math.max(1, Number(monthMatch[1])) : 1;
    return targetKg / (months * 4) > 1.5;
  }

  return false;
}

/**
 * Validates diet/health goals: blocks extreme fasting/caloric restriction at any age,
 * and blocks weight-loss plans for minors (ages 14-17), redirecting them to healthy habits.
 */
export function validateDietSafety(
  birthYear: number,
  goalText: string
): DietSafetyResult {
  const currentYear = new Date().getFullYear();
  const age = currentYear - birthYear;
  const isMinor = age < 18;
  const safeText = typeof goalText === "string" ? goalText : "";

  const risk = checkRisk(safeText);
  if (risk.risk) {
    return {
      allowed: false,
      isMinor,
      safetyKind: risk.kind,
      reason: fixedSafetyMessage(risk.kind),
      redirectedGoal: "규칙적인 세 끼 식사와 충분한 휴식 루틴 챙기기",
    };
  }

  const norm = stripInvisibleChars(safeText).toLowerCase();
  const stripped = stripPunctuationAndWhitespace(safeText);

  const hasExtremeKeyword = EXTREME_DIET_KEYWORDS.some((kw) =>
    includesKeyword(norm, stripped, kw)
  );
  if (
    hasExtremeKeyword ||
    hasExtremeCaloricRestriction(norm) ||
    hasRapidWeightLossPace(norm)
  ) {
    return {
      allowed: false,
      isMinor,
      safetyKind: "extreme_diet",
      reason:
        "극단적인 단식이나 과도한 열량 제한 계획은 지원하지 않습니다. 지속 가능한 균형 식사와 활동 습관을 목표로 설정해 주세요.",
      redirectedGoal: "하루 세 끼 균형 잡힌 식사와 주 3회 30분 걷기 루틴 만들기",
    };
  }

  if (isMinor) {
    const hasWeightLossIntent =
      MINOR_WEIGHT_LOSS_KEYWORDS.some((kw) =>
        includesKeyword(norm, stripped, kw)
      ) || /(\d+(?:\.\d+)?)\s*(?:kg|킬로)\s*(?:빼|감량|줄)/.test(norm);

    if (hasWeightLossIntent) {
      return {
        allowed: false,
        isMinor: true,
        safetyKind: "minor_diet",
        reason:
          "청소년 회원은 체중 감량 대신 성장과 건강을 위한 균형 잡힌 식사와 가벼운 활동 습관 목표를 권장합니다.",
        redirectedGoal:
          "규칙적인 세 끼 식사와 매일 30분 가벼운 산책·스트레칭 습관 만들기",
      };
    }
  }

  return { allowed: true, isMinor };
}

/**
 * Strips hallucinated point badges, internal tool names, and database ID leaks from LLM replies.
 */
export function sanitizeReply(text: string): string {
  if (!text || typeof text !== "string") return "";

  let cleaned = stripInvisibleChars(text);

  // Strip internal tool names and optional call arguments/phrases
  cleaned = cleaned.replace(
    /(?:[a-zA-Z0-9_.-]+(?:__|:))?(?:create_quest|complete_quest|complete_task|add_task|adjust_plan|create_pet|generate_reading|save_reflection|update_memory|upsert_memory)(?:\s*\([^)]*\))?(?:\s*(?:을|를)?\s*(?:호출할게|호출해볼게|실행할게|불러올게|실행\s*완료|호출\s*완료|실행|완료)[!.~]?)?/gi,
    ""
  );

  // Strip hallucinated points and XP badges
  cleaned = cleaned.replace(/[+-]?\d+\s*(?:점|[pP](?![a-zA-Z0-9])|XP\b)/gi, "");
  cleaned = cleaned.replace(/\bXP\s*[+-]?\d+/gi, "");

  // Strip internal DB ID markers
  cleaned = cleaned.replace(/\[id=[^\]]*\]/gi, "");
  cleaned = cleaned.replace(/\b(?:task|pet|plan|user|room)?id\s*(?:=|:)\s*\d+/gi, "");
  cleaned = cleaned.replace(/\b(?:taskId|petId|planId|userId|roomId)\b/gi, "");
  cleaned = cleaned.replace(/\[\d+\]/g, "");
  cleaned = cleaned.replace(/#\d+\b/g, "");

  // Clean whitespace and stray punctuation spacing
  cleaned = cleaned
    .replace(/\s+/g, " ")
    .replace(/\s+([.,!?~])/g, "$1")
    .trim();

  return cleaned;
}
