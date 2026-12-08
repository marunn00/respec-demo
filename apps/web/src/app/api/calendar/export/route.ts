import { feedUrl, getExportToken, rotateExportToken } from "@/lib/calendarExport/service";
import { handleRouteError, jsonOk, readJsonBody, requireUserByNickname } from "@/lib/users";

function publicOrigin(request: Request): string {
  const configured = process.env.APP_ORIGIN?.trim();
  if (configured && /^https?:\/\//i.test(configured)) return configured.replace(/\/+$/, "");
  const fwdHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const fwdProto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase();
  if (fwdHost && /^[a-z0-9.-]+(:\d+)?$/i.test(fwdHost)) {
    const proto = fwdProto === "https" || fwdProto === "http" ? fwdProto : "https";
    return `${proto}://${fwdHost}`;
  }
  return new URL(request.url).origin;
}

export async function GET(request: Request) {
  try {
    const user = await requireUserByNickname(new URL(request.url).searchParams.get("nickname") ?? "");
    const token = await getExportToken(user.id);
    return jsonOk({ url: token ? feedUrl(publicOrigin(request), token) : null });
  } catch (err) {
    return handleRouteError(err);
  }
}

/** Creates the subscription URL, or rotates it so the previous one stops working. */
export async function POST(request: Request) {
  try {
    const user = await requireUserByNickname((await readJsonBody(request)).nickname);
    const token = await rotateExportToken(user.id);
    return jsonOk({ url: feedUrl(publicOrigin(request), token) });
  } catch (err) {
    return handleRouteError(err);
  }
}
