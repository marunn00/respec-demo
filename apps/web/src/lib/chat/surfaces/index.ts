import type { ChatActionDto, ChatComponentDto, ChatSuggestionDto, ChatSurfaceDto, CommitmentDto } from "../../contracts";
import type { DailyFortuneSummary } from "../../sajuMeta";
import type { MealDraft } from "../../meal/ai";
import type { WeatherFacts } from "../../weather/petCopy";
import { conditionKo } from "../../weather/mapping";
import { hoursBetween, todayOf } from "../../weather/service";
import { kstDateKey, kstHHMM } from "../../life/clock";
import { shortOutfit, surfaceDate, surfaceKeyword } from "./format";
import { MEAL_SLOT_LABEL, type MealSlot } from "../../meal/service";

export function makeSurface(id: string, tone: "saju" | "weather" | "meal" | "neutral", components: ChatComponentDto[], data?: ChatSurfaceDto["data"]): ChatSurfaceDto {
  const nested = new Set(components.flatMap(c => "children" in c ? c.children : []));
  return { version: "a2ui-lite/1", surfaceId: id, root: "card", components: [{ id: "card", type: "Card", tone, children: components.filter(c => !nested.has(c.id)).map(c => c.id) }, ...components], ...(data ? { data } : {}), resolved: null };
}
function buttons(items: { id: string; label: string; action: ChatActionDto; primary?: boolean }[]): ChatComponentDto[] {
  return [{ id: "actions", type: "Row", children: items.map(b => b.id), gap: "s" }, ...items.map(b => ({ id: b.id, type: "Button" as const, label: b.label, action: b.action, variant: b.primary ? "primary" as const : "secondary" as const }))];
}

export function sajuSurface(input: { id: string; fortune: DailyFortuneSummary; focus: string; caution: string; offset: number; mode?: "today" | "caution" }): ChatSurfaceDto {
  const f = input.fortune;
  const day = input.offset === 1 ? "내일" : input.offset === 2 ? "모레" : "오늘";
  const dated = input.offset < 0 || input.offset > 2;
  return makeSurface(input.id, "saju", [
    { id: "title", type: "Text", style: "title", text: surfaceDate(f.date, "long") },
    { id: "pillar", type: "Text", style: "caption", text: `${f.dayPillar}일` },
    { id: "theme", type: "Stat", label: "키워드", value: surfaceKeyword(f.theme) },
    { id: "focus", type: "Stat", label: "잘 맞는 일", value: input.focus },
    { id: "caution", type: "Stat", label: "조심할 것", value: input.caution },
    { id: "nav", type: "Chips", options: [
      ...(input.offset !== 0 ? [{ label: "오늘", action: { name: "show_day", context: { offset: 0 } } }] : []),
      ...(input.offset !== 1 ? [{ label: "내일", action: { name: "show_day", context: { offset: 1 } } }] : []),
      { label: "조심할 것", action: dated ? { name: "show_date", context: { date: f.date, mode: "caution" } } : { name: "send_message", context: { text: `${day} 조심할 것 알려줘` } } },
      { label: "자세히", action: dated ? { name: "show_date", context: { date: f.date, mode: "detail" } } : { name: "send_message", context: { text: `${day} 운세 자세히 풀어줘` } } },
    ].slice(0, 3) },
  ], { date: f.date, offset: input.offset, mode: input.mode ?? "today" });
}

export function weatherSurface(id: string, f: WeatherFacts, at: Date): ChatSurfaceDto {
  const b = f.bundle;
  const day = todayOf(b, at);
  const hours = hoursBetween(b, at, new Date(at.getTime() + 12 * 3600_000)).filter((_, i) => i % 3 === 0);
  const parts: ChatComponentDto[] = [
    { id: "title", type: "Text", style: "title", text: `${f.locationName}, 지금 ${Math.round(b.current.temperatureC)}° ${conditionKo(b.current.condition)}` },
    { id: "now", type: "Stat", label: conditionKo(b.current.condition), value: `${b.current.temperatureC}°C` },
  ];
  if (hours.length) parts.push({ id: "hours", type: "Timeline", items: hours.map(h => ({ time: kstHHMM(new Date(h.at)), label: `${h.temperatureC}도에 비 ${h.precipitationProbability}%`, emphasis: h.precipitationProbability >= 60 })) });
  if (day) parts.push({ id: "range", type: "Stat", label: "최저/최고", value: `${day.minC}~${day.maxC}°` });
  parts.push({ id: "outfit", type: "Stat", label: "옷차림", value: shortOutfit(day?.minC ?? b.current.temperatureC, day?.maxC ?? b.current.temperatureC) });
  if (f.stale) parts.push({ id: "stale", type: "Text", style: "caption", text: "지난 예보예요" });
  parts.push(...buttons([{ id: "outing", label: "외출 시간", action: { name: "set_outing_time" } }]));
  return makeSurface(id, "weather", parts);
}

export function outingSurface(id: string, f: WeatherFacts | null, _at: Date): ChatSurfaceDto {
  return makeSurface(id, "weather", [
    { id: "time", type: "TimeField", bind: "outing_time", label: "외출 시간", stepMinutes: 10 },
    { id: "save", type: "Button", label: "시간 저장", variant: "primary", action: { name: "set_outing_time" } },
  ], { outing_time: f?.outingTime ?? null });
}

