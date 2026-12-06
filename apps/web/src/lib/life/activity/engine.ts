/**
 * Life-sim ticker: advances every pet's current activity, feeds needs from user events,
 * pairs friends, keeps house, and writes the diary. Deterministic (seeded) and cheap — no LLM.
 *
 * Dev-clock safety: a jump forward finishes the current activity once (one diary entry) and
 * starts a new one at the new time (no backfill); a jump backward restarts without a diary
 * entry; diary rows are unique per (pet, kind, startedAt) so re-runs never duplicate.
 */
import type { PetActivity } from "@prisma/client";
import type { ActivitySpot, PetActivityDto, PetActivityKind, PetNeedsDto } from "../../contracts";
import { prisma, runSqliteTx } from "../../db";
import { onActivityCompleted, emitGiftFound } from "../../gifts";
import { publishUserEvent } from "../../events";
import { emitPetProgressed } from "../../progression";
import { PET_WITH_ROOM_INCLUDE, serializePet } from "../../pets";
import { kstDateKey, now } from "../clock";
import { ACTIVITIES, familyOf, INTERRUPTIBLE, type Needs } from "./catalog";
import { cellOf, readCachedWeather } from "../../weather/service";
import { decorateRoom } from "./decorate";
import { activityDiaryText, subj } from "./diary";
import { addNeeds, applyActivityEffects, decayNeeds, DEFAULT_NEEDS } from "./needs";
import { isNight, kstHourFloat, seededRandom, seedFor, selectActivity, intentBoost } from "./selector";
import { parseAgendaItems } from "../agent/observe";
import { coordinateSociety, settleSociety, socialActivityFields, socialKind } from "../society";

const MIN = 60_000;

interface PetRow {
  id: number;
  userId: number;
  name: string;
  category: string;
  user: { nickname: string; locationLat?: number; locationLon?: number };
  activity: PetActivity | null;
}

interface Plan {
  kind: PetActivityKind;
  spot: ActivitySpot;
  durationMs: number;
  thought: string | null;
  withPetId: number | null;
  isHost: boolean;
}

interface Working {
  pet: PetRow;
  row: PetActivity;
  needs: Needs;
  free: boolean;
  forced: PetActivityKind | null;
}

function needsOf(row: PetActivity): Needs {
  return { hunger: row.hunger, energy: row.energy, fun: row.fun, social: row.social };
}

function parseHistory(raw: string): PetActivityKind[] {
  try {
    const v = JSON.parse(raw) as unknown;
    return Array.isArray(v) ? (v.filter((k) => typeof k === "string" && k in ACTIVITIES) as PetActivityKind[]) : [];
  } catch {
    return [];
  }
}

function maxDate(a: Date | null, b: Date): Date {
  return a && a > b ? a : b;
}

export async function writeDiary(petId: number, kind: string, at: Date, text: string): Promise<void> {
  await prisma.petDiaryEntry.upsert({
    where: { petId_kind_at: { petId, kind, at } },
    create: { petId, kind, at, text },
    update: {},
  });
}

export function toActivityDto(row: PetActivity): PetActivityDto | null {
  const kind = row.kind as PetActivityKind;
  const def = ACTIVITIES[kind];
  if (!def) return null;
  return {
    kind,
    label: kind === "visit_friend" && row.isHost ? "놀러 온 친구 맞이하는 중" : def.label,
    spot: row.spot as ActivitySpot,
    startedAt: row.startedAt.toISOString(),
    endsAt: row.endsAt.toISOString(),
    withPetId: row.withPetId,
    emote: row.emote,
    thought: row.thought,
    source: row.source === "agent" ? "agent" : "rules",
  };
}

/** Live view for the life-state DTO: activity + needs decayed to `at` (read-only). */
export async function getActivityView(
  petId: number,
  at: Date
): Promise<{ activity: PetActivityDto | null; needs: PetNeedsDto }> {
  const row = await prisma.petActivity.findUnique({ where: { petId } });
  if (!row) return { activity: null, needs: { ...DEFAULT_NEEDS } };
  const needs = decayNeeds(needsOf(row), at.getTime() - (row.needsAt ?? at).getTime(), row.kind as PetActivityKind);
  const activity = at >= row.endsAt || at < row.startedAt ? null : toActivityDto(row);
  if (activity && row.withPetId && ACTIVITIES[row.kind as PetActivityKind]?.social) Object.assign(activity, await socialActivityFields(petId, row.withPetId, row.startedAt));
  return { activity, needs };
}

