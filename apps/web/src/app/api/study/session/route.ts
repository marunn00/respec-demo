import { completeFocusSession } from "@/lib/study/session";
import { assertNoStudyTimerOverlap } from "@/lib/study/service";
import { handleRouteError, jsonOk, readJsonBody, requireUserByNickname } from "@/lib/users";

export async function POST(request: Request) {
  try {
    const body = await readJsonBody(request);
    const user = await requireUserByNickname(body.nickname);
    // The study pet's own timer already counts these minutes (no double reward).
    await assertNoStudyTimerOverlap(user.id, body.durationMin);
    return jsonOk({ reward: await completeFocusSession(user.id, { taskId: body.taskId, durationMin: body.durationMin }) });
  } catch (err) {
    return handleRouteError(err);
  }
}
