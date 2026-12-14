// Ported from Anita909’s ReSpec reading pet (Anita909/Projects@4d9f44f). See docs/team/anita909/.
/**
 * 독서 펫 서버 로직: 책 등록, 오늘 분량 할 일, 인증 기록(감상 요약·페이지 사진·완료 버튼), 퀴즈, 책장.
 *
 * 식단 펫과 같은 방식으로 보상은 새 원장을 만들지 않고 기존 할 일 시스템(completeTaskTx)을 쓴다.
 * 매일 "독서:" 할 일 하나를 남은 쪽수·기간에 맞춰 만들고, 인증하면 완료되어 포인트·XP·스트릭이 똑같이 처리된다.
 * 감상 요약이나 사진으로 인증하면 기존 +50% 인증 보너스, 완료 버튼(대체 인증)은 보너스 없음 (기획 1.5).
 */
import crypto from "crypto";
import type { Prisma } from "@prisma/client";
import { checkRisk } from "../safety";
import { z } from "zod";
import { prisma, runSqliteTx } from "../db";
import { now as clockNow, kstDateKey as dateKey, shiftKstDate } from "../life/clock";
import { publishUserEvent } from "../events";
import { emitPetProgressed, grantPetProgress } from "../progression";
import { completeTaskTx, emitTaskCompletion } from "../tasks";
import type { ValidatedProofImage } from "../uploads";
import { ApiError } from "../users";
import { judgeSummaryWithLlm, makeQuiz, readPagePhoto } from "./ai";
import {
  DIFFICULTY_LABEL,
  QUIZ_BONUS_POINTS,
  RULE_FEEDBACK,
  dailyPlan,
  difficultyLevel,
  guessPageNumber,
  progressPercent,
  ruleCheckSummary,
  summaryKey,
  type DailyPlan,
  type ReadingQuiz,
} from "./model";

export const READING_TASK_PREFIX = "독서: ";

/* ───────── 날짜 (서울 기준) ───────── */

function kstDateKey(): string {
  return dateKey(clockNow());
}

async function loadBookPet(userId: number, petId: number) {
  const pet = await prisma.pet.findFirst({
    where: { id: petId, userId },
    include: { user: { select: { id: true, nickname: true } } },
  });
  if (!pet) throw new ApiError(404, "pet_not_found");
  if (pet.category !== "book") throw new ApiError(400, "not_book_pet");
  return pet;
}

async function activeBook(petId: number, db: Prisma.TransactionClient = prisma) {
  return db.readingBook.findFirst({ where: { petId, finishedAt: null }, orderBy: { id: "desc" } });
}

/** Read-only replies. Page numbers and remembered lines always come from the owner's records. */
export async function readingChatAnswer(petId: number, message: string) {
  if (/(기억|좋아|남긴|저장|인상).{0,12}(문장|구절)|(문장|구절).{0,12}(기억|알려|보여)/.test(message)) {
    const memory = await prisma.petMemory.findFirst({
      where: { petId, key: { startsWith: "reading_quote_" } }, orderBy: { id: "desc" },
    });
    return memory ? `네가 들려준 문장이야. ${memory.content.replace(/^주인이 「.*?」에서 좋아한 문장: /, "")}` : "마음에 든 문장을 독서 기록에 남겨 주면 내가 기억할게.";
  }
  if (!/몇\s*(쪽|페이지)|어디까지|읽을\s*분량|오늘\s*분량|얼마나\s*읽/.test(message)) return null;
  const book = await activeBook(petId);
  if (!book) return "서재에서 같이 읽을 책을 골라 볼까?";
  if (/읽었|읽은/.test(message)) return book.currentPage ? `${book.currentPage}쪽까지 읽었어. 거기에 책갈피를 꽂아 뒀어.` : "아직 첫 장을 펼치기 전이야.";
  const plan = dailyPlan(book, kstDateKey());
  return `${plan.fromPage}쪽부터 ${plan.toPage}쪽까지 같이 읽어 볼까?`;
}

/* ───────── 책 등록 ───────── */

const BookSchema = z.object({
  title: z.string().trim().min(1).max(60),
  totalPages: z.number().int().min(1).max(5000),
  currentPage: z.number().int().min(0).max(5000).optional(),
  targetDate: z.iso.date(),
  reminderTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(),
});

