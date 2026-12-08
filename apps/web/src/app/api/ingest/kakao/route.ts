import { ingestKakao } from "@/lib/ingest/drafts";
import { readUpload } from "@/lib/ingest/upload";
import { handleRouteError, jsonOk } from "@/lib/users";

export async function POST(request: Request) {
  try {
    const { user, petId, text } = await readUpload(request);
    return jsonOk({ drafts: await ingestKakao(user.id, petId, text) });
  } catch (err) {
    return handleRouteError(err);
  }
}
