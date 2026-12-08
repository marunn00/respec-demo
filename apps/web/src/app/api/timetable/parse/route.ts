import { parseTimetableUpload } from "@/lib/timetable/file";
import { ApiError, handleRouteError, jsonOk, requireUserByNickname } from "@/lib/users";

/** Parses an uploaded timetable for preview; nothing is saved until the user confirms. */
export async function POST(request: Request) {
  try {
    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      throw new ApiError(400, "invalid_form");
    }
    await requireUserByNickname(form.get("nickname"));
    const file = form.get("file");
    if (!file || typeof file === "string") throw new ApiError(400, "file_required");
    const result = await parseTimetableUpload(new Uint8Array(await file.arrayBuffer()), file.name);
    return jsonOk({ ...result });
  } catch (err) {
    return handleRouteError(err);
  }
}
