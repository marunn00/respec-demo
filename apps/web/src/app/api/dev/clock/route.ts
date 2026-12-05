import type { DevClockDto } from "@/lib/contracts";
import { isDevClockEnabled, isDevClockOverridden, now, setDevClock } from "@/lib/life/clock";
import { runLifeTick } from "@/lib/life/engine";
import { prisma } from "@/lib/db";
import { ApiError, handleRouteError, jsonError, jsonOk, normalizeNickname, readJsonBody } from "@/lib/users";

export const dynamic = "force-dynamic";

function dto(): DevClockDto {
  return { at: now().toISOString(), overridden: isDevClockOverridden(), enabled: isDevClockEnabled() };
}

/** GET /api/dev/clock → { ok, at, overridden, enabled } (404 unless DEV_CLOCK=1) */
export async function GET() {
  if (!isDevClockEnabled()) return jsonError(404, "not_found");
  return jsonOk({ ...dto() });
}

/**
 * POST /api/dev/clock { at: ISO | null, nickname? } → same shape + contacts.
 * Runs one life-engine evaluation right away (only `nickname`s pets when given) so the demo
 * sees the result immediately.
 */
export async function POST(request: Request) {
  if (!isDevClockEnabled()) return jsonError(404, "not_found");
  try {
    const body = await readJsonBody(request);
    if (body.at === null) {
      setDevClock(null);
    } else if (typeof body.at === "string" && !Number.isNaN(Date.parse(body.at))) {
      setDevClock(new Date(body.at));
    } else {
      throw new ApiError(400, "invalid_at");
    }

    let contacts = 0;
    let userId: number | undefined;
    if (body.nickname !== undefined) {
      const user = await prisma.user.findUnique({ where: { nickname: normalizeNickname(body.nickname) } });
      userId = user?.id;
    }
    // Awaited so the caller sees the result; other users' pets catch up on the next 60 s tick.
    contacts = await runLifeTick(now(), userId ? { userId } : {});
    return jsonOk({ ...dto(), contacts });
  } catch (err) {
    return handleRouteError(err);
  }
}
