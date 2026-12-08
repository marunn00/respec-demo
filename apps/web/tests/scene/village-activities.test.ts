import { describe, it, expect } from "vitest";
import type { ActivitySpot, PetActivityKind, VillagePetInput } from "@/lib/contracts";
import { buildVillageLayout, findPath, FIXED_VILLAGE_SPOTS, isRoomSpot, isWalkable, resolveVillageSpot } from "@/scene/village/layout";
import { ACTIVITY_PROPS, BASE_POSE, DEFAULT_EMOTE } from "@/scene/village/activities";
import { isInsideActivity } from "@/scene/village/villagePets";

const KINDS: PetActivityKind[] = [
  "sleep", "nap", "cook", "eat", "tidy_home", "decorate", "garden", "water_plants",
  "fish", "read", "stargaze", "stroll", "chat_friend", "visit_friend", "exercise", "daydream",
];
const SPOTS: ActivitySpot[] = [
  "home_door", "kitchen_stove", "garden_bed", "well", "pier", "bench", "plaza_fountain", "observatory_scope",
  "beach", "flower_field", "friend_door", "room:bed", "room:table", "room:stove", "room:desk", "room:center",
];

function pet(id: number, category: VillagePetInput["category"]): VillagePetInput {
  return { id, name: `p${id}`, species: "panda", formStage: 1, category, location: "home", routineSlot: "rest", hasUnread: false };
}

describe("village activity spots", () => {
  it("every fixed spot is a walkable stand tile reachable from the plaza (0, 1 and 2 pets)", () => {
    expect(FIXED_VILLAGE_SPOTS.length).toBe(9);
    for (const pets of [[], [pet(1, "saju")], [pet(1, "saju"), pet(2, "meal")]]) {
      const L = buildVillageLayout(pets);
      for (const spot of FIXED_VILLAGE_SPOTS) {
        const r = resolveVillageSpot(L, spot);
        expect(isWalkable(L, r.stand.x, r.stand.z), spot).toBe(true);
        expect(findPath(L, L.spots.plaza, r.stand).length, spot).toBeGreaterThan(0);
      }
    }
  });

  it("all 16 contract spots resolve; door spots use the given doorsteps; room spots go home", () => {
    const L = buildVillageLayout([pet(1, "saju"), pet(2, "meal")]);
    const own = L.lots.find((l) => l.petId === 1)!.door;
    const friend = L.lots.find((l) => l.petId === 2)!.door;
    for (const s of SPOTS) {
      const r = resolveVillageSpot(L, s, { ownDoor: own, friendDoor: friend });
      expect(isWalkable(L, r.stand.x, r.stand.z), s).toBe(true);
    }
    const home = resolveVillageSpot(L, "home_door", { ownDoor: own });
    expect(Math.abs(home.stand.x - own.x) + Math.abs(home.stand.z - own.z)).toBeLessThanOrEqual(2);
    const visit = resolveVillageSpot(L, "friend_door", { ownDoor: own, friendDoor: friend });
    expect(Math.abs(visit.stand.x - friend.x) + Math.abs(visit.stand.z - friend.z)).toBeLessThanOrEqual(2);
    // the pet faces the door it stands in front of
    expect(visit.face.z).toBeLessThan(visit.stand.z + 0.5);
    expect(resolveVillageSpot(L, "room:bed", { ownDoor: own }).stand).toEqual(home.stand);
  });

  it("unknown spots and friend_door without a friend fall back to the plaza", () => {
    const L = buildVillageLayout([]);
    expect(resolveVillageSpot(L, "nowhere").stand).toEqual(L.spots.plaza);
    expect(resolveVillageSpot(L, "friend_door").stand).toEqual(L.spots.plaza);
  });

  it("the fishing spot is on the pier and the stove spot sits beside the hearth", () => {
    const L = buildVillageLayout([]);
    const fish = resolveVillageSpot(L, "pier");
    expect(L.tiles[fish.stand.z][fish.stand.x]).toBe("bridge");
    const stove = resolveVillageSpot(L, "kitchen_stove");
    expect(Math.hypot(stove.stand.x + 0.5 - stove.face.x, stove.stand.z + 0.5 - stove.face.z)).toBeLessThan(2);
  });
});

describe("activity coverage", () => {
  it("every activity kind has an emote and a pose", () => {
    for (const k of KINDS) {
      expect(DEFAULT_EMOTE[k], k).toBeTruthy();
      expect(BASE_POSE[k], k).toBeTruthy();
    }
    expect(Object.keys(DEFAULT_EMOTE).sort()).toEqual([...KINDS].sort());
  });

  it("hands-on activities carry a prop", () => {
    for (const k of ["cook", "eat", "garden", "water_plants", "fish", "read", "tidy_home"] as PetActivityKind[]) {
      expect(ACTIVITY_PROPS[k]?.length, k).toBeGreaterThan(0);
    }
    expect(ACTIVITY_PROPS.fish).toContain("bobber");
  });

  it("room:* activities keep a pet inside its house in the village (only if it has one)", () => {
    expect(isRoomSpot("room:bed")).toBe(true);
    expect(isInsideActivity({ kind: "sleep", spot: "room:bed" }, true)).toBe(true);
    expect(isInsideActivity({ kind: "sleep", spot: "room:bed" }, false)).toBe(false);
    expect(isInsideActivity({ kind: "fish", spot: "pier" }, true)).toBe(false);
    expect(isInsideActivity(null, true)).toBe(false);
  });
});
