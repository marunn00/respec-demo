import { NextResponse } from "next/server";
import { completeQuest } from "@/lib/quests";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { nickname, questId } = body;

    const result = await completeQuest(nickname, questId);

    if (!result.ok) {
      return NextResponse.json(
        { ok: false, error: result.error },
        { status: result.status }
      );
    }

    return NextResponse.json(result);
  } catch (error) {
    console.error("Error in /api/quests/complete:", error);
    return NextResponse.json(
      { ok: false, error: "서버 오류가 발생했습니다" },
      { status: 500 }
    );
  }
}
