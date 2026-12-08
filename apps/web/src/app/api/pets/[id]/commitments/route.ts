import { changeCommitment, listCommitments } from "@/lib/life/commitments";
import { handleRouteError, jsonOk, parsePositiveInt, readJsonBody, requireUserByNickname } from "@/lib/users";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string }> };
export async function GET(request: Request, context: Context) {
  try {
    const { id } = await context.params;
    const user = await requireUserByNickname(new URL(request.url).searchParams.get("nickname") ?? "");
    return jsonOk({ commitments: await listCommitments(user.id, parsePositiveInt(id)) });
  } catch (e) { return handleRouteError(e); }
}
export async function POST(request: Request, context: Context) {
  try {
    const { id } = await context.params;
    const body = await readJsonBody(request);
    const user = await requireUserByNickname(body.nickname);
    return jsonOk({ commitment: await changeCommitment(user.id, parsePositiveInt(id), parsePositiveInt(String(body.commitmentId)), String(body.action)) });
  } catch (e) { return handleRouteError(e); }
}
