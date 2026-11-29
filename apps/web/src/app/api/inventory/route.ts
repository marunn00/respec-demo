import { getInventoryWithUsage } from "@/lib/inventory";
import {
  handleRouteError,
  jsonOk,
  requireUserByNickname,
} from "@/lib/users";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const user = await requireUserByNickname(
      url.searchParams.get("nickname") ?? ""
    );
    const items = await getInventoryWithUsage(user.id);
    return jsonOk({
      points: user.points,
      items,
    });
  } catch (err) {
    return handleRouteError(err);
  }
}
