import { prisma } from "../db";
import { kstDateKey, kstHHMM } from "../life/clock";
import { ApiError } from "../users";

export type MailPurpose = "extension" | "question" | "absence" | "submission";
const PURPOSES: readonly string[] = ["extension", "question", "absence", "submission"];
const EMAIL_RE = /(?<![A-Za-z0-9._%+-])[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/;

export interface MailDraft { subject: string; body: string; mailto: string }

function honorific(name: string, role: string): string {
  if (role === "professor") return `${name} 교수님께`;
  if (role === "ta") return `${name} 조교님께`;
  return `${name}님께`;
}

function dueKo(due: Date): string {
  const [, m, d] = kstDateKey(due).split("-");
  return `${Number(m)}월 ${Number(d)}일 ${kstHHMM(due)}`;
}

function bodyFor(purpose: MailPurpose, subjectTitle: string | null, due: Date | null): string[] {
  const about = subjectTitle ? `'${subjectTitle}'` : "과제";
  const dueText = due ? ` (마감 ${dueKo(due)})` : "";
  switch (purpose) {
    case "extension":
      return [`${about}${dueText} 관련해서 연락드립니다.`, "준비하는 중에 일정이 겹쳐 기한 안에 제출하기 어려울 것 같습니다.", "죄송하지만 제출 기한을 조금 연장해 주실 수 있을지 여쭙습니다. 가능한 날짜를 알려 주시면 그에 맞추겠습니다."];
    case "question":
      return [`${about}${dueText} 진행 중에 확인하고 싶은 점이 있어 연락드립니다.`, "아래 내용을 여쭙고 싶습니다.", "- (질문을 여기에 적어 주세요)"];
    case "absence":
      return [`${about}${dueText} 관련해서 연락드립니다.`, "부득이한 사정으로 참석이 어려울 것 같아 미리 말씀드립니다.", "놓친 내용이 있으면 따로 챙기겠습니다."];
    case "submission":
      return [`${about}${dueText}을(를) 제출합니다.`, "확인해 주시면 감사하겠습니다.", "혹시 보완할 부분이 있으면 말씀해 주세요."];
  }
}

/** A mailto: draft only; nothing is sent. */
export async function buildMailDraft(
  userId: number,
  nickname: string,
  contactId: number,
  input: { taskId?: number | null; purpose: unknown }
): Promise<MailDraft> {
  const contact = await prisma.contact.findFirst({ where: { id: contactId, userId } });
  if (!contact) throw new ApiError(404, "contact_not_found");
  if (typeof input.purpose !== "string" || !PURPOSES.includes(input.purpose)) throw new ApiError(400, "invalid_purpose");
  const purpose = input.purpose as MailPurpose;
  let title: string | null = null;
  let due: Date | null = null;
  if (input.taskId) {
    const task = await prisma.task.findFirst({ where: { id: input.taskId, pet: { userId } } });
    if (!task) throw new ApiError(404, "task_not_found");
    title = task.title;
    due = task.dueDate;
  }
  let clues: unknown = [];
  try { clues = JSON.parse(contact.cluesJson); } catch { /* malformed clues carry no address */ }
  const email = (Array.isArray(clues) ? clues : []).map(c => (typeof c === "string" ? c.match(EMAIL_RE)?.[0] : undefined)).find(Boolean) ?? "";
  const subjects: Record<MailPurpose, string> = {
    extension: `[${title ?? "과제"}] 제출 기한 연장 문의`,
    question: `[${title ?? "과제"}] 질문 있습니다`,
    absence: `[${title ?? "수업"}] 결석 사전 안내`,
    submission: `[${title ?? "과제"}] 제출합니다`,
  };
  const subject = subjects[purpose];
  const body = [honorific(contact.name, contact.role), "", "안녕하세요, " + nickname + "입니다.", ...bodyFor(purpose, title, due), "", "감사합니다.", nickname].join("\n");
  const mailto = `mailto:${encodeURIComponent(email).replace(/%40/g, "@")}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  return { subject, body, mailto };
}
