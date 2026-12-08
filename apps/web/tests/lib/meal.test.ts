import { describe, it, expect } from "vitest";
import { FOOD_CATALOG, ruleRecognize, searchCandidates, itemNutrition } from "@/lib/meal/foods";
import { mealTargets, isMealMinor, dayStatus } from "@/lib/meal/targets";
import { parseWater, parseWeight, trendSeries, shiftDateKey } from "@/lib/meal/service";
import { isGentleSignal, buildSuggestOptions, suggestNextMeal } from "@/lib/meal/ai";
import { checkRisk } from "@/lib/safety";
import { ATE_RE, CRAVING_RE, tasteReason, tastesFromText } from "@/lib/meal/taste";

const adultF = { sex: "F" as const, heightCm: 162, weightKg: 55, activity: 2 as const, mode: "balance" as const, adjustKcal: 0 };

describe("meal targets (server-only numbers)", () => {
  it("computes a sane adult range with floor and water goal", () => {
    const t = mealTargets(adultF, 22);
    expect(t.minor).toBe(false);
    expect(t.min).toBeGreaterThanOrEqual(t.floor);
    expect(t.max).toBeGreaterThan(t.min);
    expect(t.eer).toBeGreaterThan(1600);
    expect(t.eer).toBeLessThan(2400);
    expect(t.waterGoalMl).toBeGreaterThanOrEqual(800);
    expect(t.waterGoalMl).toBeLessThan(1600);
  });

  it("ignores lose/gain modes and adjustments for minors", () => {
    const base = mealTargets({ ...adultF, mode: "balance" }, 16);
    const lose = mealTargets({ ...adultF, mode: "lose", adjustKcal: -300 }, 16);
    expect(isMealMinor(16)).toBe(true);
    expect(lose.min).toBe(base.min);
    expect(lose.adjust).toBe(0);
  });

  it("never lets an adjustment push the range under the floor", () => {
    const t = mealTargets({ ...adultF, mode: "lose", adjustKcal: -300 }, 30);
    expect(t.min).toBeGreaterThanOrEqual(t.floor);
    expect(t.adjust).toBe(-300);
    expect(mealTargets({ ...adultF, adjustKcal: 9999 }, 30).adjust).toBe(300);
  });

  it("dayStatus classifies days", () => {
    const t = mealTargets(adultF, 22);
    expect(dayStatus(0, t, 0)).toBe("none");
    expect(dayStatus(t.min - 100, t, 3)).toBe("under");
    expect(dayStatus((t.min + t.max) / 2, t, 3)).toBe("in");
    expect(dayStatus(t.max + 100, t, 3)).toBe("over");
  });
});

describe("food catalog & rule recognizer (template fallback)", () => {
  it("has 63 unique items (45 core + 18 recognize-only dishes)", () => {
    expect(new Set(FOOD_CATALOG.map((f) => f.code)).size).toBe(63);
  });

  it("recognizes a convenience-store one-liner", () => {
    const r = ruleRecognize("편의점 삼각김밥이랑 바나나우유");
    expect(r.items.map((i) => i.code)).toEqual(["F08", "F19"]);
  });

  it("reads half portions", () => {
    const r = ruleRecognize("점심 제육덮밥 밥은 반만");
    expect(r.items[0]).toMatchObject({ code: "F05", portion: 0.5 });
  });

  it("puts matching foods first in LLM candidates", () => {
    const c = searchCandidates("김밥 한 줄", 30);
    expect(c.length).toBe(30);
    expect(["F07", "F08"]).toContain(c[0].code);
  });

  it("scales nutrition by portion", () => {
    expect(itemNutrition("F07", 2).kcal).toBe(840);
  });
});

describe("water / weight parsing", () => {
  it("parses water amounts but not 물냉면·물만두", () => {
    expect(parseWater("물 두 컵 마셨어", 250)).toBe(500);
    expect(parseWater("물 500ml", 250)).toBe(500);
    expect(parseWater("물 마셨어", 180)).toBe(180);
    expect(parseWater("물냉면 먹었어", 250)).toBeNull();
    expect(parseWater("물만두", 250)).toBeNull();
  });

  it("parses weight phrases", () => {
    expect(parseWeight("체중 61.8")).toBe(61.8);
    expect(parseWeight("오늘 58kg 나왔어")).toBe(58);
    expect(parseWeight("라면 2개")).toBeNull();
  });

  it("builds an EMA trend that skips missing days", () => {
    const end = "2026-12-04";
    const pts = [0, 2, 4, 6].map((i) => ({ date: shiftDateKey(end, -i), kg: 60 - i * 0.1 }));
    const s = trendSeries(pts, end, 7);
    expect(s).toHaveLength(7);
    expect(s[s.length - 1].kg).toBe(60);
    expect(s[s.length - 1].trend).not.toBeNull();
  });
});

describe("tiered safety", () => {
  it("gentle phrases are not crisis-blocked but are flagged", () => {
    expect(isGentleSignal("오늘은 굶을래")).toBe(true);
    expect(checkRisk("오늘은 굶을래").risk).toBe(false);
  });

  it("purging stays an alert (existing filter)", () => {
    expect(checkRisk("살 빼려고 먹고 토했어").risk).toBe(true);
  });
});