export async function saveReadingBook(userId: number, petId: number, raw: unknown) {
  const pet = await loadBookPet(userId, petId);
  const parsed = BookSchema.safeParse(raw);
  if (!parsed.success) throw new ApiError(400, "invalid_book");
  const b = parsed.data;
  const today = kstDateKey();
  if (b.targetDate < today) throw new ApiError(400, "invalid_book_target");
  if ((b.currentPage ?? 0) >= b.totalPages) throw new ApiError(400, "invalid_book");
  await runSqliteTx(async (tx) => {
    const current = await activeBook(petId, tx);
    if (current && current.currentPage >= b.totalPages) throw new ApiError(400, "invalid_book");
    const fields = { title: b.title, totalPages: b.totalPages, targetDate: b.targetDate, reminderTime: b.reminderTime };
    if (current) {
      await tx.readingBook.update({ where: { id: current.id }, data: fields });
      await tx.task.deleteMany({ where: { sourceKey: dailyKey(petId, today), status: "todo" } });
    } else {
      await tx.readingBook.create({ data: { ...fields, petId, currentPage: b.currentPage ?? 0, startDate: today } });
    }
  });
  publishUserEvent({ type: "reading_logged", nickname: pet.user.nickname, petId, payload: { settings: true }, ts: clockNow().toISOString() });
  return getReadingToday(userId, petId);
}

/* ───────── 독서 알림 ───────── */

const ReminderSchema = z.object({
  on: z.boolean(),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
});

/** 알림 켜기/끄기와 시간. 실제 알림은 펫 생활 엔진의 reading_reminder 규칙이 보낸다. */
export async function saveReadingReminder(userId: number, petId: number, raw: unknown) {
  const pet = await loadBookPet(userId, petId);
  const parsed = ReminderSchema.safeParse(raw);
  if (!parsed.success) throw new ApiError(400, "invalid_reminder");
  const current = await activeBook(petId);
  if (!current) throw new ApiError(400, "book_required");
  await prisma.readingBook.update({
    where: { id: current.id },
    data: { reminderOn: parsed.data.on, reminderTime: parsed.data.time },
  });
  publishUserEvent({ type: "reading_logged", nickname: pet.user.nickname, petId, payload: { settings: true }, ts: clockNow().toISOString() });
  return getReadingToday(userId, petId);
}

// The daily task is internal. No dueDate, so the deadline agent cannot send a second reminder.
function dailyKey(petId: number, date: string) {
  return `reading:${petId}:${date}`;
}

function taskTitle(book: { title: string }, plan: DailyPlan): string {
  const range = plan.fromPage === plan.toPage ? `${plan.toPage}쪽` : `${plan.fromPage}~${plan.toPage}쪽`;
  return `${READING_TASK_PREFIX}「${book.title}」 ${range} 읽기`;
}

async function ensureDailyReadingTask(
  tx: Prisma.TransactionClient,
  petId: number,
  book: { title: string; totalPages: number; currentPage: number; targetDate: string },
  date: string
) {
  const sourceKey = dailyKey(petId, date);
  const existing = await tx.task.findUnique({ where: { sourceKey } });
  if (existing) return existing;
  await tx.task.updateMany({
    where: { petId, sourceKind: "reading", status: "todo", sourceKey: { lt: sourceKey } },
    data: { status: "skipped" },
  });
  const plan = dailyPlan(book, date);
  return tx.task.create({
    data: {
      petId, sourceKey, sourceKind: "reading",
      title: taskTitle(book, plan),
      difficulty: difficultyLevel(plan.difficulty),
      points: plan.points,
    },
  });
}

function photoUrl(petId: number, logId: number, nickname: string) {
  return `/api/pets/${petId}/reading/photos/${logId}?nickname=${encodeURIComponent(nickname)}`;
}

/* ───────── 오늘 요약 ───────── */

export interface ReadingLogDto {
  id: number;
  date: string;
  method: "summary" | "photo" | "manual";
  fromPage: number;
  toPage: number;
  summary: string;
  quote: string;
  photoPath: string | null;
  pageText: string;
  verdict: string;
  feedback: string;
  quiz: { question: string; choices: string[]; solved: boolean; tried: boolean } | null;
}

