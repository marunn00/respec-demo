import { syncFeedById } from "@/lib/ingest/feeds";
import { handleRouteError, jsonOk, parsePositiveInt, readJsonBody, requireUserByNickname } from "@/lib/users";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const id = parsePositiveInt((await context.params).id, "invalid_feed_id");
    const body = await readJsonBody(request);
    const user = await requireUserByNickname(body.nickname);
    return jsonOk({ sync: await syncFeedById(user.id, user.nickname, id) });
  } catch (err) {
    return handleRouteError(err);
  }
}
