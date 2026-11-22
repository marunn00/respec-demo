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

    // 트랜잭션: 조건부 잔액 차감 + RoomItem 생성
    const result = await prisma.$transaction(async (tx) => {
      // 포인트 잔액 확인 및 차감을 단일 조건부 업데이트로 수행
      const updateResult = await tx.user.updateMany({
        where: {
          id: user.id,
          points: { gte: item.price },
        },
        data: {
          points: { decrement: item.price },
        },
      });

      if (updateResult.count === 0) {
        throw new Error("INSUFFICIENT_POINTS");
      }

      // 인벤토리에 아이템 추가 (미배치 상태)
      await tx.roomItem.create({
        data: {
          userId: user.id,
          itemCode: item.code,
          isPlaced: false,
        },
      });

      return tx.user.findUnique({
        where: { id: user.id },
      });
    });

    return NextResponse.json({
      ok: true,
      points: result?.points ?? 0,
    });
  } catch (error) {
    if (error instanceof Error && error.message === "INSUFFICIENT_POINTS") {
      return NextResponse.json(
        { ok: false, error: "포인트가 부족합니다" },
        { status: 400 }
      );
    }
    console.error("Error in /api/shop/buy:", error);
    return NextResponse.json(
      { ok: false, error: "서버 오류가 발생했습니다" },
      { status: 500 }
    );
  }
}
