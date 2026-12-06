import { getSeasonNow } from "@/lib/calendar/solarTerms";
import { handleRouteError, jsonOk } from "@/lib/users";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const atParam = url.searchParams.get("at");
    const normalizedAt = atParam ? atParam.trim().replace(/ (\d{2}:\d{2})$/, "+$1") : null;
    const at = normalizedAt && !Number.isNaN(Date.parse(normalizedAt)) ? new Date(normalizedAt) : undefined;
    const season = getSeasonNow(at);
    return jsonOk({ season });
  } catch (err) {
    return handleRouteError(err);
  }
}
