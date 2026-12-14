/**
 * Pet life engine (spec §5.2): a server ticker that lets every pet live its day.
 * Per pet and tick: update mood/energy/routine → reflect at the sleep slot → make sure today's
 * agenda exists → if anything is worth a decision, the agent picks ONE action (LLM), policy
 * validates it, act executes it. LLM failure or rejection → deterministic rules act instead.
 */
import type { PetLifeStateDto } from "../contracts";
import { prisma } from "../db";
import { publishUserEvent } from "../events";
import type { LlmCallConfig } from "../llm/client";
import { ApiError } from "../users";
import { isDevClockEnabled, isDevClockOverridden, kstDateKey, kstTime, now } from "./clock";
import { locationFor, nextRoutineEvent, routineSlotAt } from "./routine";
import { fallbackAction, fallbackAgenda } from "./rules";
import {
  contactsTodayOf,
  ensureLifeState,
  idleWindowsBetween,
  MOOD_DECAY_WINDOW_MS,
  nextMood,
  parseFired,
  parseLastAction,
  pruneFired,
} from "./state";
import { act, recordDecision } from "./agent/act";
import { getActivityView, runActivityTick } from "./activity/engine";
import { cachedNowForUser, refreshAllUserCells } from "../weather/service";
import { observe, parseAgendaItems, reflectDateFor, type Observation } from "./agent/observe";
import { dropPastItems, planAction } from "./agent/plan";
import { checkAction } from "./agent/policy";
import { reflectDay } from "./agent/reflect";
import { DO_NOTHING, type ActionSource, type AgentAction } from "./agent/tools";
import { commitmentAgenda, extractCommitment, refreshCommitments } from "./commitments";
import { flushOutbox } from "./outbox";
import { syncFeedRow } from "../ingest/feeds";

export interface LifeTickOptions {
  llmConfig?: LlmCallConfig;
  /** false → rules only (no LLM calls at all). Default true. */
  useLlm?: boolean;
}

export interface ContactDecision {
  petId: number;
  tool: AgentAction["tool"];
  reason: string;
  source: ActionSource;
  messageId: number | null;
  pushed: boolean;
  rejected?: string;
}

/* ───────── state: mood, energy, routine ───────── */

/** Updates mood/energy/slot for `at`. Clock going backwards leaves mood untouched (no double count). */
export async function updateLifeState(petId: number, at: Date): Promise<void> {
  const pet = await prisma.pet.findUnique({
    where: { id: petId },
    select: { id: true, category: true, createdAt: true, user: { select: { nickname: true } } },
  });
  if (!pet) return;
  const state = await ensureLifeState(petId);
  const slot = routineSlotAt(pet.category, at);
  const prev = state.moodUpdatedAt ?? pet.createdAt;

  let mood = state.mood;
  let decayRef = state.decayRefAt ?? pet.createdAt;
  let boosts = 0;
  if (at.getTime() > prev.getTime()) {
    const [meals, readings, lastMeal, lastReading, lastUser] = await Promise.all([
      prisma.mealLog.count({ where: { petId, createdAt: { gt: prev, lte: at } } }),
      prisma.lifeReading.count({ where: { petId, createdAt: { gt: prev, lte: at } } }),
      prisma.mealLog.findFirst({ where: { petId, createdAt: { lte: at } }, orderBy: { createdAt: "desc" } }),
      prisma.lifeReading.findFirst({ where: { petId, createdAt: { lte: at } }, orderBy: { createdAt: "desc" } }),
      prisma.chatMessage.findFirst({ where: { petId, role: "user", createdAt: { lte: at } }, orderBy: { createdAt: "desc" } }),
    ]);
    boosts = Math.min(3, meals + readings);
    const activity = [lastMeal?.createdAt, lastReading?.createdAt, lastUser?.createdAt]
      .filter((d): d is Date => d instanceof Date)
      .reduce((a, d) => (d > a ? d : a), decayRef);
    decayRef = activity;
    const windows = idleWindowsBetween(decayRef, at);
    mood = nextMood(mood, boosts, windows);
    if (windows > 0) decayRef = new Date(decayRef.getTime() + windows * MOOD_DECAY_WINDOW_MS);
  }
  const energy = (await getActivityView(petId, at)).needs.energy;
  const slotChanged = slot !== state.routineSlot;

  await prisma.petLifeState.update({
    where: { petId },
    data: {
      mood,
      energy,
      routineSlot: slot,
      moodUpdatedAt: at.getTime() > prev.getTime() ? at : state.moodUpdatedAt,
      decayRefAt: decayRef,
      ...(slotChanged ? { locationOverride: null, locationOverrideUntil: null } : {}),
    },
  });

  if (slotChanged || boosts > 0 || mood !== state.mood) {
    publishUserEvent({
      type: "life_state_changed",
      nickname: pet.user.nickname,
      petId,
      payload: { routineSlot: slot, location: locationFor(pet.category, slot), mood, energy },
      ts: at.toISOString(),
    });
  }
}

