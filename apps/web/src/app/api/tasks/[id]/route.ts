import { deleteTask, updateTask } from "@/lib/tasks";
import {
  handleRouteError,
  jsonOk,
  parsePositiveInt,
  readJsonBody,
  requireUserByNickname,
} from "@/lib/users";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const taskId = parsePositiveInt(id, "invalid_task_id");
    const body = await readJsonBody(request);
    const user = await requireUserByNickname(body.nickname);
    const task = await updateTask(user.id, taskId, {
      title: body.title as string | undefined,
      difficulty: body.difficulty as number | undefined,
      status: body.status as string | undefined,
    });
    return jsonOk({ task });
  } catch (err) {
    return handleRouteError(err);
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const taskId = parsePositiveInt(id, "invalid_task_id");
    const url = new URL(request.url);
    const user = await requireUserByNickname(
      url.searchParams.get("nickname") ?? ""
    );
    await deleteTask(user.id, taskId);
    return jsonOk({ deletedTaskId: taskId });
  } catch (err) {
    return handleRouteError(err);
  }
}
