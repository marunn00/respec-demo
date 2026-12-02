import fs from "fs";
import path from "path";
import { assertUserOwnsTask, completeTaskWithProof } from "@/lib/tasks";
import {
  getProofUploadsDir,
  parseAndValidateProofFile,
  writeValidatedProofImage,
  type ValidatedProofImage,
} from "@/lib/uploads";
import {
  ApiError,
  handleRouteError,
  jsonOk,
  parsePositiveInt,
  readJsonBody,
  requireUserByNickname,
} from "@/lib/users";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  let writtenFilePath: string | undefined;
  try {
    const { id } = await context.params;
    const taskId = parsePositiveInt(id, "invalid_task_id");
    const contentType = request.headers.get("content-type") ?? "";

    let rawNickname: unknown;
    let reflectionText: string | undefined;
    let validatedImage: ValidatedProofImage | undefined;

    if (contentType.includes("multipart/form-data")) {
      let formData: FormData;
      try {
        formData = await request.formData();
      } catch {
        throw new ApiError(400, "invalid_form_data");
      }
      rawNickname = formData.get("nickname");
      const rawReflection = formData.get("reflectionText");
      if (typeof rawReflection === "string") {
        reflectionText = rawReflection;
      }

      const rawProofImage = formData.get("proofImage");
      if (rawProofImage instanceof File) {
        if (rawProofImage.size > 0 || rawProofImage.name.length > 0) {
          validatedImage = await parseAndValidateProofFile(rawProofImage);
        }
      } else if (rawProofImage !== null && typeof rawProofImage !== "string") {
        throw new ApiError(400, "invalid_image_type");
      }
    } else {
      const body = await readJsonBody(request);
      rawNickname = body.nickname;
      if (typeof body.reflectionText === "string") {
        reflectionText = body.reflectionText;
      }
    }

    const user = await requireUserByNickname(rawNickname);
    await assertUserOwnsTask(user.id, taskId);

    let proofImagePath: string | undefined;
    if (validatedImage) {
      proofImagePath = await writeValidatedProofImage(validatedImage);
      writtenFilePath = path.join(
        getProofUploadsDir(),
        path.basename(proofImagePath)
      );
    }

    const result = await completeTaskWithProof(user.id, taskId, {
      reflectionText,
      proofImagePath,
    });

    if (result.alreadyCompleted && writtenFilePath) {
      await fs.promises.rm(writtenFilePath, { force: true }).catch(() => {});
    }

    return jsonOk(result);
  } catch (err) {
    if (writtenFilePath) {
      await fs.promises.rm(writtenFilePath, { force: true }).catch(() => {});
    }
    return handleRouteError(err);
  }
}
