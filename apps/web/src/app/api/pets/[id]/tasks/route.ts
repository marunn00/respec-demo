import { createPetTask, listPetTasks } from "@/lib/tasks";
import {
  handleRouteError,
  jsonOk,
  parsePositiveInt,
  readJsonBody,
  requireUserByNickname,
} from "@/lib/users";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const petId = parsePositiveInt(id, "invalid_pet_id");
    const url = new URL(request.url);
    const user = await requireUserByNickname(
      url.searchParams.get("nickname") ?? ""
    );
    const tasks = await listPetTasks(user.id, petId);
    return jsonOk({ tasks });
  } catch (err) {
    return handleRouteError(err);
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const petId = parsePositiveInt(id, "invalid_pet_id");
    const body = await readJsonBody(request);
    const user = await requireUserByNickname(body.nickname);
    const task = await createPetTask(user.id, petId, {
      title: body.title as string,
      difficulty: body.difficulty as number | undefined,
      dueDate: body.dueDate as string | null | undefined,
      phase: body.phase as number | undefined,
    });
    return jsonOk({ task }, 201);
  } catch (err) {
    return handleRouteError(err);
  }
}
