// Ported from eunji's exercise-pet prototype (branch eunji, docs/prototypes/exercise-pet).
import { getExerciseToday, completeExercise } from "@/lib/exercise/service";
import { handleRouteError, jsonOk, parsePositiveInt, readJsonBody, requireUserByNickname } from "@/lib/users";

/** 버튼 인증 ("그래도 했어"): { kind?: "main" | "planB" }. 하루 한 번, 플랜 B 뒤 메인은 차액. */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const petId = parsePositiveInt(id, "invalid_pet_id");
    const body = await readJsonBody(request);
    const user = await requireUserByNickname(body.nickname);
    const result = await completeExercise(user.id, petId, "self", { kind: body.kind === "main" || body.kind === "planB" ? body.kind : undefined });
    return jsonOk({ result, line: result.line, today: await getExerciseToday(user.id, petId) });
  } catch (err) {
    return handleRouteError(err);
  }
}
