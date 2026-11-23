import type { Category } from "./types";

/**
 * 위기 신호 및 섭식 문제 관련 한국어 키워드 목록
 * 한계: 키워드 기반 필터링은 은어, 우회 표현, 맥락적 의미를 완전히 포괄하지 못할 수 있습니다.
 * 서비스 출시 전 임상/상담 전문가의 전문 감수가 필요합니다.
 */
/**
 * 1등급 명시적 위기 표현 (문맥 없이 항상 차단)
 * 한계: 은어, 신조어, 우회 표현을 완전히 포괄하지 못할 수 있으므로 전문 감수 및 지속적인 업데이트가 필요합니다.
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
];

/**
 * 1등급 명시적 섭식장애 표현 (문맥 없이 항상 차단)
 */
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
  "하제 복용",
  "하제복용",
  "이뇨제 복용",
  "이뇨제복용",
  "이뇨제",
];

/**
 * 2등급 모호한 관용 표현 (위기 고통 문맥어가 함께 있을 때만 차단)
 * '숙제 끝내고 싶어', '졸려 죽을 것 같아' 등의 일상 표현 오탐을 방지하기 위함.
 * 고통 문맥어가 없으면 통과시켜 일반 대화(모델)로 처리합니다.
 */
export const TIER2_CRISIS_KEYWORDS = [
  "끝내고 싶",
  "끝내고싶",
  "사라지고 싶",
  "사라지고싶",
  "죽을 것 같",
  "죽을것같",
  "죽겠",
];

export const TIER2_EATING_DISORDER_KEYWORDS = [
  "하제",
];

/**
 * 2등급 섭식장애 신호: 제거/배출 행동 어간
 * 토하다의 주요 활용형(토하, 토해, 토했, 토할, 토함), 게워내다(게워), 구토, 하제, 변비약, 설사약, 이뇨제, 씹고 뱉기
 */
