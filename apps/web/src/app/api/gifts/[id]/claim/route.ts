import { claimPetGift } from "@/lib/gifts";
import { handleRouteError, jsonOk, parsePositiveInt, readJsonBody, requireUserByNickname } from "@/lib/users";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const giftId = parsePositiveInt(id, "invalid_gift_id");
    const body = await readJsonBody(request);
    const user = await requireUserByNickname(body.nickname);
    const result = await claimPetGift(user.id, giftId);
    return jsonOk(result);
  } catch (err) {
    return handleRouteError(err);
  }
}
