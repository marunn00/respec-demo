/**
 * Executes a policy-approved action and records it (fired keys, caps, lastAction, agenda progress).
 * Contact actions save a proactive ChatMessage with its reason, emit SSE, and web-push outside quiet hours.
 */
import { prisma, runSqliteTx } from "../../db";
import type { Prisma } from "@prisma/client";
import { queueDelivery, flushOutbox } from "../outbox";
import { computeFourPillars, computeDailyFortune } from "../../saju";
import { splitReplyParts } from "../../llm/templates";
import { sajuCard, sajuMorningLine, type ChatCard } from "../sajuVoice";
import { weatherCard } from "../../weather/petCopy";
import { kstDateKey, kstInstant, shiftKstDate } from "../clock";
import { contactsTodayOf, parseFired, pruneFired, type LastAction } from "../state";
import { consideredKey, intentOf, type Trigger } from "../rules";
import { isDeadlineRule } from "../../deadlines/schedule";
import { parseAgendaItems, type Observation } from "./observe";
import { CONTACT_TOOLS, type ActionSource, type AgentAction } from "./tools";
import { chooseInitiative } from "../initiative";
import { extractMemoryFact } from "../../llm/judge";
import { randomUUID } from "node:crypto";
import { contextSuggestions, mealEntrySurface, sajuSurface, weatherSurface } from "../../chat/surfaces";
import { surfaceFields, type StoredSurface } from "../../chat/surfaces/store";
import { sajuSurfaceGuidance } from "../sajuVoice";

export interface ActResult {
  tool: AgentAction["tool"];
  source: ActionSource;
  reason: string;
  messageId: number | null;
  pushed: boolean;
}

