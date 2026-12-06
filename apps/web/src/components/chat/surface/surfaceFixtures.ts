import type { ChatSuggestionDto, ChatSurfaceDto } from "@/lib/contracts";
import type { ChatItem } from "../chatModel";
import type { ChatActionRequest, ChatActionResponse } from "./surfaceApi";
import { defaultResolvedLabel } from "./surfaceModel";

// V4-WIRE: Contract fixtures mirroring be1's A2UI-lite schema and exact data-model keys
// (`slot`, `portion_0`, `portion_1`, `outing_time`). Used in `?a2uiPreview=1` and when
// `/api/pets/[id]/chat/action` returns 404 before be1 lands.

export const SAJU_PREVIEW_SURFACE: ChatSurfaceDto = {
  version: "a2ui-lite/1",
  surfaceId: "v4w-saju-today",
  root: "card",
  components: [
    { id: "card", type: "Card", tone: "saju", children: ["col"] },
    {
      id: "col",
      type: "Column",
      gap: "s",
      children: ["caption", "title", "body", "stats", "div", "chips"],
    },
    { id: "caption", type: "Text", style: "caption", text: "오늘의 기운 · 병오일" },
    { id: "title", type: "Text", style: "title", text: "마음이 차분하게 모이는 날" },
    {
      id: "body",
      type: "Text",
      style: "body",
      text: "오전엔 정리하기 좋고, 오후엔 사람 만나는 일이 부드럽게 풀려.",
    },
    { id: "stats", type: "Row", gap: "s", children: ["stat_kw", "stat_good", "stat_caution"] },
    { id: "stat_kw", type: "Stat", label: "키워드", value: "정리 · 집중", hint: "식신 기운" },
    { id: "stat_good", type: "Stat", label: "잘 맞는 일", value: "밀린 메모" },
    { id: "stat_caution", type: "Stat", label: "조심할 것", value: "늦은 카페인" },
    { id: "div", type: "Divider" },
    {
      id: "chips",
      type: "Chips",
      options: [
        { label: "오늘", action: { name: "show_day", context: { offset: 0 } } },
        { label: "내일", action: { name: "show_day", context: { offset: 1 } } },
        {
          label: "조심할 것",
          action: { name: "send_message", context: { text: "오늘 조심할 거 더 알려줘" } },
        },
        { label: "자세히", action: { name: "open_sheet", context: { sheet: "saju", tab: "today" } } },
      ],
    },
  ],
  resolved: null,
};

export const WEATHER_PREVIEW_SURFACE: ChatSurfaceDto = {
  version: "a2ui-lite/1",
  surfaceId: "v4w-weather-outing",
  root: "card",
  data: { outing_time: "08:30" },
  components: [
    { id: "card", type: "Card", tone: "weather", children: ["col"] },
    {
      id: "col",
      type: "Column",
      gap: "s",
      children: ["caption", "title", "timeline", "stats", "div", "outing_pick", "save_btn", "chips"],
    },
    { id: "caption", type: "Text", style: "caption", text: "서울 성수동 · 지금 11° 흐림" },
    { id: "title", type: "Text", style: "emphasis", text: "오후 6시쯤 비 예보가 있어. 작은 우산 챙겨!" },
    {
      id: "timeline",
      type: "Timeline",
      items: [
        { time: "12시", label: "13° · 10%", icon: "partlyCloudy" },
        { time: "15시", label: "14° · 20%", icon: "cloud" },
        { time: "18시", label: "11° · 70%", icon: "rain", emphasis: true },
        { time: "21시", label: "8° · 60%", icon: "drizzle" },
        { time: "00시", label: "6° · 10%", icon: "moon" },
      ],
    },
    { id: "stats", type: "Row", gap: "s", children: ["stat_temp", "stat_coat"] },
    { id: "stat_temp", type: "Stat", label: "오늘 기온", value: "5° / 14°", hint: "일교차 9°" },
    { id: "stat_coat", type: "Stat", label: "옷차림", value: "가벼운 코트", hint: "저녁엔 쌀쌀" },
    { id: "div", type: "Divider" },
    {
      id: "outing_pick",
      type: "ChoicePicker",
      bind: "outing_time",
      label: "외출 시간 우산 알림",
      options: [
        { value: "08:00", label: "08:00" },
        { value: "08:30", label: "08:30" },
        { value: "09:00", label: "09:00" },
        { value: "18:00", label: "18:00" },
      ],
    },
    {
      id: "save_btn",
      type: "Button",
      label: "외출 시간 우산 알림 맞추기",
      variant: "primary",
      action: { name: "set_outing_time", context: {} },
    },
    {
      id: "chips",
      type: "Chips",
      options: [
        { label: "내일은?", action: { name: "send_message", context: { text: "내일 날씨는 어때?" } } },
        { label: "뭐 입을까", action: { name: "send_message", context: { text: "지금 뭐 입을까?" } } },
        { label: "미세먼지", action: { name: "send_message", context: { text: "오늘 미세먼지 괜찮아?" } } },
      ],
    },
  ],
  resolved: null,
};

