import { dismissDraft } from "@/lib/ingest/drafts";
import { handleRouteError, jsonOk, parsePositiveInt, readJsonBody, requireUserByNickname } from "@/lib/users";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const id = parsePositiveInt((await context.params).id, "invalid_draft_id");
    const body = await readJsonBody(request);
    const user = await requireUserByNickname(body.nickname);
    return jsonOk({ draft: await dismissDraft(user.id, id) });
  } catch (err) {
    return handleRouteError(err);
  }
}
