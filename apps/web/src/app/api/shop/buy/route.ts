import { buyShopItemForStudio } from "@/lib/decor/service";
import {
  handleRouteError,
  jsonOk,
  readJsonBody,
  requireUserByNickname,
} from "@/lib/users";

export async function POST(request: Request) {
  try {
    const body = await readJsonBody(request);
    const user = await requireUserByNickname(body.nickname);
    const result = await buyShopItemForStudio(user.id, body.itemId, {
      useDailyDeal: body.deal === true,
    });
    return jsonOk(result);
  } catch (err) {
    return handleRouteError(err);
  }
}
