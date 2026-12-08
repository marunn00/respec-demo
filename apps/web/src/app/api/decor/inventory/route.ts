import { listDecorInventory } from "@/lib/decor/service";
import { handleRouteError, jsonOk, requireUserByNickname } from "@/lib/users";

export const dynamic = "force-dynamic";

/** GET /api/decor/inventory?nickname=&scope=room|yard|wearable → { ok, scope, items } */
export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const user = await requireUserByNickname(url.searchParams.get("nickname") ?? "");
    const scope = url.searchParams.get("scope");
    const data = await listDecorInventory(user.id, scope);
    return jsonOk(data);
  } catch (err) {
    return handleRouteError(err);
  }
}
