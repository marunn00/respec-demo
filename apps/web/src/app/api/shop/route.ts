import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";

export async function GET() {
  try {
    const items = await prisma.itemCatalog.findMany();

    return NextResponse.json({
      ok: true,
      items: items.map((item) => ({
        code: item.code,
        name: item.name,
        price: item.price,
        imageUrl: item.imageUrl,
      })),
    });
  } catch (error) {
    console.error("Error in /api/shop:", error);
    return NextResponse.json(
      { ok: false, error: "서버 오류가 발생했습니다" },
      { status: 500 }
    );
  }
}
