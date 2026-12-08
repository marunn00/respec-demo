import { listPendingGifts } from "@/lib/gifts";
import { handleRouteError, jsonOk, requireUserByNickname } from "@/lib/users";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const user = await requireUserByNickname(url.searchParams.get("nickname") ?? "");
    const gifts = await listPendingGifts(user.id);
    return jsonOk({ gifts });
  } catch (err) {
    return handleRouteError(err);
  }
}
