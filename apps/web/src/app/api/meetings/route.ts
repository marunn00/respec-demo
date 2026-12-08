import { createPoll } from "@/lib/meeting/service";
import { ApiError, handleRouteError, jsonOk, readJsonBody, requireUserByNickname } from "@/lib/users";

function optionalInt(v: unknown, code: string): number | undefined {
  if (v === undefined || v === null) return undefined;
  if (typeof v !== "number" || !Number.isInteger(v)) throw new ApiError(400, code);
  return v;
}

export async function POST(request: Request) {
  try {
    const body = await readJsonBody(request);
    const user = await requireUserByNickname(body.nickname);
    if (typeof body.title !== "string") throw new ApiError(400, "invalid_title");
    if (!Array.isArray(body.participants) || body.participants.some(p => typeof p !== "string")) throw new ApiError(400, "invalid_participants");
    const poll = await createPoll(
      user,
      { title: body.title, taskId: optionalInt(body.taskId, "invalid_task_id"), durationMin: optionalInt(body.durationMin, "invalid_duration"), days: optionalInt(body.days, "invalid_days"), participants: body.participants as string[] },
      new URL(request.url).origin
    );
    return jsonOk({ poll }, 201);
  } catch (err) {
    return handleRouteError(err);
  }
}
