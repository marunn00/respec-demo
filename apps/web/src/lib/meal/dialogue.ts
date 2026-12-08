/**
 * 식단 펫 대화 한 턴. runPetDialogue가 안전 필터(checkRisk)를 통과한 뒤 호출한다.
 * 식단 펫의 모든 말은 여기서 처리한다 (일반 목표 펫 프롬프트로 넘기지 않음 → 맥락 유지).
 *  1) 규칙으로 확실한 것: 위험 신호 / 물 / 체중 / 주간 / 영양 질문 / 먹고 싶다(먹고 싶은 맛) / 먹었다
 *  2) 애매하면 로컬 LLM 한 번: 의도 분류 + 식단 맥락을 아는 잡담 답장
 */
import { z } from "zod";
import { prisma } from "../db";
import { callLlmJson, type ChatTurn, type LlmCallConfig, type LlmSource } from "../llm/client";
import { PET_VOICE_RULE } from "../llm/voice";
import { checkRisk } from "../safety";
import { ApiError } from "../users";
import { eunNeun } from "../weather/petCopy";
import {
  GENTLE_REPLY,
  isGentleSignal,
  recognizeMealText,
  weeklyFinding,
  type MealDraft,
  type SuggestContext,
} from "./ai";
import { catalogWith, foodScore, itemNutrition, type FoodItem } from "./foods";
import { listUserFoods } from "./customFoods";
import {
  MEAL_SLOT_LABEL,
  addWater,
  addWeight,
  kstDateKey,
  parseWater,
  parseWeight,
  recordMealSignal,
  weeklyStats,
} from "./service";
import { suggestForPet } from "./suggest";
import { ATE_RE, CRAVING_RE, FOOD_QUESTION_RE, TASTE_LABEL, tastesFromText, type Taste } from "./taste";
import { ageFromBirthYear, isMealMinor } from "./targets";

export interface MealTurnResult {
  intent:
    | "meal_setup"
    | "meal_gentle"
    | "meal_water"
    | "meal_weight"
    | "meal_suggest"
    | "meal_weekly"
    | "meal_draft"
    | "meal_info"
    | "meal_chat";
  reply: string;
  factBadge: string | null;
  source: "safety" | LlmSource;
  draft?: MealDraft | null;
}

function contextFromText(text: string): SuggestContext {
  if (/편의점|cu|gs|세븐/i.test(text)) return "store";
  if (/집에서|해\s*먹|만들어/.test(text)) return "home";
  if (/식당|밖에서|외식|사\s*먹/.test(text)) return "restaurant";
  return "any";
}

function cravingOpener(tastes: Taste[]): string {
  if (tastes.includes("sweet")) return "달달한 게 당기는 날이 있지.";
  if (tastes.includes("spicy")) return "매콤한 거 좋지.";
  if (tastes.includes("warm") || tastes.includes("soup")) return "뜨끈한 거 먹고 싶을 때가 있지.";
  if (tastes.includes("cold")) return "시원한 거 좋지.";
  if (tastes.includes("hearty")) return "배고프구나. 든든한 걸로 보자.";
  if (tastes.includes("light")) return "가볍게 먹고 싶구나.";
  if (tastes.length) return `${TASTE_LABEL[tastes[0]]} 거 좋지.`;
  return "음, 뭐가 좋을까?";
}

