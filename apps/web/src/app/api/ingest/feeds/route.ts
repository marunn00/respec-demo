import { createFeed, listFeeds } from "@/lib/ingest/feeds";
import { handleRouteError, jsonOk, readJsonBody, requireUserByNickname } from "@/lib/users";

export async function GET(request: Request) {
  try {
    const user = await requireUserByNickname(new URL(request.url).searchParams.get("nickname") ?? "");
    return jsonOk({ feeds: await listFeeds(user.id) });
  } catch (err) {
    return handleRouteError(err);
  }
}

export async function POST(request: Request) {
  try {
    const body = await readJsonBody(request);
    const user = await requireUserByNickname(body.nickname);
    const { feed, sync } = await createFeed(user.id, user.nickname, body);
    return jsonOk({ feed, sync }, 201);
  } catch (err) {
    return handleRouteError(err);
  }
}
