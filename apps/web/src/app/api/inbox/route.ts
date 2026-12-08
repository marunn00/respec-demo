import { listInbox } from "@/lib/life/inbox";
import { handleRouteError, jsonOk, requireUserByNickname } from "@/lib/users";

export const dynamic = "force-dynamic";

/** GET /api/inbox?nickname= → { ok, threads: InboxThreadDto[], unreadTotal } */
export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const user = await requireUserByNickname(url.searchParams.get("nickname") ?? "");
    const { threads, unreadTotal } = await listInbox(user.id);
    return jsonOk({ threads, unreadTotal });
  } catch (err) {
    return handleRouteError(err);
  }
}
