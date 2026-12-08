/**
 * 식단 펫 AI 작업. 모두 기존 로컬 LLM 오케스트레이터(callLlmJson)를 쓴다:
 *   DGX Spark qwen3.8-27b → 로컬 Ollama gemma4:e4b → 템플릿(규칙)
 *
 * 원칙: LLM은 서버가 준 후보 안에서 고르고, 말만 한다. 칼로리 같은 숫자는 만들지 않는다.
 * 출력은 JSON 스키마로 강제하고, Zod + 후보 검사를 통과하지 못하면 다음 단계로 넘어간다.
 */
import { z } from "zod";
import { callLlmJson, type LlmCallConfig, type LlmSource } from "../llm/client";
import { PET_VOICE_RULE } from "../llm/voice";
import { TASTE_LABEL, tasteReason, tastesOf, type Taste } from "./taste";
import {
  FOOD_CATALOG,
  cleanFoodName,
  findFood,
  itemNutrition,
  ruleRecognize,
  searchCandidates,
  type FoodItem,
  type ItemNutrition,
  type Portion,
  type RecognizedItem,
} from "./foods";
import type { MealSlot } from "./service";

const SLOT_VALUES = ["breakfast", "lunch", "dinner", "snack"] as const;

/* ───────── 작업 1: 음식 인식 ───────── */

export interface DraftItem extends RecognizedItem {
  name: string;
  /** 1인분(1회 제공량) 영양 — 화면에서 분량을 바꾸면 곱해서 보여 준다. 저장 값은 서버가 다시 계산. */
  per1: ItemNutrition;
  /** 사용자가 직접 등록한 음식 */
  custom: boolean;
}

export interface MealDraft {
  slot: MealSlot | null;
  items: DraftItem[];
  unmatched: string[];
  /** "none" = 사진 인식 모델이 응답하지 않아 직접 검색이 필요한 경우 */
  source: LlmSource | "none";
}

export function recognizeSchema(codes: string[]): Record<string, unknown> {
  return {
    type: "object",
    additionalProperties: false,
    properties: {
      slot: { type: ["string", "null"], enum: [...SLOT_VALUES, null] },
      items: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          properties: {
            code: { type: "string", enum: codes },
            portion: { type: "number", enum: [0.5, 1, 1.5, 2] },
            sure: { type: "boolean" },
          },
          required: ["code", "portion", "sure"],
        },
      },
      unmatched: { type: "array", items: { type: "string" } },
    },
    required: ["slot", "items", "unmatched"],
  };
}

export const RecognizeOut = z
  .object({
    slot: z.enum(SLOT_VALUES).nullable(),
    items: z
      .array(
        z
          .object({
            code: z.string(),
            portion: z.union([z.literal(0.5), z.literal(1), z.literal(1.5), z.literal(2)]),
            sure: z.boolean(),
          })
          .strict()
      )
      .max(8),
    unmatched: z.array(z.string().max(40)).max(8),
  })
  .strict();

/** 인식 결과에 이름·1인분 영양을 붙인다. */
export function toDraftItems(items: RecognizedItem[], extra: readonly FoodItem[] = []): DraftItem[] {
  return items
    .filter((i) => findFood(i.code, extra))
    .map((i) => ({
      ...i,
      name: findFood(i.code, extra)!.name,
      per1: itemNutrition(i.code, 1, extra),
      custom: /^U\d+$/.test(i.code),
    }));
}

/** 못 찾은 음식 이름 정리: 조사·시간·동사를 떼고, 이미 찾은 음식과 겹치는 건 뺀다. */
export function cleanUnmatched(names: string[], found: DraftItem[]): string[] {
  const out: string[] = [];
  for (const n of names) {
    const c = cleanFoodName(n);
    if (!c || c.length < 1) continue;
    // 이미 찾은 음식 이름의 일부면 버린다 ("김밥" ⊂ "김밥(1줄)"). 더 긴 다른 음식("참치김밥")은 남긴다.
    if (found.some((f) => f.name.includes(c) || f.name.replace(/\(.*\)/, "") === c)) continue;
    if (!out.includes(c)) out.push(c);
  }
  return out.slice(0, 6);
}

