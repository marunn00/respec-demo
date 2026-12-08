import { serializeDeadlineTask, snoozeTask } from "@/lib/deadlines/service";
import { handleRouteError, jsonOk, parsePositiveInt, readJsonBody, requireUserByNickname } from "@/lib/users";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const taskId = parsePositiveInt((await context.params).id, "invalid_task_id");
    const user = await requireUserByNickname((await readJsonBody(request)).nickname);
    const { task, remainingToday } = await snoozeTask(user.id, taskId);
    return jsonOk({ task: serializeDeadlineTask(task), remainingToday });
  } catch (err) {
    return handleRouteError(err);
  }
}
