import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { ownerNickname, authorName, message } = body;

    if (!ownerNickname || !authorName || !message) {
      return NextResponse.json(
        { ok: false, error: "방 주인 닉네임, 작성자 이름, 메시지가 필요합니다" },
        { status: 400 }
      );
    }

    const owner = await prisma.user.findUnique({
      where: { nickname: ownerNickname },
    });

    if (!owner) {
      return NextResponse.json(
        { ok: false, error: "방 주인을 찾을 수 없습니다" },
        { status: 404 }
      );
    }

    // 방명록 작성
    await prisma.guestbook.create({
      data: {
        ownerId: owner.id,
        authorName,
        message,
      },
    });

    // 최신 방명록 목록 반환
    const guestbook = await prisma.guestbook.findMany({
      where: { ownerId: owner.id },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json({
      ok: true,
      guestbook: guestbook.map((entry) => ({
        id: entry.id,
        authorName: entry.authorName,
        message: entry.message,
        createdAt: entry.createdAt.toISOString(),
      })),
    });
  } catch (error) {
    console.error("Error in /api/guestbook:", error);
    return NextResponse.json(
      { ok: false, error: "서버 오류가 발생했습니다" },
      { status: 500 }
    );
  }
}
