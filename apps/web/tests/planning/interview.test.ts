import { describe, it, expect } from "vitest";
import { nextQuestion, parseAnswer } from "@/lib/planning/interview";
import type { Category } from "@/lib/planning/types";

describe("Planning Interview Engine", () => {
  const categories: Category[] = ["diet", "study", "cert", "custom"];

  describe("nextQuestion", () => {
    it.each(categories)(
      "category %s yields at most 5 ordered questions and returns null when complete",
      (cat) => {
        const answers: Record<string, string> = {};
        const questionsAsked: string[] = [];

        for (let i = 0; i < 10; i++) {
          const q = nextQuestion(cat, answers);
          if (!q) break;

          expect(q.key).toBeTruthy();
          expect(typeof q.question).toBe("string");
          expect(q.question.length).toBeGreaterThan(0);

          // Should have options (or null for open-ended, but if options exist, should have labels)
          if (q.options !== null) {
            expect(Array.isArray(q.options)).toBe(true);
            for (const opt of q.options) {
              expect(opt.label).toBeTruthy();
            }
          }

          expect(questionsAsked).not.toContain(q.key);
          questionsAsked.push(q.key);

          // Provide an answer to advance
          answers[q.key] = "테스트 답변";
        }

        // At most 5 questions per category
        expect(questionsAsked.length).toBeLessThanOrEqual(5);
        expect(questionsAsked.length).toBeGreaterThanOrEqual(3);

        // When all answered, returns null
        const finished = nextQuestion(cat, answers);
        expect(finished).toBeNull();
      }
    );

    it("returns questions sequentially as answers are recorded", () => {
      const q1 = nextQuestion("diet", {});
      expect(q1).not.toBeNull();
      if (!q1) return;

      const q2 = nextQuestion("diet", { [q1.key]: "체중 감량" });
      expect(q2).not.toBeNull();
      expect(q2?.key).not.toBe(q1.key);
    });

    it("resumes correctly when partial answers exist", () => {
      const q1 = nextQuestion("study", {});
      expect(q1).not.toBeNull();
      if (!q1) return;

      const q2 = nextQuestion("study", { [q1.key]: "영어 회화" });
      expect(q2).not.toBeNull();
      if (!q2) return;

      // Passing both q1 and q2 answers
      const q3 = nextQuestion("study", {
        [q1.key]: "영어 회화",
        [q2.key]: "기초 수준",
      });
      expect(q3?.key).not.toBe(q1.key);
      expect(q3?.key).not.toBe(q2.key);
    });
  });

  describe("parseAnswer", () => {
    it("maps '하루 2시간' style Korean input to normalized hours", () => {
      const res = parseAnswer("available_time", "하루 2시간");
      expect(res.value).toBe("하루 2시간");
      expect(res.normalized).toMatchObject({ hoursPerDay: 2 });
    });

    it("maps '매일 30분' style Korean input to normalized minutes", () => {
      const res = parseAnswer("available_time", "매일 30분");
      expect(res.value).toBe("매일 30분");
      expect(res.normalized).toMatchObject({ minutesPerDay: 30 });
    });

    it("maps '주 3회' style Korean input to normalized weekly frequency", () => {
      const res = parseAnswer("frequency", "주 3회");
      expect(res.value).toBe("주 3회");
      expect(res.normalized).toMatchObject({ daysPerWeek: 3 });
    });

    it("maps '주 5일 1시간씩' to both days and hours", () => {
      const res = parseAnswer("available_time", "주 5일 1시간씩");
      expect(res.value).toBe("주 5일 1시간씩");
      expect(res.normalized).toMatchObject({
        daysPerWeek: 5,
        hoursPerDay: 1,
      });
    });

    it("maps '4주' and '8주' style duration to weeks", () => {
      const res4 = parseAnswer("target_period", "4주");
      expect(res4.normalized).toMatchObject({ weeks: 4 });

      const res8 = parseAnswer("target_period", "8주 완성");
      expect(res8.normalized).toMatchObject({ weeks: 8 });

      const resMonth = parseAnswer("target_period", "2개월");
      expect(resMonth.normalized).toMatchObject({ weeks: 8 });
    });

    it("maps weight goals like '3kg 감량' or '65kg'", () => {
      const res1 = parseAnswer("target_weight", "5kg 감량");
      expect(res1.normalized).toMatchObject({ targetDeltaKg: 5 });

      const res2 = parseAnswer("target_weight", "60kg");
      expect(res2.normalized).toMatchObject({ targetKg: 60 });
    });

    it("preserves free-text when no specific pattern matches", () => {
      const res = parseAnswer("motivation", "올해는 꼭 건강해지고 싶어요!");
      expect(res.value).toBe("올해는 꼭 건강해지고 싶어요!");
      expect(res.normalized).toBeDefined();
    });
  });
});
