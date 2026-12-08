import { getPublicPoll, submitPublicResponse } from "@/lib/meeting/service";
import { handleRouteError, jsonOk, readJsonBody } from "@/lib/users";

export async function GET(_request: Request, context: { params: Promise<{ token: string }> }) {
  try {
    return jsonOk({ ...(await getPublicPoll((await context.params).token)) });
  } catch (err) {
    return handleRouteError(err);
  }
}

export async function POST(request: Request, context: { params: Promise<{ token: string }> }) {
  try {
    const { token } = await context.params;
    const body = await readJsonBody(request);
    const { editSecret } = await submitPublicResponse(token, body.name, body.freeSlots, body.editSecret);
    return jsonOk({ ok: true, editSecret });
  } catch (err) {
    return handleRouteError(err);
  }
}
