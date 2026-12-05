import type { DevClockDto } from "@/lib/contracts";
import { isDevClockEnabled, isDevClockOverridden, now, setDevClock } from "@/lib/life/clock";
import { runLifeTick } from "@/lib/life/engine";
import { setLastDevClockEvaluation } from "@/lib/life/devClockState";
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
 * POST /api/dev/clock { at: ISO | null, nickname? } → { ok, at, overridden, enabled, evaluating }
 * Moves the clock and returns immediately (QA P1-13). One life-engine evaluation then runs in
 * the background (only `nickname`'s pets when given); its results arrive over SSE
 * (proactive_message, inbox_updated, life_state_changed).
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

    let userId: number | undefined;
    if (body.nickname !== undefined) {
      const user = await prisma.user.findUnique({ where: { nickname: normalizeNickname(body.nickname) } });
      userId = user?.id;
    }
    setLastDevClockEvaluation(
      runLifeTick(now(), userId ? { userId } : {}).catch((err) => {
        console.warn("[dev-clock] evaluation failed:", err instanceof Error ? err.message : String(err));
        return 0;
      })
    );
    return jsonOk({ ...dto(), evaluating: true });
  } catch (err) {
    return handleRouteError(err);
  }
}
