import { getClashToday } from "@/lib/cards/service";
import { handleRouteError, jsonOk, requireUserByNickname } from "@/lib/users";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const user = await requireUserByNickname(url.searchParams.get("nickname") ?? "");
    const today = await getClashToday(user.id);
    return jsonOk({ ...today, today });
  } catch (err) {
    return handleRouteError(err);
  }
}
