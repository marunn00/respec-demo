import { getUserMe, handleRouteError, jsonOk, readJsonBody, requireUserByNickname, updateUserProfile } from "@/lib/users";
import { cachedNowForUser, locationDto } from "@/lib/weather/service";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const nickname = url.searchParams.get("nickname") ?? "";
    const result = await getUserMe(nickname);
    // Weather sync for every client (cache only — never blocks this request).
    const row = await requireUserByNickname(nickname);
    const weather = await cachedNowForUser(row);
    return jsonOk({ ...result, weather, location: locationDto(row) });
  } catch (err) {
    return handleRouteError(err);
  }
}

export async function PATCH(request: Request) {
  try {
    const body = await readJsonBody(request);
    const user = await updateUserProfile(body.nickname, { gender: body.gender });
    return jsonOk({ user });
  } catch (err) {
    return handleRouteError(err);
  }
}