export async function act(
  obs: Observation,
  action: AgentAction,
  trigger: Trigger | null,
  opts: { at: Date; source: ActionSource; push: boolean; followupAt?: Date; considered: Trigger[] }
): Promise<ActResult> {
  const { at, source } = opts;
  const key = `decision:${obs.petId}:${trigger?.dedupeKey ?? `idle:${at.toISOString()}`}`;
  const result: ActResult = { tool: action.tool, source, reason: action.reason, messageId: null, pushed: false };
  await runSqliteTx(async tx => {
    const existing = await tx.agentEvent.findUnique({ where: { dedupeKey: key } });
    if (existing) { result.messageId = existing.messageId; return; }
    const state = await tx.petLifeState.findUnique({ where: { petId: obs.petId } });
    if (!state) return;
    const contact = CONTACT_TOOLS.has(action.tool) && !!action.text && !!trigger;
    const peers = await tx.petLifeState.findMany({ where: { pet: { userId: obs.userId }, contactsDate: obs.date }, select: { contactsToday: true } });
    const petCount = contactsTodayOf(state, at);
    const userCount = peers.reduce((n, p) => n + p.contactsToday, 0);
    if (contact && (parseFired(state.firedRulesJson)[trigger!.dedupeKey] || petCount >= obs.caps.pet || userCount >= obs.caps.user)) return;
    // Owner-wide ritual cadence is rechecked under the write lock, including other pets.
    if (contact && trigger?.rule === "ritual_gentle_nudge") {
      const recent = await tx.agentEvent.count({ where: { userId: obs.userId, kind: "decision", intent: "ritual_gentle_nudge", result: { in: ["sent", "inbox_only"] }, at: { gte: kstInstant(shiftKstDate(obs.date, -1), "00:00"), lte: at } } });
      const ritual = await tx.dailyRitualProgress.findUnique({ where: { userId_date: { userId: obs.userId, date: obs.date } } });
      if (recent || ritual?.energyDone || ritual?.mealDone || ritual?.talkDone) return;
    }
    if (contact && trigger?.rule === "seasonal_term" && await tx.agentEvent.count({ where: { userId: obs.userId, kind: "decision", intent: "seasonal_term", result: { in: ["sent", "inbox_only"] }, at: { gte: kstInstant(obs.date, "00:00"), lte: at } } })) return;

    if (contact && trigger?.rule === "deadline_brief" && await tx.agentEvent.count({ where: { userId: obs.userId, kind: "decision", intent: "deadline_brief", result: { in: ["sent", "inbox_only"] }, at: { gte: kstInstant(obs.date, "00:00"), lte: at } } })) return;

    const latest = contact ? await tx.chatMessage.findFirst({ where: { pet: { userId: obs.userId }, isProactive: true, createdAt: { lte: at } }, orderBy: { createdAt: "desc" } }) : null;
    const duplicate = contact && trigger?.kind === "rule" ? await tx.chatMessage.findFirst({ where: { pet: { userId: obs.userId }, petId: { not: obs.petId }, isProactive: true, agentIntent: intentOf(trigger!), readAt: null, createdAt: { gte: new Date(at.getTime() - 90 * 60_000), lte: at } } }) : null;
    const initiative = chooseInitiative({ quiet: obs.quiet || !opts.push, autonomy: obs.preferences?.autonomyLevel ?? "balanced", petContacts: petCount, userContacts: userCount, petCap: obs.caps.pet, userCap: obs.caps.user, lastOwnerContact: latest?.createdAt ?? null, sameIntentUnread: !!duplicate, safety: trigger?.rule === "safety_checkin", timeSensitive: !!trigger?.commitmentId || trigger?.rule === "umbrella_alert" || trigger?.rule === "rain_soon", urgent: isDeadlineRule(trigger?.rule) && trigger?.rule !== "deadline_brief" }, at);
    if (contact && ["coalesce", "defer", "drop"].includes(initiative.result)) {
      const dedupeKey = initiative.result === "defer" ? `${key}:defer:${Math.floor(at.getTime() / 1800000)}` : key;
      await tx.agentEvent.upsert({ where: { dedupeKey }, update: {}, create: { userId: obs.userId, petId: obs.petId, dedupeKey, at, createdAt: at, intent: intentOf(trigger!), reason: initiative.result === "coalesce" ? "같은 소식을 이미 전해서 묶었어요" : "연락이 겹치지 않도록 기다려요", source, evidenceJson: JSON.stringify([{ kind: "owner_contact", label: "최근에 다른 소식을 전했어요", observedAt: latest?.createdAt.toISOString() }]), policyChecksJson: JSON.stringify(["주인 단위 연락 간격"]), result: initiative.result === "coalesce" ? "coalesced" : initiative.result === "defer" ? "deferred" : "dropped", nextCheckAt: initiative.nextCheckAt, commitmentId: trigger?.commitmentId } });
      await recordDecision(obs, at, { considered: trigger ? [trigger] : [], fired: initiative.result === "coalesce" ? [trigger!.dedupeKey] : [] }, tx);
      return;
    }

    let card: ChatCard | null = null;
    const surfaceId = randomUUID();
    const stored: StoredSurface = { surface: { version: "a2ui-lite/1", surfaceId, root: "context", components: [{ id: "context", type: "Column", children: [] }], resolved: null }, suggestions: trigger?.rule === "safety_checkin" ? [] : contextSuggestions(obs.category, trigger ? intentOf(trigger) : "chat", obs.petId) };
    if (contact && action.tool === "send_saju_card") {
      // Deterministic reading and message are committed together; no nested LLM/domain transaction.
      const user = await tx.user.findUniqueOrThrow({ where: { id: obs.userId } });
      const saju = computeFourPillars(user.birthDate ?? `${user.birthYear}-01-01`, user.birthHour, { birthMinute: user.birthMinute, calendarType: user.birthCalendar === "lunar" ? "lunar" : "solar", isLeapMonth: user.birthIsLeapMonth });
      const fortune = computeDailyFortune(saju, obs.date);
      const report = { headline: fortune.theme, sections: [{ title: "오늘의 기운", badge: fortune.dayPillar, body: fortune.advice }] };
      await tx.lifeReading.create({ data: { petId: obs.petId, kind: "saju", sajuJson: JSON.stringify({ saju, dailyFortune: fortune, report }), summaryText: fortune.advice, rewarded: false, createdAt: at } });
      card = sajuCard({ report, summaryText: fortune.advice, fortune });
      stored.surface = sajuSurface({ id: surfaceId, fortune, ...sajuSurfaceGuidance(saju, fortune, at), offset: 0 });
      action = { ...action, text: sajuMorningLine(fortune) };
    }
    if (contact && action.tool === "send_weather_card" && obs.weather) card = weatherCard(obs.weather, at);
    if (contact && obs.category === "weather" && obs.weather) stored.surface = weatherSurface(surfaceId, obs.weather, at);
    if (contact && action.tool === "request_photo") stored.surface = mealEntrySurface(surfaceId, obs.petId, action.mealSlot ?? undefined);
    const fired: string[] = [];
    const lastAction: LastAction = { tool: action.tool, reason: action.reason, at: at.toISOString(), source };
    if (contact) {
      const msg = await tx.chatMessage.create({ data: { petId: obs.petId, role: "assistant", content: action.text!, isProactive: true, agentReason: action.reason, agentSource: source, agentIntent: intentOf(trigger!), factBadge: trigger!.rule === "safety_checkin" ? "안전 안내" : FACT_BADGE[action.tool] ?? null, cardJson: card ? JSON.stringify(card) : null, surfaceJson: JSON.stringify(stored), createdAt: at } });
      result.messageId = msg.id;
      await tx.pet.update({ where: { id: obs.petId }, data: { lastProactiveAt: at } });
      fired.push(trigger!.dedupeKey);
      if (trigger!.followupId) await tx.petFollowup.update({ where: { id: trigger!.followupId }, data: { status: "done" } });
      if (trigger!.commitmentId) await tx.petCommitment.update({ where: { id: trigger!.commitmentId }, data: { nextCheckAt: new Date(at.getTime() + 86400_000) } });
      await markAgendaDone(obs.petId, obs.date, trigger, tx);
      const event = { type: "proactive_message" as const, nickname: obs.nickname, petId: obs.petId, payload: { messageId: msg.id, ...surfaceFields(stored), content: msg.content, replyParts: splitReplyParts(msg.content), tool: action.tool, reason: action.reason, source, intent: intentOf(trigger!), cta: trigger!.taskId ? { kind: "deadline", taskId: trigger!.taskId, desktop: trigger!.rule === "deadline_start_late" && !!obs.onDesktop } : action.tool === "request_photo" ? { kind: "meal_photo", mealSlot: action.mealSlot ?? "lunch" } : action.tool === "send_saju_card" ? { kind: "saju_card", card } : null }, ts: at.toISOString() };
      await queueDelivery(tx, { userId: obs.userId, petId: obs.petId, key: `${key}:sse`, kind: "sse", payload: event, at });
      const unread = await tx.chatMessage.count({ where: { petId: obs.petId, isProactive: true, readAt: null } });
      await queueDelivery(tx, { userId: obs.userId, petId: obs.petId, key: `${key}:inbox`, kind: "sse", payload: { type: "inbox_updated", nickname: obs.nickname, petId: obs.petId, payload: { unread }, ts: at.toISOString() }, at });
      if (initiative.result === "push") await queueDelivery(tx, { userId: obs.userId, petId: obs.petId, key: `${key}:push`, kind: "push", payload: { title: obs.petName, body: msg.content, url: `/inbox/${obs.petId}`, tag: `pet-${obs.petId}` }, at });
    } else if (action.tool === "schedule_followup" && opts.followupAt) {
      await tx.petFollowup.create({ data: { petId: obs.petId, dueAt: opts.followupAt, reason: action.content ?? action.reason, createdAt: at } });
    } else if (action.tool === "create_task" && action.title) {
      await tx.task.create({ data: { petId: obs.petId, title: action.title, difficulty: 1, createdAt: at } });
      fired.push(`create_task:${action.title}:${obs.date}`);
    } else if (action.tool === "save_memory" && action.key && action.key !== "study_profile" && action.content) {
      const memory = await tx.petMemory.upsert({ where: { petId_key: { petId: obs.petId, key: action.key } }, create: { petId: obs.petId, key: action.key, content: action.content, importance: 2, createdAt: at }, update: { content: action.content } });
      const fact = obs.newUserMessage ? extractMemoryFact(obs.newUserMessage.content, at) : null;
      const verified = fact?.key === action.key && fact?.content === action.content;
      const meta = { petId: obs.petId, kind: verified ? "fact" : "hypothesis", source: verified ? "owner" : "pet" };
      await tx.petMemoryDetail.upsert({ where: { memoryId: memory.id }, create: { memoryId: memory.id, ...meta }, update: meta });
    } else if (action.tool === "move_to" && action.location) {
      await tx.petLifeState.update({ where: { petId: obs.petId }, data: { locationOverride: action.location, locationOverrideUntil: new Date(at.getTime() + 3600_000) } });
      await queueDelivery(tx, { userId: obs.userId, petId: obs.petId, key: `${key}:move`, kind: "sse", payload: { type: "life_state_changed", nickname: obs.nickname, petId: obs.petId, payload: { location: action.location, routineSlot: obs.slot }, ts: at.toISOString() }, at });
    }
    await recordDecision(obs, at, { considered: trigger ? [trigger] : opts.considered.filter(t => t.kind !== "activity"), fired, lastAction: action.tool === "do_nothing" ? null : lastAction, contact, activityChecked: trigger?.kind === "activity" || (action.tool === "do_nothing" && !trigger) }, tx);
    await tx.agentEvent.create({ data: {
      userId: obs.userId, petId: obs.petId, messageId: result.messageId, dedupeKey: key, at, createdAt: at, intent: trigger ? intentOf(trigger) : action.tool,
      reason: `${action.reason.replace(/[.!]$/, "")} 챙겼어요`, source,
      evidenceJson: JSON.stringify([{ kind: trigger?.kind ?? "observation", label: trigger?.label ?? "지금은 기다려요", observedAt: obs.at }]),
      policyChecksJson: JSON.stringify([`하루 연락 ${petCount + (contact ? 1 : 0)}/${obs.caps.pet}`, `주인 연락 ${userCount + (contact ? 1 : 0)}/${obs.caps.user}`, obs.quiet ? "조용한 시간: 앱 안에서만 알려요" : "조용한 시간이 아니에요"]),
      result: contact ? initiative.result === "push" ? "sent" : "inbox_only" : initiative.result === "drop" ? "dropped" : "waited", commitmentId: trigger?.commitmentId, nextCheckAt: opts.followupAt,
    } });
  });
  result.pushed = (await flushOutbox(obs.petId)) > 0;
  return result;
}

