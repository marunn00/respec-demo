import { getRitualToday } from "@/lib/rituals";
import { handleRouteError, jsonOk, requireUserByNickname } from "@/lib/users";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const user = await requireUserByNickname(url.searchParams.get("nickname") ?? "");
    const ritual = await getRitualToday(user.id);
    return jsonOk({ ritual, ...ritual });
  } catch (err) {
    return handleRouteError(err);
  }
}
