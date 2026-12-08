import { listDrafts } from "@/lib/ingest/drafts";
import { handleRouteError, jsonOk, requireUserByNickname } from "@/lib/users";

export async function GET(request: Request) {
  try {
    const params = new URL(request.url).searchParams;
    const user = await requireUserByNickname(params.get("nickname") ?? "");
    return jsonOk({ drafts: await listDrafts(user.id, params.get("status") ?? "pending") });
  } catch (err) {
    return handleRouteError(err);
  }
}
