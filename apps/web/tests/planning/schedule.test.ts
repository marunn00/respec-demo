import { describe, it, expect } from "vitest";
import { schedulePlan } from "@/lib/planning/schedule";
import type { PlanDraft } from "@/lib/planning/types";

describe("Plan Scheduling Engine", () => {
  const samplePlan: PlanDraft = {
    summary: "테스트 4주 계획",
    phases: [
      {
        index: 1,
        title: "1단계 기초 습관",
        weeks: 2,
        tasks: [
          { title: "기초 태스크 1 (쉬움)", difficulty: 1 },
          { title: "기초 태스크 2 (보통)", difficulty: 2 },
          { title: "기초 태스크 3 (어려움)", difficulty: 3 },
        ],
      },
      {
        index: 2,
        title: "2단계 심화 실천",
        weeks: 2,
        tasks: [
          { title: "심화 태스크 1", difficulty: 2 },
          { title: "심화 태스크 2", difficulty: 3 },
        ],
      },
    ],
  };

  it("calculates points equal to 10/20/30 based on difficulty", () => {
    const startDate = new Date("2026-11-23T00:00:00.000Z");
    const tasks = schedulePlan(samplePlan, startDate);

    expect(tasks.length).toBeGreaterThan(0);
    for (const task of tasks) {
      if (task.difficulty === 1) expect(task.points).toBe(10);
      else if (task.difficulty === 2) expect(task.points).toBe(20);
      else if (task.difficulty === 3) expect(task.points).toBe(30);
      else throw new Error(`Invalid difficulty: ${task.difficulty}`);
    }
  });

  it("ensures every task falls on or before the plan deadline", () => {
    const startDate = new Date("2026-11-23T00:00:00.000Z");
    const totalWeeks = samplePlan.phases.reduce((sum, p) => sum + p.weeks, 0); // 4 weeks
    const maxEndDate = new Date(startDate);
    maxEndDate.setDate(maxEndDate.getDate() + totalWeeks * 7);

    const tasks = schedulePlan(samplePlan, startDate);

    for (const task of tasks) {
      const taskDate = new Date(task.dueDate);
      expect(taskDate.getTime()).toBeGreaterThanOrEqual(startDate.getTime());
      expect(taskDate.getTime()).toBeLessThanOrEqual(maxEndDate.getTime());
    }
  });

  it("never schedules more than 3 tasks per day", () => {
    const startDate = new Date("2026-11-23T00:00:00.000Z");
    const tasks = schedulePlan(samplePlan, startDate);

    const tasksPerDay: Record<string, number> = {};
    for (const task of tasks) {
      tasksPerDay[task.dueDate] = (tasksPerDay[task.dueDate] || 0) + 1;
      expect(tasksPerDay[task.dueDate]).toBeLessThanOrEqual(3);
    }
  });

  it("respects rest days (at least one day per week with 0 tasks)", () => {
    const startDate = new Date("2026-11-23T00:00:00.000Z"); // Monday
    const tasks = schedulePlan(samplePlan, startDate);

    const scheduledDays = new Set(tasks.map((t) => t.dueDate));

    // Check week 1 (first 7 days)
    let week1TaskDays = 0;
    for (let i = 0; i < 7; i++) {
      const d = new Date(startDate);
      d.setDate(d.getDate() + i);
      const dateStr = d.toISOString().split("T")[0];
      if (scheduledDays.has(dateStr)) {
        week1TaskDays++;
      }
    }

    // Must have at least 1 rest day in the week (so at most 6 days with tasks)
    expect(week1TaskDays).toBeLessThanOrEqual(6);
  });

  it("supports maxWeeks option (e.g. scheduling first 2 weeks on plan confirm)", () => {
    const startDate = new Date("2026-11-23T00:00:00.000Z");
    const tasks = schedulePlan(samplePlan, startDate, { maxWeeks: 2 });

    const maxEndDate = new Date(startDate);
    maxEndDate.setDate(maxEndDate.getDate() + 14);

    for (const task of tasks) {
      const taskDate = new Date(task.dueDate);
      expect(taskDate.getTime()).toBeLessThanOrEqual(maxEndDate.getTime());
    }
  });
});
