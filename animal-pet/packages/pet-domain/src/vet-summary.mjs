export const VET_NOTICE = "이 요약은 수의사의 진단이 아닙니다. 병원 접수에 참고하는 14일 관찰 기록이에요.";

function pad(n) {
  return String(n).padStart(2, "0");
}

function ymd(date) {
  return `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}`;
}

function stampUtc(date) {
  return `${ymd(date)}T${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`;
}

function withinDays(iso, nowMs, days) {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return false;
  return nowMs - t <= days * 86_400_000 && t <= nowMs + 60_000;
}

function icsText(value) {
  return String(value ?? "").replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/,/g, "\\,").replace(/;/g, "\\;");
}

export function buildVetSummary({ pet, observations = [], cares = [], now = new Date(), windowDays = 14 } = {}) {
  const nowMs = now.getTime();
  const recentObs = observations.filter((row) => withinDays(row.created_at ?? row.createdAt, nowMs, windowDays));
  const recentCares = cares.filter((row) => withinDays(row.created_at ?? row.createdAt, nowMs, windowDays));
  const timeline = [
    ...recentObs.map((row) => ({
      at: row.created_at ?? row.createdAt,
      kind: "observation",
      triage: row.triage,
      text: row.symptoms,
    })),
    ...recentCares.map((row) => ({
      at: row.created_at ?? row.createdAt,
      kind: "care",
      triage: null,
      text: `${row.kind}${row.note ? ` · ${row.note}` : ""}`,
    })),
  ].sort((a, b) => String(a.at).localeCompare(String(b.at)));
  const lines = [
    VET_NOTICE,
    `${pet?.name ?? "아이"} · ${pet?.species === "cat" ? "고양이" : "강아지"} · ${pet?.ageStage ?? pet?.age_stage ?? "연령 미입력"} · 체중 ${pet?.weightKg ?? pet?.weight_kg ?? "미입력"}kg`,
    `최근 ${windowDays}일 기록 ${timeline.length}건`,
  ];
  if (timeline.length === 0) lines.push("이 기간에 남긴 관찰이 없어요.");
  for (const item of timeline) {
    const mark = item.triage === "red" ? "응급" : item.triage === "yellow" ? "24시간 관찰" : item.triage === "green" ? "집 관찰" : "돌봄";
    lines.push(`- ${item.at} [${mark}] ${item.text}`);
  }
  lines.push("가져갈 질문: 시작 시각, 횟수, 먹은 것, 기운과 숨, 이전과 달라진 점.");
  return {
    nonDiagnostic: true,
    notice: VET_NOTICE,
    windowDays,
    generatedAt: now.toISOString(),
    pet: {
      name: pet?.name ?? "",
      species: pet?.species ?? "",
      ageStage: pet?.ageStage ?? pet?.age_stage ?? "",
      weightKg: pet?.weightKg ?? pet?.weight_kg ?? null,
    },
    timeline,
    text: lines.join("\n"),
  };
}

export function buildCalendarIcs({ petName = "아이", events = [], stamp = new Date() } = {}) {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//respec//animal-pet//KO",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
  ];
  events.forEach((event, index) => {
    const day = String(event.nextOn ?? event.next_on ?? "").replace(/-/g, "");
    lines.push("BEGIN:VEVENT");
    lines.push(`UID:${icsText(event.uid ?? `${event.kind}-${index}-${petName}`)}@animal-pet.local`);
    lines.push(`DTSTAMP:${stampUtc(stamp)}`);
    lines.push(`DTSTART;VALUE=DATE:${day}`);
    lines.push(`SUMMARY:${icsText(event.title)}`);
    if (event.rrule) lines.push(`RRULE:${event.rrule}`);
    lines.push("END:VEVENT");
  });
  lines.push("END:VCALENDAR");
  return `${lines.join("\r\n")}\r\n`;
}
