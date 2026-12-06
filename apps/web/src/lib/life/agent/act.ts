/**
 * Executes a policy-approved action and records it (fired keys, caps, lastAction, agenda progress).
 * Contact actions save a proactive ChatMessage with its reason, emit SSE, and web-push outside quiet hours.
 */
import { prisma } from "../../db";
import { publishUserEvent } from "../../events";
import { splitReplyParts } from "../../llm/templates";
import { sendPushToUser } from "../../push/send";
import { createPetTask } from "../../tasks";
import { createLifeReading } from "../../life";
import { sajuCard, sajuMorningLine, type ChatCard } from "../sajuVoice";
import type { DailyFortuneSummary } from "../../sajuMeta";
import { weatherCard } from "../../weather/petCopy";
import { kstDateKey } from "../clock";
import { contactsTodayOf, parseFired, pruneFired, type LastAction } from "../state";
import { consideredKey, intentOf, type Trigger } from "../rules";
import { parseAgendaItems, type Observation } from "./observe";
import { CONTACT_TOOLS, type ActionSource, type AgentAction } from "./tools";

export interface ActResult {
  tool: AgentAction["tool"];
  source: ActionSource;
  reason: string;
  messageId: number | null;
  pushed: boolean;
}

const FACT_BADGE: Partial<Record<AgentAction["tool"], string>> = {
  request_photo: "사진으로 기록하기",
  send_saju_card: "오늘의 기운",
  send_weather_card: "오늘 날씨",
};

async function unreadCount(petId: number): Promise<number> {
  return prisma.chatMessage.count({ where: { petId, isProactive: true, readAt: null } });
}

async function markAgendaDone(petId: number, date: string, trigger: Trigger | null): Promise<void> {
  if (!trigger) return;
  const row = await prisma.petAgenda.findUnique({ where: { petId_date: { petId, date } } });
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
    await prisma.petAgenda.update({ where: { id: row.id }, data: { itemsJson: JSON.stringify(items) } });
  }
}

/**
 * Records that the given triggers were considered (so the LLM is not re-asked every minute)
 * plus any extra fired keys; returns nothing.
 */
