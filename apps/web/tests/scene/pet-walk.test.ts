import { describe, it, expect } from "vitest";
import {
  computeRoomMoveStep,
  findNearestUnblockedPoint,
  isRoomTileBlocked,
  pickInitialRoomPoint,
  pickWalkableRoomPoint,
  type WanderBounds,
} from "@/scene/petBillboard";

function makeRoomBounds(blocked: string[]): WanderBounds {
  return {
    mode: "room",
    minX: -3.35,
    maxX: 3.35,
    minZ: -3.15,
    maxZ: 3.35,
    blockedTiles: new Set(blocked),
  };
}

describe("room pet spawn and blocked-tile walkability", () => {
  it("spawns on an unblocked tile even when central starter tiles (3,2) and (3,3) are blocked", () => {
    const centerBlocked: string[] = [];
    for (let x = 2; x <= 5; x++) {
      for (let z = 2; z <= 5; z++) {
        centerBlocked.push(`${x},${z}`);
      }
    }
    const bounds = makeRoomBounds(centerBlocked);

    for (let i = 0; i < 20; i++) {
      const pt = pickInitialRoomPoint(bounds, () => i / 20);
      expect(isRoomTileBlocked(pt.x, pt.z, bounds)).toBe(false);
    }

    const loveStarter = makeRoomBounds(["3,3", "1,1"]);
    for (let i = 0; i < 20; i++) {
      const pt = pickInitialRoomPoint(loveStarter, () => i / 20);
      expect(isRoomTileBlocked(pt.x, pt.z, loveStarter)).toBe(false);
    }
  });

  it("picks unblocked wander points even when nearly the whole room is full", () => {
    const mostlyBlocked: string[] = [];
    for (let x = 0; x < 8; x++) {
      for (let z = 0; z < 8; z++) {
        if (!(x === 6 && z === 5)) {
          mostlyBlocked.push(`${x},${z}`);
        }
      }
    }
    const bounds = makeRoomBounds(mostlyBlocked);
    const point = pickWalkableRoomPoint(bounds);
    expect(isRoomTileBlocked(point.x, point.z, bounds)).toBe(false);
    expect(Math.round(point.x + 3.5)).toBe(6);
    expect(Math.round(point.z + 3.5)).toBe(5);
  });

  it("allows a pet standing inside a blocked tile to step out toward an unblocked target without trapping", () => {
    const bounds = makeRoomBounds(["3,3", "3,2"]);
    // Pet starts inside blocked tile (3,3) at world (-0.5, -0.5)
    let pos = { x: -0.5, z: -0.5 };
    expect(isRoomTileBlocked(pos.x, pos.z, bounds)).toBe(true);

    const escapeTarget = findNearestUnblockedPoint(pos, bounds);
    expect(isRoomTileBlocked(escapeTarget.x, escapeTarget.z, bounds)).toBe(false);

    // Step repeatedly until reaching the unblocked tile; no step should report blocked=true
    for (let step = 0; step < 12; step++) {
      const next = computeRoomMoveStep(pos, escapeTarget, 0.12, bounds);
      expect(next.blocked).toBe(false);
      pos = { x: next.x, z: next.z };
      if (!isRoomTileBlocked(pos.x, pos.z, bounds)) {
        break;
      }
    }
    expect(isRoomTileBlocked(pos.x, pos.z, bounds)).toBe(false);
  });

  it("still blocks movement from an unblocked tile into a different blocked tile", () => {
    const bounds = makeRoomBounds(["3,3"]);
    // Pet is on unblocked tile (2,3) near border with blocked (3,3)
    const pos = { x: -1.05, z: -0.5 };
    expect(isRoomTileBlocked(pos.x, pos.z, bounds)).toBe(false);

    const next = computeRoomMoveStep(pos, { x: -0.5, z: -0.5 }, 0.15, bounds);
    expect(next.blocked).toBe(true);
    expect(next.x).toBe(pos.x);
    expect(next.z).toBe(pos.z);
  });
});
