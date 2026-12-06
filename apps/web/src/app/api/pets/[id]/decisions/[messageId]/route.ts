import { getDecision } from "@/lib/life/decisions";
import { handleRouteError, jsonOk, parsePositiveInt, requireUserByNickname } from "@/lib/users";
export const dynamic = "force-dynamic";
export async function GET(request: Request, context: { params: Promise<{ id: string; messageId: string }> }) {
  try {
    const { id, messageId } = await context.params;
    const user = await requireUserByNickname(new URL(request.url).searchParams.get("nickname") ?? "");
    return jsonOk({ decision: await getDecision(user.id, parsePositiveInt(id), parsePositiveInt(messageId)) });
  } catch (e) { return handleRouteError(e); }
}
