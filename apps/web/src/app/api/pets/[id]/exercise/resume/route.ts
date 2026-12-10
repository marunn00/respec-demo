// Ported from eunji's exercise-pet prototype (branch eunji, docs/prototypes/exercise-pet).
import { getExerciseToday, resumeExercise } from "@/lib/exercise/service";
import { handleRouteError, jsonOk, parsePositiveInt, readJsonBody, requireUserByNickname } from "@/lib/users";

/** "괜찮아졌어, 다시 시작" — 통증으로 멈춘 운동 제안을 다시 켠다. */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const petId = parsePositiveInt(id, "invalid_pet_id");
    const body = await readJsonBody(request);
    const user = await requireUserByNickname(body.nickname);
    const result = await resumeExercise(user.id, petId);
    return jsonOk({ result, line: result.line, today: await getExerciseToday(user.id, petId) });
  } catch (err) {
    return handleRouteError(err);
  }
}
