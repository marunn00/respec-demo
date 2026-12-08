import { listDeadlines } from "@/lib/deadlines/service";
import { ApiError, handleRouteError, jsonOk, requireUserByNickname } from "@/lib/users";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const user = await requireUserByNickname(url.searchParams.get("nickname") ?? "");
    const raw = url.searchParams.get("days");
    const days = raw === null ? 7 : Number(raw);
    if (!Number.isInteger(days) || days < 1 || days > 60) throw new ApiError(400, "invalid_days");
    return jsonOk({ deadlines: await listDeadlines(user.id, days) });
  } catch (err) {
    return handleRouteError(err);
  }
}
