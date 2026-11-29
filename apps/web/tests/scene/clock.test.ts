import { describe, it, expect } from "vitest";
import * as THREE from "three";
import { resolveLightingState } from "@/scene/clock";
import {
  computePetEmissiveIntensity,
  createPetBillboardMaterial,
} from "@/scene/petBillboard";

describe("real-time 2.5D lighting clock", () => {
  it("classifies morning, day, sunset, and night periods accurately", () => {
    expect(resolveLightingState(new Date(2026, 10, 30, 8, 30)).period).toBe("morning");
    expect(resolveLightingState(new Date(2026, 10, 30, 14, 0)).period).toBe("day");
    expect(resolveLightingState(new Date(2026, 10, 30, 18, 15)).period).toBe("sunset");
    expect(resolveLightingState(new Date(2026, 10, 30, 22, 0)).period).toBe("night");
  });

  it("handles exact non-midnight period boundary transitions cleanly", () => {
    expect(resolveLightingState(new Date(2026, 10, 30, 5, 59)).period).toBe("night");
    expect(resolveLightingState(new Date(2026, 10, 30, 6, 0)).period).toBe("morning");
    expect(resolveLightingState(new Date(2026, 10, 30, 10, 59)).period).toBe("morning");
    expect(resolveLightingState(new Date(2026, 10, 30, 11, 0)).period).toBe("day");
    expect(resolveLightingState(new Date(2026, 10, 30, 16, 59)).period).toBe("day");
    expect(resolveLightingState(new Date(2026, 10, 30, 17, 0)).period).toBe("sunset");
    expect(resolveLightingState(new Date(2026, 10, 30, 19, 59)).period).toBe("sunset");
    expect(resolveLightingState(new Date(2026, 10, 30, 20, 0)).period).toBe("night");

    // Lights turn on only during night, off during morning/day/sunset
    expect(resolveLightingState(new Date(2026, 10, 30, 6, 0)).lightsOn).toBe(false);
    expect(resolveLightingState(new Date(2026, 10, 30, 12, 0)).lightsOn).toBe(false);
    expect(resolveLightingState(new Date(2026, 10, 30, 18, 30)).lightsOn).toBe(false);
    expect(resolveLightingState(new Date(2026, 10, 30, 20, 0)).lightsOn).toBe(true);
  });

  it("wraps smoothly across midnight 23:59 -> 00:01 with lightsOn true and no NaN", () => {
    const a = resolveLightingState(new Date(2026, 10, 30, 23, 59));
    const b = resolveLightingState(new Date(2026, 11, 1, 0, 1));
    expect(a.period).toBe("night");
    expect(b.period).toBe("night");
    expect(a.lightsOn).toBe(true);
    expect(b.lightsOn).toBe(true);
    expect(Math.abs(a.sunIntensity - b.sunIntensity)).toBeLessThan(0.05);
    expect(Math.abs(a.ambientIntensity - b.ambientIntensity)).toBeLessThan(0.05);
    expect(Math.abs(a.windowGlow - b.windowGlow)).toBeLessThan(0.05);
    expect(Number.isFinite(b.sunPosition[0])).toBe(true);
    expect(Number.isFinite(b.sunPosition[1])).toBe(true);
    expect(Number.isFinite(b.sunPosition[2])).toBe(true);
    expect(Math.abs(a.sunPosition[0] - b.sunPosition[0])).toBeLessThan(0.25);
  });

  it("supports demo time preview override and realtime mode", () => {
    const noon = new Date(2026, 10, 30, 13, 0);
    const nightOverridden = resolveLightingState(noon, "night");
    expect(nightOverridden.period).toBe("night");
    expect(nightOverridden.lightsOn).toBe(true);

    const morningOverridden = resolveLightingState(noon, "morning");
    expect(morningOverridden.period).toBe("morning");
    expect(morningOverridden.lightsOn).toBe(false);

    const sunsetOverridden = resolveLightingState(noon, "sunset");
    expect(sunsetOverridden.period).toBe("sunset");
    expect(sunsetOverridden.lightsOn).toBe(false);
    expect(sunsetOverridden.windowGlow).toBeGreaterThan(0.4);

    const realtime = resolveLightingState(noon, "realtime");
    expect(realtime.period).toBe("day");
    expect(realtime.lightsOn).toBe(false);
  });

  it("guards against invalid Date inputs without producing NaN", () => {
    const invalid = resolveLightingState(new Date("not-a-real-date"));
    expect(["morning", "day", "sunset", "night"]).toContain(invalid.period);
    expect(Number.isFinite(invalid.sunIntensity)).toBe(true);
    expect(Number.isFinite(invalid.ambientIntensity)).toBe(true);
    expect(Number.isFinite(invalid.windowGlow)).toBe(true);
    expect(invalid.sunPosition.every((n) => Number.isFinite(n))).toBe(true);
    expect(invalid.sunColor).toMatch(/^#[0-9a-f]{6}$/i);
    expect(invalid.ambientColor).toMatch(/^#[0-9a-f]{6}$/i);
    expect(invalid.skyColor).toMatch(/^#[0-9a-f]{6}$/i);
  });
});

describe("pet billboard emissive readability in night mode and hub", () => {
  it("uses sprite texture as emissiveMap with white emissive tint and alphaTest=0.5", () => {
    const dummyTex = new THREE.Texture();
    const mat = createPetBillboardMaterial(dummyTex, "night", "room");

    expect(mat.map).toBe(dummyTex);
    expect(mat.emissiveMap).toBe(dummyTex);
    expect(mat.emissive.getHexString()).toBe("ffffff");
    expect(mat.alphaTest).toBe(0.5);
    expect(mat.transparent).toBe(false);
    expect(mat.emissiveIntensity).toBeGreaterThanOrEqual(0.35);
    mat.dispose();
    dummyTex.dispose();
  });

  it("scales emissiveIntensity for night, sunset/hub, and morning/day lighting", () => {
    expect(computePetEmissiveIntensity("night", "room")).toBeGreaterThanOrEqual(0.35);
    expect(computePetEmissiveIntensity("night", "hub")).toBeGreaterThanOrEqual(0.38);
    expect(computePetEmissiveIntensity("sunset", "hub")).toBeGreaterThanOrEqual(0.2);
    expect(computePetEmissiveIntensity("day", "room")).toBeGreaterThanOrEqual(0.12);
    expect(computePetEmissiveIntensity("day", "room")).toBeLessThan(0.2);
  });
});
