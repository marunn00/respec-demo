import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { nickname, itemCode } = body;

    if (!nickname || !itemCode) {
      return NextResponse.json(
        { ok: false, error: "닉네임과 상품 코드가 필요합니다" },
        { status: 400 }
      );
    }

    const user = await prisma.user.findUnique({
      where: { nickname },
    });

    if (!user) {
      return NextResponse.json(
        { ok: false, error: "사용자를 찾을 수 없습니다" },
        { status: 404 }
      );
    }

    const item = await prisma.itemCatalog.findUnique({
      where: { code: itemCode },
    });

    if (!item) {
      return NextResponse.json(
        { ok: false, error: "상품을 찾을 수 없습니다" },
        { status: 404 }
      );
    }

    // 잔액 부족 체크
    if (user.points < item.price) {
      return NextResponse.json(
        { ok: false, error: "포인트가 부족합니다" },
        { status: 400 }
      );
    }

    // 트랜잭션: 잔액 차감 + RoomItem 생성
    const result = await prisma.$transaction(async (tx) => {
      // 포인트 차감
      const updatedUser = await tx.user.update({
        where: { id: user.id },
        data: { points: { decrement: item.price } },
      });

      // 인벤토리에 아이템 추가 (미배치 상태)
      await tx.roomItem.create({
        data: {
          userId: user.id,
          itemCode: item.code,
          isPlaced: false,
        },
      });

      return updatedUser;
    });

    return NextResponse.json({
      ok: true,
      points: result.points,
    });
  } catch (error) {
    console.error("Error in /api/shop/buy:", error);
    return NextResponse.json(
      { ok: false, error: "서버 오류가 발생했습니다" },
      { status: 500 }
    );
  }
}
