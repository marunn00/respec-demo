import { saveMeal } from "@/lib/meal/service";
import { recordMealSavedMessage } from "@/lib/life/chatCards";
import { saveProofImage } from "@/lib/uploads";
import {
  ApiError,
  handleRouteError,
  jsonOk,
  parsePositiveInt,
  readJsonBody,
  requireUserByNickname,
} from "@/lib/users";

/**
 * 끼니 저장. JSON 또는 multipart(payload=JSON 문자열, photo=이미지).
 * 사진이 있으면 인증으로 저장되어 기존 +50% 보너스가 적용된다.
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const petId = parsePositiveInt(id, "invalid_pet_id");
    const contentType = request.headers.get("content-type") ?? "";
    let body: Record<string, unknown>;
    let photoPath: string | undefined;
    if (contentType.includes("multipart/form-data")) {
      const form = await request.formData();
      try {
        body = JSON.parse(String(form.get("payload") ?? "{}"));
      } catch {
        throw new ApiError(400, "invalid_json");
      }
      const photo = form.get("photo");
      if (photo && typeof photo !== "string" && photo.size > 0) {
        photoPath = await saveProofImage(photo);
      }
    } else {
      body = await readJsonBody(request);
    }
    const user = await requireUserByNickname(body.nickname);
    const result = await saveMeal(user.id, petId, body.meal, { photoPath });
    // The saved card + the pet's reply are real messages, so a reload keeps them (QA P1-2).
    const chatMessage = await recordMealSavedMessage(petId, result);
    return jsonOk({ result, chatMessage }, 201);
  } catch (err) {
    return handleRouteError(err);
  }
}