function serializeLog(row: {
  id: number;
  date: string;
  method: string;
  fromPage: number;
  toPage: number;
  summary: string;
  quote: string;
  petId: number;
  pageText: string;
  verdict: string;
  feedback: string;
  quizJson: string | null;
  quizSolved: boolean;
  quizTried: boolean;
}, nickname: string): ReadingLogDto {
  let quiz: ReadingLogDto["quiz"] = null;
  if (row.quizJson) {
    try {
      const q = JSON.parse(row.quizJson) as ReadingQuiz;
      quiz = { question: q.question, choices: q.choices, solved: row.quizSolved, tried: row.quizTried };
    } catch {
      quiz = null;
    }
  }
  return {
    id: row.id,
    date: row.date,
    method: row.method as ReadingLogDto["method"],
    fromPage: row.fromPage,
    toPage: row.toPage,
    summary: row.summary,
    quote: row.quote,
    photoPath: row.method === "photo" ? photoUrl(row.petId, row.id, nickname) : null,
    pageText: row.pageText,
    verdict: row.verdict,
    feedback: row.feedback,
    quiz,
  };
}

export async function getReadingToday(userId: number, petId: number, date = kstDateKey()) {
  const pet = await loadBookPet(userId, petId);
  const { book, task } = await runSqliteTx(async (tx) => {
    const book = await activeBook(petId, tx);
    return { book, task: book ? await ensureDailyReadingTask(tx, petId, book, date) : null };
  }, { retryOnUnique: true });
  const shelf = await prisma.readingBook.findMany({
    where: { petId, shelvedAt: { not: null } },
    orderBy: { shelvedAt: "asc" },
    select: { id: true, title: true, totalPages: true, finishedAt: true },
  });
  const pending = await prisma.readingBook.findMany({
    where: { petId, finishedAt: { not: null }, shelvedAt: null },
    orderBy: { finishedAt: "asc" },
    select: { id: true, title: true, totalPages: true },
  });
  const logs = await prisma.readingLog.findMany({ where: { petId }, omit: { photo: true }, orderBy: { id: "desc" }, take: 30 });
  const dates = await prisma.readingLog.findMany({ where: { petId }, distinct: ["date"], select: { date: true } });
  const days = new Set(dates.map((l) => l.date));
  let streak = 0;
  for (let d = days.has(date) ? date : shiftKstDate(date, -1); days.has(d); d = shiftKstDate(d, -1)) streak++;
  return {
    petId,
    petName: pet.name,
    date,
    book: book
      ? {
          id: book.id,
          title: book.title,
          totalPages: book.totalPages,
          currentPage: book.currentPage,
          startDate: book.startDate,
          targetDate: book.targetDate,
          reminderTime: book.reminderTime,
          reminderOn: book.reminderOn,
          percent: progressPercent(book),
          plan: dailyPlan(book, date),
          difficultyLabel: DIFFICULTY_LABEL[dailyPlan(book, date).difficulty],
        }
      : null,
    readToday: !!book && logs.some(l => l.bookId === book.id && l.date === date),
    task: task ? { id: task.id, title: task.title, status: task.status, points: task.points } : null,
    todayLogs: logs.filter((l) => l.date === date).map(l => serializeLog(l, pet.user.nickname)),
    recent: logs.slice(0, 10).map(l => serializeLog(l, pet.user.nickname)),
    /** 사진으로 인증한 날들 (독서 사진 일기) */
    photos: logs
      .filter((l) => l.method === "photo")
      .slice(0, 9)
      .map((l) => ({ id: l.id, date: l.date, photoPath: photoUrl(petId, l.id, pet.user.nickname), fromPage: l.fromPage, toPage: l.toPage })),
    quotes: logs.filter((l) => l.quote).slice(0, 5).map((l) => ({ id: l.id, quote: l.quote, date: l.date })),
    shelf: shelf.map((b) => ({ id: b.id, title: b.title, totalPages: b.totalPages, finishedAt: b.finishedAt?.toISOString() ?? null })),
    /** 다 읽었지만 아직 책장에 안 꽂은 책 (기획 1.2 책장 채우기: 사용자가 직접 꽂는다) */
    pending,
    streak,
  };
}
export type ReadingTodayDto = Awaited<ReturnType<typeof getReadingToday>>;

/* ───────── 인증 기록 ───────── */

