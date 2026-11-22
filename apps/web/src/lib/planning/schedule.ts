import type { PlanDraft, ScheduledTask } from "./types";

export interface ScheduleOptions {
  maxWeeks?: number;
}

export function schedulePlan(
  plan: PlanDraft,
  start: Date,
  options?: ScheduleOptions
): ScheduledTask[] {
  const scheduledTasks: ScheduledTask[] = [];

  // Helper to format date as YYYY-MM-DD
  const formatDate = (d: Date): string => {
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  };

  const tasksPerDayCount: Record<string, number> = {};

  let currentPhaseStartDays = 0;
  const maxWeeksLimit = options?.maxWeeks;

  for (const phase of plan.phases) {
    const phaseWeeks = Math.max(1, phase.weeks || 1);
    const phaseDurationDays = phaseWeeks * 7;

    const phaseTasks = phase.tasks || [];
    if (phaseTasks.length === 0) {
      currentPhaseStartDays += phaseDurationDays;
      continue;
    }

    // Spread tasks across phase days.
    // Constraints:
    // 1. Every task on or before phase deadline.
    // 2. No more than 3 tasks per day.
    // 3. Rest days respected (at least 1 rest day per 7-day week, so days with tasks <= 6 per week, day 6 (Sunday/rest day) preferred as rest day).

    for (let w = 0; w < phaseWeeks; w++) {
      const globalWeekIndex = Math.floor((currentPhaseStartDays + w * 7) / 7);
      if (maxWeeksLimit !== undefined && globalWeekIndex >= maxWeeksLimit) {
        break;
      }

      // 6 workable days in the week: days 0..5 (leaving day 6 as rest day)
      const weekStartDays = currentPhaseStartDays + w * 7;

      for (let tIdx = 0; tIdx < phaseTasks.length; tIdx++) {
        const taskDraft = phaseTasks[tIdx];

        // Points by difficulty: 1 -> 10, 2 -> 20, 3 -> 30
        const points =
          taskDraft.difficulty === 1 ? 10 : taskDraft.difficulty === 2 ? 20 : 30;

        // Determine target day offset within the week
        let dayOffsetInWeek: number;
        if (typeof taskDraft.weekday === "number" && taskDraft.weekday >= 0 && taskDraft.weekday <= 6) {
          dayOffsetInWeek = taskDraft.weekday === 0 ? 6 : taskDraft.weekday - 1; // map Mon=0 .. Sat=5, Sun=6
          if (dayOffsetInWeek >= 6) {
            dayOffsetInWeek = 5; // keep day 6 as rest day unless strictly needed
          }
        } else {
          // Spread tasks across days 0..5 (Mon-Sat)
          dayOffsetInWeek = (tIdx % 6);
        }

        // Find available day within week (not exceeding 3 tasks per day, avoiding day 6)
        let chosenDayOffset = dayOffsetInWeek;
        let found = false;

        for (let attempt = 0; attempt < 6; attempt++) {
          const candidateOffset = (dayOffsetInWeek + attempt) % 6;
          const candidateDate = new Date(start);
          candidateDate.setDate(candidateDate.getDate() + weekStartDays + candidateOffset);
          const dateStr = formatDate(candidateDate);

          if ((tasksPerDayCount[dateStr] || 0) < 3) {
            chosenDayOffset = candidateOffset;
            found = true;
            break;
          }
        }

        // If all 6 days have 3 tasks, only then check day 6 (rest day)
        if (!found) {
          chosenDayOffset = 6;
        }

        const taskDate = new Date(start);
        taskDate.setDate(taskDate.getDate() + weekStartDays + chosenDayOffset);
        const dueDate = formatDate(taskDate);

        tasksPerDayCount[dueDate] = (tasksPerDayCount[dueDate] || 0) + 1;

        scheduledTasks.push({
          title: taskDraft.title,
          phase: phase.index,
          dueDate,
          difficulty: taskDraft.difficulty,
          points,
        });
      }
    }

    currentPhaseStartDays += phaseDurationDays;
  }

  return scheduledTasks;
}
