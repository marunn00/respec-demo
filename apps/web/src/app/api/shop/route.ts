import { getShopCatalog } from "@/lib/decor/service";
import {
  handleRouteError,
  jsonOk,
  requireUserByNickname,
} from "@/lib/users";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const typeFilter = url.searchParams.get("type");
    const categoryFilter = url.searchParams.get("category");
    const kindFilter = url.searchParams.get("kind");
    const nickname = url.searchParams.get("nickname");

    const user =
      nickname && nickname.trim().length > 0
        ? await requireUserByNickname(nickname)
        : null;

    const data = await getShopCatalog(user?.id ?? null, {
      type: typeFilter,
      category: categoryFilter,
      kind: kindFilter,
    });
    return jsonOk(data);
  } catch (err) {
    return handleRouteError(err);
  }
}