const FACT_BADGE: Partial<Record<AgentAction["tool"], string>> = {
  request_photo: "사진으로 기록하기",
  send_saju_card: "오늘의 기운",
  send_weather_card: "오늘 날씨",
};

async function markAgendaDone(petId: number, date: string, trigger: Trigger | null, db: Prisma.TransactionClient = prisma): Promise<void> {
  if (!trigger) return;
  const row = await db.petAgenda.findUnique({ where: { petId_date: { petId, date } } });
  if (!row) return;
  const items = parseAgendaItems(row.itemsJson);
  let changed = false;
  items.forEach((item, idx) => {
    if (item.done) return;
    if (item.commitmentId) return; // Owner progress is verified from real records, never contact delivery.
    if ((trigger.agendaIndex !== undefined && trigger.agendaIndex === idx) || (trigger.rule && item.rule === trigger.rule)) {
      item.done = true;
      item.status = "done";
      changed = true;
    }
  });
  if (changed) {
    await db.petAgenda.update({ where: { id: row.id }, data: { itemsJson: JSON.stringify(items) } });
  }
}

/**
 * Records that the given triggers were considered (so the LLM is not re-asked every minute)
 * plus any extra fired keys; returns nothing.
 */
export async function recordDecision(
  obs: Observation,
  at: Date,
  opts: { considered: Trigger[]; fired?: string[]; lastAction?: LastAction | null; contact?: boolean; activityChecked?: boolean },
  db: Prisma.TransactionClient = prisma
): Promise<void> {
  const state = await db.petLifeState.findUnique({ where: { petId: obs.petId } });
  if (!state) return;
  const fired = pruneFired(parseFired(state.firedRulesJson), at);
  const iso = at.toISOString();
  for (const t of opts.considered) fired[consideredKey(t.dedupeKey)] = iso;
  for (const k of opts.fired ?? []) fired[k] = iso;
  const today = kstDateKey(at);
  const base = contactsTodayOf(state, at);
  await db.petLifeState.update({
    where: { petId: obs.petId },
    data: {
      firedRulesJson: JSON.stringify(fired),
      ...(opts.lastAction ? { lastActionJson: JSON.stringify(opts.lastAction) } : {}),
      ...(opts.contact
        ? { contactsDate: today, contactsToday: base + 1, lastContactAt: at }
        : {}),
      ...(opts.activityChecked ? { activityCheckedAt: at } : {}),
    },
  });
}

