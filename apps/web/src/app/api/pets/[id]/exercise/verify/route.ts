// Ported from eunji's exercise-pet prototype (branch eunji, docs/prototypes/exercise-pet).
import { aiLine, LINES } from "@/lib/exercise/dialogue";
import { completeExercise, getExerciseToday, loadExercisePet } from "@/lib/exercise/service";
import { verifyExercisePhoto } from "@/lib/exercise/vision";
import { parseAndValidateProofFile } from "@/lib/uploads";
import { ApiError, handleRouteError, jsonOk, parsePositiveInt, requireUserByNickname } from "@/lib/users";

/**
 * 사진 인증 (multipart: nickname, photo, kind?). 브라우저가 1024px JPEG로 줄여 보낸다.
 * 사진은 저장하지 않는다: 로컬 비전 모델이 헬스장 / 기록 캡처 / 운동 흔적 / 모름 만 가려 내고 바로 버린다.
 * 모름이면 photoFail → 화면은 [다시 올리기] [그래도 했어].
 */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const petId = parsePositiveInt(id, "invalid_pet_id");
    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      throw new ApiError(400, "invalid_form_data");
    }
    const user = await requireUserByNickname(form.get("nickname"));
    const pet = await loadExercisePet(user.id, petId);
    if (!pet.exerciseProfile) throw new ApiError(409, "exercise_setup_required");
    const file = form.get("photo");
    if (!(file instanceof File) || file.size === 0) throw new ApiError(400, "invalid_photo");
    const kindRaw = form.get("kind");
    const kind = kindRaw === "main" || kindRaw === "planB" ? kindRaw : undefined;

    let img: { buffer: Buffer } | null = await parseAndValidateProofFile(file);
    const cls = await verifyExercisePhoto({ buffer: img.buffer, sportName: pet.exerciseProfile.sportName });
    img = null; // 확인 직후 파기 (디스크에 쓰지 않음)

    if (cls.kind === "unknown") {
      return jsonOk({ photoFail: true, visionError: cls.error, line: LINES.photoUnknown(), today: await getExerciseToday(user.id, petId) });
    }
    const result = await completeExercise(user.id, petId, cls.kind, { km: cls.km, minutes: cls.minutes, kind });
    let line = result.line;
    if (!result.already) {
      const today = await getExerciseToday(user.id, petId);
      const week = today.needsSetup ? { done: 0, target: 0 } : { done: today.week.done, target: today.week.target };
      const cheer = await aiLine({
        event: "cheer",
        petName: pet.name,
        facts: { goal: today.needsSetup ? "" : today.profile.goal, kind: result.kind === "planB" ? "플랜 B" : "메인", week, km: cls.km, minutes: cls.minutes },
        memoryNote: pet.exerciseProfile.memoryNote,
        template: line,
      });
      line = cheer.text;
      return jsonOk({ result: { ...result, line }, proof: { kind: cls.kind, km: cls.km, minutes: cls.minutes }, line, today });
    }
    return jsonOk({ result, proof: { kind: cls.kind, km: cls.km, minutes: cls.minutes }, line, today: await getExerciseToday(user.id, petId) });
  } catch (err) {
    return handleRouteError(err);
  }
}
