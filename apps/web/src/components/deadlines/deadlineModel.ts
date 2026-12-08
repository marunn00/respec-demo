import type { DeadlineDto } from "@/lib/apiClient";

export const ROLE_LABEL: Record<string, string> = {
  professor: "교수님",
  ta: "조교",
  teammate: "팀원",
  other: "기타",
};

export function roleLabel(role: string): string {
  return ROLE_LABEL[role] ?? "기타";
}

/** "3시간 남음", "2일 남음", "마감 지남". */
export function timeLeftLabel(hoursLeft: number): string {
  if (hoursLeft <= 0) return "마감 지남";
  if (hoursLeft < 1) return `${Math.max(1, Math.round(hoursLeft * 60))}분 남음`;
  if (hoursLeft < 24) return `${Math.floor(hoursLeft)}시간 남음`;
  return `${Math.floor(hoursLeft / 24)}일 남음`;
}

const DOW = ["일", "월", "화", "수", "목", "금", "토"];

function kst(iso: string): Date | null {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : new Date(d.getTime() + 9 * 3600_000);
}

export function formatKstHm(iso: string): string {
  const k = kst(iso);
  if (!k) return "";
  return `${String(k.getUTCHours()).padStart(2, "0")}:${String(k.getUTCMinutes()).padStart(2, "0")}`;
}

/** "수 15:00" */
export function formatKstDayTime(iso: string): string {
  const k = kst(iso);
  return k ? `${DOW[k.getUTCDay()]} ${formatKstHm(iso)}` : "";
}

/** "12/10 (수)" */
export function formatKstDay(iso: string): string {
  const k = kst(iso);
  return k ? `${k.getUTCMonth() + 1}/${k.getUTCDate()} (${DOW[k.getUTCDay()]})` : "";
}

/** value for <input type="datetime-local"> in KST */
export function toKstInput(iso: string | null): string {
  const k = iso ? kst(iso) : null;
  return k ? k.toISOString().slice(0, 16) : "";
}

export function fromKstInput(value: string): string | null {
  if (!value) return null;
  const d = new Date(`${value}:00+09:00`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export function sourceLine(d: DeadlineDto): string {
  return d.contact ? `${d.contact.name} ${roleLabel(d.contact.role)}` : "내가 추가";
}

export function isMailRole(role: string | undefined | null): boolean {
  return role === "professor" || role === "ta";
}

export function deadlineHeadline(count: number): string {
  return count > 0 ? `이번 주 마감 ${count}개` : "이번 주 마감 없음";
}

/** Nearest deadline with no start time due within two days (drives the TodayCard `deadline` kind). */
export function nearestDeadline(list: DeadlineDto[] | null | undefined): DeadlineDto | null {
  const next = (list ?? []).filter((d) => d.hoursLeft > 0 && !d.startAt).sort((a, b) => a.hoursLeft - b.hoursLeft)[0];
  return next && next.hoursLeft <= 48 ? next : null;
}

export function downloadIcs(filename: string, ics: string) {
  const url = URL.createObjectURL(new Blob([ics], { type: "text/calendar;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
