/**
 * Deterministic judgment that runs BEFORE the LLM (spec §5.1 "판단과 말투 분리").
 * Small local models (Raon-1 nano) are good at tone but unreliable at deciding which todo was
 * finished or what to remember, so those decisions come from rules here; the LLM only decides
 * when a case is genuinely ambiguous.
 */

export interface JudgeTodo {
  id: number;
  title: string;
}

export interface CompletionJudgment {
  taskId: number | null;
  confidence: "rule" | "ambiguous" | "none";
}

export interface MemoryFact {
  key: string;
  content: string;
  importance: 1 | 2 | 3;
}

const NEGATION_RE =
  /(싫|안\s*했|안\s*해|안\s*함|못\s*했|못\s*해|못\s*함|중이|하는\s*중|는\s*중|려고|할게|할래|할까|해야|하자|아직|반쯤|반밖에|절반|말까|내일|나중|예정|고민|까먹|미뤘|미룰)/;

const COMPLETION_RE =
  /(다\s*(했|외웠|풀었|썼|읽었|마셨|끝)|끝(냈|났|남|$|\s|~)|완료|마쳤|마침|했어|했다|했음|했지|풀었|외웠|썼어|썼다|썼지|읽었|다녀왔|갔다\s*왔|체크|클리어|성공|해냈)/;

/** Number+unit chunks in todo titles ("20분", "30개", "1회분", "2L") carry no topic meaning. */
const UNIT_TOKEN_RE = /^\d+(\.\d+)?\s*[가-힣a-zA-Z]*$/;

function compact(text: string): string {
  return text.replace(/\s+/g, "").toLowerCase();
}

function titleTokens(title: string): string[] {
  return title
    .split(/[\s·,/()\[\]-]+/)
    .map((t) => t.trim())
    .filter((t) => t.length > 0 && !UNIT_TOKEN_RE.test(t))
    .map((t) => t.toLowerCase());
}

function splitClauses(message: string): string[] {
  return message
    .split(/[!?.,~\n]+|\s근데\s|는데\s/)
    .map((c) => c.trim())
    .filter((c) => c.length > 0);
}

function scoreTodo(clause: string, todo: JudgeTodo): number {
  const c = compact(clause);
  const tokens = titleTokens(todo.title);
  if (tokens.length === 0) return 0;
  if (c.includes(compact(todo.title))) return tokens.length + 1;
  let score = 0;
  for (const tok of tokens) {
    // Single-syllable tokens ("물", "글") only count with another hit, to avoid accidental matches.
    if (c.includes(tok)) score += tok.length >= 2 ? 1 : 0.5;
  }
  return score >= 1 ? score : 0;
}

/**
 * Decides which todo (if any) the message reports as finished.
 * - "rule": a completion clause names a todo (or there is exactly one todo and the clause is a generic "다 했어").
 * - "ambiguous": a todo is mentioned without a clear verdict, or a generic completion with several todos.
 * - "none": negation, in-progress, plans, or unrelated chat.
 */
export function judgeCompletion(message: string, todos: JudgeTodo[]): CompletionJudgment {
  if (todos.length === 0 || message.trim().length === 0) {
    return { taskId: null, confidence: "none" };
  }

  let genericCompletion = false;
  let mentionedWithoutVerdict = false;

  for (const clause of splitClauses(message)) {
    const negated = NEGATION_RE.test(clause);
    const completed = !negated && COMPLETION_RE.test(clause);

    let best: { todo: JudgeTodo; score: number } | null = null;
    for (const todo of todos) {
      const score = scoreTodo(clause, todo);
      if (score > 0 && (!best || score > best.score)) best = { todo, score };
    }

    if (completed && best) {
      return { taskId: best.todo.id, confidence: "rule" };
    }
    if (completed && !best) genericCompletion = true;
    if (!completed && !negated && best) mentionedWithoutVerdict = true;
  }

  if (genericCompletion) {
    if (todos.length === 1) return { taskId: todos[0].id, confidence: "rule" };
    return { taskId: null, confidence: "ambiguous" };
  }
  if (mentionedWithoutVerdict) return { taskId: null, confidence: "ambiguous" };
  return { taskId: null, confidence: "none" };
}

/* ───────── Korean dates (Asia/Seoul) ───────── */

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"] as const;

interface KstParts {
  y: number;
  m: number;
  d: number;
  dow: number; // 0 = Sunday
}

function kstParts(now: Date): KstParts {
  const k = new Date(now.getTime() + 9 * 3600_000);
  return { y: k.getUTCFullYear(), m: k.getUTCMonth() + 1, d: k.getUTCDate(), dow: k.getUTCDay() };
}