describe("suggestion options (server builds, LLM only picks)", () => {
  it("only offers foods available at the place, no sweet drinks unless sweet is wanted", () => {
    const opts = buildSuggestOptions({ context: "store", remainingKcal: 600 });
    expect(opts.length).toBeGreaterThan(0);
    for (const o of opts) {
      for (const code of o.codes) {
        const f = FOOD_CATALOG.find((x) => x.code === code)!;
        expect(f.places).toContain("편의점");
        expect(f.sweetDrink).toBe(false);
      }
    }
  });

  it("puts the wanted taste first in the taste picks (달달한 거 → sweet)", () => {
    const tastes = tastesFromText("달달한 거 먹고 싶어");
    expect(tastes).toEqual(["sweet"]);
    const opts = buildSuggestOptions({ context: "any", remainingKcal: 500, tastes });
    expect(opts.filter((o) => o.angle === "taste").every((o) => o.tastes.includes("sweet"))).toBe(true);
  });

  it("balance/maintain lead with taste, lose/gain lead with nutrition — always mixed", () => {
    for (const mode of ["balance", "maintain"] as const) {
      expect(buildSuggestOptions({ context: "any", remainingKcal: 700, mode }).map((o) => o.angle)).toEqual(["taste", "taste", "nutrition"]);
    }
    for (const mode of ["lose", "gain"] as const) {
      expect(buildSuggestOptions({ context: "any", remainingKcal: 700, mode }).map((o) => o.angle)).toEqual(["nutrition", "nutrition", "taste"]);
    }
  });

  it("never pairs a meal with snack-only items like shakes or chips", () => {
    for (const mode of ["balance", "lose", "gain"] as const) {
      for (const o of buildSuggestOptions({ context: "any", remainingKcal: 700, mode, tastes: ["sweet"] })) {
        if (o.codes.length === 2) expect(["F44", "F37", "F42", "F43"]).not.toContain(o.codes[1]);
      }
    }
  });

  it("nutrition picks follow the plan (lose lighter than gain)", () => {
    const lose = buildSuggestOptions({ context: "restaurant", remainingKcal: 700, mode: "lose" }).filter((o) => o.angle === "nutrition");
    const gain = buildSuggestOptions({ context: "restaurant", remainingKcal: 700, mode: "gain" }).filter((o) => o.angle === "nutrition");
    for (const o of lose) expect(o.kcal).toBeLessThanOrEqual(800);
    const avg = (xs: { kcal: number }[]) => xs.reduce((a, x) => a + x.kcal, 0) / xs.length;
    expect(avg(lose)).toBeLessThan(avg(gain));
  });

  it("avoids what was already eaten today when possible", () => {
    const first = buildSuggestOptions({ context: "restaurant", remainingKcal: 700, tastes: ["spicy"] });
    const again = buildSuggestOptions({ context: "restaurant", remainingKcal: 700, tastes: ["spicy"], eatenCodes: new Set([first[0].codes[0]]) });
    expect(again[0].codes[0]).not.toBe(first[0].codes[0]);
  });

  it("fallback reasons: taste picks talk taste, nutrition picks carry server numbers", async () => {
    const opts = buildSuggestOptions({ context: "any", remainingKcal: 600, mode: "lose" });
    const offline = { skipSpark: true, ollamaUrl: "http://127.0.0.1:1" };
    const adult = await suggestNextMeal({ context: "any", options: opts, memories: [], mode: "lose", showKcal: true, config: offline });
    expect(adult.picks).toHaveLength(3);
    for (const p of adult.picks) {
      if (p.option.angle === "taste") expect(p.reason).not.toMatch(/\d|kcal|단백질/);
      else expect(p.reason).toContain(`${p.option.kcal}kcal`);
    }
    const hidden = await suggestNextMeal({ context: "any", options: opts, memories: [], mode: "lose", showKcal: false, config: offline });
    for (const p of hidden.picks) expect(p.reason).not.toMatch(/kcal|칼로리/);
  });

  it("fallback reasons talk about taste, not nutrients", () => {
    expect(tasteReason(["F43"], ["sweet"])).toMatch(/달달/);
    expect(tasteReason(["F03"], [])).not.toMatch(/단백질|탄수|지방|kcal/);
  });
});

describe("craving vs. ate", () => {
  it("separates wanting from having eaten", () => {
    expect(CRAVING_RE.test("달달한 것 먹고 싶어")).toBe(true);
    expect(ATE_RE.test("달달한 것 먹고 싶어")).toBe(false);
    expect(ATE_RE.test("점심에 김밥 먹었어")).toBe(true);
    expect(CRAVING_RE.test("출출하다")).toBe(true);
  });
});

describe("rule recognizer splits Korean particles safely", () => {
  const codes = (t: string) => ruleRecognize(t).items.map((i) => i.code);
  it("keeps food names that end like particles", () => {
    expect(codes("사과 먹었어")).toEqual(["F17"]);
    expect(codes("떡볶이랑 콜라 먹었어")).toEqual(["F11", "F23"]);
    expect(codes("김밥과 라면")).toEqual(["F07", "F10"]);
    expect(codes("치킨이랑 콜라")).toEqual(["F24", "F23"]);
  });
  it("reports unknown foods with their full name", () => {
    expect(ruleRecognize("점심에 김밥이랑 오이소박이랑 바나나우유 먹었어").unmatched).toEqual(["오이소박이"]);
    expect(ruleRecognize("아침에 깍두기 조금 먹었어").unmatched).toEqual(["깍두기"]);
  });
  it("partial matches need confirmation and can be registered", () => {
    const r = ruleRecognize("계란말이랑 공기밥");
    expect(r.items.find((i) => i.code === "F28")?.sure).toBe(false);
    expect(r.unmatched).toEqual(["계란말이"]);
  });
});
