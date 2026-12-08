import { buildMailDraft } from "@/lib/deadlines/mail";
import { ApiError, handleRouteError, jsonOk, parsePositiveInt, readJsonBody, requireUserByNickname } from "@/lib/users";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const contactId = parsePositiveInt((await context.params).id, "invalid_contact_id");
    const body = await readJsonBody(request);
    const user = await requireUserByNickname(body.nickname);
    let taskId: number | null = null;
    if (body.taskId !== undefined && body.taskId !== null) {
      if (typeof body.taskId !== "number" || !Number.isSafeInteger(body.taskId) || body.taskId <= 0) throw new ApiError(400, "invalid_task_id");
      taskId = body.taskId;
    }
    return jsonOk(await buildMailDraft(user.id, user.nickname, contactId, { taskId, purpose: body.purpose }));
  } catch (err) {
    return handleRouteError(err);
  }
}
