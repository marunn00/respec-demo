// Ported from eunji's exercise-pet prototype (branch eunji, docs/prototypes/exercise-pet).
import { getExerciseToday, setExerciseMode } from "@/lib/exercise/service";
import { handleRouteError, jsonOk, parsePositiveInt, readJsonBody, requireUserByNickname } from "@/lib/users";

/** 오늘은 가볍게(플랜 B) / 다른 거 / 원래 목표로: { mode: "planB" | "main", next?: boolean } */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const petId = parsePositiveInt(id, "invalid_pet_id");
    const body = await readJsonBody(request);
    const user = await requireUserByNickname(body.nickname);
    const result = await setExerciseMode(user.id, petId, body.mode === "main" ? "main" : "planB", body.next === true);
    return jsonOk({ result, line: result.line, today: await getExerciseToday(user.id, petId) });
  } catch (err) {
    return handleRouteError(err);
  }
}