/** Plans a forced activity (from a user event) with a default spot/duration. */
function forcedPlan(kind: PetActivityKind, petId: number, at: Date): Plan {
  const def = ACTIVITIES[kind];
  const rand = seededRandom(seedFor(petId, at) ^ 0x9e37);
  return {
    kind,
    spot: def.spots[0],
    durationMs: (def.minMinutes + Math.floor(rand() * (def.maxMinutes - def.minMinutes + 1))) * MIN,
    thought: def.thoughts[Math.floor(rand() * def.thoughts.length)] ?? null,
    withPetId: null,
    isHost: false,
  };
}

async function loadWorking(pet: PetRow, at: Date): Promise<Working> {
  let row = pet.activity;
  if (!row) {
    // A zero-length placeholder: a real activity is chosen this same tick, without a diary line.
    row = await prisma.petActivity.create({
      data: { petId: pet.id, startedAt: at, endsAt: at, needsAt: at, eventsCheckedAt: at },
    });
  }
  let needs = needsOf(row);
  const needsAt = row.needsAt ?? at;

  // Clock jumped backwards before this activity started: restart quietly.
  if (at.getTime() < row.startedAt.getTime() - MIN) {
    return { pet, row, needs, free: true, forced: null };
  }

  needs = decayNeeds(needs, at.getTime() - needsAt.getTime(), row.kind as PetActivityKind);

  // User events since the last check feed needs (and may start an activity right away).
  let forced: PetActivityKind | null = null;
  const since = row.eventsCheckedAt ?? row.startedAt;
  if (at > since) {
    const range = { gt: since, lte: at };
    const [meals, readings, chats] = await Promise.all([
      prisma.mealLog.findMany({ where: { petId: pet.id, createdAt: range }, select: { createdAt: true } }),
      prisma.lifeReading.findMany({ where: { petId: pet.id, createdAt: range }, select: { createdAt: true } }),
      prisma.chatMessage.count({ where: { petId: pet.id, role: "user", createdAt: range } }),
    ]);
    if (meals.length > 0) {
      needs = addNeeds(needs, { hunger: 35 });
      forced = "eat";
      await writeDiary(pet.id, "user_event", meals[meals.length - 1].createdAt, `${subj(pet.name)} 오늘 식사 기록을 보고 같이 밥을 먹었어`);
    }
    if (readings.length > 0 && familyOf(pet.category) === "saju") {
      needs = addNeeds(needs, { fun: 10 });
      // Stars only come out at night; by day the pet reads today's card instead.
      const evening = kstHourFloat(at) >= 18.5 || kstHourFloat(at) < 4;
      forced = forced ?? (evening ? "stargaze" : "read");
      await writeDiary(
        pet.id,
        "user_event",
        readings[readings.length - 1].createdAt,
        evening ? `${subj(pet.name)} 오늘의 기운을 함께 보고 별을 보러 갔어` : `${subj(pet.name)} 오늘의 기운 카드를 함께 읽었어`
      );
    }
    if (chats > 0) needs = addNeeds(needs, { social: Math.min(20, chats * 8) });
  }

  const kind = row.kind as PetActivityKind;
  const realMs = Math.min(at.getTime(), row.endsAt.getTime()) - row.startedAt.getTime();
  if (at >= row.endsAt) {
    if (ACTIVITIES[kind] && realMs >= MIN) {
      needs = applyActivityEffects(needs, kind, 1);
      if (kind !== "decorate") {
        const partner = row.withPetId ? await prisma.pet.findUnique({ where: { id: row.withPetId }, select: { name: true } }) : null;
        const outcome = await runSqliteTx(async tx => {
          const existing = await tx.petDiaryEntry.findUnique({ where: { petId_kind_at: { petId: pet.id, kind, at: row!.startedAt } } });
          if (existing) return null;
          await tx.petDiaryEntry.create({ data: { petId: pet.id, kind, at: row!.startedAt, text: activityDiaryText(kind, pet.name, { partnerName: partner?.name, host: row!.isHost }) } });
          const agenda = await tx.petAgenda.findUnique({ where: { petId_date: { petId: pet.id, date: kstDateKey(row!.startedAt) } } });
          if (agenda) {
            const items = parseAgendaItems(agenda.itemsJson);
            for (const item of items) {
              const [hour, minute] = item.at.split(":").map(Number);
              const scheduled = hour * 60 + minute;
              const started = kstHourFloat(row!.startedAt) * 60;
              if (!item.commitmentId && !item.rule && !item.done && Math.abs(started - scheduled) <= 90 && intentBoost(kind, [item.intent]) > 0) { item.status = "done"; item.done = true; }
            }
            await tx.petAgenda.update({ where: { id: agenda.id }, data: { itemsJson: JSON.stringify(items) } });
          }
          const gift = await onActivityCompleted(tx, { petId: pet.id, kind, at: row!.endsAt });
          // Read the hook's committed delta instead of duplicating its reward constants.
          const log = gift.progressed ? await tx.pointLog.findUnique({ where: { idempotencyKey: `activity:${pet.id}:${kind}:${row!.endsAt.getTime()}` } }) : null;
          const grown = log ? await tx.pet.findUniqueOrThrow({ where: { id: pet.id }, include: PET_WITH_ROOM_INCLUDE }) : null;
          return { gift, progress: grown && log ? { applied: true, userNickname: gift.nickname, pet: serializePet(grown), xpDelta: log.xpDelta, bondDelta: log.bondDelta, pointsDelta: log.delta, cloversDelta: 0 } : null };
        });
        if (outcome?.gift.gift) emitGiftFound(outcome.gift.nickname, outcome.gift.gift, row.endsAt);
        if (outcome?.progress) emitPetProgressed(outcome.progress, "activity", row.endsAt);
      }
    }
    return { pet, row, needs, free: true, forced };
  }
  if (forced && forced !== kind) {
    const total = row.endsAt.getTime() - row.startedAt.getTime();
    if (ACTIVITIES[kind]) needs = applyActivityEffects(needs, kind, total > 0 ? realMs / total : 0);
    return { pet, row, needs, free: true, forced };
  }
  return { pet, row, needs, free: false, forced: null };
}

