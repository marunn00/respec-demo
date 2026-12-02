import {
  describeChatPhotoWithVision,
  parseAndStoreChatPhoto,
} from "@/lib/chatPhoto";
import { prisma } from "@/lib/db";
import { listPetChatMessages, runPetDialogue } from "@/lib/llm/agent";
import {
  ApiError,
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
    const messages = await listPetChatMessages(user.id, petId);
    return jsonOk({ messages });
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
    const contentType = request.headers.get("content-type") ?? "";

    if (contentType.includes("multipart/form-data")) {
      let formData: FormData;
      try {
        formData = await request.formData();
      } catch {
        throw new ApiError(400, "invalid_form_data");
      }

      const user = await requireUserByNickname(formData.get("nickname"));
      const rawMessage = formData.get("message");
      const rawIntentHint = formData.get("intentHint");
      const rawVerify = formData.get("verifyCare");
      const rawPhoto = formData.get("photo");

      let photoOpt:
        | { imagePath: string; caption?: string | null; verifyCare?: boolean }
        | undefined;

      if (rawPhoto instanceof File && (rawPhoto.size > 0 || rawPhoto.name.length > 0)) {
        const petRow = await prisma.pet.findFirst({
          where: { id: petId, userId: user.id },
          select: { category: true },
        });
        if (!petRow) {
          throw new ApiError(404, "pet_not_found");
        }
        const stored = await parseAndStoreChatPhoto(rawPhoto);
        const caption = await describeChatPhotoWithVision(
          stored.buffer,
          petRow.category
        );
        photoOpt = {
          imagePath: stored.imagePath,
          caption,
          verifyCare: rawVerify === "true" || rawVerify === "1",
        };
      }

      const result = await runPetDialogue(
        user.id,
        petId,
        typeof rawMessage === "string" ? rawMessage : "",
        {
          intentHint:
            typeof rawIntentHint === "string" ? rawIntentHint : undefined,
          photo: photoOpt,
        }
      );
      return jsonOk(result);
    }

    const body = await readJsonBody(request);
    const user = await requireUserByNickname(body.nickname);
    const result = await runPetDialogue(
      user.id,
      petId,
      body.message as string,
      { intentHint: typeof body.intentHint === "string" ? body.intentHint : undefined }
    );
    return jsonOk(result);
  } catch (err) {
    return handleRouteError(err);
  }
}

