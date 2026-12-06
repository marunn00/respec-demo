import { CATALOG_ITEMS, getCatalogItemMeta, getDailyDeals } from "@/lib/catalog";
import { getInventoryWithUsage } from "@/lib/inventory";
import {
  handleRouteError,
  jsonOk,
  requireUserByNickname,
} from "@/lib/users";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const typeFilter = url.searchParams.get("type");
    const categoryFilter = url.searchParams.get("category");
    const nickname = url.searchParams.get("nickname");

    const items = CATALOG_ITEMS.filter((item) => {
      if (typeFilter && item.type !== typeFilter) return false;
      if (
        categoryFilter &&
        item.category !== categoryFilter &&
        item.category !== "all"
      ) {
        return false;
      }
      return true;
    }).map((item) => {
      const meta = getCatalogItemMeta(item.id);
      return { ...item, currency: meta.currency, zone: meta.zone };
    });

    const dailyDeals = getDailyDeals();

    if (nickname && nickname.trim().length > 0) {
      const user = await requireUserByNickname(nickname);
      const inventory = await getInventoryWithUsage(user.id);
      return jsonOk({
        items,
        dailyDeals,
        points: user.points,
        clovers: user.clovers,
        inventory,
      });
    }

    return jsonOk({ items, dailyDeals });
  } catch (err) {
    return handleRouteError(err);
  }
}
