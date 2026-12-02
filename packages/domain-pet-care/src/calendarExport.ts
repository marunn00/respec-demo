export interface PetCalendarItem {
  uid: string;
  summary: string;
  description?: string;
  /** YYYY-MM-DD (KST) */
  startDate: string;
  /** HH:MM (24h, optional — omitted for all-day event) */
  startTime?: string;
  durationMin?: number;
  /** RFC 5545 RRULE without leading "RRULE:", e.g. "FREQ=MONTHLY;BYMONTHDAY=1" */
  rrule?: string;
}

function escapeIcsText(text: string): string {
  return text
    .replace(/\\/g, "\\\\")
    .replace(/\r?\n/g, "\\n")
    .replace(/,/g, "\\,")
    .replace(/;/g, "\\;");
}

function formatDateCompact(dateStr: string): string {
  return dateStr.replace(/-/g, "");
}

function formatLocalDateTime(dateStr: string, timeStr: string): string {
  const [hh, mm] = timeStr.split(":");
  return `${formatDateCompact(dateStr)}T${hh.padStart(2, "0")}${mm.padStart(2, "0")}00`;
}

function addMinutesToDateTime(dateStr: string, timeStr: string, durationMin: number): string {
  const [hh, mm] = timeStr.split(":").map(Number);
  const total = hh * 60 + mm + Math.max(5, durationMin);
  const nextH = Math.min(23, Math.floor(total / 60));
  const nextM = total >= 24 * 60 ? 59 : total % 60;
  return `${formatDateCompact(dateStr)}T${String(nextH).padStart(2, "0")}${String(nextM).padStart(2, "0")}00`;
}

/**
 * Generates an RFC 5545 .ics calendar string compatible with Apple Calendar,
 * Google Calendar, Thunderbird, and CalDAV clients.
 */
export function buildPetCareIcs(
  items: readonly PetCalendarItem[],
  opts?: { calendarName?: string; dtStamp?: Date }
): string {
  const calName = opts?.calendarName ?? "re:spec 반려동물 케어";
  const stamp = (opts?.dtStamp ?? new Date())
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}Z$/, "Z");

  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//re:spec//PetCare Calendar 2.0//KO",
    "CALSCALE:GREGORIAN",
    `X-WR-CALNAME:${escapeIcsText(calName)}`,
    "X-WR-TIMEZONE:Asia/Seoul",
  ];

  for (const item of items) {
    lines.push("BEGIN:VEVENT");
    lines.push(`UID:${escapeIcsText(item.uid)}@respec.local`);
    lines.push(`DTSTAMP:${stamp}`);
    if (item.startTime) {
      lines.push(`DTSTART;TZID=Asia/Seoul:${formatLocalDateTime(item.startDate, item.startTime)}`);
      lines.push(
        `DTEND;TZID=Asia/Seoul:${addMinutesToDateTime(item.startDate, item.startTime, item.durationMin ?? 30)}`
      );
    } else {
      lines.push(`DTSTART;VALUE=DATE:${formatDateCompact(item.startDate)}`);
    }
    if (item.rrule) {
      lines.push(`RRULE:${item.rrule}`);
    }
    lines.push(`SUMMARY:${escapeIcsText(item.summary)}`);
    if (item.description) {
      lines.push(`DESCRIPTION:${escapeIcsText(item.description)}`);
    }
    lines.push("END:VEVENT");
  }

  lines.push("END:VCALENDAR");
  return `${lines.join("\r\n")}\r\n`;
}

/**
 * Returns recurring preventive-care calendar templates (heartworm, weight check, grooming).
 * Schedule dates are reminders only and should be confirmed with a veterinarian.
 */
export function buildDefaultPreventiveSchedule(
  species: "dog" | "cat" | "none",
  petName: string,
  startDate: string
): PetCalendarItem[] {
  const label = petName.trim() || (species === "cat" ? "고양이" : "강아지");
  const day = Number(startDate.slice(8, 10)) || 1;
  const items: PetCalendarItem[] = [
    {
      uid: `preventive-heartworm-${species}`,
      summary: `[${label}] 심장사상충·구충 체크`,
      description: "매월 예방약 투여 일정을 확인하세요. 정확한 약품과 주기는 담당 수의사와 상의하세요.",
      startDate,
      startTime: "10:00",
      durationMin: 15,
      rrule: `FREQ=MONTHLY;BYMONTHDAY=${Math.min(28, day)}`,
    },
    {
      uid: `preventive-weight-${species}`,
      summary: `[${label}] 월간 체중·컨디션 기록`,
      description: "체중, 식욕, 털·피부, 치아 상태를 한 줄 기록해 두면 병원 진료에 큰 도움이 돼요.",
      startDate,
      startTime: "20:00",
      durationMin: 15,
      rrule: `FREQ=MONTHLY;BYMONTHDAY=${Math.min(28, day)}`,
    },
  ];
  if (species === "dog") {
    items.push({
      uid: "preventive-dog-bath",
      summary: `[${label}] 발톱·귀 청소 및 목욕 점검`,
      description: "발바닥 털 정리, 귀 냄새 확인, 발톱 길이를 점검해 주세요.",
      startDate,
      startTime: "15:00",
      durationMin: 30,
      rrule: "FREQ=WEEKLY;INTERVAL=2",
    });
  } else if (species === "cat") {
    items.push({
      uid: "preventive-cat-litter-wash",
      summary: `[${label}] 화장실 전체 모래 교체·세척`,
      description: "화장실을 비우고 미온수로 세척한 뒤 새 모래로 채워 주세요.",
      startDate,
      startTime: "11:00",
      durationMin: 20,
      rrule: "FREQ=WEEKLY;INTERVAL=2",
    });
  }
  return items;
}
