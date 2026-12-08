import { ApiError, parsePositiveInt, requireUserByNickname } from "../users";
import { requireOwnedPet } from "./sync";

const MAX_UPLOAD_BYTES = 2_000_000;

/** Reads a multipart `nickname` + `petId` + text `file`; the file is data only. */
export async function readUpload(request: Request) {
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    throw new ApiError(400, "invalid_form");
  }
  const user = await requireUserByNickname(form.get("nickname"));
  const rawPet = form.get("petId");
  const petId = await requireOwnedPet(user.id, typeof rawPet === "string" ? parsePositiveInt(rawPet, "invalid_pet_id") : null);
  const file = form.get("file");
  if (!file || typeof file === "string") throw new ApiError(400, "file_required");
  if (file.size > MAX_UPLOAD_BYTES) throw new ApiError(413, "file_too_large");
  return { user, petId, text: decodeText(new Uint8Array(await file.arrayBuffer())) };
}

/** UTF-8 when valid, otherwise EUC-KR/CP949 (KakaoTalk PC export on Windows). */
export function decodeText(bytes: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("euc-kr").decode(bytes);
  }
}
