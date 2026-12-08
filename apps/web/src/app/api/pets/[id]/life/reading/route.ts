import { createLifeReading, getSajuV2View, listLifeReadings } from "@/lib/life";
import { recordSajuCardMessage } from "@/lib/life/chatCards";
import {
  handleRouteError,
  jsonOk,
  parsePositiveInt,
  readJsonBody,
  requireUserByNickname,
} from "@/lib/users";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const petId = parsePositiveInt(id, "invalid_pet_id");
    const url = new URL(request.url);
    const user = await requireUserByNickname(
      url.searchParams.get("nickname") ?? ""
    );
    const kind = url.searchParams.get("kind");
    if (kind) {
      // v3 read-only views: chart | daewoon | today | week | month | newyear (no reward, not persisted)
      const view = await getSajuV2View(user.id, petId, {
        kind,
        gender: url.searchParams.get("gender") ?? undefined,
        date: url.searchParams.get("date") ?? undefined,
        year: url.searchParams.get("year") ?? undefined,
        month: url.searchParams.get("month") ?? undefined,
        narrate: url.searchParams.get("narrate") === "1",
      });
      return jsonOk({ view });
    }
    const data = await listLifeReadings(user.id, petId);
    return jsonOk(data);
  } catch (err) {
    return handleRouteError(err);
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const petId = parsePositiveInt(id, "invalid_pet_id");
    const body = await readJsonBody(request);
    const user = await requireUserByNickname(body.nickname);
    const outcome = await createLifeReading(user.id, petId, {
      kind: body.kind,
      birthDate: body.birthDate,
      birthHour: body.birthHour,
      birthMinute: body.birthMinute,
      birthCalendar: body.birthCalendar,
      birthIsLeapMonth: body.birthIsLeapMonth,
      saveBirthProfile: body.saveBirthProfile,
      targetName: body.targetName,
      targetBirthDate: body.targetBirthDate,
      targetBirthHour: body.targetBirthHour,
      targetBirthMinute: body.targetBirthMinute,
      targetBirthCalendar: body.targetBirthCalendar,
      targetBirthIsLeapMonth: body.targetBirthIsLeapMonth,
      topic: body.topic,
      gender: body.gender,
      date: body.date,
      year: body.year,
      month: body.month,
      narrate: body.narrate,
    });
    // Saju "today" readings also land in the chat thread with their card (QA P1-1).
    const chatMessage = await recordSajuCardMessage(petId, outcome);
    return jsonOk({ ...outcome, chatMessage }, 201);
  } catch (err) {
    return handleRouteError(err);
  }
}
