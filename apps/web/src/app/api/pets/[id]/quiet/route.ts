import { now } from "@/lib/life/clock";
import { setQuietIntent } from "@/lib/life/state";
import { handleRouteError, jsonOk, parsePositiveInt, readJsonBody, requireUserByNickname } from "@/lib/users";

/**
 * POST /api/pets/[id]/quiet { nickname, intent, days: 1 | 3 | 7 } → { ok, intent, until }
 * intent = a proactive message's agentIntent (rule id, "agenda", "followup") or "all".
 */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const petId = parsePositiveInt(id, "invalid_pet_id");
    const body = await readJsonBody(request);
    const user = await requireUserByNickname(body.nickname);
    const result = await setQuietIntent(user.id, petId, body.intent, body.days, now());
    return jsonOk(result);
  } catch (err) {
    return handleRouteError(err);
  }
}
