import { recognizeMealText } from "@/lib/meal/ai";
import { recognizeMealPhoto } from "@/lib/meal/vision";
import { listUserFoods } from "@/lib/meal/customFoods";
import { checkRisk, fixedSafetyMessage } from "@/lib/safety";
import { parseAndValidateProofFile, saveProofImage } from "@/lib/uploads";
import { persistDialogue } from "@/lib/chat/messages";
import { publicChatResponse } from "@/lib/chat/surfaces/store";
import {
  ApiError,
  handleRouteError,
  jsonOk,
  parsePositiveInt,
  readJsonBody,
  requireUserByNickname,
} from "@/lib/users";
import { prisma } from "@/lib/db";
import { recordMealSignal } from "@/lib/meal/service";

const MIME = { png: "image/png", jpg: "image/jpeg", webp: "image/webp" } as const;

/**
 * 저장 전 초안 만들기 (로컬 LLM). 저장은 /logs 에서 사용자가 확인한 뒤.
 *  - JSON { nickname, text }              → 한 줄 텍스트 인식
 *  - multipart { nickname, photo, text? } → 사진 인식 (로컬 비전 모델), text 는 힌트
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const petId = parsePositiveInt(id, "invalid_pet_id");

    let nickname: unknown;
    let text = "";
    let photo: File | null = null;
    if ((request.headers.get("content-type") ?? "").includes("multipart/form-data")) {
      let form: FormData;
      try {
        form = await request.formData();
      } catch {
        throw new ApiError(400, "invalid_form_data");
      }
      nickname = form.get("nickname");
      const t = form.get("text");
      text = typeof t === "string" ? t.trim().slice(0, 300) : "";
      const p = form.get("photo");
      photo = p instanceof File && p.size > 0 ? p : null;
    } else {
      const body = await readJsonBody(request);
      nickname = body.nickname;
      text = typeof body.text === "string" ? body.text.trim().slice(0, 300) : "";
    }

    const user = await requireUserByNickname(nickname);
    const pet = await prisma.pet.findFirst({ where: { id: petId, userId: user.id } });
    if (!pet) throw new ApiError(404, "pet_not_found");
    if (pet.category !== "meal") throw new ApiError(400, "not_meal_pet");
    if (!text && !photo) throw new ApiError(400, "invalid_text");

    if (text) {
      const risk = checkRisk(text);
      if (risk.risk) {
        await recordMealSignal(petId, "alert");
        return jsonOk({ safetyBlocked: true, safetyKind: risk.kind, message: fixedSafetyMessage(risk.kind) });
      }
    }

    const mine = await listUserFoods(user.id);
    if (photo) {
      const img = await parseAndValidateProofFile(photo);
      const draft = await recognizeMealPhoto({ buffer: img.buffer, mime: MIME[img.ext], hint: text || undefined }, {}, mine);
      const photoPath = await saveProofImage(photo);
      const reply = draft.items.length ? `${draft.items.slice(0, 2).map(i => i.name).join(", ")} 맞아? 양을 골라줘.` : "먹은 음식을 직접 골라줄래?";
      const sent = await persistDialogue(user.id, petId, text || "식사 사진", reply, null, null, { intent: "meal_draft", draft, photoPath });
      return jsonOk(publicChatResponse({ draft, fromPhoto: true, reply, ...sent }, user.birthYear));
    }

    const draft = await recognizeMealText(text, undefined, mine);
    const reply = draft.items.length ? `${draft.items.slice(0, 2).map(i => i.name).join(", ")} 맞아? 양을 골라줘.` : "먹은 음식을 직접 골라줄래?";
    const sent = await persistDialogue(user.id, petId, text, reply, null, null, { intent: "meal_draft", draft });
    return jsonOk(publicChatResponse({ draft, reply, ...sent }, user.birthYear));
  } catch (err) {
    return handleRouteError(err);
  }
}