export async function recognizeMealText(text: string, config?: LlmCallConfig, extra: readonly FoodItem[] = []): Promise<MealDraft> {
  const candidates = searchCandidates(text, 30, extra);
  const codes = candidates.map((c) => c.code);
  const candidateSet = new Set(codes);
  const candList = candidates.map((c) => `${c.code} ${c.name} (1회 ${c.servingG}g)`).join("\n");

  const system = `너는 식단 기록 앱의 '음식 인식' 모듈이다. 사용자가 먹은 것을 한 줄로 말했다.
규칙:
- 아래 후보 목록의 code만 쓸 수 있다. 맞는 후보가 없는 음식은 unmatched에 이름만 적어라.
- 칼로리·영양 숫자는 절대 출력하지 마라. 숫자는 서버가 계산한다.
- portion은 1회 제공량 기준 0.5, 1, 1.5, 2 중 하나. "반", "조금"은 0.5, "곱빼기"는 1.5, "두 개"는 2.
- 확신이 없으면 sure를 false로.
- 아침·점심·저녁·간식이 문장에 있으면 slot에 breakfast|lunch|dinner|snack, 없으면 null.
후보:
${candList}`;

  const result = await callLlmJson<{ slot: MealSlot | null; items: RecognizedItem[]; unmatched: string[] }>({
    kind: "chat",
    system,
    messages: [{ role: "user", content: text }],
    schema: recognizeSchema(codes),
    validate: (raw) => {
      const v = RecognizeOut.parse(raw);
      if (v.items.some((i) => !candidateSet.has(i.code))) throw new Error("code_outside_candidates");
      const seen = new Set<string>();
      const items = v.items.filter((i) => (seen.has(i.code) ? false : (seen.add(i.code), true)));
      return { slot: v.slot, items: items as RecognizedItem[], unmatched: v.unmatched };
    },
    fallback: () => {
      const r = ruleRecognize(text, extra);
      return { slot: slotFromText(text), items: r.items, unmatched: r.unmatched };
    },
    config,
  });

  const items = toDraftItems(result.data.items, extra);
  return {
    slot: result.data.slot ?? slotFromText(text),
    items,
    unmatched: cleanUnmatched(result.data.unmatched, items),
    source: result.source,
  };
}

export function slotFromText(text: string): MealSlot | null {
  if (/아침|조식/.test(text)) return "breakfast";
  if (/점심|중식|런치/.test(text)) return "lunch";
  if (/저녁|석식|야식/.test(text)) return "dinner";
  if (/간식|디저트/.test(text)) return "snack";
  return null;
}

/* ───────── 작업 3: 다음 끼니 제안 (플랜에 따라 맛·영양을 섞어서) ───────── */

export type SuggestContext = "store" | "restaurant" | "home" | "any";
const PLACE: Record<SuggestContext, string> = { store: "편의점", restaurant: "식당", home: "집", any: "어디서든" };

export type PlanMode = "balance" | "maintain" | "lose" | "gain";
/** 어떤 관점으로 고른 후보인지: 맛(당기는 것·상황) / 영양(플랜 목표에 맞는 양·단백질) */
export type SuggestAngle = "taste" | "nutrition";

export interface SuggestOption {
  id: string;
  codes: string[];
  names: string[];
  kcal: number;
  proteinG: number;
  tastes: Taste[];
  angle: SuggestAngle;
}

export interface SuggestRequest {
  context: SuggestContext;
  remainingKcal: number;
  /** 식단 플랜. 감량·증량이면 영양 후보가 앞에, 균형·유지면 맛 후보가 앞에 온다 (항상 둘 다 섞음). */
  mode?: PlanMode;
  /** 오늘 이미 먹은 음식 — 겹치면 뒤로 */
  eatenCodes?: Set<string>;
  /** 사용자가 원하는 맛 (대화에서 읽음) */
  tastes?: Taste[];
  /** 간식 시간이면 단품 간식·음료도 후보 */
  snack?: boolean;
  /** 날짜·끼니 같은 값: 원하는 맛이 없을 때 맛 후보를 매번 조금씩 바꿔 준다 (없으면 고정) */
  seed?: string;
}

