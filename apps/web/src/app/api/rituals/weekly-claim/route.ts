import { claimWeeklyRitual } from "@/lib/rituals";
import { handleRouteError, jsonOk, readJsonBody, requireUserByNickname } from "@/lib/users";

export async function POST(request: Request) {
  try {
    const body = await readJsonBody(request);
    const user = await requireUserByNickname(body.nickname);
    const result = await claimWeeklyRitual(user.id);
    return jsonOk(result);
  } catch (err) {
    return handleRouteError(err);
  }
}
