import { deleteMemory, editMemory, listMemories, writeMemory } from "@/lib/life/memory";
import { handleRouteError, jsonOk, parsePositiveInt, readJsonBody, requireUserByNickname } from "@/lib/users";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string }> };
export async function GET(request: Request, context: Context) {
  try { const { id } = await context.params; const user = await requireUserByNickname(new URL(request.url).searchParams.get("nickname") ?? ""); return jsonOk({ memories: await listMemories(user.id, parsePositiveInt(id)) }); }
  catch (e) { return handleRouteError(e); }
}
async function mutate(request: Request, context: Context, action: "post" | "patch" | "delete") {
  try {
    const { id } = await context.params; const body = await readJsonBody(request); const user = await requireUserByNickname(body.nickname); const petId = parsePositiveInt(id);
    if (action === "post") await writeMemory(user.id, petId, { content: body.content, kind: body.kind });
    else if (action === "patch") await editMemory(user.id, petId, parsePositiveInt(String(body.memoryId ?? body.id)), body.content);
    else await deleteMemory(user.id, petId, parsePositiveInt(String(body.memoryId ?? body.id)));
    return jsonOk({ memories: await listMemories(user.id, petId) });
  } catch (e) { return handleRouteError(e); }
}
export const POST = (r: Request, c: Context) => mutate(r, c, "post");
export const PATCH = (r: Request, c: Context) => mutate(r, c, "patch");
export const DELETE = (r: Request, c: Context) => mutate(r, c, "delete");
