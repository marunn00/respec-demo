import { confirmPoll, requireOwnedPoll } from "@/lib/meeting/service";
import { ApiError, handleRouteError, jsonOk, parsePositiveInt, readJsonBody, requireUserByNickname } from "@/lib/users";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const id = parsePositiveInt((await context.params).id, "invalid_poll_id");
    const body = await readJsonBody(request);
    const user = await requireUserByNickname(body.nickname);
    if (typeof body.start !== "string") throw new ApiError(400, "invalid_start");
    return jsonOk(await confirmPoll(await requireOwnedPoll(user.id, id), body.start, new URL(request.url).origin));
  } catch (err) {
    return handleRouteError(err);
  }
}
