import { savePushSubscription } from "@/lib/push/send";
import { handleRouteError, jsonOk, readJsonBody, requireUserByNickname } from "@/lib/users";

/** POST /api/push/subscribe { nickname, subscription: PushSubscriptionJSON } → { ok } */
export async function POST(request: Request) {
  try {
    const body = await readJsonBody(request);
    const user = await requireUserByNickname(body.nickname);
    await savePushSubscription(user.id, body.subscription);
    return jsonOk({});
  } catch (err) {
    return handleRouteError(err);
  }
}
