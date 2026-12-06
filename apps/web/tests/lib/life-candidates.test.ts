import { afterEach, expect, it, vi } from "vitest";
import type { Observation } from "@/lib/life/agent/observe";
import { collectTriggers } from "@/lib/life/rules";
import { checkAction } from "@/lib/life/agent/policy";
import * as plan from "@/lib/life/agent/plan";
afterEach(() => vi.restoreAllMocks());
function observation(): Observation {
  const obs: Observation = { petId: 1, userId: 1, nickname: "t", petName: "콩이", category: "meal", track: "goal", species: "panda", archetype: "", minor: false,
    at: "2026-12-06T04:40:00Z", date: "2026-12-06", hhmm: "13:40", minutes: 820, slot: "meal", quiet: false, mood: 70, energy: 70,
    contactsToday: 0, userContactsToday: 0, caps: { pet: 4, user: 6 }, fired: {}, mutedIntents: {}, lastContactAt: null, lastAction: null,
    meal: { hasProfile: true, breakfast: false, lunch: false, dinner: false, waterMl: 0, waterGoalMl: 1500, waterPct: 0, riskAlert: false }, saju: null,
    memories: [], reflections: [], todayMemories: [], recentMessages: [], followups: [], agenda: null, lastSeenAt: null, daysAway: 0, newUserMessage: null, triggers: [] };
  obs.triggers = collectTriggers(obs); return obs;
}
it("offers at most three policy-valid actions plus wait", () => {
  const obs = observation(); const candidates = plan.buildActionCandidates(obs);
  expect(candidates.length).toBeLessThanOrEqual(4);
  expect(candidates.some(c => c.action.tool === "request_photo")).toBe(true);
  for (const c of candidates) expect(checkAction(c.action, obs).ok).toBe(true);
});
it("does not let a model discard a due verified action by choosing wait", () => {
  const candidates = plan.buildActionCandidates(observation());
  expect(candidates.some(c => c.action.tool === "do_nothing")).toBe(false);
});
it("uses the chosen candidate's verified data, never invented model tool arguments", async () => {
  const obs = observation();
  const candidate = plan.buildActionCandidates(obs).find(c => c.action.tool === "request_photo")!;
  const fetcher = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ candidateId: candidate.id }) } }] })));
  const result = await plan.planAction(obs, { localBaseUrl: "http://127.0.0.1:1/v1" });
  expect(result?.action).toEqual(candidate.action); expect(fetcher).toHaveBeenCalledTimes(1);
});
