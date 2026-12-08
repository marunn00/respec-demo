import { describe, it, expect, vi } from "vitest";
import { computeEdgeAutoPan, computeTwoFingerPanWorld, routeDecorSound } from "@/scene/village/VillageApi";

describe("v4.1 Decor Studio helpers: sound routing, edge auto-pan & two-finger pan", () => {
  it("routes RoomWorld onSound tags to CozyAudio methods cleanly", () => {
    const audio = {
      playPickup: vi.fn(),
      playPlace: vi.fn(),
      playRotate: vi.fn(),
      playInvalid: vi.fn(),
      playPop: vi.fn(),
    };

    routeDecorSound(audio, "pickup");
    routeDecorSound(audio, "rotate");
    routeDecorSound(audio, "invalid");
    routeDecorSound(audio, "place:crystal_orb");
    routeDecorSound(audio, "place", "bed_cozy");
    routeDecorSound(audio, "stone");
    routeDecorSound(audio, "select");

    expect(audio.playPickup).toHaveBeenCalledTimes(1);
    expect(audio.playRotate).toHaveBeenCalledTimes(1);
    expect(audio.playInvalid).toHaveBeenCalledTimes(1);
    expect(audio.playPlace).toHaveBeenNthCalledWith(1, "crystal_orb");
    expect(audio.playPlace).toHaveBeenNthCalledWith(2, "bed_cozy");
    expect(audio.playPlace).toHaveBeenNthCalledWith(3, "stone");
    expect(audio.playPop).toHaveBeenCalledTimes(1);
  });

  it("computeEdgeAutoPan stays zero in safe center, respects insets, ramps smoothly near edges, and disables under reducedMotion", () => {
    const insets = { top: 48, right: 0, bottom: 180, left: 0 };

    // Center of visible viewport (390x844 with bottom drawer inset 180)
    expect(computeEdgeAutoPan(195, 320, 390, 844, insets, 4.2, false)).toEqual({ vx: 0, vz: 0 });

    // Near right edge ramps +vx; near top inset edge ramps -vz; near bottom inset (844 - 180 = 664) ramps +vz
    const nearRight = computeEdgeAutoPan(382, 320, 390, 844, insets, 4.2, false);
    expect(nearRight.vx).toBeGreaterThan(2.5);
    expect(nearRight.vz).toBe(0);

    const nearLeft = computeEdgeAutoPan(8, 320, 390, 844, insets, 4.2, false);
    expect(nearLeft.vx).toBeLessThan(-2.5);

    const nearBottomInset = computeEdgeAutoPan(195, 658, 390, 844, insets, 4.2, false);
    expect(nearBottomInset.vz).toBeGreaterThan(2.5);

    const nearTopInset = computeEdgeAutoPan(195, 52, 390, 844, insets, 4.2, false);
    expect(nearTopInset.vz).toBeLessThan(-2.5);

    // Outside canvas or reducedMotion disables auto-pan
    expect(computeEdgeAutoPan(-10, 320, 390, 844, insets, 4.2, false)).toEqual({ vx: 0, vz: 0 });
    expect(computeEdgeAutoPan(382, 658, 390, 844, insets, 4.2, true)).toEqual({ vx: 0, vz: 0 });
  });

  it("computeTwoFingerPanWorld maps two-finger midpoint deltas onto the ground plane across yaw angles", () => {
    const pitch = (48 * Math.PI) / 180;
    const p0 = computeTwoFingerPanWorld(40, -30, 12, 0, pitch, 800);
    expect(p0.dx).toBeLessThan(0); // dragging right pulls camera left
    expect(p0.dz).toBeGreaterThan(0); // dragging up pulls camera forward (+z)

    // 90-degree rotated camera swaps local axes cleanly
    const p90 = computeTwoFingerPanWorld(40, 0, 12, Math.PI / 2, pitch, 800);
    expect(Math.abs(p90.dx)).toBeLessThan(1e-6);
    expect(p90.dz).toBeGreaterThan(0);
  });
});