export const MEAL_DRAFT_PREVIEW_SURFACE: ChatSurfaceDto = {
  version: "a2ui-lite/1",
  surfaceId: "v4w-meal-draft",
  root: "card",
  data: { slot: "lunch", portion_0: 1, portion_1: 1, memo: "" },
  components: [
    { id: "card", type: "Card", tone: "meal", children: ["col"] },
    {
      id: "col",
      type: "Column",
      gap: "s",
      children: ["caption", "title", "slot_picker", "step_0", "step_1", "memo_field", "actions"],
    },
    { id: "caption", type: "Text", style: "caption", text: "방금 올린 식단 초안" },
    { id: "title", type: "Text", style: "emphasis", text: "김치볶음밥이랑 계란후라이 맞지?" },
    {
      id: "slot_picker",
      type: "ChoicePicker",
      bind: "slot",
      label: "언제 먹었어?",
      options: [
        { value: "breakfast", label: "아침" },
        { value: "lunch", label: "점심" },
        { value: "dinner", label: "저녁" },
        { value: "snack", label: "간식" },
      ],
    },
    {
      id: "step_0",
      type: "Stepper",
      bind: "portion_0",
      label: "김치볶음밥",
      min: 0.5,
      max: 2,
      step: 0.5,
      unit: "인분",
    },
    {
      id: "step_1",
      type: "Stepper",
      bind: "portion_1",
      label: "계란후라이",
      min: 0.5,
      max: 2,
      step: 0.5,
      unit: "개",
    },
    {
      id: "memo_field",
      type: "TextField",
      bind: "memo",
      label: "짧은 메모",
      placeholder: "예: 반만 먹고 물이랑 함께",
    },
    {
      id: "actions",
      type: "Row",
      gap: "s",
      children: ["btn_save", "btn_edit", "btn_water"],
    },
    {
      id: "btn_save",
      type: "Button",
      label: "저장",
      variant: "primary",
      action: { name: "submit", context: { formId: "meal_draft" } },
    },
    {
      id: "btn_edit",
      type: "Button",
      label: "고치기",
      variant: "secondary",
      action: { name: "open_sheet", context: { sheet: "meal" } },
    },
    {
      id: "btn_water",
      type: "Button",
      label: "물 +1잔",
      variant: "secondary",
      action: { name: "log_water", context: {} },
    },
  ],
  resolved: null,
};

export const COMMITMENT_PREVIEW_SURFACE: ChatSurfaceDto = {
  version: "a2ui-lite/1",
  surfaceId: "v4w-commitment-1",
  root: "card",
  data: { remind_at: ["lunch", "evening"] },
  components: [
    { id: "card", type: "Card", tone: "neutral", children: ["col"] },
    {
      id: "col",
      type: "Column",
      gap: "s",
      children: ["title", "body", "meter", "remind_pick", "actions"],
    },
    { id: "title", type: "Text", style: "title", text: "점심 먹고 물 한 잔 마시기" },
    { id: "body", type: "Text", style: "body", text: "오늘 12:30 ~ 14:00 사이에 가볍게 챙겨 보자." },
    { id: "meter", type: "Meter", label: "이번 주 3번 중 2번", value: 0.67, tone: "good" },
    {
      id: "remind_pick",
      type: "ChoicePicker",
      bind: "remind_at",
      multiple: true,
      label: "언제 알려줄까?",
      options: [
        { value: "morning", label: "오전" },
        { value: "lunch", label: "점심" },
        { value: "evening", label: "저녁" },
      ],
    },
    { id: "actions", type: "Row", gap: "s", children: ["b_yes", "b_snooze", "b_no"] },
    {
      id: "b_yes",
      type: "Button",
      label: "할래",
      variant: "primary",
      action: { name: "commitment", context: { id: 1, action: "accept" } },
    },
    {
      id: "b_snooze",
      type: "Button",
      label: "조금 미루기",
      variant: "secondary",
      action: { name: "commitment", context: { id: 1, action: "snooze" } },
    },
    {
      id: "b_no",
      type: "Button",
      label: "안 할래",
      variant: "secondary",
      action: { name: "commitment", context: { id: 1, action: "cancel" } },
    },
  ],
  resolved: null,
};

