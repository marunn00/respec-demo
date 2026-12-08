import { weatherForUser } from "@/lib/weather/service";
import { handleRouteError, jsonOk, requireUserByNickname } from "@/lib/users";

export const dynamic = "force-dynamic";

/** GET /api/weather?nickname= → { ok, now, forecast, location, stale } */
export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const user = await requireUserByNickname(url.searchParams.get("nickname") ?? "");
    return jsonOk(await weatherForUser(user));
  } catch (err) {
    return handleRouteError(err);
  }
}
