import {
  expandUserIsland,
  getUserIslandState,
  inviteIslandResident,
} from "@/lib/islandServer";
import {
  ApiError,
  handleRouteError,
  jsonOk,
  readJsonBody,
  requireUserByNickname,
} from "@/lib/users";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const nickname = url.searchParams.get("nickname") ?? "";
    const user = await requireUserByNickname(nickname);
    const island = await getUserIslandState(user.id);
    return jsonOk({ island });
  } catch (err) {
    return handleRouteError(err);
  }
}

export async function POST(request: Request) {
  try {
    const body = await readJsonBody(request);
    const user = await requireUserByNickname(body.nickname);
    const action = body.action;

    if (action === "expand") {
      const result = await expandUserIsland(user.id);
      return jsonOk(result);
    }

    if (action === "invite_resident") {
      const result = await inviteIslandResident(user.id, body.residentId);
      return jsonOk(result, 201);
    }

    throw new ApiError(400, "invalid_island_action");
  } catch (err) {
    return handleRouteError(err);
  }
}
