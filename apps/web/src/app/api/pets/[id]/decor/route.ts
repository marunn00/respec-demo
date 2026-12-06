import { getDecorDraft, saveDecorDraft } from "@/lib/decor/service";
import {
  handleRouteError,
  jsonOk,
  parsePositiveInt,
  readJsonBody,
  requireUserByNickname,
} from "@/lib/users";

export const dynamic = "force-dynamic";

/** GET /api/pets/[id]/decor?nickname=&scope=room|yard → { ok, draft, pet } */
export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const petId = parsePositiveInt(id, "invalid_pet_id");
    const url = new URL(request.url);
    const user = await requireUserByNickname(url.searchParams.get("nickname") ?? "");
    const scope = url.searchParams.get("scope");
    const res = await getDecorDraft(user.id, petId, scope);
    return jsonOk(res);
  } catch (err) {
    return handleRouteError(err);
  }
}

/** PUT /api/pets/[id]/decor { nickname, scope, themeId?, skinId?, items } → { ok, draft, keyMap, pet } */
export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const petId = parsePositiveInt(id, "invalid_pet_id");
    const body = await readJsonBody(request);
    const user = await requireUserByNickname(body.nickname);
    const result = await saveDecorDraft(user.id, petId, {
      scope: body.scope,
      themeId: body.themeId,
      skinId: body.skinId,
      items: body.items,
    });
    return jsonOk(result);
  } catch (err) {
    return handleRouteError(err);
  }
}
