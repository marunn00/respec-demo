import { handleChatPhoto } from "@/lib/chat/photo";
import { publicChatResponse } from "@/lib/chat/surfaces/store";
import { ApiError, handleRouteError, jsonOk, parsePositiveInt, requireUserByNickname } from "@/lib/users";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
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
    const file = form.get("file");
    if (!(file instanceof File)) throw new ApiError(400, "invalid_image_type");
    const caption = form.get("caption");
    const result = await handleChatPhoto({
      userId: user.id,
      petId,
      file,
      caption: typeof caption === "string" ? caption : undefined,
    });
    return jsonOk(publicChatResponse(result, user.birthYear));
  } catch (err) {
    return handleRouteError(err);
  }
}