function ymd(y: number, m: number, d: number): string {
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toISOString().slice(0, 10);
}

function addDays(p: KstParts, days: number): string {
  return ymd(p.y, p.m, p.d + days);
}

/** Resolves 오늘/내일/모레/N일 뒤/(이번주|다음주) X요일/N월 N일 to a KST "YYYY-MM-DD", or null. */
export function resolveKoreanDate(text: string, now: Date): string | null {
  const p = kstParts(now);

  const md = text.match(/(\d{1,2})\s*월\s*(\d{1,2})\s*일/);
  if (md) {
    const m = Number(md[1]);
    const d = Number(md[2]);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      let y = p.y;
      const candidate = Date.UTC(y, m - 1, d);
      const today = Date.UTC(p.y, p.m - 1, p.d);
      if (candidate < today - 30 * 86400_000) y += 1;
      return ymd(y, m, d);
    }
  }

  const wd = text.match(/(이번\s*주|다음\s*주|담주|다다음\s*주)?\s*([월화수목금토일])요일/);
  if (wd) {
    const target = WEEKDAYS.indexOf(wd[2] as (typeof WEEKDAYS)[number]);
    const mondayOffset = -((p.dow + 6) % 7); // days back to this week's Monday
    const targetFromMonday = (target + 6) % 7;
    const which = (wd[1] ?? "").replace(/\s/g, "");
    if (which === "이번주") return addDays(p, mondayOffset + targetFromMonday);
    if (which === "다음주" || which === "담주") return addDays(p, mondayOffset + 7 + targetFromMonday);
    if (which === "다다음주") return addDays(p, mondayOffset + 14 + targetFromMonday);
    const ahead = (target - p.dow + 7) % 7;
    return addDays(p, ahead);
  }

  const rel = text.match(/(\d{1,2})\s*일\s*(뒤|후)/);
  if (rel) return addDays(p, Number(rel[1]));
  if (/모레/.test(text)) return addDays(p, 2);
  if (/내일/.test(text)) return addDays(p, 1);
  if (/오늘/.test(text)) return addDays(p, 0);
  return null;
}

const EXAM_RE = /(중간고사|기말고사|모의고사|수능|토익|토플|오픽|면접|발표|자격증\s*시험|기말|중간|시험)/;

function parseClock(text: string, verbRe: RegExp): string | null {
  const re = new RegExp(
    `(아침|오전|낮|오후|저녁|밤|새벽)?\\s*(\\d{1,2})\\s*시\\s*(반|(\\d{1,2})\\s*분)?\\s*(쯤|정도|경)?에?\\s*${verbRe.source}`
  );
  const m = text.match(re);
  if (!m) return null;
  let h = Number(m[2]);
  const minutes = m[3] === "반" ? 30 : m[4] ? Number(m[4]) : 0;
  const part = m[1];
  if ((part === "오후" || part === "저녁" || part === "밤") && h < 12) {
    if (!(part === "밤" && h === 12)) h += 12;
  }
  if (part === "새벽" && h === 12) h = 0;
  if (h > 23 || minutes > 59) return null;
  return `${String(h).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

/**
 * Extracts one long-term fact worth remembering (exam dates, sleep/wake time, food notes).
 * Returns null for chit-chat. Rule output wins over any LLM memoryNote.
 */
export function extractMemoryFact(message: string, now: Date): MemoryFact | null {
  const text = message.trim();
  if (!text) return null;

  const exam = text.match(EXAM_RE);
  if (exam) {
    const date = resolveKoreanDate(text, now);
    if (date) {
      const dow = WEEKDAYS[new Date(`${date}T12:00:00Z`).getUTCDay()];
      const label = exam[1] === "기말" ? "기말고사" : exam[1] === "중간" ? "중간고사" : exam[1];
      return { key: "exam", content: `${date}(${dow}) ${label}`, importance: 3 };
    }
  }

  const routine = /(매일|보통|평소|항상|맨날|주로)/.test(text) ? "매일 " : "";
  const sleep = parseClock(text, /(자|잠들|잔다|자요|취침|잠자)/);
  if (sleep) return { key: "sleep_time", content: `${routine}${sleep} 취침`, importance: 2 };
  const wake = parseClock(text, /(일어나|일어남|기상|깨)/);
  if (wake) return { key: "wake_time", content: `${routine}${wake} 기상`, importance: 2 };

  if (/(알레르기|알러지|먹으면\s*(배|속|두드러기)|마시면\s*(배|속)|못\s*먹어|안\s*맞아|채식|비건)/.test(text)) {
    return { key: "food_note", content: text.slice(0, 80), importance: 3 };
  }
  return null;
}
