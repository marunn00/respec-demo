import { prisma } from "@/lib/db";
import { detectImageExtension } from "@/lib/uploads";
import { ApiError, handleRouteError, parsePositiveInt, requireUserByNickname } from "@/lib/users";

// Diary photos stay with the owner's reading log, outside the public uploads directory.
export async function GET(request: Request, context: { params: Promise<{ id: string; logId: string }> }) {
  try {
    const { id, logId } = await context.params;
    const user = await requireUserByNickname(new URL(request.url).searchParams.get("nickname") ?? "");
    const log = await prisma.readingLog.findFirst({
      where: {
        id: parsePositiveInt(logId, "invalid_log_id"), petId: parsePositiveInt(id, "invalid_pet_id"),
        pet: { userId: user.id, category: "book" },
      },
      select: { photo: true },
    });
    if (!log?.photo) throw new ApiError(404, "reading_log_not_found");
    const ext = detectImageExtension(Buffer.from(log.photo));
    if (!ext) throw new ApiError(404, "reading_log_not_found");
    return new Response(new Uint8Array(log.photo), {
      headers: { "Content-Type": ext === "jpg" ? "image/jpeg" : `image/${ext}`, "Cache-Control": "private, no-store" },
    });
  } catch (err) {
    return handleRouteError(err);
  }
}
