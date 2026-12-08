import { addClassBlock } from "@/lib/timetable/service";
import { handleRouteError, jsonOk, readJsonBody, requireUserByNickname } from "@/lib/users";

export async function POST(request: Request) {
  try {
    const body = await readJsonBody(request);
    const user = await requireUserByNickname(body.nickname);
    return jsonOk({ block: await addClassBlock(user.id, body) }, 201);
  } catch (err) {
    return handleRouteError(err);
  }
}
