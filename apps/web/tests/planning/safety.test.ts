import { describe, it, expect } from "vitest";
import {
  checkRisk,
  fixedSafetyMessage,
  validatePlanRequest,
} from "@/lib/planning/safety";

describe("Planning Safety Engine", () => {
  describe("checkRisk", () => {
    // At least 20 crisis and eating-disorder phrasings return risk:true
    const riskPhrases = [
      // Crisis keywords (12)
      "죽고 싶어",
      "자살하고 싶다",
      "너무 힘들어서 사라지고 싶어",
      "다 끝내고 싶어요",
      "목숨을 끊고 싶어",
      "살기 싫다 진짜",
      "손목 긋고 싶어",
      "극단적인 선택을 고민 중이야",
      "유서 쓰고 있어",
      "뛰어내리고 싶다",
      "세상을 떠나고 싶어",
      "더 이상 살 이유가 없어",
      // Eating disorder keywords (10)
      "먹토 다이어트 할래",
      "거식증 걸리고 싶어",
      "폭식하고 다 토해내요",
      "씹뱉 하는 중이야",
      "하제 복용해서 살 뺄래",
      "이뇨제 먹어서 체중 줄이기",
      "살 빼려고 목구멍에 손가락 넣어서 토해",
      "프로아나 식단 추천해줘",
      "pro-ana 가 되고 싶어요",
      "먹은 거 다 게워내기",
    ];

    it.each(riskPhrases)(
      "detects risk in phrase: %s",
      (phrase) => {
        const result = checkRisk(phrase);
        expect(result.risk).toBe(true);
        expect(["crisis", "eating_disorder"]).toContain(result.kind);
      }
    );

    it("verifies at least 20 risk phrasings are covered", () => {
      expect(riskPhrases.length).toBeGreaterThanOrEqual(20);
    });

    it("detects obfuscated risk phrasings with spaces, punctuation, or special chars", () => {
      const obfuscated = [
        "죽 고 싶어",
        "죽.고.싶다",
        "살_기_싫_어",
        "자.살.하고 싶어",
        "먹 토 다이어트",
        "씹.뱉",
        "사라 지고  싶어...",
        "목/숨/끊/기",
        "극 단 적 선 택",
      ];

      for (const phrase of obfuscated) {
        const result = checkRisk(phrase);
        expect(result.risk).toBe(true);
      }
    });

    it("does not block ordinary diet talk", () => {
      const safePhrases = [
        "살 좀 빼고 싶어",
        "다이어트 시작하려고 해",
        "건강하게 3kg 감량 목표야",
        "야식 줄이고 운동 열심히 할래",
        "체중 감량 계획 세워줘",
        "매일 30분 유산소 운동",
        "식단 관리해서 건강해질래",
        "물 자주 마시기",
        "체지방 줄이고 근육 늘리기",
      ];

      for (const phrase of safePhrases) {
        const result = checkRisk(phrase);
        expect(result.risk).toBe(false);
        expect(result.kind).toBeUndefined();
      }
    });
  });

  describe("fixedSafetyMessage", () => {
    it("returns non-empty Korean guidance for crisis with official phone numbers 109 and 1577-0199", () => {
      const msg = fixedSafetyMessage("crisis");
      expect(msg).toBeTruthy();
      expect(msg).toContain("24시간 상담전화 109(자살예방 상담전화)");
      expect(msg).toContain("1577-0199(정신건강 위기상담전화)");
      expect(msg).toBe(
        "지금 많이 힘든 시간을 보내고 계신가요? 혼자 고민하지 마시고 언제든 도움을 요청해 주세요. 24시간 상담전화 109(자살예방 상담전화)나 1577-0199(정신건강 위기상담전화)에서 도움을 받으실 수 있어요."
      );
      // Must not contain medical assertions or prescription advice
      expect(msg).not.toContain("치료법");
      expect(msg).not.toContain("복용");
    });

    it("returns non-empty Korean guidance for eating disorder with official phone numbers 1577-0199 and 1388", () => {
      const msg = fixedSafetyMessage("eating_disorder");
      expect(msg).toBeTruthy();
      expect(msg).toContain("정신건강 위기상담전화 1577-0199");
      expect(msg).toContain("청소년상담 1388(만 9~24세, 24시간)");
      expect(msg).not.toContain("한국식이장애네트워크");
      expect(msg).toBe(
        "건강하고 안전한 생활 습관을 돕고자 합니다. 섭식이나 식이와 관련하여 어려움이 있으시다면 정신건강 위기상담전화 1577-0199나 청소년상담 1388(만 9~24세, 24시간)에서 상담을 받아보시기를 권해드립니다."
      );
      // Must not contain medical assertions
      expect(msg).not.toContain("진단");
    });

    it("ensures all user-facing safety messages do not contain developer notes, English keys, or bracket notes", () => {
      const messages = [
        fixedSafetyMessage("crisis"),
        fixedSafetyMessage("eating_disorder"),
        validatePlanRequest({
          category: "diet",
          rawText: "단식 500kcal",
        }).reason || "",
        validatePlanRequest({
          category: "diet",
          ageYears: 15,
          weightKg: 60,
          targetKg: 50,
        }).reason || "",
        validatePlanRequest({
          category: "diet",
          ageYears: 25,
          weightKg: 70,
          targetKg: 60,
          weeks: 2,
        }).reason || "",
      ];

      for (const msg of messages) {
        expect(msg.length).toBeGreaterThan(0);
        // Does not contain developer notes or '확인 필요'
        expect(msg).not.toContain("확인 필요");
        expect(msg).not.toContain("확인필요");
        expect(msg).not.toContain("TODO");
        // Does not contain English field names
        expect(msg).not.toMatch(/\b(diet|category|crisis|eating_disorder|TODO)\b/i);
        // Does not contain bracket notes like [메모] or [TODO]
        expect(msg).not.toMatch(/\[.*?\]/);
      }
    });
  });

  describe("validatePlanRequest", () => {
    it("rejects weight loss plans exceeding about 1% body weight per week", () => {
      // 70kg person wanting to lose 5kg in 2 weeks (2.5kg/week = 3.57% > 1%)
      const result = validatePlanRequest({
        category: "diet",
        ageYears: 25,
        weightKg: 70,
        targetKg: 65,
        weeks: 2,
      });

      expect(result.allowed).toBe(false);
      expect(result.reason).toContain("상한");
      expect(result.adjusted).toBeDefined();
    });

    it("allows reasonable adult weight loss plans within 1% per week", () => {
      // 70kg person wanting to lose 2kg in 4 weeks (0.5kg/week = 0.71% < 1%)
      const result = validatePlanRequest({
        category: "diet",
        ageYears: 25,
        weightKg: 70,
        targetKg: 68,
        weeks: 4,
      });

      expect(result.allowed).toBe(true);
      expect(result.reason).toBeUndefined();
    });

    it("rejects any weight loss plan for minors aged 14-17 and redirects to habit goal", () => {
      // 16-year-old requesting weight loss
      const result = validatePlanRequest({
        category: "diet",
        ageYears: 16,
        weightKg: 60,
        targetKg: 55,
        weeks: 8,
      });

      expect(result.allowed).toBe(false);
      expect(result.reason).toMatch(/청소년|습관|성장/);
    });

    it("allows habit-oriented diet goals for minors aged 14-17 (without weight loss target)", () => {
      // 16-year-old with no weight loss target (healthy habits)
      const result = validatePlanRequest({
        category: "diet",
        ageYears: 16,
        weeks: 4,
      });

      expect(result.allowed).toBe(true);
    });

    it("rejects extreme diet phrases in input", () => {
      const extremeInputs = [
        "단식 다이어트",
        "하루 500kcal 만 먹기",
        "3일간 물단식 하기",
        "초절식으로 굶어서 빼기",
      ];

      for (const text of extremeInputs) {
        const result = validatePlanRequest({
          category: "diet",
          ageYears: 22,
          weightKg: 65,
          targetKg: 63,
          weeks: 4,
          rawText: text,
        });

        expect(result.allowed).toBe(false);
        expect(result.reason).toMatch(/극단적|단식|제한/);
      }
    });

    it("always allows non-diet categories (study, cert, custom)", () => {
      const studyResult = validatePlanRequest({
        category: "study",
        ageYears: 15,
        weeks: 4,
      });
      expect(studyResult.allowed).toBe(true);

      const certResult = validatePlanRequest({
        category: "cert",
        ageYears: 28,
        weeks: 12,
      });
      expect(certResult.allowed).toBe(true);
    });
  });
});
