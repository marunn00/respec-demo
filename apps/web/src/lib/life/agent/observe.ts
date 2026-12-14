/**
 * observe(petId, at) → a compact, serialisable Observation: everything the agent (and the
 * deterministic rules) may look at for one decision. No side effects except lazily creating
 * the PetLifeState row.
 */
import type { AgendaStatus, PetPreferencesDto, RoutineSlot } from "../../contracts";
import { prisma } from "../../db";
import { dailyPlan } from "../../reading/model";
import { ageFromBirthYear, isMealMinor, mealTargets, type MealMode, type MealSex } from "../../meal/targets";
import { exerciseNudgeFacts } from "../../exercise/service";
import { computeDailyFortune, computeFourPillars } from "../../saju";
import { kstDateKey, kstHHMM, kstInstant, kstTime, shiftKstDate } from "../clock";
import { routineSlotAt } from "../routine";
import {
  contactsTodayOf,
  ensureLifeState,
  parseFired,
  parseLastAction,
  PET_DAILY_CAP,
  USER_DAILY_CAP,
  userContactsToday,
  type LastAction,
} from "../state";
import { collectTriggers, type Trigger } from "../rules";
import { cellOf, readCachedWeather } from "../../weather/service";
import type { WeatherFacts } from "../../weather/petCopy";
import { recallMemories } from "../memory";
import { readPreferences, quietAt } from "../preferences";
import { getActivityView } from "../activity/engine";
import { getSeasonNow } from "../../calendar/solarTerms";
import { countLitLamps } from "../../rituals";
import type { SeasonDto } from "../../contracts";
import type { DeadlineFact } from "../../deadlines/schedule";
import { studyFacts } from "../../study/service";

export interface AgendaItem {
  at: string; // "HH:MM" KST
  intent: string;
  why: string;
  rule: string | null;
  done: boolean;
  status?: AgendaStatus;
  commitmentId?: number | null;
  dueAt?: string | null;
}

export interface MealFacts {
  hasProfile: boolean;
  breakfast: boolean;
  lunch: boolean;
  dinner: boolean;
  waterMl: number;
  waterGoalMl: number;
  waterPct: number;
  riskAlert: boolean;
}

/** Book pets: today's reading plan and the owner's reminder setting. */
export interface ReadingFacts {
  title: string;
  reminderOn: boolean;
  reminderTime: string;
  fromPage: number;
  toPage: number;
  doneToday: boolean;
}

export interface SajuFacts {
  readingToday: boolean;
  fortune: { dayPillar: string; theme: string; advice: string } | null;
}

export interface Observation {
  petId: number;
  userId: number;
  nickname: string;
  petName: string;
  category: string;
  track: string;
  species: string;
  archetype: string;
  minor: boolean;
  at: string; // ISO
  date: string; // KST YYYY-MM-DD
  hhmm: string;
  minutes: number;
  slot: RoutineSlot;
  quiet: boolean;
  mood: number;
  energy: number;
  contactsToday: number;
  userContactsToday: number;
  caps: { pet: number; user: number };
  fired: Record<string, string>;
  /** Intents the user muted: { intent: untilISO } */
  mutedIntents: Record<string, string>;
  lastContactAt: string | null;
  lastAction: LastAction | null;
  meal: MealFacts | null;
  /** 운동 펫 (eunji 프로토타입): 저녁 넛지가 필요할 때만 채워짐 — 18시 이후, 이번 주 미달, 7일 미만 공백. */
  exercise?: { goal: string; week: { done: number; target: number }; planB: string } | null;
  saju: SajuFacts | null;
  reading?: ReadingFacts | null;
  memories: { key: string; content: string }[];
  /** Notes the pet wrote about yesterday at its sleep slot (feed today's agenda). */
  reflections: string[];
  todayMemories: { key: string; content: string }[];
  recentMessages: { role: "user" | "pet"; content: string; proactive: boolean; at: string }[];
  followups: { id: number; dueAt: string; reason: string; due: boolean }[];
  agenda: AgendaItem[] | null;
  lastSeenAt: string | null;
  daysAway: number;
  /** Newest user message after the last decision (for activity triggers). */
  newUserMessage: { id: number; content: string } | null;
  triggers: Trigger[];
  /** Weather pets only: cached weather for the owner's cell (never fetched here). */
  weather?: WeatherFacts | null;
  preferences?: PetPreferencesDto;
  season?: SeasonDto;
  ritual?: { litLamps: number; nudgedToday: boolean; nudgedYesterday: boolean };
  seasonalGreeted?: boolean;
  /** Open tasks of this pet due within the reminder horizon. */
  deadlines?: DeadlineFact[];
  /** Owner-wide morning brief facts (tasks due today/tomorrow, confirmed meetings). */
  brief?: { dueCount: number; meetingCount: number; sentToday: boolean };
  onDesktop?: boolean;
  /** Study pets only (이수용's ledger): idle planned study days and today's state. */
  study?: { idleStudyDays: number; reviewConcept: string | null; todayStatus: string | null } | null;
}

