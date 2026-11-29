import { createGuestbookEntry, listGuestbookEntries } from "@/lib/friends";
import { handleRouteError, jsonOk, readJsonBody } from "@/lib/users";

function safeDecodeParam(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ nickname: string }> }
) {
  try {
    const { nickname } = await context.params;
    const entries = await listGuestbookEntries(safeDecodeParam(nickname));
    return jsonOk({ entries });
  } catch (err) {
    return handleRouteError(err);
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ nickname: string }> }
) {
  try {
    const { nickname } = await context.params;
    const body = await readJsonBody(request);
    const entry = await createGuestbookEntry(safeDecodeParam(nickname), {
      authorNickname: body.authorNickname ?? body.nickname,
      content: body.content,
      petId: body.petId,
    });
    return jsonOk({ entry }, 201);
  } catch (err) {
    return handleRouteError(err);
  }
}
