import { addWeight, applyWeeklyAdjust, getWeightSummary } from "@/lib/meal/service";
import {
  handleRouteError,
  jsonOk,
  parsePositiveInt,
  readJsonBody,
  requireUserByNickname,
} from "@/lib/users";

/** 만 19세 이상만 (미성년은 403 minor_weight). 체중은 LLM에 보내지 않는다. */
export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const petId = parsePositiveInt(id, "invalid_pet_id");
    const url = new URL(request.url);
    const user = await requireUserByNickname(url.searchParams.get("nickname") ?? "");
    return jsonOk(await getWeightSummary(user.id, petId));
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
    return jsonOk(await addWeight(user.id, petId, body.kg), 201);
  } catch (err) {
    return handleRouteError(err);
  }
}

/** 주간 점검 제안 적용. 서버가 방금 계산한 값과 같을 때만 반영한다. */
export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const petId = parsePositiveInt(id, "invalid_pet_id");
    const body = await readJsonBody(request);
    const user = await requireUserByNickname(body.nickname);
    return jsonOk(await applyWeeklyAdjust(user.id, petId, body.adjustKcal));
  } catch (err) {
    return handleRouteError(err);
  }
}
