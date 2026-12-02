import {
  getPetScheduleSnapshot,
  parseAndStoreScheduleFile,
  savePetScheduleSnapshot,
} from "@/lib/scheduleFile";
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
    const schedule = await getPetScheduleSnapshot(user.id, petId);
    return jsonOk({ schedule });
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
      const file = formData.get("file");
      const rawSummary = formData.get("timetableSummary");
      const rawSubjects = formData.get("focusSubjects");

      let parsedFile = null;
      if (file instanceof File && (file.size > 0 || file.name.length > 0)) {
        parsedFile = await parseAndStoreScheduleFile(file);
      }

      const summaryInput =
        parsedFile?.extractedText && parsedFile.extractedText.trim().length > 0
          ? parsedFile.extractedText
          : typeof rawSummary === "string" && rawSummary.trim().length > 0
            ? rawSummary
            : undefined;

      const schedule = await savePetScheduleSnapshot(user.id, petId, {
        timetableSummary: summaryInput,
        focusSubjects: typeof rawSubjects === "string" ? rawSubjects : undefined,
        fileName: parsedFile?.fileName,
        filePath: parsedFile?.filePath ?? undefined,
      });

      return jsonOk({
        schedule,
        parsedFile,
      });
    }

    const body = await readJsonBody(request);
    const user = await requireUserByNickname(body.nickname);
    const schedule = await savePetScheduleSnapshot(user.id, petId, {
      timetableSummary:
        typeof body.timetableSummary === "string"
          ? body.timetableSummary
          : undefined,
      focusSubjects:
        typeof body.focusSubjects === "string" ? body.focusSubjects : undefined,
      fileName:
        body.fileName === null || typeof body.fileName === "string"
          ? body.fileName
          : undefined,
      filePath:
        body.filePath === null || typeof body.filePath === "string"
          ? body.filePath
          : undefined,
    });
    return jsonOk({ schedule });
  } catch (err) {
    return handleRouteError(err);
  }
}
