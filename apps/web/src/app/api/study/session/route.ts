import { completeFocusSession } from "@/lib/study/session";
import { handleRouteError, jsonOk, readJsonBody, requireUserByNickname } from "@/lib/users";

export async function POST(request: Request) {
  try {
    const body = await readJsonBody(request);
    const user = await requireUserByNickname(body.nickname);
    return jsonOk({ reward: await completeFocusSession(user.id, { taskId: body.taskId, durationMin: body.durationMin }) });
  } catch (err) {
    return handleRouteError(err);
  }
}
