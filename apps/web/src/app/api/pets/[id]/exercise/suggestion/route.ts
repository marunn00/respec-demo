// Ported from eunji's exercise-pet prototype (branch eunji, docs/prototypes/exercise-pet).
import { getExerciseToday, respondExerciseSuggestion } from "@/lib/exercise/service";
import { handleRouteError, jsonOk, parsePositiveInt, readJsonBody, requireUserByNickname } from "@/lib/users";

/** 2주 난이도 제안 응답: { id, yes: boolean } */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const petId = parsePositiveInt(id, "invalid_pet_id");
    const body = await readJsonBody(request);
    const user = await requireUserByNickname(body.nickname);
    const result = await respondExerciseSuggestion(user.id, petId, body.id, body.yes);
    return jsonOk({ result, line: result.line, today: await getExerciseToday(user.id, petId) });
  } catch (err) {
    return handleRouteError(err);
  }
}
