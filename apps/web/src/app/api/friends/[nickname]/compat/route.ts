import { computeFriendCompat } from "@/lib/life";
import {
  handleRouteError,
  jsonOk,
  readJsonBody,
  requireUserByNickname,
} from "@/lib/users";

function safeDecodeParam(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ nickname: string }> }
) {
  try {
    const { nickname } = await context.params;
    const body = await readJsonBody(request);
    const user = await requireUserByNickname(body.nickname);
    const result = await computeFriendCompat(
      user.id,
      safeDecodeParam(nickname),
      body.petId
    );
    return jsonOk(result);
  } catch (err) {
    return handleRouteError(err);
  }
}
