import { KOREAN_CITIES } from "@/lib/weather/cities";
import { cellOf } from "@/lib/weather/service";
import { jsonOk } from "@/lib/users";

/** GET /api/weather/cities → { ok, cities: { name, lat, lon }[] } (coordinates rounded to 0.1°) */
export async function GET() {
  return jsonOk({ cities: KOREAN_CITIES.map((c) => ({ name: c.name, ...cellOf(c.lat, c.lon) })) });
}
