// Ported from Anita909’s ReSpec reading pet (Anita909/Projects@4d9f44f). See docs/team/anita909/.
import { describe, expect, it } from "vitest";
import type { Observation } from "@/lib/life/agent/observe";
import { collectTriggers, fallbackAction, fallbackAgenda } from "@/lib/life/rules";
import { checkPetText } from "@/lib/life/agent/policy";

function obs(minutes: number, over: Partial<Observation> = {}): Observation {
  const hh = String(Math.floor(minutes / 60)).padStart(2, "0");
  const mm = String(minutes % 60).padStart(2, "0");
  const base = {
    petId: 1, userId: 1, nickname: "t", petName: "토토", category: "book", track: "goal", species: "rabbit", archetype: "",
    minor: false, at: `2026-12-14T${String((Math.floor(minutes / 60) + 15) % 24).padStart(2, "0")}:${mm}:00.000Z`,
    date: "2026-12-14", hhmm: `${hh}:${mm}`, minutes, slot: "evening", quiet: false, mood: 70, energy: 70,
    contactsToday: 0, userContactsToday: 0, caps: { pet: 4, user: 6 }, fired: {}, mutedIntents: {},
    lastContactAt: null, lastAction: null, meal: null, saju: null,
    reading: { title: "어린 왕자", reminderOn: true, reminderTime: "21:00", fromPage: 41, toPage: 60, doneToday: false },
    memories: [], reflections: [], todayMemories: [], recentMessages: [], followups: [], agenda: null,
    lastSeenAt: null, daysAway: 0, newUserMessage: null, triggers: [],
  } as unknown as Observation;
  const o = { ...base, ...over } as Observation;
  o.triggers = collectTriggers(o);
  return o;
}

const has = (o: Observation) => o.triggers.some((t) => t.rule === "reading_reminder");

describe("독서 알림 규칙", () => {
  it("정한 시각이 되면 오늘 분량을 알려 준다", () => {
    const o = obs(21 * 60 + 5);
    expect(has(o)).toBe(true);
    const a = fallbackAction(o);
    expect(a?.text).toContain("41~60쪽");
    expect(a?.text).toContain("사진");
  });
  it("시각 전, 3시간 뒤, 이미 인증한 날, 꺼 둔 경우에는 안 보낸다", () => {
    expect(has(obs(20 * 60 + 59))).toBe(false);
    expect(has(obs(23 * 60 + 59 + 1, { minutes: 24 * 60 } as Partial<Observation>))).toBe(false);
    const r = { title: "어린 왕자", reminderTime: "21:00", fromPage: 41, toPage: 60 };
    expect(has(obs(21 * 60 + 10, { reading: { ...r, reminderOn: true, doneToday: true } }))).toBe(false);
    expect(has(obs(21 * 60 + 10, { reading: { ...r, reminderOn: false, doneToday: false } }))).toBe(false);
  });
  it("하루에 한 번만, 꺼 둔 알림(음소거)은 존중한다", () => {
    expect(has(obs(21 * 60 + 30, { fired: { "reading_reminder:2026-12-14": "2026-12-14T12:00:00.000Z" } }))).toBe(false);
    expect(has(obs(21 * 60 + 30, { mutedIntents: { reading_reminder: "2026-12-20T00:00:00.000Z" } }))).toBe(false);
  });
  it("하루 계획에 독서 알림 시각이 들어간다", () => {
    const items = fallbackAgenda(obs(8 * 60, { reading: { title: "x", reminderOn: true, reminderTime: "20:30", fromPage: 1, toPage: 10, doneToday: false } }));
    expect(items.some((i) => i.rule === "reading_reminder" && i.at === "20:30")).toBe(true);
  });
  it("말풍선 숫자는 오늘 분량 쪽수만 허용", () => {
    const o = obs(21 * 60 + 5);
    expect(checkPetText("오늘은 41~60쪽 읽어 볼까?", o, null).ok).toBe(true);
    expect(checkPetText("오늘은 99쪽까지 읽자!", o, null).ok).toBe(false);
  });
});
