import { deleteContact, updateContact } from "@/lib/contacts";
import { handleRouteError, jsonOk, parsePositiveInt, readJsonBody, requireUserByNickname } from "@/lib/users";

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: Ctx) {
  try {
    const id = parsePositiveInt((await context.params).id, "invalid_contact_id");
    const body = await readJsonBody(request);
    const user = await requireUserByNickname(body.nickname);
    const contact = await updateContact(user.id, id, body);
    return jsonOk({ contact });
  } catch (err) {
    return handleRouteError(err);
  }
}

export async function DELETE(request: Request, context: Ctx) {
  try {
    const id = parsePositiveInt((await context.params).id, "invalid_contact_id");
    const body = await readJsonBody(request);
    const user = await requireUserByNickname(body.nickname);
    await deleteContact(user.id, id);
    return jsonOk({ ok: true });
  } catch (err) {
    return handleRouteError(err);
  }
}