const LogSchema = z.object({
  method: z.enum(["summary", "photo", "manual"]),
  toPage: z.number().int().min(1).max(5000).nullable().optional(),
  summary: z.string().max(800).optional(),
  quote: z.string().max(200).optional(),
  /** 사진 글자를 못 읽었을 때 사용자가 직접 적은 한 문장 (퀴즈 재료) */
  pageText: z.string().max(1000).optional(),
});

export interface ReadingLogResult {
  verdict: "pass" | "retry" | "unchecked";
  feedback: string;
  log: ReadingLogDto | null;
  reward: { points: number; xp: number; bonusApplied: boolean } | null;
  finished: { title: string; bonusPoints: number } | null;
  llm: "used" | "unavailable";
  vision: "read" | "unavailable" | null;
  today: ReadingTodayDto;
}

export async function logReading(
  userId: number,
  petId: number,
  raw: unknown,
  photo?: ValidatedProofImage
): Promise<ReadingLogResult> {
  const pet = await loadBookPet(userId, petId);
  const parsed = LogSchema.safeParse(raw);
  if (!parsed.success) throw new ApiError(400, "invalid_reading_log");
  const input = parsed.data;
  const book = await activeBook(petId);
  if (!book) throw new ApiError(409, "book_required");
  const date = kstDateKey();
  const fromPage = Math.min(book.totalPages, book.currentPage + 1);

  // 사진: 중복 확인 → 비전으로 쪽 번호·글자 읽기
  let photoHash: string | null = null;
  let pageText = input.method === "photo" ? (input.pageText ?? "").trim() : "";
  let vision: ReadingLogResult["vision"] = null;
  let detectedPage: number | null = null;
  if (input.method === "photo") {
    if (!photo) throw new ApiError(400, "photo_required");
    photoHash = crypto.createHash("sha256").update(photo.buffer).digest("hex");
    const dup = await prisma.readingLog.findFirst({ where: { petId, photoHash }, select: { id: true } });
    if (dup) throw new ApiError(409, "duplicate_photo");
    const read = await readPagePhoto(photo.buffer);
    vision = read.page ? "read" : "unavailable";
    if (read.page && !read.page.isBookPage) throw new ApiError(400, "not_book_page");
    if (read.page) {
      if (!pageText) pageText = read.page.text.trim();
      detectedPage = read.page.pageNumber ?? guessPageNumber(read.page.text, book.totalPages);
    }
  }

  const toPage = input.toPage ?? detectedPage;
  if (!toPage || toPage < 1) throw new ApiError(400, "page_required");
  if (toPage > book.totalPages) throw new ApiError(400, "page_over_total");
  if (toPage <= book.currentPage) throw new ApiError(400, "page_not_advanced");

  // 감상 요약: 규칙 → 중복 → 로컬 LLM 판단
  const summary = input.method === "summary" ? (input.summary ?? "").trim() : "";
  let verdict: ReadingLogResult["verdict"] = "pass";
  let feedback = "";
  let llm: ReadingLogResult["llm"] = "unavailable";
  let key: string | null = null;
  if (input.method === "summary") {
    const rule = ruleCheckSummary(summary, book.title);
    if (!rule.ok && rule.reason) {
      return { verdict: "retry", feedback: RULE_FEEDBACK[rule.reason], log: null, reward: null, finished: null, llm, vision, today: await getReadingToday(userId, petId, date) };
    }
    key = summaryKey(summary);
    const dup = await prisma.readingLog.findFirst({ where: { petId, summaryKey: key }, select: { id: true } });
    if (dup) throw new ApiError(409, "duplicate_summary");
    const recent = await prisma.readingLog.findMany({
      where: { petId, method: "summary", bookId: book.id },
      orderBy: { id: "desc" },
      take: 3,
      select: { summary: true },
    });
    const judged = await judgeSummaryWithLlm({
      bookTitle: book.title,
      fromPage,
      toPage,
      summary,
      recentSummaries: recent.map((r) => r.summary),
    });
    if (judged.verdict) {
      llm = "used";
      feedback = judged.verdict.reply;
      if (!judged.verdict.pass) {
        return { verdict: "retry", feedback, log: null, reward: null, finished: null, llm, vision, today: await getReadingToday(userId, petId, date) };
      }
    } else {
      // 대체 인증: LLM이 응답하지 않으면 완료로만 기록, 추가 포인트 없음 (기획 1.5)
      verdict = "unchecked";
      feedback = "지금은 내가 요약을 꼼꼼히 못 읽어서 완료로만 적어 둘게. 다음엔 꼭 같이 이야기하자.";
    }
  } else if (input.method === "manual") {
    verdict = "unchecked";
    feedback = `${toPage}쪽까지 읽었구나. 완료로 적어 둘게. 어떤 장면이 제일 기억에 남았어?`;
  } else {
    if (vision === "unavailable") verdict = "unchecked";
    feedback = detectedPage && !input.toPage
      ? `사진에서 ${detectedPage}쪽을 찾았어. 오늘 여기까지 읽었구나.`
      : `${toPage}쪽까지 읽은 사진 잘 받았어.`;
  }

  // 퀴즈 재료가 있으면 한 문제 (사진 인증에만)
  const quiz = input.method === "photo" && pageText ? await makeQuiz(pageText) : null;
  if (input.method === "photo") {
    feedback += quiz ? " 사진 속 내용으로 문제 하나 내 볼게." : vision === "unavailable" ? " 사진 속 글자는 지금 못 읽었어. 기억나는 한 문장을 적어 주면 퀴즈를 낼게." : "";
  }

  const quote = (input.quote ?? "").trim();
  const finishedNow = toPage === book.totalPages;
  if (finishedNow) feedback += ` 「${book.title}」 완독이야! 이제 책장에 꽂아 줘.`;

  // Do not hold SQLite locks across model calls. Reject a stale photo or duplicate tap
  // if another request has already moved the bookmark or edited this book.
  const { log, taskId, outcome, finish } = await runSqliteTx(async (tx) => {
    const moved = await tx.readingBook.updateMany({
      where: { id: book.id, currentPage: book.currentPage, finishedAt: null, totalPages: book.totalPages, title: book.title, targetDate: book.targetDate },
      data: { currentPage: toPage, finishedAt: finishedNow ? clockNow() : null },
    });
    if (!moved.count) throw new ApiError(409, "reading_book_changed");
    const task = await ensureDailyReadingTask(tx, petId, book, date);
    const log = await tx.readingLog.create({
      data: {
        petId, bookId: book.id, date, method: input.method, fromPage, toPage, summary, summaryKey: key, quote,
        photo: photoHash && photo ? new Uint8Array(photo.buffer) : null,
        photoHash, pageText: pageText.slice(0, 2000), verdict, feedback,
        source: llm === "used" || vision === "read" ? "llm" : "template",
        quizJson: quiz ? JSON.stringify(quiz) : null,
        taskId: task.status === "todo" ? task.id : null,
      },
      omit: { photo: true },
    });
    const proof = verdict !== "pass" ? undefined : photoHash
      ? { proofImagePath: photoUrl(petId, log.id, pet.user.nickname) }
      : { reflectionText: summary };
    const outcome = await completeTaskTx(tx, userId, task.id, proof, true);

    if (quote && !checkRisk(quote + " " + book.title).risk) {
      await tx.petMemory.create({
        data: { petId, key: `reading_quote_${log.id}`, content: `주인이 「${book.title}」에서 좋아한 문장: "${quote}"`, importance: 2 },
      });
    }
    const finish = finishedNow ? await grantPetProgress(tx, {
      petId, source: "reading", xp: 30, bondXp: 10, points: 20,
      label: `「${book.title}」 완독`, idempotencyKey: `reading_finish:${book.id}`,
    }) : null;
    return { log, taskId: task.id, outcome, finish };
  });

  emitTaskCompletion(taskId, outcome);
  const reward = outcome.result.alreadyCompleted ? null : {
    points: outcome.result.rewardPoints, xp: outcome.result.rewardXp, bonusApplied: outcome.result.bonusApplied,
  };
  if (finish?.applied) emitPetProgressed(finish, "reading");
  const finished = finish ? { title: book.title, bonusPoints: finish.applied ? 20 : 0 } : null;

  publishUserEvent({
    type: "reading_logged",
    nickname: pet.user.nickname,
    petId,
    payload: { logId: log.id, method: input.method, toPage, finished: finishedNow },
    ts: clockNow().toISOString(),
  });

  return { verdict, feedback, log: serializeLog(log, pet.user.nickname), reward, finished, llm, vision, today: await getReadingToday(userId, petId, date) };
}

