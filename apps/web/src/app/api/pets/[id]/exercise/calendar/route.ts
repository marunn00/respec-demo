// Ported from eunji's exercise-pet prototype (branch eunji, docs/prototypes/exercise-pet).
import { getExerciseCalendar } from "@/lib/exercise/service";
import { handleRouteError, jsonOk, parsePositiveInt, requireUserByNickname } from "@/lib/users";

/** 최근 n주 달력 (기본 2주: 메인 · 플랜 B · 아파서 쉼). ?weeks=1..12 */
export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const petId = parsePositiveInt(id, "invalid_pet_id");
    const url = new URL(request.url);
    const user = await requireUserByNickname(url.searchParams.get("nickname") ?? "");
    const weeks = Number(url.searchParams.get("weeks") ?? 2);
    return jsonOk({ calendar: await getExerciseCalendar(user.id, petId, Number.isFinite(weeks) ? weeks : 2) });
  } catch (err) {
    return handleRouteError(err);
  }
}
