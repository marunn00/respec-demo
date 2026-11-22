import { NextResponse } from "next/server";
import { createQuest } from "@/lib/quests";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { nickname, title } = body;

    const result = await createQuest(nickname, title);

    if (!result.ok) {
      return NextResponse.json(
        { ok: false, error: result.error },
        { status: result.status }
      );
    }

    return NextResponse.json(result);
  } catch (error) {
    console.error("Error in /api/quests/create:", error);
    return NextResponse.json(
      { ok: false, error: "서버 오류가 발생했습니다" },
      { status: 500 }
    );
  }
}
