/** Ported from LeesuY008(이수용)'s study-pet MVP (branch LEESUYONG, study-pet/packages/pet-domain/test/domain.test.ts). */
import { describe, expect, it } from "vitest";
import {
  DEFAULT_RULES,
  computeStage,
  decideGradeStage,
  decideLevel,
  evaluateRecognition,
  isReturnDay,
  isoWeek,
  teachVerdict,
  teacherScore,
  timerEvidence,
  weeklyAchieved,
  checkFeasibility,
  keywordRelated,
} from "@/lib/study/rules";

describe("펫 만들기", () => {
  it("학교 답이 기본, 안 다니면 목적·설명으로 정한다", () => {
    expect(decideGradeStage("high", "hobby", "easy").gradeStage).toBe("high");
    expect(decideGradeStage("none", "entrance", "easy").gradeStage).toBe("high");
    expect(decideGradeStage("none", "career", "easy").gradeStage).toBe("univ");
    expect(decideGradeStage("none", "hobby", "expert").gradeStage).toBe("univ");
    expect(decideGradeStage("none", "hobby", "easy").gradeStage).toBe("middle");
  });
  it("대학생이 쉬운 말을 고르면 설명 수준만 쉽게", () => {
    expect(decideGradeStage("univ", "career", "easy")).toEqual({ gradeStage: "univ", explainLevel: "easy" });
  });
  it("처음이면 진단 없이 입문", () => {
    expect(decideLevel("none", null)).toBe("beginner");
    expect(decideLevel("some", 3)).toBe("intermediate");
    expect(decideLevel("little", 0)).toBe("beginner");
  });
  it("기간 안에 못 끝내면 필요한 하루 시간을 알려 준다", () => {
    const f = checkFeasibility({ totalMinutes: 3000, periodDays: 28, studyDaysPerWeek: 5, dailyMinutes: 20 });
    expect(f.ok).toBe(false);
    expect(f.neededDailyMinutes).toBeGreaterThan(20);
  });
});

describe("공부 인정", () => {
  it("타이머만으로는 인정하지 않는다", () => {
    const r = evaluateRecognition("normal", "exam", { time: true, content: false, reflection: false });
    expect(r).toEqual({ recognized: false, need: "content" });
  });
  it("기본은 시간 + 내용", () => {
    expect(evaluateRecognition("normal", "exam", { time: true, content: true, reflection: false }).recognized).toBe(true);
  });
  it("10분 모드·복귀는 내용만", () => {
    expect(evaluateRecognition("ten", "exam", { time: false, content: true, reflection: false }).recognized).toBe(true);
    expect(evaluateRecognition("return", "exam", { time: true, content: false, reflection: false }).recognized).toBe(false);
  });
  it("습관형은 시간 + 회고", () => {
    expect(evaluateRecognition("normal", "habit", { time: true, content: false, reflection: true }).recognized).toBe(true);
  });
  it("5분 넘게 벗어난 구간은 공부 시간에서 뺀다", () => {
    const r = timerEvidence({ plannedMinutes: 25, elapsedSeconds: 30 * 60, awaySegments: [400, 60] });
    expect(r.effectiveSeconds).toBe(30 * 60 - 400);
    expect(r.valid).toBe(true);
    expect(timerEvidence({ plannedMinutes: 25, elapsedSeconds: 25 * 60, awaySegments: [900] }).valid).toBe(false);
  });
  it("가르치기: 관련 있으면 인정, 아니면 한 번 더 → 다음에", () => {
    expect(teachVerdict("yes", 1)).toBe("recognized");
    expect(teachVerdict("no", 1)).toBe("retry");
    expect(teachVerdict("unsure", 2)).toBe("later");
  });
  it("키워드 겹침은 띄어쓰기를 무시한다", () => {
    expect(keywordRelated("오늘 가타 카나를 외웠다", ["가타카나"])).toBe(true);
    expect(keywordRelated("밥을 먹었다", ["가타카나"])).toBe(false);
  });
});

describe("복귀와 주간", () => {
  it("2일 이상 비면 복귀 퀘스트", () => {
    expect(isReturnDay("2026-12-01", "2026-12-03")).toBe(false); // 하루 빔
    expect(isReturnDay("2026-12-01", "2026-12-04")).toBe(true); // 이틀 빔
    expect(isReturnDay(null, "2026-12-04")).toBe(false);
  });
  it("주간 80%", () => {
    expect(weeklyAchieved(4, 5)).toBe(true);
    expect(weeklyAchieved(3, 5)).toBe(false);
  });
  it("ISO 주", () => {
    expect(isoWeek("2026-12-06")).toBe("2026-W49");
  });
});

describe("성장", () => {
  it("복귀 횟수와 목표 달성이 둘 다 있어야 진화", () => {
    expect(computeStage({ returns: 100, points: 0, milestonesDone: 0, milestonesTotal: 5 })).toBe(1);
    expect(computeStage({ returns: 0, points: 500, milestonesDone: 5, milestonesTotal: 5 })).toBe(1);
    expect(computeStage({ returns: 12, points: 40, milestonesDone: 1, milestonesTotal: 5 })).toBe(2);
    expect(computeStage({ returns: 50, points: 200, milestonesDone: 3, milestonesTotal: 5 })).toBe(3);
  });
  it("설정값으로 조정할 수 있다", () => {
    const rules = { ...DEFAULT_RULES, stage2: { returns: 1, milestones: 0, points: 1 } };
    expect(computeStage({ returns: 1, points: 1, milestonesDone: 0, milestonesTotal: 1 }, rules)).toBe(2);
  });
});

describe("선생님 모드", () => {
  it("확인 필요는 점수에서 빼고 70% 이상이면 통과", () => {
    expect(teacherScore(["correct", "partial", "unsure"]).ratio).toBe(0.75);
    expect(teacherScore(["correct", "partial", "unsure"]).passed).toBe(true);
    expect(teacherScore(["unsure"]).passed).toBeNull();
    expect(teacherScore(["wrong", "partial"]).passed).toBe(false);
  });
});
