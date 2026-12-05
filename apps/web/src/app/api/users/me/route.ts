import { getUserMe, handleRouteError, jsonOk, readJsonBody, updateUserProfile } from "@/lib/users";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const nickname = url.searchParams.get("nickname") ?? "";
    const result = await getUserMe(nickname);
    return jsonOk(result);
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
