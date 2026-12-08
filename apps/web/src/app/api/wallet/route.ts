import type { WalletDto } from "@/lib/contracts";
import { prisma } from "@/lib/db";
import { handleRouteError, jsonOk, requireUserByNickname } from "@/lib/users";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const user = await requireUserByNickname(url.searchParams.get("nickname") ?? "");
    const recent = await prisma.pointLog.findMany({
      where: { userId: user.id, delta: { not: 0 } },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 15,
      select: {
        id: true,
        currency: true,
        source: true,
        delta: true,
        reason: true,
        petId: true,
        createdAt: true,
      },
    });
    const wallet: WalletDto = {
      points: user.points,
      clovers: user.clovers,
    };
    return jsonOk({
      wallet,
      recent: recent.map((r) => ({
        ...r,
        createdAt: r.createdAt.toISOString(),
      })),
    });
  } catch (err) {
    return handleRouteError(err);
  }
}
