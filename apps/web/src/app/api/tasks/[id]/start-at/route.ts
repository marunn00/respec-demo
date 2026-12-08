import { serializeDeadlineTask, setStartAt } from "@/lib/deadlines/service";
import { handleRouteError, jsonOk, parsePositiveInt, readJsonBody, requireUserByNickname } from "@/lib/users";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const taskId = parsePositiveInt((await context.params).id, "invalid_task_id");
    const body = await readJsonBody(request);
    const user = await requireUserByNickname(body.nickname);
    return jsonOk({ task: serializeDeadlineTask(await setStartAt(user.id, taskId, body.startAt ?? null)) });
  } catch (err) {
    return handleRouteError(err);
  }
}
