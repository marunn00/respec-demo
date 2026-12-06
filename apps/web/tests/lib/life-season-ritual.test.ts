import { beforeEach, expect, it } from "vitest";
import { prisma, resetDb } from "../helpers/db";
import { observe } from "@/lib/life/agent/observe";
import { evaluatePet } from "@/lib/life/engine";
import { getSeasonNow } from "@/lib/calendar/solarTerms";
import { kstDateKey, kstInstant, shiftKstDate } from "@/lib/life/clock";
import { collectTriggers, ruleActionFor, GUILT_WORDS_RE } from "@/lib/life/rules";
import { checkAction } from "@/lib/life/agent/policy";
let seq = 0;
beforeEach(resetDb);
const instant = (date: string, time = "19:00") => kstInstant(date, time);
async function pet() { return prisma.pet.create({ data: { user: { create: { nickname: `season_${++seq}`, birthYear: 2000 } }, name: "구름이", category: "weather", track: "life", species: "spirit", genomeJson: "{}" } }); }

it("greets only on the solar term's real start day, once with a decision receipt", async () => {
  const p = await pet();
  const start = new Date(getSeasonNow(instant("2026-12-06")).nextSolarTerm.startsAt);
  const at = new Date(Math.max(start.getTime(), instant(kstDateKey(start), "10:00").getTime()));
  const obs = (await observe(p.id, at))!;
  expect(obs.triggers.some(t => t.rule === "seasonal_term")).toBe(true);
  await evaluatePet(p.id, at, { useLlm: false });
  await evaluatePet(p.id, at, { useLlm: false });
  expect(await prisma.agentEvent.count({ where: { petId: p.id, intent: "seasonal_term", result: { in: ["sent", "inbox_only"] } } })).toBe(1);
  expect((await observe(p.id, instant(shiftKstDate(kstDateKey(start), 1), "10:00")))!.triggers.some(t => t.rule === "seasonal_term")).toBe(false);
});

it("nudges one owner at most once in the evening and skips the next day across pets", async () => {
  const p = await pet();
  const q = await prisma.pet.create({ data: { userId: p.userId, name: "별이", category: "study", track: "goal", species: "spirit", genomeJson: "{}" } });
  const first = instant("2026-12-09");
  const obs = (await observe(p.id, first))!;
  const t = obs.triggers.find(t => t.rule === "ritual_gentle_nudge")!;
  expect(t).toBeTruthy();
  const action = ruleActionFor(t, obs)!;
  expect(action.text).not.toMatch(GUILT_WORDS_RE);
  expect(checkAction(action, obs).ok).toBe(true);
  await evaluatePet(p.id, first, { useLlm: false });
  expect((await observe(q.id, first))!.triggers.some(t => t.rule === "ritual_gentle_nudge")).toBe(false);
  expect((await observe(q.id, instant("2026-12-10")))!.triggers.some(t => t.rule === "ritual_gentle_nudge")).toBe(false);
  expect((await observe(q.id, instant("2026-12-11")))!.triggers.some(t => t.rule === "ritual_gentle_nudge")).toBe(true);
});

it("respects lit lamps, caps, quiet hours and muted intents", async () => {
  const p = await pet();
  const at = instant("2026-12-09");
  await prisma.dailyRitualProgress.create({ data: { userId: p.userId, date: "2026-12-09", talkDone: true } });
  const obs = (await observe(p.id, at))!;
  expect(obs.triggers.some(t => t.rule === "ritual_gentle_nudge")).toBe(false);
  await prisma.dailyRitualProgress.deleteMany({ where: { userId: p.userId } });
  const empty = (await observe(p.id, at))!;
  const t = empty.triggers.find(t => t.rule === "ritual_gentle_nudge")!;
  expect(checkAction(ruleActionFor(t, empty)!, { ...empty, userContactsToday: 6 }).ok).toBe(false);
  expect(checkAction(ruleActionFor(t, empty)!, { ...empty, quiet: true })).toMatchObject({ push: false });
  expect(collectTriggers({ ...empty, mutedIntents: { ritual_gentle_nudge: instant("2026-12-10").toISOString() } }).some(t => t.rule === "ritual_gentle_nudge")).toBe(false);
});
