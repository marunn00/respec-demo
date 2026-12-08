import { getPollWithCandidates, requireOwnedPoll } from "@/lib/meeting/service";
import { handleRouteError, jsonOk, parsePositiveInt, requireUserByNickname } from "@/lib/users";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const id = parsePositiveInt((await context.params).id, "invalid_poll_id");
    const url = new URL(request.url);
    const user = await requireUserByNickname(url.searchParams.get("nickname") ?? "");
    return jsonOk(await getPollWithCandidates(await requireOwnedPoll(user.id, id), url.origin));
  } catch (err) {
    return handleRouteError(err);
  }
}
