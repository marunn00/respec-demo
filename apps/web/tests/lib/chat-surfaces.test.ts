import { expect, it } from "vitest";
import { sajuSurface, weatherSurface, outingSurface, mealDraftSurface, mealEntrySurface, commitmentSurface, contextSuggestions } from "@/lib/chat/surfaces";
import type { ChatSurfaceDto } from "@/lib/contracts";
import { computeDailyFortune, computeFourPillars } from "@/lib/saju";
import { makeBundle } from "../helpers/weather";
import { kstInstant } from "@/lib/life/clock";
import { toDraftItems } from "@/lib/meal/ai";
const at = kstInstant("2026-12-05", "10:00");
function valid(s: ChatSurfaceDto) {
  const ids = new Set(s.components.map(c => c.id));
  expect(ids.has(s.root)).toBe(true);
  expect(ids.size).toBe(s.components.length);
  for (const c of s.components) if ("children" in c) c.children.forEach(id => expect(ids.has(id)).toBe(true));
  expect(JSON.stringify(s)).not.toMatch(/function\s*\(|<script|https?:/);
}
it("saju uses the requested day's computed facts, including caution and navigation", () => {
  const fortune = computeDailyFortune(computeFourPillars("2000-01-01", null), "2026-12-06");
  const s = sajuSurface({ id: "s", fortune, focus: "책상 정리", caution: "서두르지 말자.", offset: 1, mode: "caution" });
  valid(s);
  expect(JSON.stringify(s)).toContain("2026-12-06");
  expect(JSON.stringify(s)).toContain(fortune.dayPillar);
  expect(JSON.stringify(s)).toContain("서두르지 말자.");
  expect(s.components.some(c => c.type === "Chips" && c.options.some(o => o.action.name === "show_day"))).toBe(true);
});
it("weather shows a real 12-hour timeline and outfit, without making up absent forecasts", () => {
  const f = { locationName: "서울", outingTime: "08:30", stale: false, bundle: makeBundle() };
  const s = weatherSurface("w", f, at);
  valid(s);
  const t = s.components.find(c => c.type === "Timeline");
  expect(t?.type === "Timeline" && t.items).toHaveLength(4);
  expect(JSON.stringify(s)).toContain(String(f.bundle.current.temperatureC));
  const missing = weatherSurface("x", { ...f, bundle: { ...f.bundle, hourly: [], daily: [] } }, at);
  expect(missing.components.some(c => c.type === "Timeline")).toBe(false);
  expect(JSON.stringify(missing)).not.toContain("0%");
  valid(outingSurface("o", f, at));
});
it("meal binds each portion and slot, offers save/fix/water, and redacts kcal for minors", () => {
  const draft = { slot: "lunch" as const, items: toDraftItems([{ code: "F01", portion: 1, sure: true }]), unmatched: [], source: "template" as const };
  const adult = mealDraftSurface("m", draft, { minor: false, showKcal: true, petId: 1 });
  const minor = mealDraftSurface("n", draft, { minor: true, showKcal: true, petId: 1 });
  valid(adult); valid(minor);
  expect(adult.data).toMatchObject({ slot: "lunch", portion_0: 1 });
  expect(adult.components.some(c => c.type === "Stepper" && c.bind === "portion_0" && c.min === .5 && c.max === 2)).toBe(true);
  expect(JSON.stringify(adult)).toContain("kcal");
  expect(JSON.stringify(minor)).not.toMatch(/kcal|칼로리|열량/i);
  expect(adult.components.filter(c => c.type === "Button").map(c => c.type === "Button" && c.action.name)).toEqual(expect.arrayContaining(["submit", "open_sheet", "log_water"]));
  valid(mealEntrySurface("e", 1, "lunch"));
});
it("commitment offers only real progress and actions on the owner's actual promise", () => {
  const s = commitmentSurface("c", { id: 3, petId: 1, title: "점심 기록", goal: null, windowStart: kstInstant("2026-12-05", "00:00").toISOString(), windowEnd: kstInstant("2026-12-08", "00:00").toISOString(), status: "proposed", progress: { done: 1, target: 3 }, nextCheckAt: null, evidence: null, createdAt: at.toISOString(), acceptedAt: null });
  valid(s);
  expect(JSON.stringify(s)).toContain("1 / 3");
  expect(JSON.stringify(s)).toContain("2026-12-05 ~ 2026-12-07");
  expect(s.components.filter(c => c.type === "Button")).toHaveLength(3);
});
it("every category gets two or three relevant context chips", () => {
  for (const category of ["saju", "weather", "meal", "study"]) {
    const chips = contextSuggestions(category, "chat", 1);
    expect(chips.length).toBeGreaterThanOrEqual(2); expect(chips.length).toBeLessThanOrEqual(3);
    for (const chip of chips) { expect(chip.label.length).toBeLessThan(18); expect(chip.action.name).toBeTruthy(); }
  }
});