export const RESOLVED_PREVIEW_SURFACE: ChatSurfaceDto = {
  version: "a2ui-lite/1",
  surfaceId: "v4w-resolved-example",
  root: "card",
  components: [
    { id: "card", type: "Card", tone: "meal", children: ["col"] },
    { id: "col", type: "Column", gap: "s", children: ["title", "stats", "btn"] },
    { id: "title", type: "Text", style: "emphasis", text: "아침 · 그릭요거트 & 바나나" },
    { id: "stats", type: "Row", gap: "s", children: ["s1", "s2"] },
    { id: "s1", type: "Stat", label: "인분", value: "1인분" },
    { id: "s2", type: "Stat", label: "물", value: "+1잔" },
    {
      id: "btn",
      type: "Button",
      label: "저장",
      variant: "primary",
      action: { name: "submit", context: { formId: "meal_draft" } },
    },
  ],
  resolved: { label: "저장했어요", at: "2026-12-06T00:30:00.000Z" },
};

export const PREVIEW_SUGGESTIONS: ChatSuggestionDto[] = [
  { label: "오늘 우산 챙길까", action: { name: "send_message", context: { text: "오늘 우산 챙길까?" } } },
  { label: "물 한 잔 마셨어", action: { name: "log_water", context: {} } },
  { label: "날씨 자세히", action: { name: "open_sheet", context: { sheet: "weather" } } },
];

export function buildPreviewThreadItems(now = new Date()): {
  items: ChatItem[];
  suggestions: ChatSuggestionDto[];
} {
  const base = now.getTime();
  const ts = (offsetMin: number) => new Date(base - offsetMin * 60_000).toISOString();

  const items: ChatItem[] = [
    {
      key: "prev-legacy",
      id: 901,
      role: "pet",
      text: "예전 대화에서 본 오늘의 기운 카드도 그대로 남아 있어.",
      createdAt: ts(45),
      isProactive: false,
      attachment: {
        kind: "saju",
        headline: "차분히 정리하기 좋은 날",
        summary: "무리한 확장보다 지금 손에 쥔 일을 마무리하면 편안해져.",
        fortune: null,
      },
    },
    {
      key: "prev-saju",
      id: 902,
      role: "pet",
      text: "오늘 기운 먼저 정리해 봤어.",
      createdAt: ts(30),
      isProactive: false,
      surface: SAJU_PREVIEW_SURFACE,
    },
    {
      key: "prev-weather",
      id: 903,
      role: "pet",
      text: "저녁쯤 빗방울 떨어질 것 같더라. 나가는 시간 정해 둘래?",
      createdAt: ts(20),
      isProactive: true,
      reason: "오후 강수 확률 70% 예보",
      reasonSource: "agent",
      surface: WEATHER_PREVIEW_SURFACE,
    },
    {
      key: "prev-meal",
      id: 904,
      role: "pet",
      text: "아까 사진에서 음식 골라 뒀어. 인분 수 맞으면 바로 저장하자!",
      createdAt: ts(10),
      isProactive: false,
      surface: MEAL_DRAFT_PREVIEW_SURFACE,
    },
    {
      key: "prev-resolved",
      id: 905,
      role: "pet",
      text: "아침에 남긴 기록은 이렇게 정리돼.",
      createdAt: ts(5),
      isProactive: false,
      surface: RESOLVED_PREVIEW_SURFACE,
    },
    {
      key: "prev-commit",
      id: 906,
      role: "pet",
      text: "점심 뒤에 물 한 잔, 오늘도 같이 챙겨 볼까?",
      createdAt: ts(1),
      isProactive: false,
      surface: COMMITMENT_PREVIEW_SURFACE,
      suggestions: PREVIEW_SUGGESTIONS,
    },
  ];

  return { items, suggestions: PREVIEW_SUGGESTIONS };
}

