import { getPreferences, updatePreferences } from "@/lib/life/preferences";
import { handleRouteError, jsonOk, parsePositiveInt, readJsonBody, requireUserByNickname } from "@/lib/users";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string }> };
export async function GET(request: Request, context: Context) {
  try { const { id } = await context.params; const user = await requireUserByNickname(new URL(request.url).searchParams.get("nickname") ?? ""); return jsonOk({ preferences: await getPreferences(user.id, parsePositiveInt(id)) }); }
  catch (e) { return handleRouteError(e); }
}
export async function PATCH(request: Request, context: Context) {
  try { const { id } = await context.params; const body = await readJsonBody(request); const user = await requireUserByNickname(body.nickname); return jsonOk({ preferences: await updatePreferences(user.id, parsePositiveInt(id), body) }); }
  catch (e) { return handleRouteError(e); }
}
