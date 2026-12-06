import { createHash, randomUUID } from "node:crypto";
import { prisma, runSqliteTx } from "../db";
import { ApiError } from "../users";
import { getUserPet } from "../pets";
import { runPetDialogue } from "../llm/agent";
import { splitReplyParts } from "../llm/templates";
import { addWater, saveMeal } from "../meal/service";
import type { MealDraft } from "../meal/ai";
import { recordMealSavedMessage } from "../life/chatCards";
import { changeCommitment } from "../life/commitments";
import { sajuAnswer } from "../life/sajuVoice";
import { kstDateKey, kstInstant, now, shiftKstDate } from "../life/clock";
import { buildReplySurface, sajuForUser, weatherFactsFor } from "./surfaces/reply";
import { contextSuggestions, makeSurface, outingSurface } from "./surfaces";
import { readSurface, surfaceFields, type StoredSurface } from "./surfaces/store";
import type { ChatActionDto } from "../contracts";
import { getChatRoomHome } from "./room-home";
import { surfaceDate } from "./surfaces/format";

const ACTIONS = ["send_message", "show_day", "set_outing_time", "log_water", "submit", "commitment", "open_sheet"];
function object(value: unknown): Record<string, unknown> { return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {}; }

export async function handleChatAction(userId: number, petId: number, body: Record<string, unknown>): Promise<object> {
  const requested = typeof body.action === "string" ? { name: body.action } : object(body.action);
  const name = requested.name;
  if (typeof name !== "string" || !ACTIONS.includes(name)) throw new ApiError(400, "unknown_action");
  if (body.messageId !== undefined && (!Number.isSafeInteger(body.messageId) || Number(body.messageId) <= 0)) throw new ApiError(400, "invalid_surface");
  const pet = await prisma.pet.findFirst({ where: { id: petId, userId }, include: { user: true, mealProfile: true } });
  if (!pet) throw new ApiError(404, "pet_not_found");
  const source = body.messageId !== undefined
    ? await prisma.chatMessage.findFirst({ where: { id: Number(body.messageId), petId, role: "assistant" } })
    : typeof body.surfaceId === "string" ? await prisma.chatMessage.findFirst({ where: { petId, role: "assistant", surfaceJson: { contains: `"surfaceId":"${body.surfaceId}"` } } }) : null;
  const stored = readSurface(source?.surfaceJson);
  if (!source || !stored) throw new ApiError(400, "invalid_surface");
  const data = { ...stored.surface.data, ...object(body.data), ...object(requested.context) };
  const visible = surfaceFields(stored).surface;
  if (visible ? stored.surface.surfaceId !== body.surfaceId : body.surfaceId && stored.surface.surfaceId !== body.surfaceId) throw new ApiError(400, "invalid_surface");
  const at = now();
  const prefix = `chat_action:${petId}:${source.id}:`;
  const choice = name === "commitment" ? { id: data.id, action: data.action } : name === "show_day" ? data.offset : name === "send_message" ? data.text : name === "open_sheet" ? { sheet: data.sheet, mode: data.mode } : null;
  const key = `${prefix}${name}:${createHash("sha256").update(JSON.stringify(choice) ?? "null").digest("hex").slice(0, 16)}`;
  const previous = await prisma.agentEvent.findUnique({ where: { dedupeKey: key } });
  if (previous?.result === "completed") return JSON.parse(previous.payloadJson!);
  if (previous?.result === "failed") {
    const error = JSON.parse(previous.payloadJson!); throw new ApiError(error.status, error.error);
  }
  if (stored.surface.resolved) throw new ApiError(400, "surface_resolved");

  // Validate editable values before claiming the one-shot action, so bad input can be corrected.
  if (name === "show_day" && (!["saju", "compat", "love"].includes(pet.category) || !Number.isInteger(data.offset) || Math.abs(Number(data.offset)) > 31)) throw new ApiError(400, "invalid_day");
  if (name === "send_message" && (typeof data.text !== "string" || !data.text.trim() || data.text.length > 1000)) throw new ApiError(400, "invalid_message");
  if (name === "set_outing_time" && (pet.category !== "weather" || data.outing_time !== undefined && !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(String(data.outing_time)) || data.time !== undefined && !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(String(data.time)))) throw new ApiError(400, "invalid_outing_time");
  if (name === "log_water" && pet.category !== "meal") throw new ApiError(400, "not_meal_pet");
  if (name === "commitment" && (stored.payload?.kind !== "commitment" || data.id !== stored.payload.id || !["accept", "snooze", "cancel"].includes(String(data.action)))) throw new ApiError(400, "invalid_commitment_action");
  if (name === "open_sheet" && !["meal", "weather", "saju", "pet", "today", "collection", "gift", "clash"].includes(String(data.sheet))) throw new ApiError(400, "invalid_sheet");
  let pendingDraft: MealDraft | undefined;
  if (stored.payload?.kind === "meal_draft") {
    if (!["breakfast", "lunch", "dinner", "snack"].includes(String(data.slot))) throw new ApiError(400, "invalid_meal_form");
    pendingDraft = { ...stored.payload.draft, slot: data.slot as MealDraft["slot"], items: stored.payload.draft.items.map((item, i) => {
      const portion = data[`portion_${i}`];
      if (typeof portion !== "number" || ![.5, 1, 1.5, 2].includes(portion)) throw new ApiError(400, "invalid_portion");
      return { ...item, portion: portion as typeof item.portion };
    }) };
  }
  let meal: { slot: string; items: { code: string; portion: number; sure: boolean }[] } | undefined;
  if (name === "submit") {
    if (data.formId !== "meal_draft" || !pendingDraft || pet.category !== "meal") throw new ApiError(400, "invalid_meal_form");
    meal = { slot: String(pendingDraft.slot), items: pendingDraft.items.map(item => ({ code: item.code, portion: item.portion, sure: item.sure })) };
    if (!meal.items.length) throw new ApiError(400, "empty_meal");
  }
  const claimed = await runSqliteTx(async tx => {
    const existing = await tx.agentEvent.findUnique({ where: { dedupeKey: key } });
    if (existing) return existing;
    if (await tx.agentEvent.count({ where: { dedupeKey: { startsWith: prefix }, result: "processing" } })) throw new ApiError(409, "action_in_progress");
    const current = readSurface((await tx.chatMessage.findUniqueOrThrow({ where: { id: source.id } })).surfaceJson);
    if (current?.surface.resolved) throw new ApiError(400, "surface_resolved");
    await tx.agentEvent.create({ data: { userId, petId, dedupeKey: key, kind: "chat_action", intent: name, reason: "대화 속 선택", source: "rules", result: "processing", at, createdAt: at } });
    return null;
  });
  if (claimed) {
    if (claimed.result === "completed") return JSON.parse(claimed.payloadJson!);
    throw new ApiError(409, "action_in_progress");
  }

  let label = "선택했어요";
  try {
    let result: object;
    if (name === "send_message") {
      result = await runPetDialogue(userId, petId, data.text as string);
      label = "이어서 이야기했어요";
    } else {
      let reply: string;
      let userLine: string;
      let next: StoredSurface | undefined;
      let clientAction: ChatActionDto | undefined;
      if (name === "show_day") {
        const offset = Number(data.offset);
        const { saju, fortune } = sajuForUser(pet.user, offset, at);
        const day = offset === 0 ? "오늘" : offset === 1 ? "내일" : offset === 2 ? "모레" : "그날";
        reply = sajuAnswer(saju, fortune, "", at, day);
        userLine = `${surfaceDate(fortune.date)} 운세`; label = "그날의 기운을 봤어요";
        next = await buildReplySurface(userId, petId, { intent: "generate_reading", offset, at });
      } else if (name === "set_outing_time") {
        const time = data.outing_time ?? data.time;
        const facts = await weatherFactsFor(pet.user);
        if (time === undefined || time === null) {
          reply = "언제 나갈지 골라줘."; userLine = "우산 알림 시간 고르기"; label = "시간을 고르고 있어요";
          next = { surface: outingSurface(randomUUID(), facts, at), suggestions: contextSuggestions(pet.category, name, petId) };
        } else {
          await prisma.user.update({ where: { id: userId }, data: { outingTime: String(time) } });
          let target = kstInstant(kstDateKey(at), String(time));
          if (target < at) target = kstInstant(shiftKstDate(kstDateKey(at), 1), String(time));
          const hour = Math.floor(target.getTime() / 3600_000) * 3600_000;
          const point = facts?.bundle.hourly.find(h => Date.parse(h.at) >= hour && Date.parse(h.at) < hour + 3600_000);
          reply = point ? `${time}에 나갈 때 비 올 확률은 ${point.precipitationProbability}%야.` : `${time}으로 기억했어. 그 시간 예보는 아직 없어.`;
          userLine = `우산 알림 ${time}`; label = `${time} 알림으로 저장했어요`;
          next = await buildReplySurface(userId, petId, { intent: "weather_answer", at });
        }
      } else if (name === "log_water") {
        const water = await addWater(userId, petId, undefined);
        reply = "물 한 잔 기록했어."; userLine = "물 한 잔 기록"; label = "물 한 잔 기록했어요";
        next = { surface: makeSurface(randomUUID(), "meal", [{ id: "title", type: "Text", style: "title", text: "물 기록했어요" }, { id: "total", type: "Stat", label: "오늘 마신 물", value: `${water.totalMl}mL` }]), suggestions: contextSuggestions(pet.category, name, petId) };
        if (pendingDraft) {
          next = await buildReplySurface(userId, petId, { intent: "meal_draft", draft: pendingDraft, at });
          if (next.payload?.kind === "meal_draft" && stored.payload?.kind === "meal_draft") next.payload.photoPath = stored.payload.photoPath;
        }
      } else if (name === "commitment") {
        const commitment = await changeCommitment(userId, petId, Number(data.id), String(data.action), at);
        reply = data.action === "accept" ? `${commitment.title}, 같이 해 보자.` : data.action === "snooze" ? "하루 미뤘어. 네 속도로 하자." : "이 약속은 여기서 멈출게.";
        userLine = `${commitment.title} · ${data.action === "accept" ? "할래" : data.action === "snooze" ? "조금 미루기" : "안 할래"}`;
        label = data.action === "accept" ? "약속했어요" : data.action === "snooze" ? "조금 미뤘어요" : "여기서 멈췄어요";
        next = await buildReplySurface(userId, petId, { intent: "commitment_updated", commitment, at });
      } else if (name === "open_sheet") {
        clientAction = { name, context: { ...data, petId, ...(pendingDraft ? { draft: pendingDraft } : {}) } };
        userLine = `${data.sheet === "meal" ? "식사 기록" : data.sheet === "weather" ? "시간별 예보" : "자세한 내용"} 열기`;
        reply = data.sheet === "meal" ? "먹은 음식을 골라줘." : data.sheet === "weather" ? "시간별 예보를 같이 보자." : "풀이를 같이 펼쳐 보자.";
        label = "화면을 열었어요";
      } else {
        const saved = await saveMeal(userId, petId, meal, { photoPath: stored.payload?.kind === "meal_draft" ? stored.payload.photoPath : undefined });
        await prisma.chatMessage.create({ data: { petId, role: "user", content: "식사 기록 저장", createdAt: at } });
        const answer = await recordMealSavedMessage(petId, saved);
        label = "식사 기록했어요";
        result = { ok: true, reply: answer.content, replyParts: splitReplyParts(answer.content), factBadge: answer.factBadge, intent: "meal_saved", source: "template", pet: await getUserPet(userId, petId), messageId: answer.id, surface: answer.surface, suggestions: answer.suggestions };
        return await finish(result, label);
      }
      next ??= await buildReplySurface(userId, petId, { intent: name, at });
      const answer = await runSqliteTx(async tx => {
        await tx.chatMessage.create({ data: { petId, role: "user", content: userLine, createdAt: at } });
        return tx.chatMessage.create({ data: { petId, role: "assistant", content: reply, surfaceJson: JSON.stringify(next), createdAt: at } });
      });
      result = { ok: true, reply, replyParts: splitReplyParts(reply), factBadge: null, intent: name, source: "template", pet: await getUserPet(userId, petId), messageId: answer.id, ...surfaceFields(next), ...(clientAction ? { clientAction } : {}) };
    }
    return await finish(result, label);
  } catch (error) {
    // A claimed action is never run twice after an uncertain side effect or process failure.
    await prisma.agentEvent.update({ where: { dedupeKey: key }, data: { result: "failed", payloadJson: JSON.stringify({ error: error instanceof ApiError ? error.code : "action_failed", status: error instanceof ApiError ? error.status : 500 }) } });
    throw error;
  }

  async function finish(result: object, caption: string) {
    if (pendingDraft) {
      stored!.surface.data = { ...stored!.surface.data, slot: pendingDraft.slot };
      pendingDraft.items.forEach((item, i) => { stored!.surface.data![`portion_${i}`] = item.portion; });
    }
    if (name === "set_outing_time" && stored!.surface.data && (data.outing_time || data.time)) stored!.surface.data.outing_time = String(data.outing_time ?? data.time);
    stored!.surface.resolved = { label: caption, at: at.toISOString() };
    const response = { ...result, sourceMessageId: source!.id, sourceSurfaceId: stored!.surface.surfaceId, sourceSurface: surfaceFields(stored).surface, sourceResolved: stored!.surface.resolved, home: await getChatRoomHome(userId, petId, at) };
    await runSqliteTx(async tx => {
      await tx.chatMessage.update({ where: { id: source!.id }, data: { surfaceJson: JSON.stringify(stored) } });
      await tx.agentEvent.update({ where: { dedupeKey: key }, data: { result: "completed", reason: caption, payloadJson: JSON.stringify(response) } });
    });
    return response;
  }
}
