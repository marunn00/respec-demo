import { describe, expect, it } from "vitest";
import { buildTodayCard } from "../../src/components/home/homeModel";
import { fromKstInput, nearestDeadline, timeLeftLabel, toKstInput } from "../../src/components/deadlines/deadlineModel";
import type { DeadlineDto } from "../../src/lib/apiClient";

const dl = (over: Partial<DeadlineDto>): DeadlineDto => ({
  taskId: 1, petId: 7, title: "보고서", dueAt: "2026-12-09T14:59:00.000Z", startAt: null, contact: null, sourceKind: null, hoursLeft: 20, ...over,
});

describe("v5 deadlines", () => {
  it("shows the nearest unstarted deadline within 48h as the first today card", () => {
    const near = nearestDeadline([dl({ taskId: 2, hoursLeft: 30 }), dl({ taskId: 3, hoursLeft: 5 }), dl({ taskId: 4, hoursLeft: 1, startAt: "2026-12-08T05:00:00Z" })]);
    expect(near?.taskId).toBe(3);
    expect(nearestDeadline([dl({ hoursLeft: 90 })])).toBeNull();
    const card = buildTodayCard({
      pets: [{ id: 7, name: "봄이", category: "task" as never, mood: "" }],
      lifeStates: {}, threads: [], now: new Date(), showInstall: false, reunion: false, deadline: near,
    });
    expect(card).toMatchObject({ kind: "deadline", taskId: 3, petId: 7 });
  });

  it("formats time left and KST datetime inputs", () => {
    expect(timeLeftLabel(-1)).toBe("마감 지남");
    expect(timeLeftLabel(3.5)).toBe("3시간 남음");
    expect(timeLeftLabel(50)).toBe("2일 남음");
    expect(toKstInput("2026-12-09T14:59:00.000Z")).toBe("2026-12-09T23:59");
    expect(fromKstInput("2026-12-09T23:59")).toBe("2026-12-09T14:59:00.000Z");
  });
});
