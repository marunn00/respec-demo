import { createHash, randomUUID } from "node:crypto";
import { prisma, runSqliteTx } from "../db";
import { ApiError } from "../users";
import { getUserPet } from "../pets";
import { createLifeReading } from "../life";
import { kstDateKey, kstInstant, now, shiftKstDate } from "../life/clock";
import { compatWords, sajuAnswer, sajuSurfaceGuidance } from "../life/sajuVoice";
import { runPetDialogue } from "../llm/agent";
import { splitReplyParts } from "../llm/templates";
import { tamePetText } from "../llm/voice";
import { addWater, guessSlot, MEAL_SLOTS, MEAL_SLOT_LABEL, saveMeal, type MealSlot } from "../meal/service";
import { findFood, PORTIONS } from "../meal/foods";
import { listUserFoods } from "../meal/customFoods";
import { toDraftItems, type MealDraft } from "../meal/ai";
import { recordMealSavedMessage } from "../life/chatCards";
import { findCity } from "../weather/cities";
import { updateUserLocation, weatherForUser } from "../weather/service";
import type { ChatActionDto, ChatSurfaceDto } from "../contracts";
import { bindSurfaceSource, getChatRoomHome } from "./room-home";
import { contextSuggestions, makeSurface } from "./surfaces";
import { quickMealSurface, weekSurface } from "./surfaces/room";
import { buildReplySurface, sajuForUser, weatherFactsFor } from "./surfaces/reply";
import { readSurface, surfaceFields, type StoredSurface } from "./surfaces/store";
import { surfaceDate, surfaceKeyword } from "./surfaces/format";
import { cityPickerSurface, compatibilitySurface, datePickerSurface } from "./surfaces/tools";

const NEW_ACTIONS = ["log_meal_quick", "set_city", "show_date", "compat", "worry", "show_week", "log_slot", "open_date_picker", "open_city_picker"];
const HOME_ACTIONS = [...NEW_ACTIONS, "send_message", "set_outing_time", "log_water", "open_sheet", "show_day"];
function object(value: unknown): Record<string, unknown> { return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {}; }
function requestAction(body: Record<string, unknown>) { return typeof body.action === "string" ? { name: body.action } : object(body.action); }
export function isRoomAction(body: Record<string, unknown>): boolean {
  const action = requestAction(body);
  return NEW_ACTIONS.includes(String(action.name)) || String(body.surfaceId ?? object(action.context).surfaceId).startsWith("home:");
}
function validDate(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number(value.slice(0, 4)) >= 1900 && Number(value.slice(0, 4)) <= 2100 && !Number.isNaN(Date.parse(`${value}T12:00:00Z`)) && new Date(`${value}T12:00:00Z`).toISOString().slice(0, 10) === value;
}

