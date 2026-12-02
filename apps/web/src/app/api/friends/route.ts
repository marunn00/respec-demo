import { addFriend, listFriends } from "@/lib/friends";
import {
  handleRouteError,
  jsonOk,
  readJsonBody,
  requireUserByNickname,
} from "@/lib/users";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const user = await requireUserByNickname(
      url.searchParams.get("nickname") ?? ""
    );
    const friends = await listFriends(user.id);
    return jsonOk({ friends });
  } catch (err) {
    return handleRouteError(err);
  }
}

export async function POST(request: Request) {
  try {
    const body = await readJsonBody(request);
    const user = await requireUserByNickname(body.nickname);
    const friend = await addFriend(user.id, body.friendNickname);
    return jsonOk({ friend }, 201);
  } catch (err) {
    return handleRouteError(err);
  }
}
