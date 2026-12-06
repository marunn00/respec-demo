import { expect, it } from "vitest";
import * as initiative from "@/lib/life/initiative";
const at = new Date("2026-12-06T15:00:00+09:00");
const facts = { quiet: false, autonomy: "balanced" as const, petContacts: 0, userContacts: 0, petCap: 4, userCap: 6, lastOwnerContact: null as Date | null, sameIntentUnread: false, safety: false, timeSensitive: false };
it("mediates all delivery outcomes without changing contact caps", () => {
  expect(initiative.chooseInitiative(facts, at).result).toBe("push");
  expect(initiative.chooseInitiative({ ...facts, quiet: true }, at).result).toBe("inbox_only");
  expect(initiative.chooseInitiative({ ...facts, userContacts: 6 }, at).result).toBe("drop");
  expect(initiative.chooseInitiative({ ...facts, sameIntentUnread: true }, at).result).toBe("coalesce");
  expect(initiative.chooseInitiative({ ...facts, lastOwnerContact: new Date(at.getTime() - 10 * 60_000) }, at).result).toBe("defer");
  expect(initiative.chooseInitiative({ ...facts, timeSensitive: true, lastOwnerContact: new Date(at.getTime() - 10 * 60_000) }, at).result).toBe("inbox_only");
});