/** Home forms have no message until submitted. Their resolved snapshot lives on the actual user line. */
export async function handleRoomAction(userId: number, petId: number, body: Record<string, unknown>): Promise<object> {
  const requested = requestAction(body); const name = String(requested.name);
  if (!HOME_ACTIONS.includes(name)) throw new ApiError(400, "unknown_action");
  const pet = await prisma.pet.findFirst({ where: { id: petId, userId }, include: { user: true, mealProfile: true } });
  if (!pet) throw new ApiError(404, "pet_not_found");
  const surfaceId = body.surfaceId ?? object(requested.context).surfaceId;
  if (typeof surfaceId !== "string") throw new ApiError(400, "invalid_surface");
  const source = Number.isSafeInteger(body.messageId) && Number(body.messageId) > 0
    ? await prisma.chatMessage.findFirst({ where: { id: Number(body.messageId), petId } })
    : await prisma.chatMessage.findFirst({ where: { petId, surfaceJson: { contains: `"surfaceId":"${surfaceId}"` } } });
  let stored = readSurface(source?.surfaceJson);
  if (body.messageId !== undefined && !source) throw new ApiError(400, "invalid_surface");
  if (source && stored?.surface.surfaceId !== surfaceId) throw new ApiError(400, "invalid_surface");
  if (!source) {
    const parts = surfaceId.split(":");
    if (parts.length !== 4 || parts[0] !== "home" || parts[1] !== String(petId) || !/^[a-f0-9-]{36}$/.test(parts[3])) throw new ApiError(400, "invalid_surface");
    const home = await getChatRoomHome(userId, petId);
    const entry = home.tools.find(t => t.id === parts[2]);
    const surface = parts[2] === "board" ? home.board : entry?.surface ?? (entry?.action ? makeSurface(surfaceId, "meal", [{ id: "photo", type: "Text", text: "사진으로 식사 남기기" }]) : undefined);
    if (!surface) throw new ApiError(400, "invalid_surface");
    stored = { surface: bindSurfaceSource(surface, surfaceId), suggestions: [] };
  }
  if (!stored) throw new ApiError(400, "invalid_surface");
  const data = { ...stored.surface.data, ...object(body.data), ...object(requested.context) };
  const at = now(); const prefix = `room_action:${petId}:${createHash("sha256").update(surfaceId).digest("hex").slice(0, 24)}:`;
  const choice = name === "show_date" ? { date: data.date, mode: data.mode ?? "today" } : name === "set_city" ? data.city : ["show_day", "worry", "log_slot", "send_message"].includes(name) ? data.offset ?? data.topic ?? data.slot ?? data.text : null;
  const key = `${prefix}${name}:${createHash("sha256").update(JSON.stringify(choice) ?? "null").digest("hex").slice(0, 16)}`;
  const previous = await prisma.agentEvent.findUnique({ where: { dedupeKey: key } });
  if (previous?.result === "completed") return JSON.parse(previous.payloadJson!);
  if (previous?.result === "failed") { const e = JSON.parse(previous.payloadJson!); throw new ApiError(e.status, e.error); }
  if (stored.surface.resolved) throw new ApiError(400, "surface_resolved");
  const sajuPet = ["saju", "compat", "love"].includes(pet.category);
  if (["log_water", "log_slot", "log_meal_quick"].includes(name) && pet.category !== "meal") throw new ApiError(400, "not_meal_pet");
  if (["set_city", "set_outing_time", "open_city_picker"].includes(name) && pet.category !== "weather") throw new ApiError(400, "not_weather_pet");
  if (["show_date", "show_day", "compat", "worry", "show_week", "open_date_picker"].includes(name) && !sajuPet) throw new ApiError(400, "not_saju_pet");
  if (name === "show_date" && !validDate(data.date)) throw new ApiError(400, "invalid_day");
  if (name === "show_date" && data.mode !== undefined && !["today", "caution", "detail"].includes(String(data.mode))) throw new ApiError(400, "invalid_reading_mode");
  if (name === "show_day" && (!Number.isInteger(data.offset) || Math.abs(Number(data.offset)) > 31)) throw new ApiError(400, "invalid_day");
  let invalidBirthDate = false;
  if (name === "compat") {
    if (typeof data.name !== "string" || !data.name.trim() || data.name.trim().length > 40) throw new ApiError(400, "invalid_compatibility");
    const supplied = { ...object(body.data), ...object(requested.context) };
    const useParts = ["birth_year", "birth_month", "birth_day"].some(k => Object.hasOwn(supplied, k)) || !Object.hasOwn(supplied, "birthDate") && data.birthDate === undefined;
    if (useParts) {
      const year = Number(kstDateKey(at).slice(0, 4));
      const parts = [data.birth_year, data.birth_month, data.birth_day];
      const inRange = parts.every(v => typeof v === "number" && Number.isInteger(v)) && Number(parts[0]) >= 1940 && Number(parts[0]) <= year && Number(parts[1]) >= 1 && Number(parts[1]) <= 12 && Number(parts[2]) >= 1 && Number(parts[2]) <= 31;
      data.birthDate = inRange ? `${parts[0]}-${String(parts[1]).padStart(2, "0")}-${String(parts[2]).padStart(2, "0")}` : "";
    } else if (typeof data.birthDate === "string") {
      const parts = data.birthDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
      if (parts) Object.assign(data, { birth_year: Number(parts[1]), birth_month: Number(parts[2]), birth_day: Number(parts[3]) });
    }
    invalidBirthDate = !validDate(data.birthDate) || String(data.birthDate) > kstDateKey(at);
  }
  if (name === "worry" && !["일", "공부", "관계", "돈"].includes(String(data.topic))) throw new ApiError(400, "invalid_topic");
  if (name === "log_slot" && !MEAL_SLOTS.includes(data.slot as MealSlot)) throw new ApiError(400, "invalid_slot");
  if (name === "set_city" && (typeof data.city !== "string" || !findCity(data.city))) throw new ApiError(400, "unknown_city");
  const time = data.outing_time ?? data.time;
  if (name === "set_outing_time" && !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(String(time))) throw new ApiError(400, "invalid_outing_time");
  if (name === "send_message" && (typeof data.text !== "string" || !data.text.trim() || data.text.length > 1000)) throw new ApiError(400, "invalid_message");
  if (name === "open_sheet" && data.sheet !== "meal" && data.sheet !== "exercise") throw new ApiError(400, "invalid_sheet");
  let draft: MealDraft | undefined;
  if (name === "log_meal_quick") {
    if (!Array.isArray(data.foods) || !data.foods.length || data.foods.length > 8 || !data.foods.every(c => typeof c === "string") || new Set(data.foods).size !== data.foods.length || !MEAL_SLOTS.includes(data.slot as MealSlot)) throw new ApiError(400, "invalid_meal_form");
    const custom = await listUserFoods(userId);
    const items = data.foods.map((code, i) => {
      const portion = data.portions === undefined ? 1 : Array.isArray(data.portions) ? data.portions[i] : object(data.portions)[String(code)];
      if (!findFood(code, custom)) throw new ApiError(400, "unknown_food");
      if (typeof portion !== "number" || !PORTIONS.includes(portion as typeof PORTIONS[number])) throw new ApiError(400, "invalid_portion");
      return { code, portion: portion as typeof PORTIONS[number], sure: true };
    });
    draft = { slot: data.slot as MealSlot, items: toDraftItems(items, custom), unmatched: [], source: "template" };
  }
  const claimed = await runSqliteTx(async tx => {
    const existing = await tx.agentEvent.findUnique({ where: { dedupeKey: key } }); if (existing) return existing;
    if (await tx.agentEvent.count({ where: { dedupeKey: { startsWith: prefix }, result: "processing" } })) throw new ApiError(409, "action_in_progress");
    const resolved = source ? readSurface((await tx.chatMessage.findUniqueOrThrow({ where: { id: source.id } })).surfaceJson)?.surface.resolved : await tx.agentEvent.count({ where: { dedupeKey: { startsWith: prefix }, result: "completed" } });
    if (resolved) throw new ApiError(400, "surface_resolved");
    await tx.agentEvent.create({ data: { userId, petId, dedupeKey: key, kind: "chat_action", intent: name, reason: "도구에서 선택", source: "rules", result: "processing", at, createdAt: at } }); return null;
  });
  if (claimed) { if (claimed.result === "completed") return JSON.parse(claimed.payloadJson!); throw new ApiError(409, "action_in_progress"); }
  try {
    let reply = ""; let userLine = ""; let label = "선택했어요"; let next: StoredSurface | undefined; let clientAction: ChatActionDto | undefined;
    let answerId: number | undefined; let ownerId: number | undefined; let result: Record<string, unknown>;
    if (name === "send_message") {
      const dialogue = await runPetDialogue(userId, petId, String(data.text));
      if (dialogue.safetyBlocked) {
        // Keep the existing no-transcript safety path, including the receipt payload.
        const response = { ...dialogue, home: await getChatRoomHome(userId, petId, at) };
        await prisma.agentEvent.update({ where: { dedupeKey: key }, data: { result: "completed", reason: "안내를 전했어요", payloadJson: JSON.stringify(response) } });
        return response;
      }
      result = { ...dialogue }; ownerId = dialogue.userMessageId;
      label = "이어서 이야기했어요";
    } else {
      if (name === "log_meal_quick" && data.stage !== "draft") {
        const saved = await saveMeal(userId, petId, { slot: draft!.slot, mode: "manual", items: draft!.items.map(i => ({ code: i.code, portion: i.portion, sure: true })) });
        userLine = `${MEAL_SLOT_LABEL[draft!.slot!]}에 ${draft!.items.map(i => `${i.name} ${i.portion}인분`).join(", ")}`; label = "식사 기록했어요";
        ownerId = (await prisma.chatMessage.create({ data: { petId, role: "user", content: userLine, createdAt: at } })).id;
        const answer = await recordMealSavedMessage(petId, saved); answerId = answer.id; reply = answer.content;
        next = readSurface((await prisma.chatMessage.findUniqueOrThrow({ where: { id: answer.id } })).surfaceJson) ?? undefined;
      } else if (name === "log_meal_quick") {
        userLine = draft!.items.map(i => i.name).join(", "); reply = "양이랑 끼니를 확인해 줘."; label = "음식을 골랐어요";
        next = await buildReplySurface(userId, petId, { intent: "meal_draft", draft, at });
      } else if (name === "log_slot") {
        userLine = `${MEAL_SLOT_LABEL[data.slot as MealSlot]} 기록하기`; reply = "먹은 음식을 골라줘."; label = "음식을 고르고 있어요";
        next = { surface: quickMealSurface(randomUUID(), String(data.slot)), suggestions: contextSuggestions(pet.category, name, petId) };
      } else if (name === "log_water") {
        const water = await addWater(userId, petId, undefined); userLine = "물 한 잔 기록"; reply = "물 한 잔 기록했어."; label = "물 한 잔 기록했어요";
        next = { surface: makeSurface(randomUUID(), "meal", [{ id: "total", type: "Stat", label: "오늘 마신 물", value: `${water.totalMl}mL` }]), suggestions: contextSuggestions(pet.category, name, petId) };
      } else if (name === "open_date_picker") {
        userLine = "다른 날 고르기"; reply = "궁금한 날짜를 골라줘."; label = "날짜를 고르고 있어요";
        next = { surface: datePickerSurface(randomUUID(), at), suggestions: [] };
      } else if (name === "open_city_picker") {
        userLine = "다른 도시 고르기"; reply = "예보를 볼 도시를 골라줘."; label = "도시를 고르고 있어요";
        next = { surface: cityPickerSurface(randomUUID(), pet.user.locationName), suggestions: [] };
      } else if (name === "set_city") {
        await updateUserLocation(userId, { city: data.city }); const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } }); await weatherForUser(user);
        userLine = `예보 도시 ${data.city}`; reply = `${data.city} 날씨를 챙겨볼게.`; label = `${data.city}으로 저장했어요`;
        next = await buildReplySurface(userId, petId, { intent: "weather_answer", at });
      } else if (name === "set_outing_time") {
        await updateUserLocation(userId, { outingTime: time }); const facts = await weatherFactsFor(pet.user);
        let target = kstInstant(kstDateKey(at), String(time)); if (target < at) target = kstInstant(shiftKstDate(kstDateKey(at), 1), String(time));
        const hour = Math.floor(target.getTime() / 3600_000) * 3600_000; const point = facts?.bundle.hourly.find(h => Date.parse(h.at) >= hour && Date.parse(h.at) < hour + 3600_000);
        userLine = `우산 알림 ${time}`; reply = point ? `${time}에 나갈 때 비 올 확률은 ${point.precipitationProbability}%야.` : `${time}으로 기억했어. 그 시간 예보는 아직 없어.`; label = `${time} 알림으로 저장했어요`;
        next = await buildReplySurface(userId, petId, { intent: "weather_answer", at });
      } else if (name === "show_date" || name === "show_day") {
        const offset = name === "show_day" ? Number(data.offset) : Math.round((Date.parse(`${data.date}T12:00:00Z`) - Date.parse(`${kstDateKey(at)}T12:00:00Z`)) / 864e5);
        const question = data.mode === "caution" ? "조심" : data.mode === "detail" ? "풀이" : "";
        const { saju, fortune } = sajuForUser(pet.user, offset, at); userLine = `${surfaceDate(fortune.date)} ${question || "운세"}`; reply = sajuAnswer(saju, { ...fortune, theme: surfaceKeyword(fortune.theme) }, question, at, surfaceDate(fortune.date)); label = "그날의 기운을 봤어요";
        next = await buildReplySurface(userId, petId, { intent: "generate_reading", offset, question, at });
      } else if (name === "compat") {
        const targetName = tamePetText(String(data.name).trim());
        if (invalidBirthDate) {
          userLine = `${targetName} 궁합 보기`; reply = "생년월일이 맞지 않아. 다시 골라줘."; label = "생일을 다시 골라 주세요";
          next = { surface: compatibilitySurface(randomUUID(), at, data), suggestions: [] };
        } else {
          const reading = await createLifeReading(userId, petId, { kind: "compat", targetName, targetBirthDate: data.birthDate, skipReward: true, narrate: false });
          const match = compatWords(reading.compatibility!.score);
          userLine = `${targetName} 궁합 보기`; reply = `${targetName}와는 ${match}이야. 서로 편한 속도를 먼저 물어보자.`; label = "궁합을 봤어요";
          next = { surface: makeSurface(randomUUID(), "saju", [{ id: "title", type: "Text", style: "title", text: `${targetName}와 나` }, { id: "match", type: "Stat", label: "둘의 기운", value: match.replace("서로 맞춰 가면 좋은 편", "맞춰 가면 좋은 편").replace("다른 점이 많아서 배려가 필요한 편", "배려가 필요한 편") }, ...(reading.compatibility!.details ?? []).slice(0, 2).map((text, i) => ({ id: `detail_${i}`, type: "Text" as const, text }))]), suggestions: contextSuggestions(pet.category, name, petId) };
        }
      } else if (name === "worry") {
        const { saju, fortune } = sajuForUser(pet.user, 0, at);
        const advice: Record<string, string> = { "일": "끝낼 일 하나를 골라 작은 단계부터 해 보자.", "공부": "복습할 부분 하나만 골라 차근차근 읽어 보자.", "관계": "상대가 어떤 마음인지 먼저 물어보자.", "돈": "큰 결정을 서두르기보다 오늘 쓴 돈부터 살펴보자." };
        const guidance = sajuSurfaceGuidance(saju, fortune, at); const caution = guidance.caution;
        userLine = `${data.topic} 고민`; reply = `오늘 키워드는 ${surfaceKeyword(fortune.theme)}이야. ${advice[String(data.topic)]} ${caution}`; label = "오늘의 조언을 봤어요";
        next = { surface: makeSurface(randomUUID(), "saju", [{ id: "title", type: "Text", style: "title", text: `${data.topic} 고민` }, { id: "theme", type: "Stat", label: "키워드", value: surfaceKeyword(fortune.theme) }, { id: "focus", type: "Stat", label: "잘 맞는 일", value: guidance.focus }, { id: "caution", type: "Stat", label: "조심할 것", value: caution }, { id: "tip", type: "Text", text: advice[String(data.topic)] }]), suggestions: contextSuggestions(pet.category, name, petId) };
      } else if (name === "show_week") {
        const { saju } = sajuForUser(pet.user, 0, at); userLine = "이번 주 운세"; reply = "이번 주 흐름이야. 궁금한 날을 골라봐."; label = "이번 주를 펼쳤어요";
        next = { surface: weekSurface(randomUUID(), saju, at), suggestions: contextSuggestions(pet.category, name, petId) };
      } else {
        const photo = data.mode === "photo";
        if (data.sheet === "exercise") {
          userLine = "운동 인증 열기"; reply = "오늘 움직였으면 사진 한 장이면 돼. 바쁘면 3분도 인정이야."; label = "운동 시트를 열었어요";
        } else {
          userLine = photo ? "사진으로 식사 남기기" : "식단 설정 열기"; reply = photo ? "먹은 걸 찍어줘. 음식과 양은 저장 전에 확인할 수 있어." : "컵 크기와 식사 목표를 골라줘."; label = photo ? "사진 기록을 열었어요" : "식단 설정을 열었어요";
        }
        clientAction = { name: "open_sheet", context: { ...data, petId } };
      }
      next ??= await buildReplySurface(userId, petId, { intent: name, at });
      if (!answerId) {
        const pair = await runSqliteTx(async tx => {
          const owner = await tx.chatMessage.create({ data: { petId, role: "user", content: userLine, createdAt: at } });
          const answer = await tx.chatMessage.create({ data: { petId, role: "assistant", content: reply, surfaceJson: JSON.stringify(next), createdAt: at } }); return { owner, answer };
        }); ownerId = pair.owner.id; answerId = pair.answer.id;
      }
      result = { ok: true, reply, replyParts: splitReplyParts(reply), factBadge: null, intent: invalidBirthDate ? "compat_invalid_date" : name === "log_meal_quick" && data.stage !== "draft" ? "meal_saved" : name, source: "template", pet: await getUserPet(userId, petId), messageId: answerId, ...surfaceFields(next), ...(clientAction ? { clientAction } : {}) };
    }
    // Preserve only scalar form values accepted by this operation; private payloads stay server-side.
    const chosen = Object.fromEntries(Object.entries(data).filter(([k, v]) => !["surfaceId", "stage"].includes(k) && (v === null || typeof v === "string" || typeof v === "number" || typeof v === "boolean" || Array.isArray(v) && v.every(i => typeof i === "string")))) as NonNullable<ChatSurfaceDto["data"]>;
    stored.surface.data = { ...stored.surface.data, ...chosen };
    stored.surface.resolved = { label, at: at.toISOString() };
    const sourceMessageId = source?.id ?? ownerId;
    const response = { ...result, sourceSurfaceId: surfaceId, sourceMessageId, sourceSurface: stored.surface, sourceResolved: stored.surface.resolved, home: await getChatRoomHome(userId, petId, at) };
    await runSqliteTx(async tx => {
      if (sourceMessageId) await tx.chatMessage.update({ where: { id: sourceMessageId }, data: { surfaceJson: JSON.stringify(stored) } });
      await tx.agentEvent.update({ where: { dedupeKey: key }, data: { result: "completed", reason: label, payloadJson: JSON.stringify(response) } });
    });
    return response;
  } catch (error) {
    await prisma.agentEvent.update({ where: { dedupeKey: key }, data: { result: "failed", payloadJson: JSON.stringify({ error: error instanceof ApiError ? error.code : "action_failed", status: error instanceof ApiError ? error.status : 500 }) } }); throw error;
  }
}
