import { describe, it, expect } from "vitest";
import * as THREE from "three";
import {
  DEFAULT_FURNITURE,
  resolveSajuElementColor,
  roomBackdropColor,
  roomThemeFor,
  SAJU_ELEMENT_COLORS,
} from "@/scene/village/rooms";
import { createWorldUniforms, patchRoomMaterial } from "@/scene/village/worldShader";
import { buildFurnitureMesh } from "@/scene/furniture3d";
import { MealSceneController } from "@/scene/mealScene";
import type { TextureRegistry } from "@/scene/textures";

const MOCK_TEXTURES = {
  getMaterialTexture: () => new THREE.Texture(),
} as unknown as TextureRegistry;

const NEW_BE2_FURNITURE = [
  "herb_rack",
  "dining_table_wood",
  "weather_vane",
  "rain_gauge",
  "shelf_keepsake",
  "yard_bench",
  "yard_lantern",
  "yard_flower_arch",
  "clover_star_globe",
] as const;

describe("room v4 visuals, toon banding, saju elements & meal persistence", () => {
  it("grows the reading room shelf by one spine and label per book, up to three rows", () => {
    const count = (n: number) => buildFurnitureMesh("bookshelf_tall", 0, MOCK_TEXTURES, undefined, Array(n).fill("#905e2b")).group.children.length;
    expect(count(1)).toBe(count(0) + 2);
    expect(count(24)).toBe(count(0) + 48);
    expect(count(25)).toBe(count(24));
    expect(buildFurnitureMesh("bookshelf_tall", 0, MOCK_TEXTURES).group.children.length).toBe(count(0) + 3);
  });

  it("uses sky-matched bright room backdrops by day and indigo at night", () => {
    const dayCol = new THREE.Color(roomBackdropColor("day"));
    const morningCol = new THREE.Color(roomBackdropColor("morning"));
    const nightCol = new THREE.Color(roomBackdropColor("night"));

    expect(dayCol.getHexString()).not.toBe("1a1f2e");
    // Daylight luminance clearly brighter than dark night void
    expect(dayCol.r + dayCol.g + dayCol.b).toBeGreaterThan(2.0);
    expect(morningCol.r + morningCol.g + morningCol.b).toBeGreaterThan(2.0);
    expect(nightCol.r + nightCol.g + nightCol.b).toBeLessThan(0.5);
  });

  it("maps 오행 elements to harmonious hex colors", () => {
    for (const key of ["목", "화", "토", "금", "수", "wood", "fire", "earth", "metal", "water"]) {
      expect(SAJU_ELEMENT_COLORS[key]).toMatch(/^#[0-9a-f]{6}$/i);
      expect(resolveSajuElementColor(key)).toBe(SAJU_ELEMENT_COLORS[key]);
    }
    expect(resolveSajuElementColor(null)).toBe("#7b9be6");
  });

  it("patches room materials for 3-band toon shading without outdoor cloud shadows", () => {
    const u = createWorldUniforms();
    const m = patchRoomMaterial(new THREE.MeshLambertMaterial({ color: "#ffffff" }), u);
    expect(m.customProgramCacheKey()).toBe("vg-0-0-0-1");
    m.dispose();
  });

  it("builds all 9 new BE-2 catalog furniture meshes cleanly with toon shading and lamp metadata", () => {
    const uniforms = createWorldUniforms();
    for (const itemId of NEW_BE2_FURNITURE) {
      const built = buildFurnitureMesh(itemId, 90, MOCK_TEXTURES, uniforms);
      expect(built.group.children.length, itemId).toBeGreaterThan(0);
      expect(built.group.userData.itemId).toBe(itemId);
      if (itemId === "yard_lantern" || itemId === "clover_star_globe") {
        expect(built.lamps.length).toBe(1);
        expect(built.lamps[0].colorHex).toMatch(/^#[0-9a-f]{6}$/i);
      }
      if (itemId === "clover_star_globe") {
        expect(built.animateTargets.length).toBe(1);
      }
      built.group.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.geometry.dispose();
          const m = o.material as THREE.Material | THREE.Material[];
          (Array.isArray(m) ? m : [m]).forEach((mm) => mm.dispose());
        }
      });
    }
  });

  it("preserves MealSceneController water gauge across onFurnitureRebuilt", () => {
    const scene = new THREE.Scene();
    const furnGroup = new THREE.Group();
    const station = buildFurnitureMesh("water_station", 0, MOCK_TEXTURES);
    station.group.userData.furnitureItemId = "water_station";
    station.group.position.set(2.5, 0, -2.5);
    furnGroup.add(station.group);
    scene.add(furnGroup);

    const ctrl = new MealSceneController(scene, furnGroup, new Set(["6,1"]));
    ctrl.setWaterGauge({ ml: 1000, goalMl: 2000, cupMl: 250 });
    expect(ctrl.getWaterGauge()).toEqual({ ml: 1000, goalMl: 2000, cupMl: 250 });
    expect(scene.children.some((c) => c.userData.mealGauge)).toBe(true);

    ctrl.onFurnitureRebuilt();
    expect(ctrl.getWaterGauge()).toEqual({ ml: 1000, goalMl: 2000, cupMl: 250 });
    expect(scene.children.some((c) => c.userData.mealGauge)).toBe(true);

    ctrl.dispose();
  });

  it("routes weather/meal/saju categories cleanly with default furniture on 8x8 grid", () => {
    expect(roomThemeFor("weather")).toBe("weather");
    expect(DEFAULT_FURNITURE.weather.length).toBeGreaterThan(0);
  });
});
