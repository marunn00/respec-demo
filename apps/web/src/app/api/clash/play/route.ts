import { playClashToday } from "@/lib/cards/service";
import { handleRouteError, jsonOk, readJsonBody, requireUserByNickname } from "@/lib/users";

export async function POST(request: Request) {
  try {
    const body = await readJsonBody(request);
    const user = await requireUserByNickname(body.nickname);
    const res = await playClashToday(user.id, {
      draftCardId: body.draftCardId,
      benchKeys: body.benchKeys,
    });
    return jsonOk(res);
  } catch (err) {
    return handleRouteError(err);
  }
}
