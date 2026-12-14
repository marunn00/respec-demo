// Ported from eunji's exercise-pet prototype (branch eunji, docs/prototypes/exercise-pet).
import { getExerciseToday } from "@/lib/exercise/service";
import { handleRouteError, jsonOk, parsePositiveInt, requireUserByNickname } from "@/lib/users";

/** 운동 펫 오늘 요약 (오늘 카드 · 이번 주 · 연속 주 · 2주 제안 · 2주 달력). 설정 전이면 needsSetup. */
export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const petId = parsePositiveInt(id, "invalid_pet_id");
    const user = await requireUserByNickname(new URL(request.url).searchParams.get("nickname") ?? "");
    return jsonOk({ today: await getExerciseToday(user.id, petId) });
  } catch (err) {
    return handleRouteError(err);
  }
}
