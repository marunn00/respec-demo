import { type SuggestContext } from "@/lib/meal/ai";
import { suggestForPet } from "@/lib/meal/suggest";
import { tastesFromText, type Taste, TASTE_LABEL } from "@/lib/meal/taste";
import {
  handleRouteError,
  jsonOk,
  parsePositiveInt,
  readJsonBody,
  requireUserByNickname,
} from "@/lib/users";

const CONTEXTS: SuggestContext[] = ["store", "restaurant", "home", "any"];
const TASTES = Object.keys(TASTE_LABEL) as Taste[];

/** 원하는 맛·장소로 서버가 후보 6개를 만들고, 로컬 LLM이 3개를 골라 맛 위주 이유를 붙인다. */
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const petId = parsePositiveInt(id, "invalid_pet_id");
    const body = await readJsonBody(request);
    const user = await requireUserByNickname(body.nickname);
    const ctx = CONTEXTS.includes(body.context as SuggestContext) ? (body.context as SuggestContext) : "any";
    const fromChips = Array.isArray(body.tastes) ? (body.tastes as unknown[]).filter((t): t is Taste => TASTES.includes(t as Taste)) : [];
    const text = typeof body.text === "string" ? body.text.slice(0, 200) : "";
    const tastes = [...new Set([...fromChips, ...tastesFromText(text)])];
    const suggestion = await suggestForPet(user.id, petId, { context: ctx, tastes, userText: text || undefined });
    return jsonOk({ suggestion });
  } catch (err) {
    return handleRouteError(err);
  }
}
