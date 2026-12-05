import { weeklyFinding } from "@/lib/meal/ai";
import { weeklyStats } from "@/lib/meal/service";
import {
  handleRouteError,
  jsonOk,
  parsePositiveInt,
  requireUserByNickname,
} from "@/lib/users";

/** 지난 7일 통계 + 서버 후보 중 하나를 로컬 LLM이 골라 말로 바꾼 주간 분석. */
export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const petId = parsePositiveInt(id, "invalid_pet_id");
    const url = new URL(request.url);
    const user = await requireUserByNickname(url.searchParams.get("nickname") ?? "");
    const stats = await weeklyStats(user.id, petId);
    const finding = await weeklyFinding({ petName: stats.petName, candidates: stats.candidates });
    return jsonOk({ weekly: { days: stats.days, loggedDays: stats.loggedDays, finding: finding.pick, message: finding.message, source: finding.source } });
  } catch (err) {
    return handleRouteError(err);
  }
}
