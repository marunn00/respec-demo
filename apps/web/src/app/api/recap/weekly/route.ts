import { getWeeklyRecap } from "@/lib/recap";
import { handleRouteError, jsonOk, requireUserByNickname } from "@/lib/users";

export const dynamic = "force-dynamic";

/** GET /api/recap/weekly?nickname=&week=YYYY-MM-DD → { ok, recap, ...recap } */
export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const user = await requireUserByNickname(url.searchParams.get("nickname") ?? "");
    const week = url.searchParams.get("week") ?? undefined;
    const recap = await getWeeklyRecap(user.id, week);
    return jsonOk({ recap, ...recap });
  } catch (err) {
    return handleRouteError(err);
  }
}
