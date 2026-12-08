import { deleteClassBlock } from "@/lib/timetable/service";
import { handleRouteError, jsonOk, parsePositiveInt, readJsonBody, requireUserByNickname } from "@/lib/users";

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const id = parsePositiveInt((await context.params).id, "invalid_class_block_id");
    const body = await readJsonBody(request);
    const user = await requireUserByNickname(body.nickname);
    await deleteClassBlock(user.id, id);
    return jsonOk({});
  } catch (err) {
    return handleRouteError(err);
  }
}