async function agendaIntents(petId: number, date: string): Promise<string[]> {
  const row = await prisma.petAgenda.findUnique({ where: { petId_date: { petId, date } } });
  if (!row) return [];
  try {
    const items = JSON.parse(row.itemsJson) as { intent?: string; done?: boolean }[];
    return items.filter((i) => !i.done && typeof i.intent === "string").map((i) => i.intent as string);
  } catch {
    return [];
  }
}

function canJoin(w: Working, at: Date): boolean {
  if (w.forced) return false;
  if (w.free) return true;
  const kind = w.row.kind as PetActivityKind;
  return INTERRUPTIBLE.has(kind) && !w.row.withPetId && at.getTime() - w.row.startedAt.getTime() >= 3 * MIN;
}

async function tickUser(group: PetRow[], at: Date): Promise<number> {
  const date = kstDateKey(at);
  // Real weather at the owner's cell (cache only — the ticker never waits on the network).
  const owner = group[0]?.user;
  const weather =
    owner && typeof owner.locationLat === "number" && typeof owner.locationLon === "number"
      ? ((await readCachedWeather(cellOf(owner.locationLat, owner.locationLon)))?.bundle.current.condition ?? null)
      : null;
  const working: Working[] = [];
  for (const pet of group) working.push(await loadWorking(pet, at));
  const plans = new Map<number, Plan>();
  const night = isNight(kstHourFloat(at));

  const shared = await coordinateSociety(working.map(w => ({ id: w.pet.id, userId: w.pet.userId, name: w.pet.name, available: canJoin(w, at) && w.needs.hunger >= 25, energy: w.needs.energy })), at);
  for (const pair of shared) {
    for (const w of working.filter(w => w.pet.id === pair.requesterId || w.pet.id === pair.helperId)) {
      if (!w.free) {
        const total = w.row.endsAt.getTime() - w.row.startedAt.getTime();
        w.needs = applyActivityEffects(w.needs, w.row.kind as PetActivityKind, total > 0 ? (at.getTime() - w.row.startedAt.getTime()) / total : 0);
      }
      const host = w.pet.id === pair.requesterId;
      const kind = socialKind(pair);
      plans.set(w.pet.id, { kind, spot: kind === "visit_friend" ? "home_door" : "plaza_fountain", durationMs: pair.endsAt.getTime() - at.getTime(), thought: null, withPetId: host ? pair.helperId : pair.requesterId, isHost: host });
    }
  }

  for (const w of working) {
    if (!w.free || plans.has(w.pet.id)) continue;
    if (w.forced) {
      plans.set(w.pet.id, forcedPlan(w.forced, w.pet.id, at));
      continue;
    }
    const partners = night ? [] : working.filter((o) => o.pet.id !== w.pet.id && !plans.has(o.pet.id) && canJoin(o, at));
    const sel = selectActivity({
      petId: w.pet.id,
      category: w.pet.category,
      at,
      needs: w.needs,
      recentKinds: parseHistory(w.row.historyJson),
      agendaIntents: await agendaIntents(w.pet.id, date),
      friendAvailable: partners.length > 0,
      canDecorate: w.row.lastDecorateDate !== date,
      weather,
    });
    const plan: Plan = { kind: sel.kind, spot: sel.spot, durationMs: sel.durationMs, thought: sel.thought, withPetId: null, isHost: false };

    if (ACTIVITIES[sel.kind].social && partners.length > 0) {
      const partner = partners[0];
      plan.withPetId = partner.pet.id;
      if (!partner.free) {
        // Partner drops what it was doing (no diary for the interrupted part).
        const pk = partner.row.kind as PetActivityKind;
        const total = partner.row.endsAt.getTime() - partner.row.startedAt.getTime();
        const done = at.getTime() - partner.row.startedAt.getTime();
        partner.needs = applyActivityEffects(partner.needs, pk, total > 0 ? done / total : 0);
        partner.free = true;
      }
      plans.set(partner.pet.id, {
        kind: sel.kind,
        spot: sel.kind === "visit_friend" ? "home_door" : sel.spot,
        durationMs: sel.durationMs,
        // The pair stands side by side: only the initiator gets a thought bubble so bubbles never stack.
        thought: null,
        withPetId: w.pet.id,
        isHost: sel.kind === "visit_friend",
      });
    }
    plans.set(w.pet.id, plan);
  }

  for (const w of working) {
    const plan = plans.get(w.pet.id);
    const needsAt = maxDate(w.row.needsAt, at);
    const eventsCheckedAt = maxDate(w.row.eventsCheckedAt, at);
    await prisma.petLifeState.updateMany({ where: { petId: w.pet.id }, data: { energy: w.needs.energy } });
    if (!plan) {
      await prisma.petActivity.update({
        where: { petId: w.pet.id },
        data: { ...w.needs, needsAt, eventsCheckedAt },
      });
      continue;
    }
    let lastDecorateDate = w.row.lastDecorateDate;
    if (plan.kind === "decorate") {
      lastDecorateDate = date;
      const result = await decorateRoom(w.pet.userId, w.pet.id, w.pet.name, seededRandom(seedFor(w.pet.id, at) ^ 0xdec0));
      if (result) await writeDiary(w.pet.id, "decorate", at, result.text);
    }
    const history = [plan.kind, ...parseHistory(w.row.historyJson)].slice(0, 5);
    const updated = await prisma.petActivity.update({
      where: { petId: w.pet.id },
      data: {
        ...w.needs,
        kind: plan.kind,
        spot: plan.spot,
        emote: ACTIVITIES[plan.kind].emote,
        thought: plan.thought,
        source: "rules",
        withPetId: plan.withPetId,
        isHost: plan.isHost,
        startedAt: at,
        endsAt: new Date(at.getTime() + plan.durationMs),
        needsAt,
        eventsCheckedAt,
        historyJson: JSON.stringify(history),
        lastDecorateDate,
      },
    });
    const activity = toActivityDto(updated);
    if (activity && updated.withPetId && ACTIVITIES[plan.kind].social) Object.assign(activity, await socialActivityFields(w.pet.id, updated.withPetId, updated.startedAt));
    publishUserEvent({
      type: "life_state_changed",
      nickname: w.pet.user.nickname,
      petId: w.pet.id,
      payload: { activity, needs: { ...w.needs }, energy: w.needs.energy },
      ts: at.toISOString(),
    });
  }
  await settleSociety(group[0].userId, at);
  return plans.size;
}

