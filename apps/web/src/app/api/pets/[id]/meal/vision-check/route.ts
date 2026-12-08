import { checkVision } from "@/lib/meal/vision";
import { prisma } from "@/lib/db";
import { ApiError, handleRouteError, jsonOk, parsePositiveInt, requireUserByNickname } from "@/lib/users";

/** 사진 인식 점검: Ollama 연결 / 모델 설치 / 이미지 지원 여부. */
export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const petId = parsePositiveInt(id, "invalid_pet_id");
    const url = new URL(request.url);
    const user = await requireUserByNickname(url.searchParams.get("nickname"));
    const pet = await prisma.pet.findFirst({ where: { id: petId, userId: user.id } });
    if (!pet) throw new ApiError(404, "pet_not_found");
    return jsonOk({ check: await checkVision() });
  } catch (err) {
    return handleRouteError(err);
  }
}
