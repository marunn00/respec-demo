/**
 * Offline day simulation of the activity selector (no DB): prints what two pets would do
 * from 07:00 to 24:00 KST. Usage: npx tsx scripts/sim-day.ts
 */
import { ACTIVITIES, type Needs } from "../src/lib/life/activity/catalog";
import { applyActivityEffects, decayNeeds } from "../src/lib/life/activity/needs";
import { selectActivity } from "../src/lib/life/activity/selector";
import type { PetActivityKind } from "../src/lib/contracts";

const pets = [
  { id: 1, category: "meal", name: "콩이" },
  { id: 2, category: "saju", name: "별이" },
];
for (const pet of pets) {
  let t = new Date("2026-12-05T07:00:00+09:00").getTime();
  const end = new Date("2026-12-06T00:00:00+09:00").getTime();
  let needs: Needs = { hunger: 55, energy: 85, fun: 60, social: 55 };
  const recent: PetActivityKind[] = [];
  const counts: Record<string, number> = {};
  while (t < end) {
    const s = selectActivity({
      petId: pet.id, category: pet.category, at: new Date(t), needs, recentKinds: recent,
      agendaIntents: [], friendAvailable: true, canDecorate: !recent.includes("decorate"),
    });
    counts[s.kind] = (counts[s.kind] ?? 0) + 1;
    needs = applyActivityEffects(decayNeeds(needs, s.durationMs, s.kind), s.kind);
    recent.unshift(s.kind);
    t += s.durationMs + 60_000;
    if (s.kind === "sleep") break;
  }
  console.log(pet.name, Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${ACTIVITIES[k as PetActivityKind].label.split(" ")[0]}(${k}) ${n}`).join(", "));
}
