import { getConnectorStatus } from "@/lib/connectors/hub";
import { handleRouteError, jsonOk, requireUserByNickname } from "@/lib/users";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const user = await requireUserByNickname(url.searchParams.get("nickname") ?? "");
    return jsonOk({ status: await getConnectorStatus(user.id, { host: url.hostname }) });
  } catch (err) {
    return handleRouteError(err);
  }
}