/* ───────── agenda ───────── */

/** Today's view is derived from persistent commitments and deterministic routines. */
export async function ensureAgenda(obs: Observation, at: Date, _opts: LifeTickOptions): Promise<boolean> {
  if (kstTime(at).hour < 6) return false;
  const row = await prisma.petAgenda.findUnique({ where: { petId_date: { petId: obs.petId, date: obs.date } } });
  const promises = commitmentAgenda(await refreshCommitments(obs.petId, at), at);
  if (row) {
    const saved = parseAgendaItems(row.itemsJson);
    let old = saved.filter(i => !i.commitmentId);
    // A book or reminder may change after today's agenda was made. Preserve unrelated commitments.
    if (obs.category === "book") {
      const previous = old.find(i => i.rule === "reading_reminder");
      if (!previous?.done) {
        old = old.filter(i => i.rule !== "reading_reminder");
        const reminder = fallbackAgenda(obs).find(i => i.rule === "reading_reminder");
        if (reminder) old.push(reminder);
        old.sort((a, b) => a.at.localeCompare(b.at));
      }
    }
    const itemsJson = JSON.stringify([...promises, ...old].slice(0, 6));
    if ((promises.length || obs.category === "book" || saved.some(i => i.commitmentId)) && itemsJson !== row.itemsJson) {
      await prisma.petAgenda.update({ where: { id: row.id }, data: { itemsJson, revision: { increment: 1 } } });
      return true;
    }
    return false;
  }
  const items = [...promises, ...dropPastItems(fallbackAgenda(obs), obs.minutes)].slice(0, 6);
  await prisma.petAgenda.upsert({ where: { petId_date: { petId: obs.petId, date: obs.date } },
    create: { petId: obs.petId, date: obs.date, itemsJson: JSON.stringify(items), source: promises.length ? "commitments" : "rules", createdAt: at }, update: {} });
  return true;
}

/* ───────── decision ───────── */

async function maybeReflect(obs: Observation, at: Date, opts: LifeTickOptions): Promise<boolean> {
  if (obs.slot !== "sleep") return false;
  const day = reflectDateFor(at);
  const key = `reflect:${day}`;
  if (obs.fired[key]) return false;
  // Mark first so a slow LLM can't make two ticks reflect the same day.
  await recordDecision(obs, at, { considered: [], fired: [key] });
  await reflectDay(obs.petId, day, opts.useLlm === false ? { skipSpark: true, skipLocal: true, skipOllama: true } : opts.llmConfig);
  return true;
}

/**
 * One agent decision for a pet at `at`. Returns the executed decision, or null when the pet
 * had nothing worth deciding (no LLM call is made then).
 */
