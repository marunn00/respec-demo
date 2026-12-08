import { suggestStartSlots } from "@/lib/deadlines/service";
import { handleRouteError, jsonOk, parsePositiveInt, requireUserByNickname } from "@/lib/users";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const taskId = parsePositiveInt((await context.params).id, "invalid_task_id");
    const user = await requireUserByNickname(new URL(request.url).searchParams.get("nickname") ?? "");
    return jsonOk({ slots: await suggestStartSlots(user.id, taskId) });
  } catch (err) {
    return handleRouteError(err);
  }
}
