// Ported from eunji's exercise-pet prototype (branch eunji, docs/prototypes/exercise-pet).
import { aiSport, checkExerciseInput } from "@/lib/exercise/dialogue";
import { loadExercisePet } from "@/lib/exercise/service";
import { ApiError, handleRouteError, jsonOk, parsePositiveInt, readJsonBody, requireUserByNickname } from "@/lib/users";

/** 설정 1단계 '+ 기타 직접 입력': 적은 종목이 운동인지 로컬 LLM이 판단 (실패하면 키워드 규칙). */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const petId = parsePositiveInt(id, "invalid_pet_id");
    const body = await readJsonBody(request);
    const user = await requireUserByNickname(body.nickname);
    await loadExercisePet(user.id, petId);
    const text = typeof body.text === "string" ? body.text.trim().slice(0, 30) : "";
    if (!text) throw new ApiError(400, "invalid_text");
    const hit = checkExerciseInput(text);
    if (hit) return jsonOk({ safetyBlocked: true, safetyLevel: hit.level, message: hit.text });
    const r = await aiSport(text);
    return jsonOk({
      isExercise: r.isExercise,
      name: r.name,
      source: r.source,
      message: r.isExercise ? null : "음… 어떤 운동인지 잘 모르겠어! 다시 적어 줄래?",
    });
  } catch (err) {
    return handleRouteError(err);
  }
}
