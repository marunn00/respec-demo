/**
 * Reminder timeline for one open task (contract "알림 일정"). Pure: every time is derived
 * from dueDate/startAt in KST; wording is a template, so it works with no LLM configured.
 */
import { kstDateKey, kstHHMM, kstInstant, shiftKstDate } from "../life/clock";

export type DeadlineStage = "d3" | "start" | "start_late" | "eve" | "overdue";

export const STAGE_RULE = {
  d3: "deadline_d3",
  start: "deadline_start",
  start_late: "deadline_start_late",
  eve: "deadline_eve",
  overdue: "deadline_overdue",
} as const satisfies Record<DeadlineStage, string>;

export type DeadlineRuleId = (typeof STAGE_RULE)[DeadlineStage] | "deadline_brief";

/** Channels the contract assigns to the inbox only (never a push). */
export const INBOX_ONLY_RULES: ReadonlySet<string> = new Set(["deadline_brief", "deadline_d3", "deadline_overdue"]);

export const MAX_REMINDERS_PER_TASK_PER_DAY = 2;
export const START_LATE_AFTER_MIN = 30;
const START_LATE_WINDOW_MIN = 60;
const OVERDUE_WINDOW_MS = 24 * 3600_000;

export interface DeadlineFact {
  taskId: number;
  title: string;
  dueAt: string | null;
  startAt: string | null;
  contactName: string | null;
}

export interface ActiveStage {
  stage: DeadlineStage;
  /** Ends in a KST date so the fired-key pruning keeps working. */
  key: string;
}

export function isDeadlineRule(rule: string | null | undefined): boolean {
  return !!rule && rule.startsWith("deadline_");
}

export function activeStages(f: DeadlineFact, at: Date): ActiveStage[] {
  const t = at.getTime();
  const due = f.dueAt ? new Date(f.dueAt) : null;
  const out: ActiveStage[] = [];
  if (due && t >= due.getTime()) {
    if (t - due.getTime() < OVERDUE_WINDOW_MS) out.push({ stage: "overdue", key: `deadline:${f.taskId}:overdue:${kstDateKey(due)}` });
    return out;
  }
  if (f.startAt) {
    const start = new Date(f.startAt);
    const s = start.getTime();
    const tag = `${kstHHMM(start)}:${kstDateKey(start)}`;
    if (t >= s && t < s + START_LATE_AFTER_MIN * 60_000) out.push({ stage: "start", key: `deadline:${f.taskId}:start:${tag}` });
    else if (t >= s + START_LATE_AFTER_MIN * 60_000 && t < s + (START_LATE_AFTER_MIN + START_LATE_WINDOW_MIN) * 60_000) {
      out.push({ stage: "start_late", key: `deadline:${f.taskId}:start_late:${tag}` });
    }
  }
  if (!due) return out;
  const dueDate = kstDateKey(due);
  if (!f.startAt && t >= kstInstant(shiftKstDate(dueDate, -3), "09:00").getTime() && t < kstInstant(shiftKstDate(dueDate, -2), "00:00").getTime()) {
    out.push({ stage: "d3", key: `deadline:${f.taskId}:d3:${dueDate}` });
  }
  if (t >= kstInstant(shiftKstDate(dueDate, -1), "20:00").getTime()) {
    out.push({ stage: "eve", key: `deadline:${f.taskId}:eve:${dueDate}` });
  }
  return out;
}

/** Reminders already sent for this task on `date` (KST), read from the pet's fired keys. */
export function remindersToday(fired: Record<string, string>, taskId: number, date: string): number {
  const prefix = `deadline:${taskId}:`;
  return Object.entries(fired).filter(([k, v]) => k.startsWith(prefix) && kstDateKey(new Date(v)) === date).length;
}

function subject(f: DeadlineFact): string {
  const title = f.title.length > 24 ? `${f.title.slice(0, 24)}…` : f.title;
  return f.contactName ? `${f.contactName} 쪽 '${title}'` : `'${title}'`;
}

export function deadlineText(rule: string, f: DeadlineFact | undefined, at: Date = new Date()): string {
  if (rule === "deadline_brief") return "오늘이랑 내일 챙길 일정이 있어. 같이 순서를 정해 볼까?";
  if (!f) return "";
  const s = subject(f);
  switch (rule) {
    case "deadline_d3":
      return `${s} 마감이 사흘 남았어. 언제 시작할지 같이 정해 볼까?`;
    case "deadline_start":
      return `${s}, 시작하기로 한 시간이야. 가볍게 첫걸음만 떼 볼까?`;
    case "deadline_start_late":
      return `${s}, 시작하기로 한 시간이 조금 지났어. 지금 시작해도 좋고 잠깐 미뤄도 괜찮아.`;
    case "deadline_eve":
      if (f.dueAt && kstDateKey(new Date(f.dueAt)) === kstDateKey(at)) return `${s} 마감이 오늘이야. 같이 마무리할 수 있게 챙겨 보자.`;
      return `${s} 마감이 내일이야. 오늘 저녁에 마무리할 수 있게 같이 챙겨 보자.`;
    case "deadline_overdue":
      return `${s} 마감이 지났어. 어디까지 했는지 같이 정리해 보자.`;
    default:
      return "";
  }
}
