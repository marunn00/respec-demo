import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { roomItemId, x, y, isPlaced } = body;

    if (roomItemId === undefined) {
      return NextResponse.json(
        { ok: false, error: "roomItemId가 필요합니다" },
        { status: 400 }
      );
    }

    const roomItem = await prisma.roomItem.findUnique({
      where: { id: roomItemId },
    });

    if (!roomItem) {
      return NextResponse.json(
        { ok: false, error: "아이템을 찾을 수 없습니다" },
        { status: 404 }
      );
    }

    // isPlaced가 false면 회수 (인벤토리로 이동)
    if (isPlaced === false) {
      await prisma.roomItem.update({
        where: { id: roomItemId },
        data: {
          isPlaced: false,
          x: null,
          y: null,
        },
      });

      return NextResponse.json({ ok: true });
    }

    // 배치하는 경우
    if (x === undefined || y === undefined) {
      return NextResponse.json(
        { ok: false, error: "좌표(x, y)가 필요합니다" },
        { status: 400 }
      );
    }

    // 좌표 범위 검증 (0~7)
    if (x < 0 || x > 7 || y < 0 || y > 7) {
      return NextResponse.json(
        { ok: false, error: "좌표는 0~7 범위여야 합니다" },
        { status: 400 }
      );
    }

    // 같은 칸에 이미 다른 아이템이 있는지 확인
    const existingItem = await prisma.roomItem.findFirst({
      where: {
        userId: roomItem.userId,
        x,
        y,
        isPlaced: true,
        id: { not: roomItemId }, // 자기 자신은 제외
      },
    });

    if (existingItem) {
      return NextResponse.json(
        { ok: false, error: "이미 다른 아이템이 배치되어 있습니다" },
        { status: 400 }
      );
    }

    // 배치
    await prisma.roomItem.update({
      where: { id: roomItemId },
      data: {
        isPlaced: true,
        x,
        y,
      },
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Error in /api/room/place:", error);
    return NextResponse.json(
      { ok: false, error: "서버 오류가 발생했습니다" },
      { status: 500 }
    );
  }
}
