import { describe, it, expect } from "vitest";
import { cupsOf, farSideDir, planPathToFurniture, spriteKindForFood } from "@/scene/mealScene";
import { FOOD_CATALOG } from "@/lib/meal/foods";

const tile = (i: number) => i - 3.5;

describe("pet path to furniture (8x8 BFS)", () => {
  it("walks around furniture and stops in front of the dispenser", () => {
    // 디스펜서 (6,1), 정면 +z → (6,2). 사이에 벽처럼 놓인 가구 (3,1)~(3,4)
    const blocked = new Set(["6,1", "3,1", "3,2", "3,3", "3,4"]);
    const path = planPathToFurniture({ x: tile(1), z: tile(2) }, { gx: 6, gz: 1 }, blocked, [0, 1]);
    expect(path).not.toBeNull();
    const wps = path!.waypoints;
    // 막힌 타일을 지나지 않는다
    for (const w of wps.slice(0, -1)) {
      const k = `${Math.floor(w.x + 4)},${Math.floor(w.z + 4)}`;
      expect(blocked.has(k)).toBe(false);
    }
    // 마지막은 정면 칸(6,2)에서 디스펜서 쪽으로 붙어 선 지점
    const last = wps[wps.length - 1];
    expect(Math.floor(last.x + 4)).toBe(6);
    expect(Math.floor(last.z + 4)).toBe(2);
    expect(last.z).toBeLessThan(tile(2));
    expect(path!.face).toEqual({ x: tile(6), z: tile(1) });
  });

  it("uses another side when the front is blocked, and returns null when boxed in", () => {
    const side = planPathToFurniture({ x: tile(0), z: tile(0) }, { gx: 3, gz: 3 }, new Set(["3,3", "3,4"]), [0, 1]);
    expect(side).not.toBeNull();
    const boxed = planPathToFurniture({ x: tile(0), z: tile(0) }, { gx: 3, gz: 3 }, new Set(["3,3", "3,4", "4,3", "2,3", "3,2"]));
    expect(boxed).toBeNull();
  });
});

describe("pixel food sprites", () => {
  it("every catalog food gets a specific sprite, not the generic plate", () => {
    const generic = FOOD_CATALOG.filter((f) => spriteKindForFood(f.name) === "plate").map((f) => f.name);
    expect(generic).toEqual([]);
  });

  it("specific names win over general ones", () => {
    expect(spriteKindForFood("삼각김밥")).toBe("onigiri");
    expect(spriteKindForFood("김밥(1줄)")).toBe("kimbap");
    expect(spriteKindForFood("감자칩")).toBe("chips");
    expect(spriteKindForFood("오트밀(우유)")).toBe("rice");
    expect(spriteKindForFood("바나나우유")).toBe("milk");
    expect(spriteKindForFood("깍두기")).toBe("kimchi");
    expect(spriteKindForFood("처음 보는 음식")).toBe("plate");
  });
});

describe("water gauge cups", () => {
  it("counts cups by the user's cup size", () => {
    expect(cupsOf({ ml: 600, goalMl: 1900, cupMl: 250 })).toEqual({ done: 2, goal: 8 });
    expect(cupsOf({ ml: 2000, goalMl: 1900, cupMl: 250 })).toEqual({ done: 8, goal: 8 });
  });
});

describe("eating seat", () => {
  it("sits on the far side of the table from the camera", () => {
    expect(farSideDir({ x: 0, z: 0 }, { x: 0, z: 10 })).toEqual([0, -1]);
    expect(farSideDir({ x: 0, z: 0 }, { x: -9, z: 2 })).toEqual([1, 0]);
  });
});
