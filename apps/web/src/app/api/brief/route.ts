import { buildBrief } from "@/lib/deadlines/service";
import { handleRouteError, jsonOk, requireUserByNickname } from "@/lib/users";

export async function GET(request: Request) {
  try {
    const user = await requireUserByNickname(new URL(request.url).searchParams.get("nickname") ?? "");
    return jsonOk({ brief: await buildBrief(user.id) });
  } catch (err) {
    return handleRouteError(err);
  }
}
