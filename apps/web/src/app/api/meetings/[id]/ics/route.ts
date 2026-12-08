import { buildIcs, requireOwnedPoll } from "@/lib/meeting/service";
import { handleRouteError, parsePositiveInt, requireUserByNickname } from "@/lib/users";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const id = parsePositiveInt((await context.params).id, "invalid_poll_id");
    const user = await requireUserByNickname(new URL(request.url).searchParams.get("nickname") ?? "");
    const ics = buildIcs(await requireOwnedPoll(user.id, id));
    return new Response(ics, { headers: { "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": `attachment; filename="meeting-${id}.ics"` } });
  } catch (err) {
    return handleRouteError(err);
  }
}
