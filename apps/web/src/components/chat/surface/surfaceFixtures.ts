import type { WeatherBundle } from "@/lib/apiClient";
import type { ChatRoomHomeDto, ChatSuggestionDto, ChatSurfaceDto } from "@/lib/contracts";
import { isMealCategory, isSajuCategory, kstHour } from "@/components/home/homeModel";
import { CONDITION_LABEL, conditionIcon, hourlyStrip, tempLabel } from "@/components/weather/weatherModel";
import type { ChatItem } from "../chatModel";
import type { ChatActionRequest, ChatActionResponse } from "./surfaceApi";
import type { FoodSearchItem } from "./roomHomeApi";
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

export function buildPreviewThreadItems(
  now = new Date(),
  petCategory?: string
): {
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

  if (petCategory && isMealCategory(petCategory)) {
    return {
      items: [items[4], items[3], items[5]],
      suggestions: [
        { label: "물 한 잔 마셨어", action: { name: "log_water", context: {} } },
        { label: "식단 자세히", action: { name: "open_sheet", context: { sheet: "meal" } } },
      ],
    };
  }
  if (petCategory === "weather") {
    return {
      items: [items[2]],
      suggestions: PREVIEW_SUGGESTIONS,
    };
  }
  if (petCategory && isSajuCategory(petCategory)) {
    return {
      items: [items[0], items[1]],
      suggestions: [
        { label: "내일 기운도 보기", action: { name: "show_day", context: { offset: 1 } } },
        { label: "사주 자세히", action: { name: "open_sheet", context: { sheet: "saju", tab: "today" } } },
      ],
    };
  }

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
    const isHome = Boolean(req.surfaceId?.startsWith("home:"));
    const nextHome = isHome ? buildPreviewRoomHome({ category: "weather" }) : undefined;
    if (nextHome) {
      nextHome.board.components = nextHome.board.components.map((c) =>
        c.id === "w_outing" && c.type === "Stat" ? { ...c, value: t } : c
      );
    }
    return {
      ok: true,
      messageId: Date.now(),
      reply: `알겠어! ${t}쯤 비 확률 70%라 작은 우산 챙기면 좋겠어.`,
      replyParts: [`알겠어! ${t}쯤 비 확률 70%라 작은 우산 챙기면 좋겠어.`],
      sourceSurfaceId: req.surfaceId ?? null,
      ...sourceFields,
      ...(nextHome ? { home: nextHome } : {}),
      suggestions: [
        { label: "내일 날씨도 봐 줘", action: { name: "send_message", context: { text: "내일 날씨 어때?" } } },
        { label: "날씨 시트 열기", action: { name: "open_sheet", context: { sheet: "weather" } } },
      ],
    };
  }

  if (req.action.name === "log_water") {
    const isHome = Boolean(req.surfaceId?.startsWith("home:"));
    const nextHome = isHome ? buildPreviewRoomHome({ category: "meal", minor: true }) : undefined;
    if (nextHome) {
      nextHome.board.components = nextHome.board.components.map((c) =>
        c.type === "Cups" ? { ...c, filled: Math.min(c.total, c.filled + 1) } : c
      );
    }
    return {
      ok: true,
      messageId: Date.now(),
      reply: "물 한 잔 기록했어. 꿀꺽!",
      replyParts: ["물 한 잔 기록했어. 꿀꺽!"],
      sourceSurfaceId: req.surfaceId ?? null,
      ...sourceFields,
      ...(nextHome ? { home: nextHome } : {}),
      suggestions: [
        { label: "오늘 식단 보기", action: { name: "open_sheet", context: { sheet: "meal" } } },
      ],
    };
  }

  if (req.action.name === "log_meal_quick" && req.action.context?.stage === "draft") {
    const rawFoods = Array.isArray(req.data?.foods)
      ? req.data.foods.map(String).filter(Boolean)
      : typeof req.data?.foods === "string" && req.data.foods
        ? [req.data.foods]
        : ["kimchi_fried_rice"];
    const foods = rawFoods.length > 0 ? rawFoods : ["kimchi_fried_rice"];
    const slot = typeof req.data?.slot === "string" ? req.data.slot : "lunch";
    const initialData: Record<string, string | number | string[]> = { slot, foods };
    const childIds: string[] = [];
    const stepComponents: ChatSurfaceDto["components"] = [];
    foods.forEach((code, idx) => {
      const labelFood = WIRE_FOODS.find((f) => f.code === code)?.name ?? code;
      const key = `portion_${idx}`;
      initialData[key] = 1;
      const cid = `qm_step_${idx}`;
      childIds.push(cid);
      stepComponents.push({
        id: cid,
        type: "Stepper",
        bind: key,
        label: labelFood,
        min: 0.5,
        max: 2,
        step: 0.5,
        unit: "인분",
      });
    });
    const draftSurface: ChatSurfaceDto = {
      version: "a2ui-lite/1",
      surfaceId: `home:8:log_meal_quick_draft:${Date.now()}`,
      root: "qm_card",
      data: initialData,
      components: [
        { id: "qm_card", type: "Card", tone: "meal", children: ["qm_col"] },
        {
          id: "qm_col",
          type: "Column",
          gap: "s",
          children: ["qm_title", ...childIds, "qm_slot", "qm_save"],
        },
        { id: "qm_title", type: "Text", style: "emphasis", text: "양만 맞추면 바로 기록돼!" },
        ...stepComponents,
        {
          id: "qm_slot",
          type: "ChoicePicker",
          bind: "slot",
          label: "끼니",
          options: [
            { value: "breakfast", label: "아침" },
            { value: "lunch", label: "점심" },
            { value: "dinner", label: "저녁" },
            { value: "snack", label: "간식" },
          ],
        },
        {
          id: "qm_save",
          type: "Button",
          label: "식단 저장",
          variant: "primary",
          action: { name: "log_meal_quick", context: { stage: "save", foods } },
        },
      ],
    };
    return {
      ok: true,
      messageId: Date.now(),
      reply: "양을 고르고 저장 눌러 줘!",
      replyParts: ["양을 고르고 저장 눌러 줘!"],
      sourceSurface: null,
      sourceSurfaceId: req.surfaceId ?? null,
      sourceResolved: resolvedMeta,
      surface: draftSurface,
    };
  }

  if (req.action.name === "log_meal_quick" || req.action.name === "quick_meal" || req.action.name === "submit") {
    const foods = Array.isArray(req.data?.foods)
      ? req.data.foods.map(String)
      : Array.isArray(req.action.context?.foods)
        ? (req.action.context.foods as unknown[]).map(String)
        : typeof req.data?.foods === "string" && req.data.foods
          ? [req.data.foods]
          : [];
    const p0 = req.data?.portion_0 ?? 1;
    const p1 = req.data?.portion_1 ?? 1;
    const firstFoodName = foods.length
      ? WIRE_FOODS.find((f) => f.code === foods[0])?.name ?? foods[0]
      : "김치볶음밥";
    const foodDesc = foods.length
      ? `${firstFoodName}${foods.length > 1 ? ` 외 ${foods.length - 1}개` : ""} (${p0}인분)`
      : `김치볶음밥 ${p0}인분이랑 계란 ${p1}개`;
    const slot = typeof req.data?.slot === "string" ? req.data.slot : "lunch";
    const nextHome = buildPreviewRoomHome({ category: "meal", minor: true });
    nextHome.board.components = nextHome.board.components.map((c) =>
      c.type === "Slots"
        ? {
            ...c,
            items: c.items.map((it) =>
              (slot === "lunch" && it.label === "점심") ||
              (slot === "dinner" && it.label === "저녁") ||
              (slot === "snack" && it.label === "간식") ||
              (slot === "breakfast" && it.label === "아침")
                ? { ...it, state: "done" as const, caption: firstFoodName }
                : it
            ),
          }
        : c
    );
    return {
      ok: true,
      messageId: Date.now(),
      reply: `잘 먹었네! ${foodDesc} 기록해 뒀어.`,
      replyParts: [`잘 먹었네! ${foodDesc} 기록해 뒀어.`],
      sourceSurfaceId: req.surfaceId ?? null,
      sourceResolved: resolvedMeta,
      ...sourceFields,
      home: nextHome,
      suggestions: [
        { label: "물 한 잔 더", action: { name: "log_water", context: {} } },
        { label: "식단 기록 열기", action: { name: "open_sheet", context: { sheet: "meal" } } },
      ],
    };
  }

  if (req.action.name === "date_fortune") {
    const d = String(req.data?.date ?? req.action.context?.date ?? "오늘");
    return {
      ok: true,
      messageId: Date.now(),
      reply: `${d}은 중심을 잡고 차분히 풀어가면 좋은 기운이 들어와.`,
      replyParts: [`${d}은 중심을 잡고 차분히 풀어가면 좋은 기운이 들어와.`],
      ...sourceFields,
      suggestions: [
        { label: "사주 자세히", action: { name: "open_sheet", context: { sheet: "saju", tab: "today" } } },
      ],
    };
  }

  if (req.action.name === "compat_reading") {
    const name = String(req.data?.target_name ?? "").trim() || "그 사람";
    return {
      ok: true,
      messageId: Date.now(),
      reply: `${name}과는 서로 템포만 맞추면 대화가 꽤 잘 통하는 흐름이야.`,
      replyParts: [`${name}과는 서로 템포만 맞추면 대화가 꽤 잘 통하는 흐름이야.`],
      ...sourceFields,
      suggestions: [
        { label: "궁합 표 보기", action: { name: "open_sheet", context: { sheet: "saju", tab: "compat" } } },
      ],
    };
  }

  if (req.action.name === "worry_topic") {
    const topicLabel: Record<string, string> = { work: "일", study: "공부", relation: "관계", money: "돈" };
    const t = topicLabel[String(req.data?.topic ?? "")] ?? "고민";
    return {
      ok: true,
      messageId: Date.now(),
      reply: `${t} 쪽 기운은 무리해서 밀어붙이기보다 한 박자 쉬어 가는 편이 유리해.`,
      replyParts: [`${t} 쪽 기운은 무리해서 밀어붙이기보다 한 박자 쉬어 가는 편이 유리해.`],
      ...sourceFields,
    };
  }

  if (req.action.name === "set_city") {
    const city = String(req.data?.city ?? "서울");
    return {
      ok: true,
      messageId: Date.now(),
      reply: `${city} 날씨 기준으로 바꿔 둘게!`,
      replyParts: [`${city} 날씨 기준으로 바꿔 둘게!`],
      ...sourceFields,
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
    const labelDay = String(req.action.context?.label ?? (offset === 1 ? "내일" : offset === -1 ? "어제" : "오늘"));
    return {
      ok: true,
      messageId: Date.now(),
      reply:
        offset === 1
          ? `${labelDay}은 조금 더 가볍고 경쾌한 흐름이야.`
          : offset === -1
            ? `${labelDay} 기운을 다시 정리해 봤어. 흐름이 꽤 안정적이었네.`
            : `${labelDay}은 차분히 정리하기 좋은 날이야.`,
      replyParts: [
        offset === 1
          ? `${labelDay}은 조금 더 가볍고 경쾌한 흐름이야.`
          : offset === -1
            ? `${labelDay} 기운을 다시 정리해 봤어. 흐름이 꽤 안정적이었네.`
            : `${labelDay}은 차분히 정리하기 좋은 날이야.`,
      ],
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

// V4-WIRE: Local food catalog fallback before GET /api/foods/search lands.
export const WIRE_FOODS: FoodSearchItem[] = [
  { code: "kimchi_fried_rice", name: "김치볶음밥", servingLabel: "1그릇 320g" },
  { code: "kimbap", name: "김밥", servingLabel: "1줄 250g" },
  { code: "bibimbap", name: "비빔밥", servingLabel: "1그릇 350g" },
  { code: "boiled_egg", name: "삶은 달걀", servingLabel: "1개 50g" },
  { code: "greek_yogurt", name: "그릭요거트", servingLabel: "1컵 150g" },
  { code: "chicken_salad", name: "닭가슴살 샐러드", servingLabel: "1볼 240g" },
  { code: "miso_soup", name: "된장국", servingLabel: "1그릇 220g" },
  { code: "banana", name: "바나나", servingLabel: "1개 110g" },
];

export function searchWireFoods(query: string): FoodSearchItem[] {
  const q = query.trim().toLowerCase();
  if (!q) return WIRE_FOODS.slice(0, 6);
  return WIRE_FOODS.filter(
    (f) => f.name.toLowerCase().includes(q) || f.code.toLowerCase().includes(q)
  );
}

/**
 * V4-WIRE v4.3 room board & tool tray builder (used in preview or HTTP 404 before be1 lands).
 * Strictly omits kcal/weight for minors.
 */
export function buildPreviewRoomHome({
  category,
  minor = true,
  weather = null,
  now = new Date(),
}: {
  category?: string;
  minor?: boolean;
  weather?: WeatherBundle | null;
  now?: Date;
}): ChatRoomHomeDto {
  const hour = kstHour(now);
  const currentSlot = hour < 10 ? "breakfast" : hour < 15 ? "lunch" : hour < 21 ? "dinner" : "snack";

  if (category && isMealCategory(category)) {
    const boardChildren = ["m_slots", "m_cups"];
    const extraComps: ChatSurfaceDto["components"] = [];
    if (!minor) {
      boardChildren.push("m_adult_stat");
      extraComps.push({
        id: "m_adult_stat",
        type: "Stat",
        label: "남은 섭취",
        value: "740 kcal",
        hint: "균형 식단 목표",
      });
    }

    return {
      board: {
        version: "a2ui-lite/1",
        surfaceId: "home:8:board:preview",
        root: "b_card",
        components: [
          { id: "b_card", type: "Card", tone: "meal", children: ["b_col"] },
          { id: "b_col", type: "Column", gap: "s", children: boardChildren },
          {
            id: "m_slots",
            type: "Slots",
            items: [
              {
                label: "아침",
                state: "done",
                caption: "요거트",
                action: { name: "open_tool", context: { toolId: "quick_meal", slot: "breakfast" } },
              },
              {
                label: "점심",
                state: currentSlot === "lunch" ? "now" : "empty",
                caption: currentSlot === "lunch" ? "기록하기" : undefined,
                action: { name: "open_tool", context: { toolId: "quick_meal", slot: "lunch" } },
              },
              {
                label: "저녁",
                state: currentSlot === "dinner" ? "now" : "empty",
                caption: currentSlot === "dinner" ? "기록하기" : undefined,
                action: { name: "open_tool", context: { toolId: "quick_meal", slot: "dinner" } },
              },
              {
                label: "간식",
                state: currentSlot === "snack" ? "now" : "empty",
                action: { name: "open_tool", context: { toolId: "quick_meal", slot: "snack" } },
              },
            ],
          },
          {
            id: "m_cups",
            type: "Cups",
            label: "오늘 물",
            filled: 4,
            total: 8,
            action: { name: "log_water", context: {} },
          },
          ...extraComps,
        ],
      },
      tools: [
        {
          id: "photo",
          label: "사진 기록",
          icon: "camera",
          surface: null,
          action: { name: "open_sheet", context: { sheet: "meal", mode: "photo", surfaceId: "home:8:photo:preview" } },
        },
        {
          id: "quick_meal",
          label: "빠른 기록",
          icon: "plus",
          surface: {
            version: "a2ui-lite/1",
            surfaceId: "home:8:quick_meal:preview",
            root: "t_card",
            data: { foods: ["kimchi_fried_rice"], slot: currentSlot },
            components: [
              { id: "t_card", type: "Card", tone: "meal", children: ["t_col"] },
              {
                id: "t_col",
                type: "Column",
                gap: "s",
                children: ["t_search", "t_slot", "t_save"],
              },
              {
                id: "t_search",
                type: "SearchSelect",
                bind: "foods",
                label: "먹은 음식 찾기",
                placeholder: "예: 김치볶음밥, 닭가슴살",
                source: "foods",
                multiple: true,
              },
              {
                id: "t_slot",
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
                id: "t_save",
                type: "Button",
                label: "다음 · 양 고르기",
                variant: "primary",
                action: { name: "log_meal_quick", context: { stage: "draft" } },
              },
            ],
          },
        },
        {
          id: "water",
          label: "물 한 잔",
          icon: "water",
          surface: null,
          action: { name: "log_water", context: {} },
        },
        {
          id: "what_eat",
          label: "뭐 먹지",
          icon: "sparkle",
          surface: null,
          action: { name: "send_message", context: { text: "오늘 뭐 먹으면 좋을까?" } },
        },
      ],
    };
  }

  if (category === "weather") {
    const wxNow = weather?.now;
    const strip = weather?.forecast ? hourlyStrip(weather.forecast, now, 3).slice(0, 5) : [];
    const skyLabel = wxNow
      ? `${wxNow.locationName} · 지금 ${tempLabel(wxNow.temperatureC)} ${CONDITION_LABEL[wxNow.condition]}`
      : "서울 성수동 · 지금 11° 흐림";
    const timelineItems =
      strip.length > 0
        ? strip.map((c) => ({
            time: c.hour,
            label: `${c.temp} · ${c.rain}%`,
            icon: c.icon,
            emphasis: c.rain >= 50,
          }))
        : [
            { time: "지금", label: "11° · 20%", icon: "cloud" },
            { time: "18시", label: "9° · 70%", icon: "rain", emphasis: true },
            { time: "21시", label: "8° · 50%", icon: "drizzle" },
            { time: "00시", label: "6° · 10%", icon: "moon" },
            { time: "03시", label: "5° · 10%", icon: "moon" },
          ];
    const condSummary =
      wxNow?.condition === "rain" || wxNow?.condition === "heavy_rain" || timelineItems.some((it) => it.emphasis)
        ? "작은 우산 챙기고 가벼운 겉옷 걸치자."
        : "비 소식은 적지만 바람에 대비해 얇은 겉옷이 좋아.";

    return {
      board: {
        version: "a2ui-lite/1",
        surfaceId: "home:9:board:preview",
        root: "w_card",
        components: [
          { id: "w_card", type: "Card", tone: "weather", children: ["w_col"] },
          {
            id: "w_col",
            type: "Column",
            gap: "s",
            children: ["w_cap", "w_tl", "w_row"],
          },
          { id: "w_cap", type: "Text", style: "caption", text: skyLabel },
          { id: "w_tl", type: "Timeline", items: timelineItems },
          { id: "w_row", type: "Row", gap: "s", children: ["w_advice", "w_outing"] },
          { id: "w_advice", type: "Stat", label: "우산 · 옷차림", value: condSummary },
          { id: "w_outing", type: "Stat", label: "외출 알림", value: "08:30", hint: "비 예보 시" },
        ],
      },
      tools: [
        {
          id: "outing_time",
          label: "외출 시간",
          icon: "clock",
          surface: {
            version: "a2ui-lite/1",
            surfaceId: "home:9:outing_time:preview",
            root: "o_card",
            data: { outing_time: "08:30" },
            components: [
              { id: "o_card", type: "Card", tone: "weather", children: ["o_col"] },
              { id: "o_col", type: "Column", gap: "s", children: ["o_time", "o_btn"] },
              {
                id: "o_time",
                type: "TimeField",
                bind: "outing_time",
                label: "언제 집에서 나가?",
                stepMinutes: 10,
              },
              {
                id: "o_btn",
                type: "Button",
                label: "외출 시각 저장",
                variant: "primary",
                action: { name: "set_outing_time", context: {} },
              },
            ],
          },
        },
        {
          id: "tomorrow_wx",
          label: "내일·주말",
          icon: "sun",
          surface: null,
          action: { name: "send_message", context: { text: "내일이랑 이번 주말 날씨는 어때?" } },
        },
        {
          id: "city",
          label: "지역 바꾸기",
          icon: "mapPin",
          surface: {
            version: "a2ui-lite/1",
            surfaceId: "home:9:city:preview",
            root: "c_card",
            data: { city: "서울" },
            components: [
              { id: "c_card", type: "Card", tone: "weather", children: ["c_col"] },
              { id: "c_col", type: "Column", gap: "s", children: ["c_pick", "c_btn"] },
              {
                id: "c_pick",
                type: "ChoicePicker",
                bind: "city",
                label: "어디 날씨 볼까?",
                options: [
                  { value: "서울", label: "서울" },
                  { value: "부산", label: "부산" },
                  { value: "대구", label: "대구" },
                  { value: "제주", label: "제주" },
                ],
              },
              {
                id: "c_btn",
                type: "Button",
                label: "지역 적용",
                variant: "primary",
                action: { name: "set_city", context: {} },
              },
            ],
          },
        },
        {
          id: "dust",
          label: "미세먼지",
          icon: "wind",
          surface: null,
          action: { name: "send_message", context: { text: "오늘 미세먼지랑 초미세먼지 어때?" } },
        },
      ],
    };
  }

  // Saju / Compat / Default room board
  const isoToday = new Date(now.getTime() + 9 * 3600_000).toISOString().slice(0, 10);
  const weekdayLabels = ["월", "화", "수", "목", "금", "토", "일"];
  return {
    board: {
      version: "a2ui-lite/1",
      surfaceId: "home:7:board:preview",
      root: "s_card",
      components: [
        { id: "s_card", type: "Card", tone: "saju", children: ["s_col"] },
        { id: "s_col", type: "Column", gap: "s", children: ["s_cap", "s_stats", "s_days"] },
        { id: "s_cap", type: "Text", style: "caption", text: "오늘 일진 · 병오일" },
        { id: "s_stats", type: "Row", gap: "s", children: ["s_kw", "s_good", "s_caution"] },
        { id: "s_kw", type: "Stat", label: "키워드", value: "정리 · 집중" },
        { id: "s_good", type: "Stat", label: "잘 맞는 일", value: "밀린 메모" },
        { id: "s_caution", type: "Stat", label: "조심할 것", value: "늦은 카페인" },
        {
          id: "s_days",
          type: "Slots",
          items: [
            { label: "어제", state: "done", action: { name: "show_day", context: { offset: -1, label: "어제" } } },
            { label: "오늘", state: "now", caption: "정리", action: { name: "show_day", context: { offset: 0, label: "오늘" } } },
            { label: "내일", state: "empty", action: { name: "show_day", context: { offset: 1, label: "내일" } } },
          ],
        },
      ],
    },
    tools: [
      {
        id: "date_pick",
        label: "날짜 골라 보기",
        icon: "records",
        surface: {
          version: "a2ui-lite/1",
          surfaceId: "home:7:date_pick:preview",
          root: "d_card",
          data: { date: isoToday },
          components: [
            { id: "d_card", type: "Card", tone: "saju", children: ["d_col"] },
            { id: "d_col", type: "Column", gap: "s", children: ["d_input", "d_btn"] },
            { id: "d_input", type: "DateField", bind: "date", label: "어떤 날 기운 볼까?" },
            {
              id: "d_btn",
              type: "Button",
              label: "그날 기운 보기",
              variant: "primary",
              action: { name: "date_fortune", context: {} },
            },
          ],
        },
      },
      {
        id: "compat",
        label: "궁합",
        icon: "heart",
        surface: {
          version: "a2ui-lite/1",
          surfaceId: "home:7:compat:preview",
          root: "cp_card",
          data: { target_name: "", target_birth_date: "2002-05-14" },
          components: [
            { id: "cp_card", type: "Card", tone: "saju", children: ["cp_col"] },
            { id: "cp_col", type: "Column", gap: "s", children: ["cp_name", "cp_birth", "cp_btn"] },
            {
              id: "cp_name",
              type: "TextField",
              bind: "target_name",
              label: "상대 이름",
              placeholder: "예: 민수",
            },
            {
              id: "cp_birth",
              type: "DateField",
              bind: "target_birth_date",
              label: "상대 생일",
            },
            {
              id: "cp_btn",
              type: "Button",
              label: "궁합 보기",
              variant: "primary",
              action: { name: "compat_reading", context: {} },
            },
          ],
        },
      },
      {
        id: "worry",
        label: "고민 주제",
        icon: "sparkle",
        surface: {
          version: "a2ui-lite/1",
          surfaceId: "home:7:worry:preview",
          root: "wr_card",
          data: { topic: "work" },
          components: [
            { id: "wr_card", type: "Card", tone: "saju", children: ["wr_col"] },
            { id: "wr_col", type: "Column", gap: "s", children: ["wr_pick", "wr_btn"] },
            {
              id: "wr_pick",
              type: "ChoicePicker",
              bind: "topic",
              label: "요즘 어떤 쪽이 궁금해?",
              options: [
                { value: "work", label: "일" },
                { value: "study", label: "공부" },
                { value: "relation", label: "관계" },
                { value: "money", label: "돈" },
              ],
            },
            {
              id: "wr_btn",
              type: "Button",
              label: "맞춤 조언 듣기",
              variant: "primary",
              action: { name: "worry_topic", context: {} },
            },
          ],
        },
      },
      {
        id: "week_flow",
        label: "이번 주 흐름",
        icon: "star",
        surface: {
          version: "a2ui-lite/1",
          surfaceId: "home:7:week_flow:preview",
          root: "wk_card",
          components: [
            { id: "wk_card", type: "Card", tone: "saju", children: ["wk_col"] },
            { id: "wk_col", type: "Column", gap: "s", children: ["wk_txt", "wk_slots"] },
            { id: "wk_txt", type: "Text", style: "caption", text: "이번 주 요일별 기운 (눌러서 자세히)" },
            {
              id: "wk_slots",
              type: "Slots",
              items: weekdayLabels.map((lbl, idx) => ({
                label: lbl,
                state: idx === 2 ? "now" : idx < 2 ? "done" : "empty",
                caption: idx === 2 ? "안정" : idx === 4 ? "집중" : undefined,
                action: { name: "show_day", context: { offset: idx - 2, label: `${lbl}요일` } },
              })),
            },
          ],
        },
      },
    ],
  };
}

// Keep unused conditionIcon import referenced cleanly if weather helper needs icon token
export { conditionIcon, isSajuCategory };

