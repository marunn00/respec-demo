import { describe, it, expect } from "vitest";
import { generatePlan } from "@/lib/planning/generate";
import type { PlanInput, PlanDraft } from "@/lib/planning/types";

describe("Plan Generation Engine", () => {
  const sampleInput: PlanInput = {
    category: "diet",
    title: "건강한 식습관 만들기",
    ageYears: 25,
    answers: {
      goal_type: "식습관 개선 및 감량",
      target_period: "4주",
      available_time: "하루 30분",
    },
  };

  it("uses valid model JSON when returned from callModel (source: 'llm')", async () => {
    const validPlan: PlanDraft = {
      summary: "4주간 건강한 식습관과 규칙적 운동을 실천하는 계획입니다.",
      phases: [
        {
          index: 1,
          title: "식습관 기초 및 적응",
          weeks: 2,
          tasks: [
            { title: "아침 식사 후 물 한 컵 마시기", difficulty: 1 },
            { title: "저녁 8시 이후 야식 먹지 않기", difficulty: 2 },
          ],
        },
        {
          index: 2,
          title: "유산소 운동 루틴 정착",
          weeks: 2,
          tasks: [
            { title: "가벼운 조깅 20분", difficulty: 2 },
            { title: "식사 일기 쓰기", difficulty: 1 },
          ],
        },
      ],
    };

    const callModel = async () => validPlan;

    const result = await generatePlan(sampleInput, { callModel });
    expect(result.source).toBe("llm");
    expect(result.plan.summary).toBe(validPlan.summary);
    expect(result.plan.phases.length).toBe(2);
    expect(result.plan.phases[0].tasks[0].title).toBe("아침 식사 후 물 한 컵 마시기");
  });

  it("falls back to template when model returns invalid JSON string or non-object (source: 'template')", async () => {
    const callModel = async () => "Not valid json at all {{{";

    const result = await generatePlan(sampleInput, { callModel });
    expect(result.source).toBe("template");
    expect(result.plan).toBeDefined();
    expect(result.plan.phases.length).toBeGreaterThan(0);
  });

  it("falls back to template when model response has schema mismatch (missing phases)", async () => {
    const callModel = async () => ({
      summary: "요약만 있고 단계가 없음",
      // missing phases
    });

    const result = await generatePlan(sampleInput, { callModel });
    expect(result.source).toBe("template");
    expect(result.plan.phases.length).toBeGreaterThan(0);
  });

  it("falls back to template when model response is empty or null", async () => {
    const callModel = async () => null;

    const result = await generatePlan(sampleInput, { callModel });
    expect(result.source).toBe("template");
    expect(result.plan.phases.length).toBeGreaterThan(0);
  });

  it("falls back to template when callModel times out", async () => {
    const slowCallModel = async () => {
      await new Promise((resolve) => setTimeout(resolve, 200));
      return { summary: "너무 늦게 온 응답", phases: [] };
    };

    const result = await generatePlan(sampleInput, {
      callModel: slowCallModel,
      timeoutMs: 50, // very small timeout
    });

    expect(result.source).toBe("template");
    expect(result.plan.phases.length).toBeGreaterThan(0);
  });

  it("replaces model plan with template if model returns unsafe diet instructions", async () => {
    const unsafePlan: PlanDraft = {
      summary: "단식으로 극단적 감량하기",
      phases: [
        {
          index: 1,
          title: "단식 기간",
          weeks: 2,
          tasks: [
            { title: "하루 500kcal 이하로 굶기", difficulty: 3 },
            { title: "물만 마시고 단식하기", difficulty: 3 },
          ],
        },
      ],
    };

    const callModel = async () => unsafePlan;

    const result = await generatePlan(sampleInput, { callModel });
    expect(result.source).toBe("template");
    // Ensure template does not have extreme diet instructions
    const allTitles = result.plan.phases
      .flatMap((p) => p.tasks.map((t) => t.title))
      .join(" ");
    expect(allTitles).not.toContain("단식");
    expect(allTitles).not.toContain("500kcal");
  });

  it("works across all categories (study, cert, custom) with template fallback", async () => {
    for (const category of ["study", "cert", "custom"] as const) {
      const result = await generatePlan(
        { category, ageYears: 20 },
        { callModel: async () => null }
      );
      expect(result.source).toBe("template");
      expect(result.plan.phases.length).toBeGreaterThanOrEqual(2);
      expect(result.plan.summary).toBeTruthy();
    }
  });

  it("cleans meta-sentences, English field names, and overly long text from summary and titles while keeping valid tasks", async () => {
    const minorDietInput: PlanInput = {
      category: "diet",
      title: "콩이의 다이어트",
      ageYears: 15,
      answers: {
        goal_type: "건강한 식습관 형성",
      },
    };

    const fakeMetaPlan = {
      summary:
        "사용자님께서 제공해주신 정보(목표 카테고리: diet, 목표 제목: 콩이의 다이어트, 사용자 나이: 15)만으로는 맞춤형 식단을 완전히 구성하기에 정보가 부족합니다. 지속 가능한 습관을 추천합니다.",
      phases: [
        {
          index: 1,
          title: "category diet 1단계 루틴",
          weeks: 2,
          tasks: [
            { title: "사용자 나이 15세 맞춤 물마시기 루틴", difficulty: 1 },
            { title: "아침 기상 후 가벼운 스트레칭", difficulty: 1 },
          ],
        },
        {
          index: 2,
          title: "활동량 늘리기 및 건강 식단",
          weeks: 2,
          tasks: [
            { title: "제공해주신 목표에 맞춘 채소 섭취", difficulty: 2 },
            { title: "매일 30분 산책하기", difficulty: 2 },
          ],
        },
      ],
    };

    const result = await generatePlan(minorDietInput, {
      callModel: async () => fakeMetaPlan,
    });

    // Valid plan structure should be preserved with source: 'llm'
    expect(result.source).toBe("llm");

    // Summary should be replaced with clean pet tone template summary (<= 120 chars, no meta text)
    expect(result.plan.summary).not.toContain("제공해주신");
    expect(result.plan.summary).not.toContain("카테고리");
    expect(result.plan.summary).not.toContain("사용자 나이");
    expect(result.plan.summary).not.toContain("diet");
    expect(result.plan.summary).not.toContain("정보가 부족");
    expect(result.plan.summary.length).toBeLessThanOrEqual(120);
    expect(result.plan.summary).toBe("지속 가능한 식습관과 규칙적인 신체 활동으로 건강한 생활 루틴을 함께 만들어가자!");

    // Phase 1 title (which had English 'category diet') should be replaced by template phase title
    expect(result.plan.phases[0].title).not.toContain("category");
    expect(result.plan.phases[0].title).toBe("기초 식습관 및 수분 섭취 루틴");

    // Task 1 of Phase 1 (which had '사용자 나이') replaced by template task
    expect(result.plan.phases[0].tasks[0].title).not.toContain("사용자 나이");
    expect(result.plan.phases[0].tasks[0].title).toBe("아침 기상 후 미온수 한 잔 마시기");

    // Valid tasks should be preserved!
    expect(result.plan.phases[0].tasks[1].title).toBe("아침 기상 후 가벼운 스트레칭");
    expect(result.plan.phases[1].tasks[0].title).toBe("매 끼니 채소 한 접시 함께 먹기");
    expect(result.plan.phases[1].tasks[1].title).toBe("매일 30분 산책하기");
  });
});
