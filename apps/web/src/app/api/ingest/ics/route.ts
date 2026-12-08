import { syncIcsText } from "@/lib/ingest/sync";
import { readUpload } from "@/lib/ingest/upload";
import { handleRouteError, jsonOk } from "@/lib/users";

export async function POST(request: Request) {
  try {
    const { user, petId, text } = await readUpload(request);
    const sync = await syncIcsText({ userId: user.id, nickname: user.nickname, petId, text, kind: "ics_file" });
    return jsonOk({ sync });
  } catch (err) {
    return handleRouteError(err);
  }
}