async function readingFacts(petId: number, date: string): Promise<ReadingFacts | null> {
  const book = await prisma.readingBook.findFirst({ where: { petId, finishedAt: null }, orderBy: { id: "desc" } });
  if (!book) return null;
  const doneToday = (await prisma.readingLog.count({ where: { petId, bookId: book.id, date, verdict: { not: "retry" } } })) > 0;
  const plan = dailyPlan(book, date);
  return { title: book.title, reminderOn: book.reminderOn, reminderTime: book.reminderTime, fromPage: plan.fromPage, toPage: plan.toPage, doneToday };
}

export function parseAgendaItems(raw: string | null | undefined): AgendaItem[] {
  if (!raw) return [];
  try {
    const v = JSON.parse(raw) as unknown;
    if (!Array.isArray(v)) return [];
    return v
      .filter((x): x is Record<string, unknown> => !!x && typeof x === "object")
      .map((x) => ({
        at: typeof x.at === "string" ? x.at : "00:00",
        intent: typeof x.intent === "string" ? x.intent : "",
        why: typeof x.why === "string" ? x.why : "",
        rule: typeof x.rule === "string" ? x.rule : null,
        status: (["planned", "waiting", "done", "missed", "skipped"] as unknown[]).includes(x.status)
          ? x.status as AgendaStatus : x.done === true ? "done" : "planned",
        done: x.status ? x.status === "done" : x.done === true,
        commitmentId: typeof x.commitmentId === "number" ? x.commitmentId : null,
        dueAt: typeof x.dueAt === "string" ? x.dueAt : null,
      }));
  } catch {
    return [];
  }
}

async function mealFacts(petId: number, birthYear: number, date: string, at: Date): Promise<MealFacts> {
  const [profile, logs, water, alerts] = await Promise.all([
    prisma.mealProfile.findUnique({ where: { petId } }),
    prisma.mealLog.findMany({ where: { petId, date }, select: { slot: true } }),
    prisma.waterLog.findMany({ where: { petId, date }, select: { ml: true } }),
    prisma.mealSignal.count({ where: { petId, date, level: "alert" } }),
  ]);
  const age = ageFromBirthYear(birthYear, at);
  const waterGoalMl = profile
    ? mealTargets(
        {
          sex: (profile.sex === "M" ? "M" : "F") as MealSex,
          heightCm: profile.heightCm,
          weightKg: isMealMinor(age) ? null : profile.weightKg,
          activity: Math.min(4, Math.max(1, profile.activity)) as 1 | 2 | 3 | 4,
          mode: (["balance", "maintain", "lose", "gain"].includes(profile.mode) ? profile.mode : "balance") as MealMode,
          adjustKcal: profile.adjustKcal,
        },
        age
      ).waterGoalMl
    : 1500;
  const waterMl = water.reduce((a, r) => a + r.ml, 0);
  const slots = new Set(logs.map((l) => l.slot));
  return {
    hasProfile: !!profile,
    breakfast: slots.has("breakfast"),
    lunch: slots.has("lunch"),
    dinner: slots.has("dinner"),
    waterMl,
    waterGoalMl,
    waterPct: Math.round((waterMl / Math.max(1, waterGoalMl)) * 100),
    riskAlert: alerts > 0,
  };
}

function sajuFortune(user: {
  birthYear: number;
  birthDate: string | null;
  birthHour: number | null;
  birthMinute: number | null;
  birthCalendar: string;
  birthIsLeapMonth: boolean;
}, date: string): SajuFacts["fortune"] {
  try {
    const saju = computeFourPillars(user.birthDate ?? `${user.birthYear}-01-01`, user.birthHour, {
      birthMinute: user.birthHour === null ? null : (user.birthMinute ?? 0),
      calendarType: user.birthCalendar === "lunar" ? "lunar" : "solar",
      isLeapMonth: user.birthCalendar === "lunar" ? user.birthIsLeapMonth : false,
    });
    const f = computeDailyFortune(saju, date);
    return { dayPillar: f.dayPillar, theme: f.theme, advice: f.advice };
  } catch {
    return null;
  }
}

async function weatherFacts(user: {
  locationName: string;
  locationLat: number;
  locationLon: number;
  outingTime: string | null;
}): Promise<WeatherFacts | null> {
  const cached = await readCachedWeather(cellOf(user.locationLat, user.locationLon));
  if (!cached) return null;
  return { locationName: user.locationName, outingTime: user.outingTime, bundle: cached.bundle, stale: cached.stale };
}

