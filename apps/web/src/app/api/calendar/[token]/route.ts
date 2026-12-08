import { buildFeedForToken } from "@/lib/calendarExport/service";
import { handleRouteError } from "@/lib/users";

/** Public feed: the secret token in the URL is the only credential. Serves /api/calendar/<token>.ics */
export async function GET(_request: Request, context: { params: Promise<{ token: string }> }) {
  try {
    const body = await buildFeedForToken((await context.params).token);
    return new Response(body, {
      headers: { "Content-Type": "text/calendar; charset=utf-8", "Cache-Control": "no-store" },
    });
  } catch (err) {
    return handleRouteError(err);
  }
}
