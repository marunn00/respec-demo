import { getUserMe, handleRouteError, jsonOk } from "@/lib/users";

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