export async function observe(petId: number, at: Date): Promise<Observation | null> {
  const pet = await prisma.pet.findUnique({
    where: { id: petId },
    include: {
      user: true,
      memories: { orderBy: [{ importance: "desc" }, { updatedAt: "desc" }], take: 30 },
      chatMessages: { where: { createdAt: { lte: at } }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 6 },
    },
  });
  if (!pet) return null;

  const state = await ensureLifeState(petId);
  const date = kstDateKey(at);
  const { minutes } = kstTime(at);
  const slot = routineSlotAt(pet.category, at);
  const isMeal = pet.category === "meal";
  const isSaju = pet.category === "saju" || pet.category === "compat" || pet.category === "love";
  const dayStart = kstInstant(date, "00:00");

  const [meal, readingsToday, followups, agendaRow, userCount, lastUserMsg, lastMeal, lastReading, lastRead] =
    await Promise.all([
      isMeal ? mealFacts(petId, pet.user.birthYear, date, at) : Promise.resolve(null),
      isSaju
        ? prisma.lifeReading.count({ where: { petId, createdAt: { gte: dayStart, lte: at } } })
        : Promise.resolve(0),
      prisma.petFollowup.findMany({ where: { petId, status: "open" }, orderBy: { dueAt: "asc" } }),
      prisma.petAgenda.findUnique({ where: { petId_date: { petId, date } } }),
      userContactsToday(pet.userId, at),
      prisma.chatMessage.findFirst({
        where: { petId, role: "user", createdAt: { lte: at } },
        orderBy: { createdAt: "desc" },
      }),
      prisma.mealLog.findFirst({ where: { pet: { userId: pet.userId } }, orderBy: { createdAt: "desc" } }),
      prisma.lifeReading.findFirst({ where: { pet: { userId: pet.userId } }, orderBy: { createdAt: "desc" } }),
      prisma.chatMessage.findFirst({
        where: { pet: { userId: pet.userId }, readAt: { not: null } },
        orderBy: { readAt: "desc" },
      }),
    ]);

  const seenCandidates = [
    lastUserMsg?.createdAt,
    lastMeal?.createdAt,
    lastReading?.createdAt,
    lastRead?.readAt ?? undefined,
    pet.user.createdAt,
  ].filter((d): d is Date => d instanceof Date && d.getTime() <= at.getTime());
  const lastSeen = seenCandidates.length > 0 ? new Date(Math.max(...seenCandidates.map((d) => d.getTime()))) : null;
  const daysAway = lastSeen ? Math.floor((at.getTime() - lastSeen.getTime()) / 86400_000) : 0;

  const yesterday = shiftKstDate(date, -1);
  const [recalled, reflectionRows, todayRows, preferences, activity, ritual, nudges, seasonalGreetings] = await Promise.all([
    recallMemories(petId, `${pet.category} ${lastUserMsg?.content ?? ""}`, at),
    prisma.petMemory.findMany({ where: { petId, key: { startsWith: `reflect_${yesterday}` } }, orderBy: { updatedAt: "desc" }, take: 2 }),
    prisma.petMemory.findMany({ where: { petId, content: { contains: date }, NOT: { key: { startsWith: "reflect_" } } }, take: 10 }),
    readPreferences(petId, at), getActivityView(petId, at),
    prisma.dailyRitualProgress.findUnique({ where: { userId_date: { userId: pet.userId, date } } }),
    prisma.agentEvent.findMany({ where: { userId: pet.userId, kind: "decision", intent: "ritual_gentle_nudge", result: { in: ["sent", "inbox_only"] }, at: { gte: kstInstant(yesterday, "00:00"), lte: at } }, select: { at: true } }),
    prisma.agentEvent.count({ where: { userId: pet.userId, kind: "decision", intent: "seasonal_term", result: { in: ["sent", "inbox_only"] }, at: { gte: dayStart, lte: at } } }),
  ]);
  const [deadlineRows, dueSoon, meetingsSoon, briefSent] = await Promise.all([
    prisma.task.findMany({ where: { petId, status: "todo", OR: [{ dueDate: { gte: new Date(at.getTime() - 86400_000), lte: new Date(at.getTime() + 4 * 86400_000) } }, { startAt: { gte: new Date(at.getTime() - 2 * 3600_000), lte: at } }] }, orderBy: { id: "asc" } }),
    prisma.task.count({ where: { pet: { userId: pet.userId }, status: "todo", dueDate: { gte: dayStart, lt: kstInstant(shiftKstDate(date, 2), "00:00") } } }),
    prisma.meetingPoll.count({ where: { userId: pet.userId, status: "confirmed", confirmedStart: { gte: dayStart, lt: kstInstant(shiftKstDate(date, 2), "00:00") } } }),
    prisma.agentEvent.count({ where: { userId: pet.userId, kind: "decision", intent: "deadline_brief", result: { in: ["sent", "inbox_only"] }, at: { gte: dayStart, lte: at } } }),
  ]);
  const contactIds = [...new Set(deadlineRows.map(t => t.contactId).filter((id): id is number => id !== null))];
  const contacts = contactIds.length ? await prisma.contact.findMany({ where: { id: { in: contactIds }, userId: pet.userId }, select: { id: true, name: true } }) : [];
  const deadlines: DeadlineFact[] = deadlineRows.map(t => ({ taskId: t.id, title: t.title, dueAt: t.dueDate?.toISOString() ?? null, startAt: t.startAt?.toISOString() ?? null, contactName: contacts.find(c => c.id === t.contactId)?.name ?? null }));
  const memories = recalled.map(m => ({ key: m.key, content: m.content }));
  const reflections = reflectionRows.map(m => m.content);
  const todayMemories = todayRows.map(m => ({ key: m.key, content: m.content }));

  const activityRef = state.activityCheckedAt ?? new Date(0);
  const newUserMessage =
    lastUserMsg && lastUserMsg.createdAt > activityRef ? { id: lastUserMsg.id, content: lastUserMsg.content } : null;

  const obs: Observation = {
    petId,
    userId: pet.userId,
    nickname: pet.user.nickname,
    petName: pet.name,
    category: pet.category,
    track: pet.track,
    species: pet.species,
    archetype: pet.archetype,
    minor: isMealMinor(ageFromBirthYear(pet.user.birthYear, at)),
    at: at.toISOString(),
    date,
    hhmm: kstHHMM(at),
    minutes,
    slot,
    quiet: quietAt(kstTime(at).hour, preferences.quietStartHour, preferences.quietEndHour),
    mood: state.mood,
    energy: activity.needs.energy,
    contactsToday: contactsTodayOf(state, at),
    userContactsToday: userCount,
    caps: { pet: PET_DAILY_CAP, user: USER_DAILY_CAP },
    fired: parseFired(state.firedRulesJson),
    mutedIntents: { ...parseFired(state.quietJson), ...Object.fromEntries(preferences.mutedIntents.map(m => [m.intent, m.until])) },
    preferences,
    season: getSeasonNow(at),
    seasonalGreeted: seasonalGreetings > 0,
    ritual: { litLamps: countLitLamps(ritual), nudgedToday: nudges.some(n => kstDateKey(n.at) === date), nudgedYesterday: nudges.some(n => kstDateKey(n.at) === yesterday) },
    lastContactAt: state.lastContactAt?.toISOString() ?? null,
    lastAction: parseLastAction(state.lastActionJson),
    meal,
    exercise: pet.category === "exercise" ? await exerciseNudgeFacts(petId, at) : null,
    saju: isSaju
      ? { readingToday: readingsToday > 0, fortune: sajuFortune(pet.user, date) }
      : null,
    weather: pet.category === "weather" ? await weatherFacts(pet.user) : null,
    reading: pet.category === "book" ? await readingFacts(petId, date) : null,
    memories: memories.slice(0, 5),
    reflections,
    todayMemories,
    recentMessages: [...pet.chatMessages].reverse().map((m) => ({
      role: m.role === "user" ? "user" : "pet",
      content: m.content.slice(0, 160),
      proactive: m.isProactive,
      at: m.createdAt.toISOString(),
    })),
    followups: followups.map((f) => ({
      id: f.id,
      dueAt: f.dueAt.toISOString(),
      reason: f.reason,
      due: f.dueAt.getTime() <= at.getTime(),
    })),
    agenda: agendaRow ? parseAgendaItems(agendaRow.itemsJson) : null,
    lastSeenAt: lastSeen?.toISOString() ?? null,
    daysAway,
    newUserMessage,
    triggers: [],
    deadlines,
    brief: { dueCount: dueSoon, meetingCount: meetingsSoon, sentToday: briefSent > 0 },
    onDesktop: pet.isOnDesktop,
    study: pet.category === "study" ? await studyFacts(petId) : null,
  };
  obs.triggers = collectTriggers(obs);
  return obs;
}

/** Yesterday's KST date for an instant (used by reflect at the sleep slot). */
export function reflectDateFor(at: Date): string {
  const { hour } = kstTime(at);
  const date = kstDateKey(at);
  return hour >= 12 ? date : shiftKstDate(date, -1);
}