function seededJitter(seed: string | undefined, id: string): number {
  if (!seed) return 0;
  let h = 2166136261;
  for (const ch of `${seed}:${id}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return ((h >>> 0) % 1000) / 1000;
}

/** 감량·증량은 영양 위주, 균형·유지는 맛 위주. */
export function isNutritionLed(mode: PlanMode | undefined): boolean {
  return mode === "lose" || mode === "gain";
}

/** 3개 중 앞쪽 관점 2개 + 다른 관점 1개 (한쪽만 추천하지 않음). */
export function angleMix(mode: PlanMode | undefined): SuggestAngle[] {
  return isNutritionLed(mode) ? ["nutrition", "nutrition", "taste"] : ["taste", "taste", "nutrition"];
}

/**
 * 서버가 후보 3개를 고른다 (LLM은 이유만 쓴다).
 *  - 맛 점수: 원하는 맛 > 상황(끼니/간식) > 오늘 안 먹은 것
 *  - 영양 점수: 플랜별 남은 양 맞추기 + 단백질 (감량은 가볍게, 증량은 든든하게, 균형·유지는 적당히 + 채소)
 */
export function buildSuggestOptions(req: SuggestRequest): SuggestOption[] {
  const place = PLACE[req.context];
  const wanted = req.tastes ?? [];
  const eaten = req.eatenCodes ?? new Set<string>();
  const mode = req.mode ?? "balance";
  const pool = FOOD_CATALOG.filter((f) => !f.recognizeOnly && (req.context === "any" || f.places.includes(place)));
  const mains = pool.filter((f) => f.role === "main");
  // 메인에 곁들일 수 있는 것: 반찬류 + 무난한 음료·과일 (쉐이크·과자·아이스크림 같은 건 단품으로만)
  const PAIRABLE = new Set(["F16", "F17", "F18", "F20", "F23", "F19", "F15", "F29"]);
  const sides = pool.filter((f) => f.role === "side" || PAIRABLE.has(f.code));
  const snacksAlone = pool.filter((f) => f.role === "snack" || f.role === "drink");
  const wantsSnacky = req.snack || wanted.includes("sweet") || wanted.includes("cold") || wanted.includes("light");

  const combos: Omit<SuggestOption, "angle">[] = [];
  for (const m of mains) {
    combos.push(makeOption([m.code]));
    for (const sd of sides) {
      if (sd.sweetDrink && !wanted.includes("sweet")) continue;
      if (sd.code === "F45" || sd.code === "F01" || sd.code === "F02") {
        // 김치·밥은 국물 요리 곁들임으로만
        if (!tastesOf(m.code).includes("soup")) continue;
      }
      combos.push(makeOption([m.code, sd.code]));
    }
  }
  if (wantsSnacky) {
    for (const sn of snacksAlone) {
      if (sn.sweetDrink && !wanted.includes("sweet")) continue;
      combos.push(makeOption([sn.code]));
    }
  }

  const isSnack = (o: { codes: string[] }) => o.codes.length === 1 && snacksAlone.some((f) => f.code === o.codes[0]);
  const tasteHits = (o: { tastes: Taste[] }) => wanted.filter((t) => o.tastes.includes(t)).length;
  const target = Math.max(200, Math.min(900, req.snack ? Math.min(req.remainingKcal, 300) : req.remainingKcal));

  const tasteScore = (o: Omit<SuggestOption, "angle">): number => {
    let sc = 0;
    if (wanted.length) {
      const hit = tasteHits(o);
      sc += hit * 4;
      if (hit === 0) sc -= 3;
    } else {
      sc += seededJitter(req.seed, o.id) * 2; // 원하는 맛이 없으면 날마다 다르게
    }
    // 끼니 시간엔 국물만 단독보다 밥과 함께 (한 끼로 완성)
    if (!req.snack && o.codes.length === 1 && o.tastes.includes("soup") && !o.tastes.includes("noodle")) sc -= 1.5;
    if (!req.snack && o.codes.length === 2 && o.tastes.includes("soup") && o.tastes.includes("rice")) sc += 1;
    if (req.snack) sc += isSnack(o) ? 2 : -1;
    else if (isSnack(o) && !wanted.length) sc -= 2;
    if (o.codes.some((c) => eaten.has(c))) sc -= 2;
    // 맛 후보도 플랜 범위는 지킨다 (감량이면 한 끼 기준을 많이 넘는 건 뒤로)
    if (mode === "lose" ? o.kcal > target + 150 : o.kcal > target + 250) sc -= mode === "lose" ? 3 : 1.5;
    return sc;
  };

  const nutritionScore = (o: Omit<SuggestOption, "angle">): number => {
    let sc = tasteHits(o) * 1.5 + seededJitter(req.seed, `n:${o.id}`) * 1.2; // 원하는 맛 쪽으로 + 날마다 조금씩 다르게
    if (o.codes.some((c) => eaten.has(c))) sc -= 2;
    if (!req.snack && isSnack(o)) sc -= 2;
    const protein = Math.min(o.proteinG, 40);
    const veg = o.tastes.includes("fresh") ? 0.6 : 0;
    if (mode === "lose") {
      const fat = o.codes.reduce((a, c) => a + itemNutrition(c, 1).fatG, 0);
      sc -= Math.abs(o.kcal - target * 0.85) / 90;
      if (o.kcal > target + 50) sc -= 4;
      if (fat > 25) sc -= 2; // 튀김·기름진 건 감량 영양 후보에서 뒤로
      sc += protein / 8 + veg;
    } else if (mode === "gain") {
      sc -= Math.abs(o.kcal - target) / 110;
      if (o.kcal < target * 0.6) sc -= 2;
      sc += protein / 7;
    } else {
      sc -= Math.abs(o.kcal - target * 0.85) / 120;
      sc += Math.min(protein, 30) / 10 + veg;
    }
    return sc;
  };

  const rank = (score: (o: Omit<SuggestOption, "angle">) => number) =>
    combos
      .map((o) => ({ o, sc: score(o) }))
      .sort((a, b) => b.sc - a.sc || a.o.codes.length - b.o.codes.length || a.o.id.localeCompare(b.o.id))
      .map((x) => x.o);
  const ranked: Record<SuggestAngle, Omit<SuggestOption, "angle">[]> = {
    taste: rank(tasteScore),
    nutrition: rank(nutritionScore),
  };

  const out: SuggestOption[] = [];
  const usedFirst = new Set<string>();
  // 같은 관점끼리는 맛이 겹치지 않게 (예: 김치찌개 다음에 된장찌개 X)
  const tooSimilar = (o: Omit<SuggestOption, "angle">, angle: SuggestAngle) =>
    out.some((p) => p.angle === angle && o.tastes.filter((t) => p.tastes.includes(t) && t !== "rice").length >= 2);
  for (const angle of angleMix(mode)) {
    const next =
      ranked[angle].find((o) => !usedFirst.has(o.codes[0]) && !tooSimilar(o, angle)) ??
      ranked[angle].find((o) => !usedFirst.has(o.codes[0]));
    if (!next) continue;
    usedFirst.add(next.codes[0]);
    out.push({ ...next, angle });
  }
  return out;
}

function makeOption(codes: string[]): Omit<SuggestOption, "angle"> {
  const ns = codes.map((c) => itemNutrition(c, 1));
  const tastes = [...new Set(codes.flatMap((c) => tastesOf(c)))];
  return {
    id: codes.join("+"),
    codes,
    names: ns.map((n) => n.name),
    kcal: ns.reduce((a, n) => a + n.kcal, 0),
    proteinG: Math.round(ns.reduce((a, n) => a + n.proteinG, 0)),
    tastes,
  };
}

/** 영양 후보 기본 이유 (숫자는 서버 값만). showKcal=false면 kcal 숫자는 빼고 단백질만. */
export function nutritionReason(o: SuggestOption, mode: PlanMode, showKcal: boolean): string {
  const kcal = showKcal ? `약 ${o.kcal}kcal, ` : "";
  if (mode === "lose") return `${kcal}단백질 ${o.proteinG}g이라 양에 비해 든든해`;
  if (mode === "gain") return `${kcal}단백질 ${o.proteinG}g이라 든든하게 먹을 수 있어`;
  return `${kcal}단백질 ${o.proteinG}g으로 균형 잡기 좋아`;
}

const SuggestOut = z
  .object({
    reasons: z.array(z.object({ id: z.string(), reason: z.string().min(2).max(70) }).strict()).min(1).max(3),
  })
  .strict();

const BLAME_RE = /(돼지|살찐|살쪄|뚱뚱|참아|굶|벌|칼로리 폭탄|죄책)/;
const NUTRI_WORD_RE = /(단백질|탄수화물|지방|나트륨|영양소|칼로리|kcal|\d)/i;

export async function suggestNextMeal(params: {
  context: SuggestContext;
  options: SuggestOption[];
  memories: string[];
  mode?: PlanMode;
  showKcal?: boolean;
  tastes?: Taste[];
  userText?: string;
  config?: LlmCallConfig;
}): Promise<{ picks: { option: SuggestOption; reason: string }[]; source: LlmSource }> {
  const { options } = params;
  const mode = params.mode ?? "balance";
  const showKcal = params.showKcal ?? true;
  const wanted = params.tastes ?? [];
  if (options.length === 0) return { picks: [], source: "template" };
  const ids = options.map((o) => o.id);
  const factsOf = (o: SuggestOption) => (showKcal ? `약 ${o.kcal}kcal, 단백질 ${o.proteinG}g` : `단백질 ${o.proteinG}g`);
  const optionText = options
    .map((o) =>
      o.angle === "taste"
        ? `${o.id} [맛]: ${o.names.join(" + ")} (${o.tastes.map((t) => TASTE_LABEL[t]).join(", ")})`
        : `${o.id} [영양]: ${o.names.join(" + ")} (${factsOf(o)})`
    )
    .join("\n");
  const planText: Record<PlanMode, string> = {
    balance: "균형 잡힌 식사",
    maintain: "체중 유지",
    lose: "체중 감량",
    gain: "체중 증량",
  };
  const system = `너는 사용자와 친한 식단 펫이다. 서버가 고른 후보마다 한 줄 이유(반말, 35자 안팎)를 붙여라. 후보를 빼거나 바꾸지 마라.
- [맛] 후보: 맛·식감·기분·상황으로 이유를 써라. 영양 얘기와 숫자는 쓰지 마라. 예: "달달하고 시원해서 기분 전환 딱"
- [영양] 후보: 괄호 안의 숫자를 그대로 넣어 플랜(${planText[mode]})에 왜 맞는지 써라. 괄호에 없는 숫자는 만들지 마라.${showKcal ? "" : " 칼로리 숫자는 쓰지 마라."}
- 먹고 싶은 걸 참으라고 하거나 비난하지 마라.
장소: ${PLACE[params.context]}
원하는 맛: ${wanted.map((t) => TASTE_LABEL[t]).join(", ") || "특별히 없음"}
사용자 말: ${params.userText?.slice(0, 120) || "없음"}
사용자 기억(취향 참고): ${params.memories.slice(0, 6).join(" / ") || "없음"}
후보:
${optionText}`;
  const result = await callLlmJson<Record<string, string>>({
    kind: "chat",
    system,
    messages: [{ role: "user", content: params.userText?.slice(0, 200) || "다음에 뭐 먹을지 이유 붙여 줘" }],
    schema: {
      type: "object",
      additionalProperties: false,
      properties: {
        reasons: {
          type: "array",
          items: {
            type: "object",
            additionalProperties: false,
            properties: { id: { type: "string", enum: ids }, reason: { type: "string" } },
            required: ["id", "reason"],
          },
        },
      },
      required: ["reasons"],
    },
    validate: (raw) => {
      const v = SuggestOut.parse(raw);
      const out: Record<string, string> = {};
      for (const r of v.reasons) {
        const o = options.find((x) => x.id === r.id);
        if (!o || BLAME_RE.test(r.reason)) throw new Error("suggest_invalid_reason");
        if (o.angle === "taste" && NUTRI_WORD_RE.test(r.reason)) throw new Error("suggest_taste_has_numbers");
        if (o.angle === "nutrition") {
          const allowed = new Set((factsOf(o).match(/\d+/g) ?? []).map(String));
          const used = r.reason.match(/\d+/g) ?? [];
          if (used.some((n) => !allowed.has(n))) throw new Error("suggest_made_up_number");
          if (!showKcal && /kcal|칼로리/i.test(r.reason)) throw new Error("suggest_hidden_kcal");
        }
        out[r.id] = r.reason;
      }
      return out;
    },
    fallback: () => ({}),
    config: params.config,
  });
  // LLM이 빠뜨린 후보는 서버 기본 이유로 채운다 (영양 후보는 항상 서버 숫자)
  const picks = options.map((o) => ({
    option: o,
    reason:
      result.data[o.id] ?? (o.angle === "taste" ? tasteReason(o.codes, wanted) : nutritionReason(o, mode, showKcal)),
  }));
  return { picks, source: result.source };
}

/* ───────── 작업 4: 주간 분석 ───────── */

const WeeklyOut = z.object({ pick: z.string(), message: z.string().min(4).max(140) }).strict();

export async function weeklyFinding(params: {
  petName: string;
  candidates: { id: string; finding: string; goal: string }[];
  config?: LlmCallConfig;
}): Promise<{ pick: { id: string; finding: string; goal: string }; message: string; source: LlmSource }> {
  const { candidates } = params;
  const ids = candidates.map((c) => c.id);
  const facts = JSON.stringify(candidates);
  const allowedNumbers = new Set((facts.match(/\d+/g) ?? []).map(String));
  const system = `너는 식단 펫 "${params.petName}"이다. 서버가 고른 후보 중 이번 주에 가장 도움이 될 하나를 골라 반말 두 문장으로 말해라. ${PET_VOICE_RULE}
- 원인을 추측하지 말고(…때문에 금지), 체중·외모 얘기를 하지 마라.
- 숫자는 후보에 있는 것만 쓸 수 있다.
후보: ${facts}`;
  const result = await callLlmJson<{ pick: string; message: string }>({
    kind: "chat",
    system,
    messages: [{ role: "user", content: "이번 주 어땠어?" }],
    schema: {
      type: "object",
      additionalProperties: false,
      properties: { pick: { type: "string", enum: ids }, message: { type: "string" } },
      required: ["pick", "message"],
    },
    validate: (raw) => {
      const v = WeeklyOut.parse(raw);
      if (!ids.includes(v.pick)) throw new Error("weekly_pick_outside");
      if (/(때문|탓|살|체중|몸무게|뚱뚱|외모)/.test(v.message)) throw new Error("weekly_forbidden_words");
      const stray = (v.message.match(/\d+/g) ?? []).filter((n) => !allowedNumbers.has(n));
      if (stray.length) throw new Error("weekly_stray_numbers");
      return v;
    },
    fallback: () => {
      const c = candidates[0];
      return { pick: c.id, message: `지난주는 ${c.finding}. 이번 주엔 "${c.goal}" 같이 해 볼래?` };
    },
    config: params.config,
  });
  const pick = candidates.find((c) => c.id === result.data.pick) ?? candidates[0];
  return { pick, message: result.data.message, source: result.source };
}

/* ───────── 작업 6: 기록 후 펫 한마디 ───────── */

const VoiceOut = z.object({ text: z.string().min(2).max(110) }).strict();
const VOICE_FORBID = /(돼지|살찐|살쪄|뚱뚱|참아|굶|벌|죄책|잘 참|적게 먹어서|체중|몸무게)/;

export async function mealVoice(params: {
  petName: string;
  facts: { foods: string[]; slot: string; dayCount: number; waterOk: boolean; sweetDrink: boolean };
  config?: LlmCallConfig;
}): Promise<{ text: string; source: LlmSource }> {
  const { facts } = params;
  const system = `너는 식단 펫 "${params.petName}"이다. 사용자가 방금 끼니를 기록했다. 반말 두 문장 이내로 반응해라. ${PET_VOICE_RULE}
- 칼로리·숫자는 쓰지 마라. 평가하거나 혼내지 말고, 먹은 것을 구체적으로 언급해라.
- 단 음료가 있으면 다음엔 물도 같이 마시자고 가볍게 한 번만 말해도 된다.
사실: ${JSON.stringify(facts)}`;
  const result = await callLlmJson<{ text: string }>({
    kind: "chat",
    system,
    messages: [{ role: "user", content: `${facts.slot} 기록했어` }],
    schema: {
      type: "object",
      additionalProperties: false,
      properties: { text: { type: "string" } },
      required: ["text"],
    },
    validate: (raw) => {
      const v = VoiceOut.parse(raw);
      if (VOICE_FORBID.test(v.text) || /\d/.test(v.text)) throw new Error("voice_forbidden");
      return v;
    },
    fallback: () => ({
      text: facts.sweetDrink
        ? `${facts.foods[0]} 기록했어. 다음엔 물 한 컵도 같이 마시자.`
        : `${facts.foods.join(", ")} 기록했어.`,
    }),
    config: params.config,
  });
  return { text: result.data.text, source: result.source };
}

/* ───────── 단계별 안전: gentle (규칙) ───────── */

/** 기존 checkRisk(alert)에 걸리지 않은 가벼운 표현. 모달 없이 펫이 이유를 묻는다. */
const GENTLE_RE = /(굶|안\s*먹을래|안\s*먹을\s*거|단식|살\s*빼야|먹으면\s*안\s*돼|돼지\s*같|역겨|뚱뚱|보상\s*운동|먹은\s*게\s*후회)/;
export function isGentleSignal(text: string): boolean {
  return GENTLE_RE.test(text);
}

export const GENTLE_REPLY = "오늘은 안 먹고 싶은 이유가 있어? 바빠서인지, 입맛이 없는 건지 궁금해. 말하기 싫으면 그냥 넘어가도 괜찮아.";

export function isPortion(n: number): n is Portion {
  return n === 0.5 || n === 1 || n === 1.5 || n === 2;
}