const g = globalThis as unknown as { __respecActivityChain?: Promise<unknown> };

/** Advances activities for all pets (or one user's). Serialised so overlapping ticks can't race. */
export async function runActivityTick(at: Date = now(), opts: { userId?: number } = {}): Promise<number> {
  const run = async () => {
    const pets = await prisma.pet.findMany({
      where: opts.userId ? { userId: opts.userId } : {},
      select: {
        id: true,
        userId: true,
        name: true,
        category: true,
        user: { select: { nickname: true, locationLat: true, locationLon: true } },
        activity: true,
      },
      orderBy: { id: "asc" },
    });
    const groups = new Map<number, PetRow[]>();
    for (const p of pets) {
      const list = groups.get(p.userId) ?? [];
      list.push(p);
      groups.set(p.userId, list);
    }
    let started = 0;
    for (const group of groups.values()) {
      try {
        started += await tickUser(group, at);
      } catch (err) {
        console.warn("[activity] tick failed:", err instanceof Error ? err.message : String(err));
      }
    }
    return started;
  };
  const prev = g.__respecActivityChain ?? Promise.resolve();
  const next = prev.catch(() => undefined).then(run);
  g.__respecActivityChain = next.catch(() => undefined);
  return next;
}

/** Diary entries, newest first. */
export async function listDiary(petId: number, limit = 30) {
  const rows = await prisma.petDiaryEntry.findMany({
    where: { petId },
    orderBy: [{ at: "desc" }, { id: "desc" }],
    take: Math.max(1, Math.min(100, limit)),
  });
  return rows.map((r) => ({ id: r.id, at: r.at.toISOString(), kind: r.kind as PetActivityKind | "user_event", text: r.text }));
}