export async function recordDecision(
  obs: Observation,
  at: Date,
  opts: { considered: Trigger[]; fired?: string[]; lastAction?: LastAction | null; contact?: boolean; activityChecked?: boolean }
): Promise<void> {
  const state = await prisma.petLifeState.findUnique({ where: { petId: obs.petId } });
  if (!state) return;
  const fired = pruneFired(parseFired(state.firedRulesJson), at);
  const iso = at.toISOString();
  for (const t of opts.considered) fired[consideredKey(t.dedupeKey)] = iso;
  for (const k of opts.fired ?? []) fired[k] = iso;
  const today = kstDateKey(at);
  const base = contactsTodayOf(state, at);
  await prisma.petLifeState.update({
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

export async function act(
  obs: Observation,
  action: AgentAction,
  trigger: Trigger | null,
  opts: { at: Date; source: ActionSource; push: boolean; followupAt?: Date; considered: Trigger[] }
): Promise<ActResult> {
  const { at, source } = opts;
  const iso = at.toISOString();
  const lastAction: LastAction = { tool: action.tool, reason: action.reason, at: iso, source };
  const result: ActResult = { tool: action.tool, source, reason: action.reason, messageId: null, pushed: false };
  const firedKeys: string[] = [];

  if (CONTACT_TOOLS.has(action.tool) && action.text && trigger) {
    let card: ChatCard | null = null;
    if (action.tool === "send_saju_card") {
      // QA P1-3/P1-16: one short line in the bubble, the details in a persisted card, and a real
      // LifeReading so the records tab shows today's reading (no reward: the pet started it).
      let fortune: DailyFortuneSummary | null = null;
      try {
        const outcome = await createLifeReading(obs.userId, obs.petId, { kind: "saju", skipReward: true });
        fortune = outcome.dailyFortune;
        card = sajuCard({ report: outcome.report, summaryText: outcome.reading.summaryText, fortune });
      } catch {
        card = null;
      }
      action = { ...action, text: sajuMorningLine(fortune) };
    }
    if (action.tool === "send_weather_card" && obs.weather) {
      card = weatherCard(obs.weather, at);
    }
    const text: string = action.text ?? "";
    const factBadge = trigger.rule === "safety_checkin" ? "안전 안내" : (FACT_BADGE[action.tool] ?? null);
    const msg = await prisma.chatMessage.create({
      data: {
        petId: obs.petId,
        role: "assistant",
        content: text,
        factBadge,
        isProactive: true,
        agentReason: action.reason,
        agentSource: source,
        agentIntent: intentOf(trigger),
        cardJson: card ? JSON.stringify(card) : null,
        createdAt: at,
      },
    });
    await prisma.pet.update({ where: { id: obs.petId }, data: { lastProactiveAt: at } });
    firedKeys.push(trigger.dedupeKey);
    if (trigger.followupId) {
      await prisma.petFollowup.update({ where: { id: trigger.followupId }, data: { status: "done" } });
    }
    await recordDecision(obs, at, { considered: opts.considered, fired: firedKeys, lastAction, contact: true, activityChecked: true });
    await markAgendaDone(obs.petId, obs.date, trigger);

    result.messageId = msg.id;
    const cta =
      action.tool === "request_photo"
        ? { kind: "meal_photo", mealSlot: action.mealSlot ?? "lunch" }
        : action.tool === "send_saju_card"
          ? { kind: "saju_card", card }
          : null;
    publishUserEvent({
      type: "proactive_message",
      nickname: obs.nickname,
      petId: obs.petId,
      payload: {
        messageId: msg.id,
        content: text,
        replyParts: splitReplyParts(text),
        tool: action.tool,
        reason: action.reason,
        source,
        intent: intentOf(trigger),
        cta,
      },
      ts: iso,
    });
    publishUserEvent({
      type: "inbox_updated",
      nickname: obs.nickname,
      petId: obs.petId,
      payload: { unread: await unreadCount(obs.petId) },
      ts: iso,
    });
    if (opts.push) {
      const r = await sendPushToUser(obs.userId, {
        title: obs.petName,
        body: text,
        url: `/inbox/${obs.petId}`,
        tag: `pet-${obs.petId}`,
      });
      result.pushed = r.sent > 0;
    }
    return result;
  }

  switch (action.tool) {
    case "schedule_followup":
      if (opts.followupAt) {
        await prisma.petFollowup.create({
          data: { petId: obs.petId, dueAt: opts.followupAt, reason: action.content ?? action.reason },
        });
      }
      break;
    case "create_task":
      if (action.title) {
        await createPetTask(obs.userId, obs.petId, { title: action.title, difficulty: 1 });
        firedKeys.push(`create_task:${action.title}:${obs.date}`);
      }
      break;
    case "save_memory":
      if (action.key && action.content) {
        await prisma.petMemory.upsert({
          where: { petId_key: { petId: obs.petId, key: action.key } },
          create: { petId: obs.petId, key: action.key, content: action.content, importance: 2 },
          update: { content: action.content },
        });
      }
      break;
    case "move_to":
      if (action.location) {
        await prisma.petLifeState.update({
          where: { petId: obs.petId },
          data: { locationOverride: action.location, locationOverrideUntil: new Date(at.getTime() + 60 * 60_000) },
        });
        publishUserEvent({
          type: "life_state_changed",
          nickname: obs.nickname,
          petId: obs.petId,
          payload: { routineSlot: obs.slot, location: action.location },
          ts: iso,
        });
      }
      break;
    default:
      break;
  }

  // Considering an item is not evidence that it was executed.
  await recordDecision(obs, at, {
    considered: opts.considered,
    fired: firedKeys,
    lastAction: action.tool === "do_nothing" ? null : lastAction,
    activityChecked: true,
  });
  return result;
}
