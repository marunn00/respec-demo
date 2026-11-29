import { getFriendRoomDetail } from "@/lib/friends";
import { handleRouteError, jsonOk } from "@/lib/users";

function safeDecodeParam(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

export async function GET(
  request: Request,
  context: { params: Promise<{ nickname: string }> }
) {
  try {
    const { nickname } = await context.params;
    const url = new URL(request.url);
    const viewerNickname = url.searchParams.get("nickname") ?? undefined;
    const detail = await getFriendRoomDetail(
      safeDecodeParam(nickname),
      viewerNickname
    );
    return jsonOk(detail);
  } catch (err) {
    return handleRouteError(err);
  }
}