export async function evaluatePet(
  petId: number,
  at: Date = now(),
  opts: LifeTickOptions = {}
): Promise<ContactDecision | null> {
  await updateLifeState(petId, at);
  let obs = await observe(petId, at);
  if (!obs) return null;

  if (obs.newUserMessage) await extractCommitment(obs.userId, petId, obs.newUserMessage.content, obs.newUserMessage.id, at);

  const reflected = await maybeReflect(obs, at, opts);
  if (await ensureAgenda(obs, at, opts)) {
    obs = (await observe(petId, at)) ?? obs;
  }
  if (obs.triggers.length === 0) return null;

  let rejected: string | undefined;
  if (opts.useLlm !== false && !reflected) {
    const planned = await planAction(obs, opts.llmConfig);
    if (planned) {
      const verdict = checkAction(planned.action, obs);
      if (verdict.ok) {
        const r = await act(obs, verdict.action, verdict.trigger, {
          at,
          source: "agent",
          push: verdict.push,
          followupAt: verdict.followupAt,
          considered: obs.triggers,
        });
        return { petId, tool: r.tool, reason: r.reason, source: "agent", messageId: r.messageId, pushed: r.pushed };
      }
      rejected = verdict.reason;
      console.info(`[life] pet ${petId}: agent ${planned.action.tool} rejected (${verdict.reason}), using rules`);
    }
  }

  const fb = fallbackAction(obs);
  if (fb) {
    const verdict = checkAction(fb, obs);
    if (verdict.ok) {
      const r = await act(obs, verdict.action, verdict.trigger, {
        at,
        source: "rules",
        push: verdict.push,
        followupAt: verdict.followupAt,
        considered: obs.triggers,
      });
      return { petId, tool: r.tool, reason: r.reason, source: "rules", messageId: r.messageId, pushed: r.pushed, rejected };
    }
    rejected = rejected ?? verdict.reason;
  }
  const r = await act(obs, DO_NOTHING, null, { at, source: "rules", push: false, considered: obs.triggers });
  return { petId, tool: r.tool, reason: r.reason, source: "rules", messageId: null, pushed: false, rejected };
}

/* ───────── ticker ───────── */

const g = globalThis as unknown as {
  __respecLifeTicker?: ReturnType<typeof setInterval>;
  __respecLifeTickRunning?: boolean;
  __respecLifeTickChain?: Promise<unknown>;
};

/** Evaluates every pet (or one user's pets). Returns the number of contacts sent. */
export async function runLifeTick(at: Date = now(), opts: LifeTickOptions & { userId?: number } = {}): Promise<number> {
  // Serialised: the 60 s ticker and a dev-clock jump must never evaluate the same pet at once.
  const prev = g.__respecLifeTickChain ?? Promise.resolve();
  const next = prev.catch(() => undefined).then(() => runLifeTickNow(at, opts));
  g.__respecLifeTickChain = next.catch(() => undefined);
  return next;
}

export const FEED_RESYNC_MS = 6 * 3600_000;

/** Re-syncs calendar feeds not synced for 6 h; a failing feed is retried only after the same interval. */
async function resyncStaleFeeds(at: Date, userId?: number): Promise<void> {
  const feeds = await prisma.calendarFeed.findMany({
    where: { ...(userId ? { userId } : {}), OR: [{ lastSyncAt: null }, { lastSyncAt: { lt: new Date(at.getTime() - FEED_RESYNC_MS) } }] },
  });
  const users = feeds.length ? await prisma.user.findMany({ where: { id: { in: feeds.map(f => f.userId) } }, select: { id: true, nickname: true } }) : [];
  for (const feed of feeds) {
    try {
      const nickname = users.find(u => u.id === feed.userId)?.nickname;
      if (!nickname) continue;
      await syncFeedRow(nickname, feed);
    } catch (err) {
      console.warn(`[life] feed ${feed.id} resync failed:`, err instanceof Error ? err.message : String(err));
      await prisma.calendarFeed.update({ where: { id: feed.id }, data: { lastSyncAt: at } }).catch(() => undefined);
    }
  }
}

