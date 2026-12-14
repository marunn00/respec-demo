import { describe, expect, it } from "vitest";
import { isSideSheetViewport, resolveInitialSnap } from "@/components/shell/sheetSnap";
import { isPartialWidthBox, insetsFromBoxes } from "@/components/home/worldInsets";
import { buildOnboardingSteps, progressForStep } from "@/components/onboarding/onboardingMachine";
import {
  createNoticeQueue,
  dismissActiveNotice,
  enqueueNotice,
} from "@/components/shell/noticeQueue";
import { parseCompatBirthDate } from "@/components/saju/compatDate";
import { formatBirthSummary } from "@/components/me/Profile";
import { resolveTimeThemeForDate, statusLine } from "@/components/home/homeModel";

describe("v4 responsive sheet & insets", () => {
  it("aligns side-sheet breakpoint at 600px (fixes 820x1180 tablet clipping)", () => {
    expect(isSideSheetViewport(390)).toBe(false);
    expect(isSideSheetViewport(599)).toBe(false);
    expect(isSideSheetViewport(600)).toBe(true);
    expect(isSideSheetViewport(820)).toBe(true);
    expect(isSideSheetViewport(1024)).toBe(true);
    expect(isSideSheetViewport(1440)).toBe(true);

    expect(
      resolveInitialSnap({ viewportWidth: 820, snaps: [0.35, 0.6, 0.92], initialSnap: 0.6 })
    ).toBe(0.92);
    expect(
      resolveInitialSnap({ viewportWidth: 390, snaps: [0.35, 0.6, 0.92], initialSnap: 0.6 })
    ).toBe(0.6);
    expect(
      resolveInitialSnap({ viewportWidth: 390, snaps: [0.35, 0.6, 0.92] })
    ).toBe(0.35);
  });

  it("includes floating side sheet box in world insets when narrower than 90% viewport", () => {
    const tabletSheet = { left: 404, top: 64, right: 804, bottom: 1164, width: 400, height: 1100 };
    const mobileSheet = { left: 0, top: 320, right: 390, bottom: 844, width: 390, height: 524 };
    expect(isPartialWidthBox(tabletSheet, 820)).toBe(true);
    expect(isPartialWidthBox(mobileSheet, 390)).toBe(false);

    const insets = insetsFromBoxes(820, 1180, [tabletSheet]);
    expect(insets.right).toBe(424);
  });
});

describe("v4 onboarding progress across tracks", () => {
  it("computes strictly increasing progress steps for meal, weather, and saju tracks", () => {
    const mealSteps = buildOnboardingSteps({
      mode: "first",
      adoptType: "meal",
      needsBirthday: false,
    });
    expect(mealSteps).toEqual(["name", "village", "birth", "type", "species", "petName"]);
    expect(progressForStep(mealSteps, "species")).toEqual({ index: 4, total: 6 });
    expect(progressForStep(mealSteps, "petName")).toEqual({ index: 5, total: 6 });

    const weatherSteps = buildOnboardingSteps({
      mode: "adopt",
      adoptType: "weather",
      needsBirthday: false,
    });
    expect(weatherSteps).toEqual(["type", "species", "location", "petName"]);
    expect(progressForStep(weatherSteps, "location")).toEqual({ index: 2, total: 4 });
    expect(progressForStep(weatherSteps, "petName")).toEqual({ index: 3, total: 4 });

    const sajuSteps = buildOnboardingSteps({
      mode: "adopt",
      adoptType: "saju",
      needsBirthday: true,
    });
    expect(sajuSteps).toEqual(["type", "species", "petName", "birthday"]);
    expect(progressForStep(sajuSteps, "birthday")).toEqual({ index: 3, total: 4 });
  });
});

describe("v4 shell notice FIFO queue", () => {
  it("queues concurrent notices FIFO and advances on dismiss", () => {
    let q = createNoticeQueue<{ id: string; text: string }>();
    q = enqueueNotice(q, { id: "n1", text: "첫 알림" });
    q = enqueueNotice(q, { id: "n2", text: "둘째 알림" });
    q = enqueueNotice(q, { id: "n2", text: "둘째 알림" }); // duplicate ignored
    expect(q.active?.id).toBe("n1");
    expect(q.queued).toHaveLength(1);

    q = dismissActiveNotice(q);
    expect(q.active?.id).toBe("n2");
    expect(q.queued).toHaveLength(0);

    q = dismissActiveNotice(q);
    expect(q.active).toBeNull();
  });
});

describe("v4 saju compat date & profile birth summary", () => {
  it("validates ISO birth dates from native date input cleanly", () => {
    const now = new Date("2026-12-06T03:00:00.000Z");
    expect(parseCompatBirthDate("1997-08-19", now)).toEqual({ ok: true, iso: "1997-08-19" });
    expect(parseCompatBirthDate("1997-02-30", now).ok).toBe(false);
    expect(parseCompatBirthDate("1880-01-01", now).ok).toBe(false);
    expect(parseCompatBirthDate("2030-01-01", now).ok).toBe(false);
  });

  it("formats Profile birth summary preserving calendar, leap month, and minutes", () => {
    expect(
      formatBirthSummary({
        birthDate: "1995-03-14",
        birthTime: "09:05",
        birthHour: 9,
        birthMinute: 5,
        birthCalendar: "solar",
        birthIsLeapMonth: false,
      })
    ).toBe("1995-03-14 양력 09:05");

    expect(
      formatBirthSummary({
        birthDate: "1995-03-14",
        birthTime: null,
        birthHour: null,
        birthMinute: null,
        birthCalendar: "lunar",
        birthIsLeapMonth: true,
      })
    ).toBe("1995-03-14 음력(윤달) 시각 미상");
  });
});

describe("v4 day/night theme and statusLine", () => {
  it("resolves day/night in KST for first screen and home header", () => {
    // 22:00 KST (13:00 UTC) -> night
    expect(resolveTimeThemeForDate(new Date("2026-12-06T13:00:00.000Z"))).toBe("night");
    // 10:00 KST (01:00 UTC) -> day
    expect(resolveTimeThemeForDate(new Date("2026-12-06T01:00:00.000Z"))).toBe("day");
    // 05:30 KST (20:30 UTC prev day) -> night
    expect(resolveTimeThemeForDate(new Date("2026-12-05T20:30:00.000Z"))).toBe("night");
  });

  it("statusLine uses explicit now consistently", () => {
    const line = statusLine(
      "별이",
      {
        petId: 7,
        mood: 64,
        energy: 72,
        routineSlot: "evening",
        location: "observatory",
        nextEvent: null,
        lastContactAt: null,
        contactsToday: 0,
        activity: {
          kind: "stargaze",
          label: "별을 바라보는 중",
          spot: "observatory_scope",
          startedAt: "2026-12-06T12:30:00.000Z",
          endsAt: "2026-12-06T13:30:00.000Z",
          source: "rules",
        },
      },
      new Date("2026-12-06T13:00:00.000Z")
    );
    expect(line).toBe("별을 바라보는 중");
  });
});
