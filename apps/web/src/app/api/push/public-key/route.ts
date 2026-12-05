import { getVapidPublicKey } from "@/lib/push/vapid";
import { jsonOk } from "@/lib/users";

export const dynamic = "force-dynamic";

/** GET /api/push/public-key → { ok, publicKey: string | null } */
export async function GET() {
  return jsonOk({ publicKey: getVapidPublicKey() });
}
