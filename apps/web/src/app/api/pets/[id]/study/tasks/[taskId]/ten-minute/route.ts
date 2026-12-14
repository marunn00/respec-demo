// Study pet API (port of LeesuY008(이수용)'s study-pet MVP, branch LEESUYONG, study-pet/apps/api/src/server.ts).
// Auth follows the meal routes (nickname → owner, pet must be a study pet); their token/host checks are not used here.
import { studyTenMinute } from "@/lib/study/service";
import {
  handleRouteError,
  jsonOk,
  parsePositiveInt,
  readJsonBody,
  requireUserByNickname,
} from "@/lib/users";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string; taskId: string }> }
) {
  try {
    const params = await context.params;
    const petId = parsePositiveInt(params.id, "invalid_pet_id");
    const taskId = parsePositiveInt(params.taskId, "invalid_task_id");
    const body = await readJsonBody(request);
    const user = await requireUserByNickname(body.nickname);
    return jsonOk({ state: await studyTenMinute(user.id, petId, taskId) });
  } catch (err) {
    return handleRouteError(err);
  }
}
