import { describe, it, expect, beforeEach } from "vitest";
import { resetDb, prisma } from "../helpers/db";
import { seedDatabase } from "../../prisma/seed";
import { SPECIES_CATALOG, speciesForCategory } from "@/lib/catalog";
import { createPet } from "@/lib/pets";

describe("species catalog", () => {
  it("lists 14 designer species with Korean labels", () => {
    expect(SPECIES_CATALOG).toHaveLength(14);
    expect(new Set(SPECIES_CATALOG.map((s) => s.id)).size).toBe(14);
    expect(SPECIES_CATALOG.find((s) => s.id === "axolotl")?.label).toBe("우파루파");
    expect(SPECIES_CATALOG.find((s) => s.id === "redpanda")?.label).toBe("레서판다");
  });

  it("puts recommended species first per category", () => {
    const saju = speciesForCategory("saju");
    expect(saju[0]).toBe("spirit");
    expect(saju.slice(0, 4)).toEqual(["spirit", "owl", "deer", "axolotl"]);

    const meal = speciesForCategory("meal");
    expect(meal.slice(0, 4)).toEqual(["panda", "koala", "penguin", "puppy"]);

    for (const list of [saju, meal, speciesForCategory("study")]) {
      expect(list).toHaveLength(14);
      expect(new Set(list).size).toBe(14);
    }
  });

  describe("createPet validation", () => {
    beforeEach(async () => {
      await resetDb();
      await seedDatabase();
    });

    it("accepts new v4 species such as panda", async () => {
      const demo = await prisma.user.findUniqueOrThrow({ where: { nickname: "demo" } });
      const pet = await createPet(demo.id, {
        track: "goal",
        category: "study",
        name: "판다 콩이",
        species: "panda",
      });
      expect(pet.species).toBe("panda");
    });
  });
});
