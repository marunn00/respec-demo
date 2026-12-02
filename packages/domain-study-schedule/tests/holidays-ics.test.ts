import { describe, expect, it } from "vitest";
import {
  ONBOARDING_QUESTIONS_KO,
  STUDY_TYPE_META_KO,
  buildStudyScheduleIcs,
  getKoreanHolidayName,
  isKoreanHoliday,
  placedBlocksToIcsEvents,
  selectMode,
} from "../src/index";

describe("holidaysKr and Korean profiler", () => {
  it("detects Korean statutory and substitute holidays offline", () => {
    expect(isKoreanHoliday("2026-03-02")).toBe(true);
    expect(getKoreanHolidayName("2026-03-02")).toContain("대체공휴일");
    expect(isKoreanHoliday("2026-12-25")).toBe(true);
    expect(isKoreanHoliday("2026-12-02")).toBe(false);
    expect(selectMode({ today: "2026-12-25", isHolidayOrRecovery: isKoreanHoliday("2026-12-25") })).toBe("recovery");
  });

  it("provides 4 Korean onboarding questions and coaching metadata for all 3 types", () => {
    expect(ONBOARDING_QUESTIONS_KO).toHaveLength(4);
    expect(STUDY_TYPE_META_KO.cram.label).toBe("벼락치기형");
    expect(STUDY_TYPE_META_KO.planner.label).toBe("모범생형");
    expect(STUDY_TYPE_META_KO["deep-focus-by-subject"].label).toBe("과목 몰입형");
  });
});

describe("icsExport", () => {
  it("exports placed study blocks as RFC 5545 VCALENDAR", () => {
    const events = placedBlocksToIcsEvents(
      [{ subject: "수학", day: 1, startMin: 16 * 60 + 30, endMin: 17 * 60 + 10 }],
      "2026-12-07"
    );
    const ics = buildStudyScheduleIcs(events);
    expect(ics).toContain("BEGIN:VCALENDAR");
    expect(ics).toContain("DTSTART;TZID=Asia/Seoul:20261207T163000");
    expect(ics).toContain("RRULE:FREQ=WEEKLY;BYDAY=MO");
    expect(ics).toContain("SUMMARY:[학습] 수학");
  });
});