/* ───────── 책장에 꽂기 ───────── */

/** 완독한 책을 책장에 꽂는다. 꽂은 순서대로 책장에 쌓인다. */
export async function shelveBook(userId: number, petId: number, rawBookId: unknown) {
  const pet = await loadBookPet(userId, petId);
  const bookId = Number(rawBookId);
  const book = Number.isInteger(bookId) ? await prisma.readingBook.findFirst({ where: { id: bookId, petId } }) : null;
  if (!book) throw new ApiError(404, "book_not_found");
  if (!book.finishedAt) throw new ApiError(409, "book_not_finished");
  if (!book.shelvedAt) {
    await prisma.readingBook.update({ where: { id: book.id }, data: { shelvedAt: clockNow() } });
    publishUserEvent({
      type: "reading_logged",
      nickname: pet.user.nickname,
      petId,
      payload: { shelved: book.id },
      ts: clockNow().toISOString(),
    });
  }
  const today = await getReadingToday(userId, petId);
  return { today, reply: `「${book.title}」 책장에 꽂았어! 벌써 ${today.shelf.length}권이야.` };
}

/* ───────── 퀴즈 ───────── */

/** 사진 글자를 못 읽었을 때: 사용자가 적은 문장으로 퀴즈를 만든다. */
export async function addQuizText(userId: number, petId: number, logId: number, rawText: unknown) {
  const pet = await loadBookPet(userId, petId);
  const text = typeof rawText === "string" ? rawText.trim().slice(0, 1000) : "";
  if (text.replace(/\s+/g, "").length < 15) throw new ApiError(400, "quiz_text_short");
  const log = await prisma.readingLog.findFirst({ where: { id: logId, petId }, omit: { photo: true } });
  if (!log || log.method !== "photo") throw new ApiError(404, "reading_log_not_found");
  if (log.quizJson) throw new ApiError(409, "quiz_exists");
  const quiz = await makeQuiz(text);
  if (!quiz) throw new ApiError(400, "quiz_text_short");
  const updated = await prisma.readingLog.updateMany({
    where: { id: log.id, quizJson: null }, data: { pageText: text, quizJson: JSON.stringify(quiz) },
  });
  if (!updated.count) throw new ApiError(409, "quiz_exists");
  return serializeLog({ ...log, pageText: text, quizJson: JSON.stringify(quiz) }, pet.user.nickname);
}

