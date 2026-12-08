import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  MEAL_STATUS_COPY,
  sanitizeVisionMessage,
  scaleNutrition,
  visibleMealTabs,
} from "@/components/meal/mealModel";
import { TokenNutrientRadar, TokenWeightChart } from "@/components/meal/MealCharts";
import type { RadarAxisDto } from "@/lib/apiClient";

describe("fe1c native MealSheet models & charts", () => {
  it("hides weight tab for minors and exposes 오늘/주간/물/체중 for adults", () => {
    expect(visibleMealTabs(true).map((t) => t.id)).toEqual(["today", "week", "water"]);
    expect(visibleMealTabs(false).map((t) => t.id)).toEqual(["today", "week", "water", "weight"]);
  });

  it("sanitizes vision messages without exposing internal terms", () => {
    const errors = ["ollama_unreachable", "model_missing", "no_vision", "timeout", "bad_output", null] as const;
    for (const err of errors) {
      const msg = sanitizeVisionMessage(err);
      expect(msg.length).toBeGreaterThan(5);
      expect(msg).not.toMatch(/Ollama|gemma|LLM|비전 모델|사진 인식 점검|터미널/i);
    }
    expect(MEAL_STATUS_COPY.in).toBeTruthy();
  });

  it("scales food nutrition cleanly by portion", () => {
    const n = scaleNutrition(
      { code: "rice", name: "쌀밥", portion: 1, grams: 210, kcal: 300, carbG: 65, proteinG: 5.5, fatG: 0.6, sugarG: 0, sodiumMg: 10 },
      0.5
    );
    expect(n).toMatchObject({ grams: 105, kcal: 150, carbG: 32.5, proteinG: 2.8 });
  });

  it("renders token-based SVG radar and weight charts without dark hardcoded colors", () => {
    const axes: RadarAxisDto[] = [
      { key: "carb", label: "탄수화물", value: 120, unit: "g", ref: 200, kind: "range", pct: 60, band: [55, 65] },
      { key: "protein", label: "단백질", value: 55, unit: "g", ref: 60, kind: "range", pct: 92, band: [7, 20] },
      { key: "fat", label: "지방", value: 30, unit: "g", ref: 45, kind: "range", pct: 67, band: [15, 30] },
      { key: "sugar", label: "당류", value: 40, unit: "g", ref: 35, kind: "limit", pct: 114, band: null },
      { key: "sodium", label: "나트륨", value: 900, unit: "mg", ref: 2000, kind: "limit", pct: 45, band: null },
      { key: "water", label: "물", value: 1200, unit: "mL", ref: 2000, kind: "goal", pct: 60, band: null },
    ];
    const radarHtml = renderToStaticMarkup(React.createElement(TokenNutrientRadar, { axes }));
    expect(radarHtml).toContain("var(--ink)");
    expect(radarHtml).toContain("var(--muted)");
    expect(radarHtml).toContain("var(--brand)");
    expect(radarHtml).not.toContain("#c9d1dc");
    expect(radarHtml).not.toContain("#93a0b4");

    const weightHtml = renderToStaticMarkup(
      React.createElement(TokenWeightChart, {
        series: [
          { date: "2026-12-01", kg: 64.2, trend: 64.2 },
          { date: "2026-12-02", kg: 63.8, trend: 64.0 },
        ],
      })
    );
    expect(weightHtml).toContain("var(--brand)");
    expect(weightHtml).toContain("var(--muted)");
    expect(weightHtml).not.toContain("#c9d1dc");
    expect(weightHtml).not.toContain("#93a0b4");
  });

  it("keeps MealSheet.tsx free of internal jargon and legacy panel wrapper", () => {
    const src = fs.readFileSync(path.resolve(__dirname, "../../src/components/meal/MealSheet.tsx"), "utf-8");
    expect(src).not.toMatch(/로컬 LLM|사진 인식 점검|Ollama|비전 모델|rs-legacy/);
    expect(src).toContain("카메라로 찍기");
    expect(src).toContain("앨범에서 고르기");
  });
});