/** V4-WIRE mock response for POST /api/pets/[id]/chat/action when previewing or hitting 404. */
export function simulateWireAction(
  req: ChatActionRequest,
  sourceSurface?: ChatSurfaceDto | null
): ChatActionResponse {
  const at = new Date().toISOString();
  const label = defaultResolvedLabel(req.action);
  const resolvedMeta = { label, at };
  const resolvedSource: ChatSurfaceDto | null =
    sourceSurface && req.surfaceId
      ? {
          ...sourceSurface,
          data: { ...(sourceSurface.data ?? {}), ...(req.data ?? {}) },
          resolved: resolvedMeta,
        }
      : null;
  const sourceFields = resolvedSource
    ? { sourceSurface: resolvedSource }
    : { sourceSurface: null, sourceResolved: resolvedMeta };

  if (req.action.name === "set_outing_time") {
    const t = String(req.data?.outing_time ?? req.action.context?.time ?? "08:30");
    return {
      ok: true,
      messageId: Date.now(),
      reply: `알겠어! ${t} 전에 비 오면 미리 알려 줄게.`,
      replyParts: [`알겠어! ${t} 전에 비 오면 미리 알려 줄게.`],
      ...sourceFields,
      suggestions: [
        { label: "내일 날씨도 봐 줘", action: { name: "send_message", context: { text: "내일 날씨 어때?" } } },
        { label: "날씨 시트 열기", action: { name: "open_sheet", context: { sheet: "weather" } } },
      ],
    };
  }

  if (req.action.name === "log_water") {
    return {
      ok: true,
      messageId: Date.now(),
      reply: "물 한 잔 기록했어. 꿀꺽!",
      replyParts: ["물 한 잔 기록했어. 꿀꺽!"],
      ...sourceFields,
      suggestions: [
        { label: "오늘 식단 보기", action: { name: "open_sheet", context: { sheet: "meal" } } },
      ],
    };
  }

  if (req.action.name === "submit") {
    const p0 = req.data?.portion_0 ?? 1;
    const p1 = req.data?.portion_1 ?? 1;
    return {
      ok: true,
      messageId: Date.now(),
      reply: `잘 먹었네! 김치볶음밥 ${p0}인분이랑 계란 ${p1}개 저장해 뒀어.`,
      replyParts: [`잘 먹었네! 김치볶음밥 ${p0}인분이랑 계란 ${p1}개 저장해 뒀어.`],
      ...sourceFields,
      suggestions: [
        { label: "물 한 잔 더", action: { name: "log_water", context: {} } },
        { label: "식단 기록 열기", action: { name: "open_sheet", context: { sheet: "meal" } } },
      ],
    };
  }

  if (req.action.name === "commitment") {
    const act = String(req.action.context?.action ?? "accept");
    const reply =
      act === "accept"
        ? "좋아! 시간 맞춰 살짝 깨워 줄게."
        : act === "snooze"
          ? "응, 조금 이따 다시 물어볼게."
          : "알겠어, 이번 약속은 접어 둘게.";
    return {
      ok: true,
      messageId: Date.now(),
      reply,
      replyParts: [reply],
      ...sourceFields,
      suggestions: PREVIEW_SUGGESTIONS.slice(0, 2),
    };
  }

  if (req.action.name === "show_day") {
    const offset = Number(req.action.context?.offset ?? 0);
    return {
      ok: true,
      messageId: Date.now(),
      reply: offset === 1 ? "내일은 조금 더 가볍고 경쾌한 흐름이야." : "오늘은 차분히 정리하기 좋은 날이야.",
      replyParts: [offset === 1 ? "내일은 조금 더 가볍고 경쾌한 흐름이야." : "오늘은 차분히 정리하기 좋은 날이야."],
      suggestions: [
        { label: "조심할 것", action: { name: "send_message", context: { text: "조심할 것 알려줘" } } },
        { label: "사주 자세히", action: { name: "open_sheet", context: { sheet: "saju", tab: "today" } } },
      ],
    };
  }

  return {
    ok: true,
    messageId: Date.now(),
    reply: "응, 바로 챙겨 뒀어.",
    replyParts: ["응, 바로 챙겨 뒀어."],
    ...sourceFields,
  };
}