async function runLifeTickNow(at: Date, opts: LifeTickOptions & { userId?: number }): Promise<number> {
  await flushOutbox();
  await resyncStaleFeeds(at, opts.userId).catch(err => console.warn("[life] feed resync failed:", err instanceof Error ? err.message : String(err)));
  const pets = await prisma.pet.findMany({
    where: opts.userId ? { userId: opts.userId } : {},
    select: { id: true },
    orderBy: { id: "asc" },
  });
  let contacts = 0;
  for (const p of pets) {
    try {
      const d = await evaluatePet(p.id, at, opts);
      if (d?.messageId) contacts += 1;
    } catch (err) {
      console.warn(`[life] pet ${p.id} tick failed:`, err instanceof Error ? err.message : String(err));
    }
  }
  // Life-sim: advance what each pet is doing (eat, garden, visit friends …).
  try {
    await runActivityTick(at, { userId: opts.userId });
  } catch (err) {
    console.warn("[life] activity tick failed:", err instanceof Error ? err.message : String(err));
  }
  return contacts;
}

/** Starts the 60 s ticker once per process (survives HMR via globalThis). */
export function startLifeTicker(intervalMs = 60_000): void {
  if (g.__respecLifeTicker) return;
  const tick = async () => {
    if (g.__respecLifeTickRunning) return;
    // Demo mode (DEV_CLOCK=1): pets wait until the presenter sets the clock, so nothing is
    // written at the real wall time that would later sit "in the future" of the demo day.
    if (isDevClockEnabled() && !isDevClockOverridden()) return;
    g.__respecLifeTickRunning = true;
    try {
      await runLifeTick(now());
      // Keep every user cell's real weather fresh (30 min cache; announces weather_updated).
      await refreshAllUserCells().catch(() => 0);
    } catch (err) {
      console.warn("[life] tick failed:", err instanceof Error ? err.message : String(err));
    } finally {
      g.__respecLifeTickRunning = false;
    }
  };
  g.__respecLifeTicker = setInterval(tick, intervalMs);
  setTimeout(tick, 5_000);
  console.info("[life] ticker started");
}

export function stopLifeTicker(): void {
  if (g.__respecLifeTicker) clearInterval(g.__respecLifeTicker);
  g.__respecLifeTicker = undefined;
}

/* ───────── DTO ───────── */

export async function getLifeStateDto(userId: number, petId: number, at: Date = now()): Promise<PetLifeStateDto> {
  const pet = await prisma.pet.findFirst({
    where: { id: petId, userId },
    select: { id: true, category: true, user: { select: { locationName: true, locationLat: true, locationLon: true } } },
  });
  if (!pet) throw new ApiError(404, "pet_not_found");
  const state = await ensureLifeState(petId);
  const slot = routineSlotAt(pet.category, at);
  const location =
    state.locationOverride && state.locationOverrideUntil && state.locationOverrideUntil > at
      ? (state.locationOverride as PetLifeStateDto["location"])
      : locationFor(pet.category, slot);
  const next = nextRoutineEvent(pet.category, at);
  const agendaRow = await prisma.petAgenda.findUnique({ where: { petId_date: { petId, date: kstDateKey(at) } } });
  const lastAction = parseLastAction(state.lastActionJson);
  const view = await getActivityView(petId, at);

  const dto: PetLifeStateDto = {
    petId,
    mood: state.mood,
    energy: view.needs.energy,
    routineSlot: slot,
    location,
    nextEvent: { slot: next.slot, at: next.at.toISOString() },
    lastContactAt: state.lastContactAt?.toISOString() ?? null,
    contactsToday: contactsTodayOf(state, at),
  };
  if (agendaRow) {
    const { minutes } = kstTime(at);
    dto.agenda = parseAgendaItems(agendaRow.itemsJson).map((a) => {
      const [h, m] = a.at.split(":").map(Number);
      const over = minutes - (h * 60 + m) > 90;
      const status = a.status === "planned" && over ? "missed" : (a.status ?? (a.done ? "done" : "planned"));
      return { at: a.at, intent: a.intent, why: a.why, status, done: status === "done", commitmentId: a.commitmentId };
    });
  }
  if (lastAction) dto.lastAction = lastAction;
  dto.activity = view.activity;
  dto.needs = view.needs;
  // Real weather for the owner's cell so every client can sync the village (cache only).
  dto.weather = await cachedNowForUser(pet.user);
  return dto;
}

/** Exposed for tests: fired keys after pruning. */
export function firedKeysOf(raw: string, at: Date): string[] {
  return Object.keys(pruneFired(parseFired(raw), at));
}
