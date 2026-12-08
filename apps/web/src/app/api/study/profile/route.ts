import { requireOwnedPet } from "@/lib/ingest/sync";
import { DEFAULT_STUDY_PROFILE, loadStudyProfile, saveStudyProfile, summarizeStudyProfile } from "@/lib/study/profile";
import { handleRouteError, jsonOk, parsePositiveInt, readJsonBody, requireUserByNickname } from "@/lib/users";

function view(profile: Awaited<ReturnType<typeof loadStudyProfile>>) {
  return { profile, ...summarizeStudyProfile(profile ?? DEFAULT_STUDY_PROFILE) };
}

export async function GET(request: Request) {
  try {
    const params = new URL(request.url).searchParams;
    const user = await requireUserByNickname(params.get("nickname") ?? "");
    const petId = await requireOwnedPet(user.id, parsePositiveInt(params.get("petId") ?? "", "invalid_pet_id"));
    return jsonOk(view(await loadStudyProfile(petId)));
  } catch (err) {
    return handleRouteError(err);
  }
}

export async function PUT(request: Request) {
  try {
    const body = await readJsonBody(request);
    const user = await requireUserByNickname(body.nickname);
    const petId = await requireOwnedPet(user.id, body.petId);
    return jsonOk(view(await saveStudyProfile(petId, body.profile)));
  } catch (err) {
    return handleRouteError(err);
  }
}
