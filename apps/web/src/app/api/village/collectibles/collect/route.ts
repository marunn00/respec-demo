import { collectWorldCollectible } from "@/lib/collectibles";
import { ApiError, handleRouteError, jsonOk, readJsonBody, requireUserByNickname } from "@/lib/users";

export async function POST(request: Request) {
  try {
    const body = await readJsonBody(request);
    const user = await requireUserByNickname(body.nickname);
    const rawId = body.collectibleId ?? body.id;
    if (typeof rawId !== "number" || !Number.isSafeInteger(rawId) || rawId <= 0) {
      throw new ApiError(400, "invalid_collectible_id");
    }
    const result = await collectWorldCollectible(user.id, rawId);
    return jsonOk(result);
  } catch (err) {
    return handleRouteError(err);
  }
}
