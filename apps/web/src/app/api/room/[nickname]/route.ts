import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";

export async function GET(
  request: Request,
  context: { params: Promise<{ nickname: string }> }
) {
  try {
    const { nickname } = await context.params;

    const user = await prisma.user.findUnique({
      where: { nickname },
      include: {
        items: {
          include: { catalog: true },
        },
        guestbook: {
          orderBy: { createdAt: "desc" },
        },
      },
    });

    if (!user) {
      return NextResponse.json(
        { ok: false, error: "사용자를 찾을 수 없습니다" },
        { status: 404 }
      );
    }

    const placed = user.items
      .filter((item) => item.isPlaced)
      .map((item) => ({
        id: item.id,
        itemCode: item.itemCode,
        x: item.x!,
        y: item.y!,
      }));

    const inventory = user.items
      .filter((item) => !item.isPlaced)
      .map((item) => ({
        id: item.id,
        itemCode: item.itemCode,
      }));

    const guestbook = user.guestbook.map((entry) => ({
      id: entry.id,
      authorName: entry.authorName,
      message: entry.message,
      createdAt: entry.createdAt.toISOString(),
    }));

    return NextResponse.json({
      ok: true,
      user: {
        nickname: user.nickname,
        points: user.points,
        petType: user.petType,
      },
      placed,
      inventory,
      guestbook,
    });
  } catch (error) {
    console.error("Error in /api/room/[nickname]:", error);
    return NextResponse.json(
      { ok: false, error: "서버 오류가 발생했습니다" },
      { status: 500 }
    );
  }
}
