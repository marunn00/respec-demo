import type { ChatSuggestionDto, ChatSurfaceDto } from "../../contracts";
import type { MealDraft } from "../../meal/ai";
import { ageFromBirthYear, isMealMinor } from "../../meal/targets";
import { now } from "../../life/clock";

export interface StoredSurface {
  surface: ChatSurfaceDto;
  suggestions: ChatSuggestionDto[];
  payload?: { kind: "meal_draft"; draft: MealDraft; photoPath?: string } | { kind: "commitment"; id: number };
}

export function readSurface(raw: string | null | undefined): StoredSurface | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw);
    const s = value.surface ?? value;
    if (s.version !== "a2ui-lite/1" || typeof s.surfaceId !== "string" || !Array.isArray(s.components)) return null;
    return { surface: s, suggestions: Array.isArray(value.suggestions) ? value.suggestions : [], payload: value.payload };
  } catch { return null; }
}

export function surfaceFields(stored: StoredSurface | null) {
  const s = stored?.surface;
  const identityOnly = s?.root === "context" && s.components.length === 1 && s.components[0].type === "Column" && s.components[0].children.length === 0;
  return { surface: s && !identityOnly ? s : null, resolved: s?.resolved ?? null, suggestions: stored?.suggestions ?? [] };
}

/** Serialization policy also covers legacy draft/card payloads, never only the visible widgets. */
export function publicChatResponse(value: object, birthYear: number): object {
  if (!isMealMinor(ageFromBirthYear(birthYear, now()))) return value;
  const redact = (v: unknown): unknown => Array.isArray(v) ? v.map(redact)
    : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).filter(([key]) => !/kcal/i.test(key)).map(([key, child]) => [key, redact(child)])) : v;
  return redact(value) as object;
}
