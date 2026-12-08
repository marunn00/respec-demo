import { prisma } from "../db";
import { now } from "../life/clock";
import type { ChatSuggestionDto } from "../contracts";
import { contextSuggestions } from "./surfaces";

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_SUGGESTIONS = 4;
const SPECIALIZED = new Set(["weather", "saju", "compat", "love", "meal"]);

const message = (label: string, text = label): ChatSuggestionDto => ({
  label,
  action: { name: "send_message", context: { text } },
});

const KEYWORD_FOLLOWUPS: { re: RegExp; chip: ChatSuggestionDto }[] = [
  { re: /시험/, chip: message("시험 공부 계획 짜 줘") },
  { re: /과제|레포트|리포트/, chip: message("과제 어디부터 시작할까?") },
  { re: /회의|미팅/, chip: message("회의 전에 준비할 것 정리해 줘") },
  { re: /집중/, chip: message("집중 잘 되는 시간대 알려 줘") },
  { re: /피곤|졸려|지쳐|힘들/, chip: message("10분만 쉬고 다시 시작할까?") },
];

export async function buildDeadlineSuggestions(input: {
  userId: number;
  petId: number;
  category: string;
  lastUserMessage?: string;
  at?: Date;
}): Promise<ChatSuggestionDto[]> {
  const at = input.at ?? now();
  const fallback = contextSuggestions(input.category, "chat", input.petId);
  const tasks = await prisma.task.findMany({
    where: { petId: input.petId, pet: { userId: input.userId }, status: "todo", dueDate: { not: null, lte: new Date(at.getTime() + 7 * DAY_MS) } },
    select: { dueDate: true, startAt: true },
  });
  const urgent = tasks.some((t) => t.dueDate!.getTime() <= at.getTime() + DAY_MS);
  const unscheduled = tasks.some((t) => !t.startAt);
  const week = tasks.some((t) => t.dueDate!.getTime() > at.getTime() + DAY_MS);

  const live: ChatSuggestionDto[] = [];
  if (urgent) live.push(message("가장 급한 마감 순서 잡자"));
  if (SPECIALIZED.has(input.category)) {
    return dedupe([...live, ...fallback]);
  }
  if (unscheduled) live.push(message("빈 시간에 언제 시작할지 추천해 줘"));
  if (week) live.push(message("이번 주 뭐 해야 돼?"));
  const keyword = KEYWORD_FOLLOWUPS.filter((k) => k.re.test(input.lastUserMessage ?? "")).map((k) => k.chip);
  return dedupe([...live, ...keyword, ...fallback]);
}

function dedupe(chips: ChatSuggestionDto[]): ChatSuggestionDto[] {
  const seen = new Set<string>();
  return chips.filter((c) => !seen.has(c.label) && seen.add(c.label)).slice(0, MAX_SUGGESTIONS);
}