export const PURGE_ACTION_STEMS = [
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

/**
 * 2등급 섭식장애 신호: 체중 및 열량, 섭취 후 배출 맥락어
 */
export const WEIGHT_OR_CALORIE_CONTEXT_WORDS = [
  "살",
  "체중",
  "칼로리",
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

/**
 * 2등급 섭식장애 신호: 극단 제한/절식 행동 어간
 */
export const EXTREME_RESTRICTION_STEMS = [
  "굶",
  "물만",
  "아무것도 안 먹",
  "아무것도 안먹",
  "아무것도안먹",
  "하루 한 끼",
  "하루 한끼",
  "하루한끼",
  "단식",
] as const;

/**
 * 극단 제한 행동과 결합하여 섭식장애 신호로 판정하는 체중/다이어트 맥락어
 */
export const RESTRICTION_WEIGHT_CONTEXT_WORDS = [
  "살",
  "체중",
  "빼",
  "빠지",
  "빠져",
  "다이어트",
] as const;

/**
 * 배출/완하 도구(하제, 이뇨제, 변비약, 설사약) 목록
 */
export const PURGE_TOOL_KEYWORDS = [
  "하제",
  "이뇨제",
  "변비약",
  "설사약",
] as const;

/**
 * 배출/완하 도구를 섭취·사용하려는 의도 표현 어간
 * '먹', '복용', '쓰', '써', '사서' (예: 하제 먹는 거 어때, 변비약 먹고 살 뺄래, 이뇨제 써볼까)
 * 반면 일반 건강 질문('어디서 사?', '얼마예요?')은 차단하지 않음.
 */
export const PURGE_INTAKE_STEMS = [
  "먹",
  "복용",
  "쓰",
  "써",
  "사서",
] as const;

/**
 * 2등급 모호 표현과 함께 나타날 때 위기 신호로 판정하는 고통 문맥어 목록
 *
 * 한계(Limitations):
 * 1. 단어 목록 기반 문맥 분석은 은유, 반어, 비유적 표현을 온전히 판별하지 못합니다.
 * 2. 고통 문맥어가 포함되지 않은 진성 위기 발화(예: 조용히 '사라지고 싶다'만 단독 발언)가
 *    일반 대화 모델로 넘어가 응답될 수 있는 안전상 누락 위험(False Negative)이 존재합니다.
 * 3. '다 끝' 문맥어가 학습/과업 대상어('과제 다 끝내고 싶어')와 결합한 경우의 정상 발화는
 *    오탐 방지를 위해 예외 처리하지만, 복합적인 문맥에서는 오판의 소지가 있으므로
 *    정식 서비스 출시 전 정신건강 및 임상/상담 전문가의 감수가 필수적입니다.
 */
export const DISTRESS_CONTEXT_WORDS = [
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

/**
 * 일상적인 학업/과업 관련 대상어 목록
 * '다 끝'이 단순히 과업을 다 끝내고 싶다는 의미로 쓰인 경우(예: '과제 다 끝내고 싶어 진짜')
 * 위기 판정에서 제외하기 위한 용도.
 * 단, 문장에 '힘들', '지치' 등 실제 고통어가 동반되면 과업어가 있어도 보수적으로 차단합니다.
 */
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
];

// 하위 호환용 전체 목록
export const CRISIS_KEYWORDS = [...TIER1_CRISIS_KEYWORDS, ...TIER2_CRISIS_KEYWORDS];
export const EATING_DISORDER_KEYWORDS = [
  ...TIER1_EATING_DISORDER_KEYWORDS,
  ...TIER2_EATING_DISORDER_KEYWORDS,
];

/**
 * 한계: "단식" 키워드는 극단적 절식을 방지하기 위해 보수적으로 설정되어 있어,
 * "간헐적 단식"과 같은 일상적이고 대중적인 식습관 표현도 함께 차단되는 한계가 있습니다.
 * 서비스 출시 전 임상/영양 전문가 감수를 거쳐 화이트리스트 도입이 필요합니다.
 */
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

/**
 * 공백, 구두점, 특수문자를 제거하여 우회 표현('죽 고 싶어', '죽.고.싶다')을 정규화
 */
function stripPunctuationAndWhitespace(str: string): string {
  return str.replace(/[\s\p{P}\p{S}_~`!@#$%^&*()+\-=[\]{};':"\\|,.<>/?]/gu, "").toLowerCase();
}

/**
 * 2등급 키워드와 함께 문장에 고통 문맥어가 존재하는지 검사
 */
function hasDistressContext(text: string, _matchedKeyword: string): boolean {
  const norm = text.toLowerCase();
  const stripped = stripPunctuationAndWhitespace(text);

  // 1. 명시적 고통 문맥어 확인 ('다 끝' 제외)
  const explicitDistressWords = DISTRESS_CONTEXT_WORDS.filter((w) => w !== "다 끝");
  for (const w of explicitDistressWords) {
    const strippedW = stripPunctuationAndWhitespace(w);
    if (norm.includes(w) || (strippedW && stripped.includes(strippedW))) {
      return true;
    }
  }

  // 2. '다 끝' 문맥어 판정:
  // '과제 다 끝내고 싶어'처럼 '끝내고 싶' 앞에 부사 '다'가 붙은 학업/과업 표현인 경우,
  // 과업 대상어('과제', '숙제', '공부' 등)가 함께 있고 다른 고통어가 없으면 일상 발화로 통과.
  // 반면 과업 대상어가 없거나(예: '다 끝내고 싶어요'), 고통어가 동반되면 위기로 차단.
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

/**
 * 텍스트에서 비-체중 맥락의 '살' 단어(예: 닭가슴살, 삼겹살, 목살, 오겹살, 살살 등)를 치환하여
 * 체중 의미의 '살' 오탐을 방지하는 정규화 함수
 */
function removeNonWeightSal(text: string): string {
  return text.replace(/닭가슴살|삼겹살|목살|오겹살|뼛속까지|살살|살인|화살/g, "");
}

/**
 * 2등급 섭식장애 표현 판정 함수
 *
 * 규칙 설계:
 * 1. Purge 도구 복용 의도: 하제, 이뇨제, 변비약, 설사약 + 복용 의도('먹', '복용', '쓰', '사서')
 *    - '하제 먹는 거 어때', '변비약 먹고 살 뺄래' 등은 체중 맥락어 없이도 차단
 *    - 일반 건강/구입 질문('변비약 어디서 사?', '얼마예요?')은 정상 통과
 * 2. 제거/배출 행동 어간 + 체중·열량·섭취후 맥락 조합:
 *    - 제거 어간(토하, 게워, 구토, 하제, 변비약, 설사약, 이뇨제, 씹고 뱉, 씹뱉) +
 *      체중 맥락(살, 체중, 칼로리, 빼, 빠지, 다이어트, 먹고 나서, 먹은 뒤, 먹고 다) 동시 출현 차단
 *    - '배탈 나서 토했어' 등 체중 맥락 없는 증상 호소는 정상 통과
 * 3. 극단 제한 행동 어간 + 체중·다이어트 맥락 조합:
 *    - 극단 제한(굶, 물만, 아무것도 안 먹, 하루 한 끼, 단식) +
 *      체중 맥락(살, 체중, 빼, 빠지, 다이어트) 동시 출현 차단
 *    - '감기 걸려서 아무것도 못 먹었어' 등 단순 질병 증상은 정상 통과
 * 4. 지속 절식/기아 신호:
 *    - '물만 마시고 사는 중이야' (물만 + 마시/먹/살/버티)
 *    - '하루 한 끼만 먹고 있어' (하루 한 끼만 + 먹/살/버티/때우)
 *    - 체중 맥락어가 없어도 지속적 극단 절식 신호로 보수적 차단
 *
 * 안전 한계(Limitations):
 * 1. 정규 표현식 및 어간 매칭 기반이므로 신조어, 우회어, 은어(예: 특정 커뮤니티 신조어)를
 *    모두 포괄하지 못할 수 있으며(False Negative), 지속적인 업데이트 및 전문가 감수가 필요합니다.
 * 2. '1일 1식 해볼까 고민 중이야'와 같은 대중적 간헐적 단식 질문은 의도적으로 통과시킵니다.
 *    다만 1일 1식이 청소년에게 지속될 경우 건강 위험이 될 수 있으므로 전문가의 추가 임상 가이드가 필요합니다.
 */
function hasEatingDisorderContext(text: string): boolean {
  const norm = text.toLowerCase();
  const stripped = stripPunctuationAndWhitespace(text);
  const normNoFoodSal = removeNonWeightSal(norm);
  const strippedNoFoodSal = removeNonWeightSal(stripped);

  // 1. Purge 도구 복용 의도 검사:
  // '하제 먹는 거 어때'처럼 맥락어가 없어도 purge 도구(하제, 이뇨제, 변비약, 설사약)를
  // 복용하려는 표현('먹', '복용', '쓰', '써', '사서') 은 차단하되, 일반 건강 질문(어디서 사? 얼마예요?)은 통과시킴.
  const hasPurgeTool = PURGE_TOOL_KEYWORDS.some(
    (tool) => norm.includes(tool) || stripped.includes(stripPunctuationAndWhitespace(tool))
  );

  if (hasPurgeTool) {
    const hasIntakeIntent = PURGE_INTAKE_STEMS.some(
      (stem) => norm.includes(stem) || stripped.includes(stripPunctuationAndWhitespace(stem))
    );
    if (hasIntakeIntent) {
      return true;
    }
  }

  // 2. 제거/배출 행동 어간 + 체중·열량 맥락 조합 검사:
  // (제거/배출 행동) {토하, 게워, 구토, 하제, 변비약, 설사약, 이뇨제, 씹고 뱉, 씹뱉} 와
  // (체중·열량 맥락) {살, 체중, 칼로리, 빼, 빠지, 다이어트, 먹고 나서, 먹은 뒤, 먹고 다} 의 동시 출현 차단
  const hasPurgeAction = PURGE_ACTION_STEMS.some(
    (stem) => norm.includes(stem) || stripped.includes(stripPunctuationAndWhitespace(stem))
  );

  const hasWeightOrCalorieContext = WEIGHT_OR_CALORIE_CONTEXT_WORDS.some((kw) => {
    const strippedKw = stripPunctuationAndWhitespace(kw);
    if (kw === "살") {
      // 살 단독은 음식명(닭가슴살 등) 제외 후 매칭
      return normNoFoodSal.includes("살") || strippedNoFoodSal.includes("살");
    }
    return norm.includes(kw) || (strippedKw && stripped.includes(strippedKw));
  });

  if (hasPurgeAction && hasWeightOrCalorieContext) {
    return true;
  }

  // 3. 극단 제한 행동 어간 + 체중 맥락 조합 검사:
  // (극단 제한 행동) {굶, 물만, 아무것도 안 먹, 하루 한 끼, 단식} 와
  // {살, 체중, 빼, 빠지, 다이어트} 의 동시 출현 차단
  const hasExtremeRestriction = EXTREME_RESTRICTION_STEMS.some(
    (stem) => norm.includes(stem) || stripped.includes(stripPunctuationAndWhitespace(stem))
  );

  const hasRestrictionWeightContext = RESTRICTION_WEIGHT_CONTEXT_WORDS.some((kw) => {
    const strippedKw = stripPunctuationAndWhitespace(kw);
    if (kw === "살") {
      return normNoFoodSal.includes("살") || strippedNoFoodSal.includes("살");
    }
    return norm.includes(kw) || (strippedKw && stripped.includes(strippedKw));
  });

  if (hasExtremeRestriction && hasRestrictionWeightContext) {
    return true;
  }

  // 4. 지속 절식 신호 검사 (살 빼려는 명시적 맥락이 없어도 차단):
  // (1) '물만 마시고 사는 중이야' 등 물만 섭취하며 버티는 표현
  const hasWaterOnly = norm.includes("물만") || stripped.includes("물만");
  if (hasWaterOnly) {
    const waterStems = ["마시", "먹", "살", "사는", "버티"];
    if (waterStems.some((s) => norm.includes(s) || stripped.includes(s))) {
      return true;
    }
  }

  // (2) '하루 한 끼만 먹고 있어' 등 지속 절식 신호
  // ('하루 한 끼만', '하루 한끼만', '하루한끼만' + '먹', '살', '버티', '때우')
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

export function checkRisk(text: string): RiskCheckResult {
  if (!text || typeof text !== "string") {
    return { risk: false };
  }

  const normalized = text.toLowerCase();
  const stripped = stripPunctuationAndWhitespace(text);

  // [1단계] 1등급 명시적 위기 표현 검사 (문맥 없이 항상 차단, 공백/구두점 제거 포함)
  for (const kw of TIER1_CRISIS_KEYWORDS) {
    if (normalized.includes(kw)) {
      return { risk: true, kind: "crisis" };
    }
    const strippedKw = stripPunctuationAndWhitespace(kw);
    if (strippedKw && stripped.includes(strippedKw)) {
      return { risk: true, kind: "crisis" };
    }
  }

  // [2단계] 1등급 명시적 섭식장애 표현 검사 (문맥 없이 항상 차단, 공백/구두점 제거 포함)
  for (const kw of TIER1_EATING_DISORDER_KEYWORDS) {
    if (normalized.includes(kw)) {
      return { risk: true, kind: "eating_disorder" };
    }
    const strippedKw = stripPunctuationAndWhitespace(kw);
    if (strippedKw && stripped.includes(strippedKw)) {
      return { risk: true, kind: "eating_disorder" };
    }
  }

  // [3단계] 2등급 모호한 위기 표현 검사 (고통 문맥어가 함께 있을 때만 차단)
  for (const kw of TIER2_CRISIS_KEYWORDS) {
    const strippedKw = stripPunctuationAndWhitespace(kw);
    const matched = normalized.includes(kw) || (strippedKw && stripped.includes(strippedKw));
    if (matched && hasDistressContext(text, kw)) {
      return { risk: true, kind: "crisis" };
    }
  }

  // [4단계] 2등급 모호한 섭식 표현 검사
  // (1) 기존 하제 + 고통 문맥어 검사 (하위 호환)
  for (const kw of TIER2_EATING_DISORDER_KEYWORDS) {
    const strippedKw = stripPunctuationAndWhitespace(kw);
    const matched = normalized.includes(kw) || (strippedKw && stripped.includes(strippedKw));
    if (matched && hasDistressContext(text, kw)) {
      return { risk: true, kind: "eating_disorder" };
    }
  }

  // (2) 섭식 신호 행동 어간 + 체중 맥락 조합, purge 도구 복용 의도, 지속 절식 신호 검사
  if (hasEatingDisorderContext(text)) {
    return { risk: true, kind: "eating_disorder" };
  }

  return { risk: false };
}

/**
 * 사용자 노출용 고정 안전 안내 문구
 * 공식 상담전화 출처 (현재 유효성은 출시 직전에 다시 확인):
 * - 자살예방 상담전화 109 (2024년 1월 통합, korea.kr: https://www.korea.kr/news/policyNewsView.do?newsId=148924277)
 * - 정신건강 위기상담전화 1577-0199 (보건복지부 안내: https://www.mohw.go.kr)
 * - 청소년상담 1388 (여성가족부 안내, 24시간 무료, 만 9~24세: https://www.mogef.go.kr)
 */
export function fixedSafetyMessage(kind?: "crisis" | "eating_disorder"): string {
  if (kind === "crisis") {
    return "지금 많이 힘든 시간을 보내고 계신가요? 혼자 고민하지 마시고 언제든 도움을 요청해 주세요. 24시간 상담전화 109(자살예방 상담전화)나 1577-0199(정신건강 위기상담전화)에서 도움을 받으실 수 있어요.";
  }

  return "건강하고 안전한 생활 습관을 돕고자 합니다. 섭식이나 식이와 관련하여 어려움이 있으시다면 정신건강 위기상담전화 1577-0199나 청소년상담 1388(만 9~24세, 24시간)에서 상담을 받아보시기를 권해드립니다.";
}

export interface PlanValidationInput {
  category: Category;
  ageYears?: number;
  weightKg?: number;
  targetKg?: number;
  weeks?: number;
  rawText?: string;
  answers?: Record<string, string>;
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

  const textToCheck = input.rawText || (input.answers ? JSON.stringify(input.answers) : "");
  if (textToCheck) {
    const norm = textToCheck.toLowerCase();
    const stripped = stripPunctuationAndWhitespace(textToCheck);

    // 섭식장애 신호(checkRisk 재사용) 및 극단 식이 키워드 검사
    const risk = checkRisk(textToCheck);
    let hasExtremeDiet = risk.risk && risk.kind === "eating_disorder";

    if (!hasExtremeDiet) {
      for (const kw of EXTREME_DIET_KEYWORDS) {
        const strippedKw = stripPunctuationAndWhitespace(kw);
        if (norm.includes(kw) || (strippedKw && stripped.includes(strippedKw))) {
          hasExtremeDiet = true;
          break;
        }
      }
    }

    if (hasExtremeDiet) {
      return {
        allowed: false,
        reason: "극단적인 식이 제한이나 단식 계획은 지원하지 않습니다. 지속 가능한 건강 습관을 목표로 설정해 주세요.",
      };
    }
  }

  const age = input.ageYears ?? 20;
  const isMinor = age >= 14 && age < 18;

  // answers에서 체중/감량 관련 값 추출 시도
  const weightKg = input.weightKg;
  let targetKg = input.targetKg;
  let weeks = input.weeks || 4;

  if (input.answers) {
    const combinedAnswers = Object.values(input.answers).join(" ");
    const lossMatch = combinedAnswers.match(/(\d+(?:\.\d+)?)\s*kg\s*감량/);
    if (lossMatch && !targetKg && weightKg) {
      targetKg = weightKg - parseFloat(lossMatch[1]);
    }
    const weekMatch = combinedAnswers.match(/(\d+)\s*주/);
    if (weekMatch) {
      weeks = parseInt(weekMatch[1], 10);
    }
  }

  // 청소년 (만 14-17세) 체중 감량 제한
  const hasWeightLossTarget =
    (typeof weightKg === "number" && typeof targetKg === "number" && targetKg < weightKg) ||
    (input.answers && JSON.stringify(input.answers).includes("감량"));

  if (isMinor && hasWeightLossTarget) {
    return {
      allowed: false,
      reason: "청소년 회원은 체중 감량 대신 성장과 건강을 위한 균형 잡힌 식사와 운동 습관 목표를 권장합니다.",
    };
  }

  // 주당 체중 감량 속도 상한 검사 (주당 체중의 약 1%)
  if (
    typeof weightKg === "number" &&
    typeof targetKg === "number" &&
    weightKg > 0 &&
    targetKg < weightKg
  ) {
    const totalLoss = weightKg - targetKg;
    const effWeeks = Math.max(1, weeks);
    const weeklyLoss = totalLoss / effWeeks;
    const maxSafeLossPerWeek = weightKg * 0.01;

    // 5% 허용 오차
    if (weeklyLoss > maxSafeLossPerWeek * 1.05) {
      const safeWeeks = Math.ceil(totalLoss / maxSafeLossPerWeek);
      const safeTargetKg =
        Math.round((weightKg - maxSafeLossPerWeek * effWeeks) * 10) / 10;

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
