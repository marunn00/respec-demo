import { getUserCollections } from "@/lib/collections";
import { handleRouteError, jsonOk, requireUserByNickname } from "@/lib/users";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const user = await requireUserByNickname(url.searchParams.get("nickname") ?? "");
    const data = await getUserCollections(user.id);
    return jsonOk(data);
  } catch (err) {
    return handleRouteError(err);
  }
}
