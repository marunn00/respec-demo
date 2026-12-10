// Study pet API (port of LeesuY008(이수용)'s study-pet MVP, branch LEESUYONG, study-pet/apps/api/src/server.ts).
// Auth follows the meal routes (nickname → owner, pet must be a study pet); their token/host checks are not used here.
import { deleteStudyData, getStudyState, setupStudyPet } from "@/lib/study/service";
import {
  handleRouteError,
  jsonOk,
  parsePositiveInt,
  readJsonBody,
  requireUserByNickname,
} from "@/lib/users";

/** 공부 펫 화면 한 장 (오늘 분량·증거·성장·선생님 모드·다시 볼 곳). 프로필이 없으면 needsSetup. */
export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const petId = parsePositiveInt(id, "invalid_pet_id");
    const url = new URL(request.url);
    const user = await requireUserByNickname(url.searchParams.get("nickname") ?? "");
    return jsonOk({ state: await getStudyState(user.id, petId) });
  } catch (err) {
    return handleRouteError(err);
  }
}

/** 펫 만들기 마무리: 프로필·목표·커리큘럼 저장 (같은 idempotencyKey는 한 번만). */
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const petId = parsePositiveInt(id, "invalid_pet_id");
    const body = await readJsonBody(request);
    const user = await requireUserByNickname(body.nickname);
    return jsonOk(await setupStudyPet(user.id, petId, body));
  } catch (err) {
    return handleRouteError(err);
  }
}

/** 데이터 삭제: { confirmed: true } 가 있어야 이 펫의 공부 기록·원장을 지운다. */
export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const petId = parsePositiveInt(id, "invalid_pet_id");
    const body = await readJsonBody(request);
    const user = await requireUserByNickname(body.nickname);
    await deleteStudyData(user.id, petId, body.confirmed);
    return jsonOk({ deleted: true });
  } catch (err) {
    return handleRouteError(err);
  }
}
