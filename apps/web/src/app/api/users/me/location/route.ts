import { updateUserLocation } from "@/lib/weather/service";
import { handleRouteError, jsonOk, readJsonBody, requireUserByNickname } from "@/lib/users";

/**
 * PUT /api/users/me/location { nickname, city } | { nickname, lat, lon } (+ outingTime "HH:MM" | null)
 * → { ok, location: UserLocationDto }. Device coordinates are rounded to 0.1° before storage.
 */
export async function PUT(request: Request) {
  try {
    const body = await readJsonBody(request);
    const user = await requireUserByNickname(body.nickname);
    const location = await updateUserLocation(user.id, body);
    return jsonOk({ location });
  } catch (err) {
    return handleRouteError(err);
  }
}
