import type { FoodNutritionDto, MealDraftDto, MealSlotKey, VisionErrorKey } from "@/lib/apiClient";
import { josa } from "@/components/shell/josa";

export type MealTab = "today" | "week" | "water" | "weight";

export const MEAL_SLOTS: { id: MealSlotKey; label: string }[] = [
  { id: "breakfast", label: "아침" },
  { id: "lunch", label: "점심" },
  { id: "dinner", label: "저녁" },
  { id: "snack", label: "간식" },
];

export const MEAL_SLOT_LABEL: Record<MealSlotKey, string> = {
  breakfast: "아침",
  lunch: "점심",
  dinner: "저녁",
  snack: "간식",
};

export const MEAL_PORTIONS = [0.5, 1, 1.5, 2] as const;

export const MEAL_STATUS_COPY: Record<"none" | "under" | "in" | "over", string> = {
  none: "아직 기록 전",
  under: "조금 가볍게 먹었어요",
  in: "균형 잡힌 하루예요",
  over: "넉넉하게 먹었어요",
};

export function visibleMealTabs(minor: boolean): { id: MealTab; label: string }[] {
  const base: { id: MealTab; label: string }[] = [
    { id: "today", label: "오늘" },
    { id: "week", label: "주간" },
    { id: "water", label: "물" },
  ];
  if (!minor) base.push({ id: "weight", label: "체중" });
  return base;
}

export function guessSlotNow(d = new Date()): MealSlotKey {
  const kstHour = (d.getUTCHours() + 9) % 24;
  if (kstHour >= 5 && kstHour < 10) return "breakfast";
  if (kstHour >= 10 && kstHour < 15) return "lunch";
  if (kstHour >= 17 && kstHour < 21) return "dinner";
  return "snack";
}

export interface MealDraftItem {
  code: string;
  name: string;
  portion: number;
  sure: boolean;
  per1?: FoodNutritionDto;
  custom?: boolean;
}

export function toDraftItems(items: MealDraftDto["items"]): MealDraftItem[] {
  return items.map((i) => ({
    code: i.code,
    name: i.name,
    portion: i.portion,
    sure: i.sure,
    per1: i.per1,
    custom: i.custom,
  }));
}

/** Scales 1-serving nutrition by portion for display; server remains source of truth on save. */
export function scaleNutrition(n: FoodNutritionDto | undefined, portion: number): FoodNutritionDto | null {
  if (!n) return null;
  const r1 = (v: number) => Math.round(v * portion * 10) / 10;
  return {
    ...n,
    portion,
    grams: Math.round(n.grams * portion),
    kcal: Math.round(n.kcal * portion),
    carbG: r1(n.carbG),
    proteinG: r1(n.proteinG),
    fatG: r1(n.fatG),
    sugarG: r1(n.sugarG),
    sodiumMg: Math.round(n.sodiumMg * portion),
  };
}

/** Friendly Korean copy when photo food recognition fails — never reveals internal model or CLI names. */
export function sanitizeVisionMessage(e?: VisionErrorKey | null): string {
  if (e === "timeout") {
    return "사진 확인이 조금 오래 걸렸어요. 한 번 더 시도하거나 아래에서 직접 검색해 주세요.";
  }
  return "사진에서 음식을 잘 못 찾았어요. 아래에서 검색하거나 직접 입력해 주세요.";
}

export function unmatchedFoodNote(names: string[]): string {
  const joined = names.join(", ");
  const last = names[names.length - 1]?.trim() ?? "";
  const particle = last ? josa(last, "은/는").slice(last.length) : "은";
  return `"${joined}"${particle} 아직 목록에 없어요. 직접 입력으로 알려 주시면 다음부터 알아볼게요.`;
}

/** Convert/downscale image to JPEG (max 1280px) before upload. Returns null when browser cannot decode. */
export async function prepareMealPhoto(file: File, maxSide = 1280): Promise<File | null> {
  try {
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const im = new Image();
        im.onload = () => resolve(im);
        im.onerror = () => reject(new Error("decode_failed"));
        im.src = url;
      });
      const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
      const w = Math.max(1, Math.round(img.naturalWidth * scale));
      const h = Math.max(1, Math.round(img.naturalHeight * scale));
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) return null;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
      if (!blob) return null;
      const base = file.name.replace(/\.[^.]+$/, "") || "meal";
      return new File([blob], `${base}.jpg`, { type: "image/jpeg" });
    } finally {
      URL.revokeObjectURL(url);
    }
  } catch {
    return null;
  }
}
