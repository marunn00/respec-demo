import { prisma } from "@/lib/db";
import { listDiary } from "@/lib/life/activity/engine";
import { ApiError, handleRouteError, jsonOk, parsePositiveInt, requireUserByNickname } from "@/lib/users";

export const dynamic = "force-dynamic";

/** GET /api/pets/[id]/diary?nickname=&limit= → { ok, entries: PetDiaryEntryDto[] } (newest first) */
export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const petId = parsePositiveInt(id, "invalid_pet_id");
    const url = new URL(request.url);
    const user = await requireUserByNickname(url.searchParams.get("nickname") ?? "");
    const pet = await prisma.pet.findFirst({ where: { id: petId, userId: user.id }, select: { id: true } });
    if (!pet) throw new ApiError(404, "pet_not_found");
    const limitRaw = Number(url.searchParams.get("limit") ?? "30");
    const entries = await listDiary(petId, Number.isFinite(limitRaw) ? limitRaw : 30);
    return jsonOk({ entries });
  } catch (err) {
    return handleRouteError(err);
  }
}
