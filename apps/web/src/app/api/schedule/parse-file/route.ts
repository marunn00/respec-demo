import { parseAndStoreScheduleFile } from "@/lib/scheduleFile";
import {
  ApiError,
  handleRouteError,
  jsonOk,
  requireUserByNickname,
} from "@/lib/users";

export async function POST(request: Request) {
  try {
    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
      throw new ApiError(400, "invalid_form_data");
    }

    await requireUserByNickname(formData.get("nickname"));
    const file = formData.get("file");
    if (!(file instanceof File)) {
      throw new ApiError(400, "missing_file");
    }

    const parsed = await parseAndStoreScheduleFile(file);
    return jsonOk(parsed);
  } catch (err) {
    return handleRouteError(err);
  }
}
