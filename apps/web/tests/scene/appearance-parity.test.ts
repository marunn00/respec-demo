import { describe, it, expect } from "vitest";
import type { VillagePetInput } from "@/lib/contracts";
import { buildVillageLayout, isWalkable } from "@/scene/village/layout";
import { worldToTile } from "@/scene/village/terrain";
import {
  findWalkableSlotPos,
  genomeFromInput,
  parseTraitsFromInput,
  wearablesFromInput,
} from "@/scene/village/villagePets";
import { motionDeform } from "@/scene/petMotion";
import type { WanderBounds } from "@/scene/petBillboard";
import * as THREE from "three";
import { PetActor } from "@/scene/petBillboard";
import type { TextureRegistry } from "@/scene/textures";

const MOCK_TEXTURES = {
  getMaterialTexture: () => new THREE.Texture(),
} as unknown as TextureRegistry;

describe("appearance parity and village pet motion fixes", () => {
  it("maps contracts genome (paletteId, rarity, traits[]) and wearables faithfully", () => {
    const input: VillagePetInput = {
      id: 11,
      name: "별이",
      species: "spirit",
      formStage: 2,
      category: "saju",
      location: "observatory",
      routineSlot: "evening",
      hasUnread: false,
      genome: {
        paletteId: "aurora",
        rarity: "shiny",
        traits: ["halo_crown", "wing_2", "mystic", "starlight", "tailBack:ribbon_2"],
      },
      wearables: {
        head: "hat_beret",
        face: "glasses_round",
        back: "cape_star",
      },
      bondLevel: 9,
    };

    const g = genomeFromInput(input);
    const w = wearablesFromInput(input);

    expect(g.species).toBe("spirit");
    expect(g.formStage).toBe(2);
    expect(g.paletteId).toBe("aurora");
    expect(g.rarity).toBe("shiny");
    expect(g.traits).toEqual({
      headGear: "halo_crown",
      tailBack: "ribbon_2",
      auraWing: "wing_2",
      eyes: "mystic",
      effect: "starlight",
    });
    expect(w).toEqual({
      head: "hat_beret",
      face: "glasses_round",
      back: "cape_star",
    });

    // Empty / invalid fields safely default without crashing
    const parsedInvalid = parseTraitsFromInput(["unknown_x", "effect:aurora"]);
    expect(parsedInvalid.effect).toBe("aurora");
    expect(parsedInvalid.headGear).toBe("none");
  });

  it("guarantees walkable slot offsets around fountain and houses", () => {
    const L = buildVillageLayout([
      {
        id: 1,
        name: "a",
        species: "fox",
        formStage: 1,
        category: "study",
        location: "plaza",
        routineSlot: "morning",
        hasUnread: false,
      },
    ]);
    // Plaza stand tile is adjacent to central fountain; every slot must land on a walkable tile
    for (let slot = 0; slot < 8; slot++) {
      const pos = findWalkableSlotPos(L, L.spots.plaza, slot);
      const t = worldToTile(pos.x, pos.z);
      expect(isWalkable(L, t.x, t.z), `slot ${slot} -> (${t.x},${t.z})`).toBe(true);
    }
  });

  it("restores whole-pixel nod and squash deformations for eat/drink scripts", () => {
    const d = motionDeform({
      state: "talk",
      frameIndex: 0,
      hopPhase: 0,
      rel: 0,
      t: 1,
      reducedMotion: false,
      nod: 0.85,
    });
    expect(d.squash).toBe(-1);
    expect(d.wobY).toBeLessThanOrEqual(-1);
    expect(Number.isInteger(d.wobY)).toBe(true);
  });

  it("peer separation never pushes a pet onto blocked tiles via canStand", () => {
    const blocked = new Set(["4,3", "3,3", "2,3"]);
    const bounds: WanderBounds = {
      mode: "room",
      minX: -3.5,
      maxX: 3.5,
      minZ: -3.5,
      maxZ: 3.5,
      blockedTiles: blocked,
      canStand: (wx, wz) => !blocked.has(`${Math.floor(wx + 4)},${Math.floor(wz + 4)}`),
    };

    const g = genomeFromInput({
      species: "fox",
      formStage: 1,
      category: "custom",
    });
    const w = wearablesFromInput({ wearables: null });
    const a = new PetActor({ id: 1, name: "a", genome: g, wearables: w }, MOCK_TEXTURES, 0, 2, bounds);
    const b = new PetActor({ id: 2, name: "b", genome: g, wearables: w }, MOCK_TEXTURES, 1, 2, bounds);
    a.wander = false;
    b.wander = false;
    // Put a on walkable tile (3,4) -> world (-0.5, 0.5), b just south at (-0.5, 0.8) pushing a north toward blocked (3,3) (z in [-1, 0])
    a.group.position.set(-0.5, 0, 0.12);
    b.group.position.set(-0.5, 0, 0.4);
    for (let i = 0; i < 20; i++) {
      a.update(0.05, 0, bounds, "day", [a, b]);
    }
    const tx = Math.floor(a.group.position.x + 4);
    const tz = Math.floor(a.group.position.z + 4);
    expect(blocked.has(`${tx},${tz}`)).toBe(false);

    a.dispose();
    b.dispose();
  });
});