export async function answerQuiz(userId: number, petId: number, logId: number, rawIndex: unknown) {
  await loadBookPet(userId, petId);
  const index = typeof rawIndex === "number" ? rawIndex : NaN;
  if (!Number.isInteger(index) || index < 0 || index > 2) throw new ApiError(400, "invalid_quiz_answer");
  const log = await prisma.readingLog.findFirst({ where: { id: logId, petId }, omit: { photo: true } });
  if (!log || !log.quizJson) throw new ApiError(404, "quiz_not_found");
  if (log.quizTried) throw new ApiError(409, "quiz_already_answered");
  const quiz = JSON.parse(log.quizJson) as ReadingQuiz;
  const correct = quiz.answerIndex === index;
  const out = await runSqliteTx(async (tx) => {
    const marked = await tx.readingLog.updateMany({
      where: { id: log.id, quizTried: false }, data: { quizTried: true, quizSolved: correct },
    });
    if (!marked.count) throw new ApiError(409, "quiz_already_answered");
    if (!correct) return null;
    return grantPetProgress(tx, {
      petId, source: "reading", xp: 10, bondXp: 5, points: QUIZ_BONUS_POINTS,
      label: "독서 퀴즈 정답", idempotencyKey: `reading_quiz:${petId}:${log.date}`,
    });
  });
  const bonus = out?.applied ? QUIZ_BONUS_POINTS : 0;
  if (out?.applied) emitPetProgressed(out, "reading");
  return {
    correct,
    answer: quiz.choices[quiz.answerIndex],
    source: quiz.source,
    bonus,
    reply: correct
      ? bonus
        ? `맞았어! 제대로 읽었네. 추가로 ${bonus}P 줄게.`
        : "맞았어! 오늘 퀴즈 포인트는 이미 받아서 칭찬만 해 줄게."
      : `아쉽다, 정답은 “${quiz.choices[quiz.answerIndex]}”였어. 그 부분 다시 한번 볼래?`,
  };
}