/** 음식 영양 질문 → 서버 숫자로만 답한다 (LLM이 숫자를 만들지 않음). */
function answerFoodQuestion(message: string, showKcal: boolean, mine: readonly FoodItem[] = []): string | null {
  const hits = catalogWith(mine).map((f) => ({ f, s: foodScore(f, message) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s)
    .slice(0, 2);
  if (hits.length === 0) return null;
  const parts = hits.map(({ f }) => {
    const n = itemNutrition(f.code, 1, mine);
    const kcal = showKcal ? ` 약 ${n.kcal}kcal,` : "";
    return `${f.name} 1인분(${n.grams}g)은${kcal} 탄수화물 ${n.carbG}g, 단백질 ${n.proteinG}g, 지방 ${n.fatG}g, 당류 ${n.sugarG}g, 나트륨 ${n.sodiumMg}mg 정도야`;
  });
  return `${parts.join(". ")}. 숫자는 대략이라 참고만 해 줘.`;
}

const ChatOut = z
  .object({
    intent: z.enum(["chat", "ate", "craving", "food_question"]),
    reply: z.string().min(1).max(200),
    memoryNote: z
      .object({ key: z.string().min(1).max(40), content: z.string().min(1).max(120) })
      .strict()
      .nullable(),
  })
  .strict();
type ChatOutT = z.infer<typeof ChatOut>;

const CHAT_SCHEMA: Record<string, unknown> = {
  type: "object",
  additionalProperties: false,
  properties: {
    intent: { type: "string", enum: ["chat", "ate", "craving", "food_question"] },
    reply: { type: "string" },
    memoryNote: {
      anyOf: [
        {
          type: "object",
          additionalProperties: false,
          properties: { key: { type: "string" }, content: { type: "string" } },
          required: ["key", "content"],
        },
        { type: "null" },
      ],
    },
  },
  required: ["intent", "reply", "memoryNote"],
};

const BODY_TALK_RE = /(살\s*빼|살\s*쪄|살찐|뚱뚱|날씬|체중\s*감량|다이어트\s*해야|몸매)/;

export async function runMealDialogueTurn(params: {
  userId: number;
  petId: number;
  message: string;
  config?: LlmCallConfig;
}): Promise<MealTurnResult | null> {
  const { userId, petId, message, config } = params;
  const pet = await prisma.pet.findFirst({
    where: { id: petId, userId },
    include: { user: { select: { birthYear: true } }, mealProfile: true, memories: { orderBy: { updatedAt: "desc" }, take: 8 } },
  });
  if (!pet || pet.category !== "meal") return null;

  if (isGentleSignal(message)) {
    await recordMealSignal(petId, "gentle");
    return { intent: "meal_gentle", reply: GENTLE_REPLY, factBadge: null, source: "safety" };
  }

  if (!pet.mealProfile) {
    return {
      intent: "meal_setup",
      reply: "먼저 식단 패널에서 키랑 활동량을 알려 줘. 그래야 기록을 같이 볼 수 있어.",
      factBadge: null,
      source: "template",
    };
  }
  const minor = isMealMinor(ageFromBirthYear(pet.user.birthYear));

  const wantsNotDid = CRAVING_RE.test(message) && !ATE_RE.test(message); // "물 마시고 싶어"는 기록이 아님
  const waterMl = wantsNotDid ? null : parseWater(message, pet.mealProfile.cupMl);
  if (waterMl) {
    const r = await addWater(userId, petId, waterMl, "text");
    return {
      intent: "meal_water",
      reply: r.reward ? "오늘 마실 만큼 다 마셨어. 이제는 목마를 때만 마셔도 돼." : "꿀꺽, 물 기록했어.",
      factBadge: r.reward ? `물 ${waterMl}mL +${r.reward.rewardPoints}P` : `물 ${waterMl}mL`,
      source: "template",
    };
  }

  const kg = parseWeight(message);
  if (kg) {
    if (minor) {
      return {
        intent: "meal_weight",
        reply: "체중 기록은 만 19세부터 쓸 수 있어. 대신 오늘 먹은 거 알려 줄래?",
        factBadge: null,
        source: "template",
      };
    }
    try {
      await addWeight(userId, petId, kg);
    } catch (err) {
      if (err instanceof ApiError) return null;
      throw err;
    }
    return {
      intent: "meal_weight",
      reply: "기록해 뒀어. 체중은 매일 오르내리니까 나는 추세만 볼게.",
      factBadge: "체중 기록",
      source: "template",
    };
  }

  if (/이번\s*주|주간|일주일/.test(message)) {
    const stats = await weeklyStats(userId, petId);
    const r = await weeklyFinding({ petName: pet.name, candidates: stats.candidates, config });
    return { intent: "meal_weekly", reply: r.message, factBadge: `이번 주 목표: ${r.pick.goal}`, source: r.source };
  }

  const craving = CRAVING_RE.test(message) && !ATE_RE.test(message);
  const ate = ATE_RE.test(message);
  const mine = await listUserFoods(userId);

  if (FOOD_QUESTION_RE.test(message) && !ate && !craving) {
    const answer = answerFoodQuestion(message, pet.mealProfile.showKcal, mine);
    if (answer) return { intent: "meal_info", reply: answer, factBadge: "음식 정보", source: "template" };
  }

  if (craving) return cravingTurn(userId, petId, message, config);

  if (ate) {
    const t = await draftTurn(message, config, mine);
    if (t) return t;
  }

  // 애매한 말 → 로컬 LLM: 의도 분류 + 식단 맥락을 아는 답장
  const chat = await mealChat({ pet: { id: petId, name: pet.name, memories: pet.memories }, minor, message, config });
  if (chat.data.intent === "craving") return cravingTurn(userId, petId, message, config);
  if (chat.data.intent === "ate") {
    const t = await draftTurn(message, config, mine);
    if (t) return t;
  }
  if (chat.data.intent === "food_question") {
    const answer = answerFoodQuestion(message, pet.mealProfile.showKcal, mine);
    if (answer) return { intent: "meal_info", reply: answer, factBadge: "음식 정보", source: "template" };
  }
  const note = chat.data.memoryNote;
  if (note && note.key !== "study_profile" && !checkRisk(note.content).risk && !BODY_TALK_RE.test(note.content)) {
    await prisma.petMemory.upsert({
      where: { petId_key: { petId, key: note.key } },
      create: { petId, key: note.key, content: note.content, importance: 1 },
      update: { content: note.content },
    });
  }
  return { intent: "meal_chat", reply: chat.data.reply, factBadge: null, source: chat.source };
}

async function cravingTurn(userId: number, petId: number, message: string, config?: LlmCallConfig): Promise<MealTurnResult> {
  const tastes = tastesFromText(message);
  const r = await suggestForPet(userId, petId, { context: contextFromText(message), tastes, userText: message, config });
  const opener = cravingOpener(tastes);
  if (r.picks.length === 0) {
    return { intent: "meal_suggest", reply: `${opener} 먹고 싶은 걸 먹어도 괜찮아. 먹고 나서 알려 줘.`, factBadge: null, source: r.source };
  }
  const lines = r.picks.map((p, i) => `${i + 1}) ${p.names.join(" + ")} — ${p.reason}`);
  return {
    intent: "meal_suggest",
    reply: `${opener} 이런 건 어때?\n${lines.join("\n")}`,
    factBadge: tastes.length ? `${tastes.map((t) => TASTE_LABEL[t]).join("·")} 추천` : "다음 끼니 제안",
    source: r.source,
  };
}

/** Did the user state an amount ("두 그릇", "반 공기", "곱빼기", "2개" …)? */
export function saidAmount(message: string): boolean {
  return /(\d|한\s*(개|그릇|줄|잔|공기|접시|인분)|두\s*(개|그릇|줄|잔|공기|접시)|세\s*(개|그릇)|반\s*(만|공기|그릇|개|접시)|절반|조금|곱빼기|많이|왕창|가득)/.test(message);
}

async function draftTurn(message: string, config: LlmCallConfig | undefined, mine: readonly FoodItem[]): Promise<MealTurnResult | null> {
  const draft = await recognizeMealText(message, config, mine);
  if (draft.items.length === 0) {
    if (draft.unmatched.length === 0) return null;
    // 먹었다고 했는데 목록에 없는 음식 → 직접 등록하도록 패널을 연다
    return {
      intent: "meal_draft",
      reply: `${eunNeun(draft.unmatched.join(", "))} 아직 내 음식 목록에 없어. 칼로리랑 영양성분을 알려 주면 기억해 둘게.`,
      factBadge: "직접 등록",
      source: draft.source === "none" ? "template" : draft.source,
      draft,
    };
  }
  // Never invent a quantity the user didn't say (QA P1-14): no amount words → one serving.
  if (!saidAmount(message)) {
    draft.items = draft.items.map((i) => ({ ...i, portion: 1 }));
  }
  // The bubble names the food only; amounts live on the draft card.
  const names = draft.items.map((i) => i.name).join(", ");
  const slot = draft.slot ? `${MEAL_SLOT_LABEL[draft.slot]}에 ` : "";
  return {
    intent: "meal_draft",
    reply: `${slot}${names} 먹었구나. 아래 카드에서 확인하고 저장해 줘.`,
    factBadge: draft.unmatched.length ? `못 찾은 음식: ${draft.unmatched.join(", ")} — 패널에서 직접 등록할 수 있어` : null,
    source: draft.source === "none" ? "template" : draft.source,
    draft,
  };
}

async function mealChat(params: {
  pet: { id: number; name: string; memories: { content: string }[] };
  minor: boolean;
  message: string;
  config?: LlmCallConfig;
}) {
  const { pet, message } = params;
  const date = kstDateKey();
  const [logs, water, history] = await Promise.all([
    prisma.mealLog.findMany({ where: { petId: pet.id, date }, include: { items: true }, orderBy: { createdAt: "asc" } }),
    prisma.waterLog.aggregate({ where: { petId: pet.id, date }, _sum: { ml: true } }),
    prisma.chatMessage.findMany({ where: { petId: pet.id }, orderBy: { createdAt: "desc" }, take: 8 }),
  ]);
  const todayMeals =
    logs.map((l) => `${MEAL_SLOT_LABEL[l.slot as keyof typeof MEAL_SLOT_LABEL] ?? l.slot}: ${l.items.map((i) => i.name).join(", ")}`).join(" / ") ||
    "아직 기록 없음";
  const system = `너는 사용자와 함께 사는 식단 관리 펫 "${pet.name}"이야. 친구처럼 한국어 반말로 1~2문장 답해. 이모지 금지. ${PET_VOICE_RULE}
지금 대화는 식단 펫과의 대화야. 사용자의 말을 먼저 이해하고, 그 말에 맞게 답해. 엉뚱하게 할 일·목표 얘기를 꺼내지 마.

## intent 고르기
- "craving": 뭔가 먹고/마시고 싶다, 배고프다, 뭐 먹을지 모르겠다 (예: "달달한 거 먹고 싶어", "출출하다")
- "ate": 이미 먹은/마신 걸 알려 줌 (예: "점심에 김밥 먹었어")
- "food_question": 특정 음식의 칼로리·영양을 물음
- "chat": 그 밖의 잡담·기분·하루 이야기

## 답장 규칙
- 몸무게·외모·살 얘기를 먼저 꺼내지 마. 먹은 걸 탓하거나 참으라고 하지 마.
- 칼로리나 영양 숫자를 지어내지 마. 숫자가 필요하면 "식단 패널에서 볼 수 있어"라고만 해.
- 오늘 기록을 자연스럽게 참고해도 돼 (억지로 꺼내지는 마).
- memoryNote: 좋아하는/못 먹는 음식, 알레르기, 식사 시간 같은 오래 기억할 취향을 말했을 때만. 몸무게·체형은 저장하지 마. 없으면 null.

## 오늘
- 먹은 것: ${todayMeals}
- 물: ${water._sum.ml ?? 0}mL
## 기억
${pet.memories.slice(0, 8).map((m) => `- ${m.content}`).join("\n") || "- 없음"}`;
  const turns: ChatTurn[] = history
    .reverse()
    .map((m) => ({ role: m.role === "assistant" ? ("assistant" as const) : ("user" as const), content: m.content.slice(0, 300) }));
  return callLlmJson<ChatOutT>({
    kind: "chat",
    system,
    messages: [...turns, { role: "user", content: message }],
    schema: CHAT_SCHEMA,
    validate: (raw) => {
      const v = ChatOut.parse(raw);
      if (BODY_TALK_RE.test(v.reply) || /\d+\s*(kcal|칼로리)/i.test(v.reply)) throw new Error("meal_chat_rule");
      return v;
    },
    fallback: () => ({ intent: "chat", reply: templateChat(message, logs.length), memoryNote: null }),
    config: params.config,
  });
}

function templateChat(message: string, mealsToday: number): string {
  if (/안녕|하이|hi|hello/i.test(message)) return "안녕! 오늘 뭐 맛있는 거 먹었어?";
  if (/고마|땡큐|thx/i.test(message)) return "헤헤, 나도 고마워!";
  if (/피곤|힘들|지쳐/.test(message)) return "오늘 고생 많았어. 따뜻한 거 한 잔 마시면서 쉬자.";
  if (mealsToday === 0) return "응응! 오늘 먹은 게 있으면 한 줄로 알려 줘, 같이 기록하자.";
  return "그랬구나! 또 먹은 거나 먹고 싶은 거 생기면 말해 줘.";
}