export function mealDraftSurface(id: string, draft: MealDraft, opts: { minor: boolean; showKcal: boolean; petId: number; defaultSlot?: string }): ChatSurfaceDto {
  const data: NonNullable<ChatSurfaceDto["data"]> = { slot: draft.slot ?? opts.defaultSlot ?? null };
  const slot = draft.slot ?? opts.defaultSlot;
  const parts: ChatComponentDto[] = [{ id: "title", type: "Text", style: "title", text: `${slot ? MEAL_SLOT_LABEL[slot as MealSlot] ?? "식사" : "식사"} 기록 초안` }];
  for (const [i, item] of draft.items.entries()) {
    data[`portion_${i}`] = item.portion;
    parts.push({ id: `food_${i}`, type: "Stepper", bind: `portion_${i}`, min: .5, max: 2, step: .5, label: item.name, unit: "인분" });
    if (!opts.minor && opts.showKcal) parts.push({ id: `energy_${i}`, type: "Stat", label: "열량", value: `${Math.round(item.per1.kcal * item.portion)} kcal` });
  }
  if (draft.unmatched.length) parts.push({ id: "unknown", type: "Text", style: "caption", text: `${draft.unmatched.join(", ")}은 직접 골라 주세요` });
  parts.push({ id: "slot", type: "ChoicePicker", bind: "slot", label: "끼니", options: [{ value: "breakfast", label: "아침" }, { value: "lunch", label: "점심" }, { value: "dinner", label: "저녁" }, { value: "snack", label: "간식" }] });
  parts.push(...buttons([
    ...(draft.items.length ? [{ id: "save", label: "저장", primary: true, action: { name: "submit", context: { formId: "meal_draft" } } }] : []),
    { id: "fix", label: "고치기", action: { name: "open_sheet", context: { sheet: "meal", petId: opts.petId, mode: "edit" } } },
    { id: "water", label: "+1잔", action: { name: "log_water" } },
  ]));
  return makeSurface(id, "meal", parts, data);
}

/** Before setup, one clear way forward instead of a dead-end reply (audit P0). */
export function mealSetupSurface(id: string, petId: number): ChatSurfaceDto {
  return makeSurface(id, "meal", [
    { id: "title", type: "Text", style: "title", text: "식단 설정" },
    { id: "hint", type: "Text", style: "body", text: "키와 활동량만 알려 주면 바로 기록할 수 있어요" },
    ...buttons([{ id: "setup", label: "설정하기", primary: true, action: { name: "open_sheet", context: { sheet: "meal", mode: "setup", petId } } }]),
  ]);
}

export function mealEntrySurface(id: string, petId: number, slot?: string): ChatSurfaceDto {
  return makeSurface(id, "meal", [{ id: "title", type: "Text", style: "title", text: "식사 기록" }, ...buttons([{ id: "entry", label: "식사 남기기", primary: true, action: { name: "open_sheet", context: { sheet: "meal", petId, mode: "record", slot: slot ?? null } } }, { id: "water", label: "+1잔", action: { name: "log_water" } }])]);
}

export function commitmentSurface(id: string, c: CommitmentDto): ChatSurfaceDto {
  const parts: ChatComponentDto[] = [
    { id: "title", type: "Text", style: "title", text: c.title },
    { id: "period", type: "Text", style: "caption", text: `${surfaceDate(kstDateKey(new Date(c.windowStart)))} ~ ${surfaceDate(kstDateKey(new Date(Date.parse(c.windowEnd) - 1)))}` },
  ];
  if (c.progress && c.status !== "proposed") parts.push({ id: "progress", type: "Stat", label: "함께한 기록", value: `${c.progress.done} / ${c.progress.target}` });
  if (["proposed", "accepted", "running", "waiting"].includes(c.status)) parts.push(...buttons([
    ...(c.status === "proposed" ? [{ id: "accept", label: "할래", primary: true, action: { name: "commitment", context: { id: c.id, action: "accept" } } }] : []),
    { id: "snooze", label: "조금 미루기", action: { name: "commitment", context: { id: c.id, action: "snooze" } } },
    { id: "cancel", label: "안 할래", action: { name: "commitment", context: { id: c.id, action: "cancel" } } },
  ]));
  return makeSurface(id, "neutral", parts);
}

export function contextSuggestions(category: string, intent: string, petId: number): ChatSuggestionDto[] {
  const message = (label: string, text = label): ChatSuggestionDto => ({ label, action: { name: "send_message", context: { text } } });
  if (category === "weather") return [message("내일은?", "내일 날씨 어때?"), message("뭐 입을까?"), message("미세먼지는?")];
  if (["saju", "compat", "love"].includes(category)) return [message("오늘 할 일 하나", "오늘 하면 좋을 일 하나 알려줘"), message("조심할 건?", "오늘 조심할 것 알려줘"), message("내일은?", "내일 운세 어때?")];
  // the room's tool row already has 사진 · 빠른 기록 · +1 물 · 뭐 먹지; chips add what it does not (audit P1)
  if (category === "book") return [
    message("오늘 읽을 분량", "오늘 몇 쪽 읽을까?"),
    message("좋아한 문장", "내가 좋아한 문장 기억해?"),
  ];
  if (category === "exercise") return [message("다 했어!", "오늘 운동 다 했어"), message("오늘 바빠", "오늘은 바빠서 가볍게 할래"), { label: "운동 기록 보기", action: { name: "open_sheet", context: { sheet: "exercise", petId } } }];
  if (category === "meal") return [message(intent === "meal_saved" ? "다음 끼니는?" : "가볍게 먹고 싶어"), { label: "오늘 기록 보기", action: { name: "open_sheet", context: { sheet: "meal", petId } } }];
  return [message("할 일 같이 볼까?", "오늘 할 일 알려줘"), message("잠깐 쉬고 싶어"), message("오늘 다짐 남기기", "오늘 다짐을 기록하고 싶어")];
}
