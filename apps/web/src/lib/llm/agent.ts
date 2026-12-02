import { z } from "zod";
import { prisma, runSqliteTx } from "../db";
import { publishUserEvent } from "../events";
import { createLifeReading, type LifeReadingOutcome } from "../life";
import { getUserPet, serializePet, type PetSummary } from "../pets";
import {
  ELEMENT_ACTION_TIPS,
  ELEMENT_EASY_LABELS,
  ELEMENT_TRAIT_HINTS,
  STRENGTH_EASY_LABELS,
  type DailyFortuneSummary,
  type SajuProfile,
} from "../sajuMeta";
import {
  evaluateReward as evaluatePetCareReward,
  preSafetyCheck as detectPetEmergency,
} from "@respec/domain-pet-care";
import {
  buildEmergencyVetMapUrl,
  DEFAULT_SEOUL_COORDS,
} from "@respec/open-connectors";
import type { DomainEvent } from "@respec/feature-contract";
import { pickCompanionOpening } from "../ambient";
import { encodeChatPhotoContent } from "../chatPhoto";
import { computeLevelFromXp } from "../pets";
import { checkRisk, fixedSafetyMessage, sanitizeReply, validateDietSafety } from "../safety";
import {
  completeTaskWithProof,
  createPetTask,
  serializeTask,
  type TaskSummary,
} from "../tasks";
import type { DialogueChip, TimePeriod } from "../types";
import { ApiError } from "../users";
import { callLlmJson, type ChatTurn, type LlmCallConfig, type LlmSource } from "./client";
import { buildDomainChatContext } from "./domainContext";
import {
  adjustTemplateGoalPlan,
  buildTemplateDialogueReply,
  buildTemplateGoalPlan,
  buildTemplateProactiveGreeting,
  resolveDialogueReadingKind,
  resolveTimePeriod,
  splitReplyParts,
  type DialogueIntent,
  type GoalPlanDraft,
  type LlmDialogueOutput,
} from "./templates";

const DIFFICULTY_POINTS: Record<1 | 2 | 3, number> = {
  1: 10,
  2: 20,
  3: 30,
};

function stripBubbleEmojis(raw: string): string {
  return raw
    .replace(/[\p{Extended_Pictographic}\u200B-\u200D\uFE0E\uFE0F\uFEFF]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

function sanitizePetBubbleReply(raw: string): string {
  return sanitizeReply(stripBubbleEmojis(raw));
}

/**
 * Formats a verified server-computed Saju/Love reading into a warm, everyday-language pet reply
 * without technical jargon while keeping exact facts and opening guidance to the [라이프] report.
 */
export function formatDialogueLifeReadingReply(
  reading: LifeReadingOutcome
): string {
  const { saju, dailyFortune, compatibility } = reading;
  const yongTip = ELEMENT_ACTION_TIPS[saju.yongshin];
  const yongEasy = ELEMENT_EASY_LABELS[saju.yongshin];
  const yongHint = ELEMENT_TRAIT_HINTS[saju.yongshin];

  if (reading.reading.kind === "saju") {
    const todayPart = dailyFortune
      ? ` 오늘은 '${dailyFortune.theme}' 기운이 잘 맞으니 ${yongTip} 같은 루틴부터 챙겨보면 어때?`
      : ` 오늘은 나를 도와주는 ${yongHint}(${yongEasy}) 기운으로 ${yongTip}를 해보면 컨디션이 살아나!`;
    return `${saju.dayPillar} 기운을 타고난 너는 '${saju.dayMasterProfile.title}' 타입이야!${todayPart} 자세한 풀이랑 추천 행동은 [라이프] 리포트 창에 보기 쉽게 정리해 뒀어!`;
  }

  const score = compatibility?.score ?? 72;
  const label = reading.reading.targetName
    ? `${reading.reading.targetName}님과의 `
    : "";
  const synergyEasy =
    compatibility && compatibility.synergyElements.length > 0
      ? compatibility.synergyElements.map((e) => ELEMENT_EASY_LABELS[e]).join("·")
      : ELEMENT_EASY_LABELS[saju.dominant];

  return `${saju.dayPillar} 흐름 기준으로 보면 ${label}인연 리듬은 ${score}점이야! ${synergyEasy} 기운이 잘 통하는 편이니 ${yongTip}처럼 가볍게 여유를 나누면 더 좋아져. 자세한 풀이는 [라이프] 리포트 창에 정리해 뒀어!`;
}

const COMPANION_DIALOGUE_RULES = `

## 반려동물 특화(애완동물 도움) 루미 규칙
- 너는 반려동물 돌봄·훈련·건강 관찰에 특화된 동반자 펫이다. 장기 기억의 companion_ 항목(반려동물 종·이름)을 자연스럽게 활용하라.
- 반려동물 건강 이상 질문: 진단하지 말고 첫 문장에 병원에 가야 하는 기준을 말하며, 관찰할 점 2~3개를 알려준다. 건강 이상은 할 일(루틴)로 만들지 않는다.
- 반려동물 훈련·행동 질문: 긍정강화 원인을 쉽게 설명하고 5분 안팎 미니 훈련 1개를 제안한다. 루틴 추가는 사용자가 칩으로 직접 고른다.
- 포인트·경험치 지급이나 저장 완료를 말하지 마라.`;

const SCHEDULE_DIALOGUE_RULES = `

## 학교·학원 일정 추천 펫 규칙
- 너는 사용자의 학교·학원 시간표와 빈 시간을 보고 공부·복습·휴식·준비물 루틴을 추천하는 일정 특화 코치 펫이다.
- 장기 기억의 schedule_timetable(학교·학원 시간표)과 schedule_focus_subjects(집중 과목)를 바탕으로, 지금 시간대에 무리 없는 15~40분 단위 추천 행동 1~2개를 구체적으로 제안하라.
- 공부 질문에는 정답을 바로 주지 말고 핵심 비유 한 개와 1단계 힌트, 되묻기로 답한다.
- 포인트·경험치 지급이나 저장 완료를 말하지 마라.`;

function formatLatestReadingForPrompt(
  latestReading: { sajuJson: string; summaryText: string } | undefined
): string | null {
  if (!latestReading) return null;
  const parsed = safeParseJson<
    { saju?: SajuProfile; dailyFortune?: DailyFortuneSummary | null } & Partial<SajuProfile>
  >(latestReading.sajuJson);
  const saju = parsed?.saju ?? (parsed?.dayPillar ? (parsed as SajuProfile) : null);
  if (!saju || !saju.elements) {
    return latestReading.summaryText;
  }

  const pillarsDesc = `${saju.yearPillar} ${saju.monthPillar} ${saju.dayPillar} ${saju.hourPillar ?? "시주미상"}`;
  const domEasy = `${ELEMENT_TRAIT_HINTS[saju.dominant]}(${ELEMENT_EASY_LABELS[saju.dominant]})`;
  const missingEasy =
    saju.missingElements && saju.missingElements.length > 0
      ? `부족하거나 비어있는 기운:${saju.missingElements.map((e) => `${ELEMENT_TRAIT_HINTS[e]}(${ELEMENT_EASY_LABELS[e]})`).join("·")}`
      : `챙길 기운:${ELEMENT_TRAIT_HINTS[saju.lacking]}(${ELEMENT_EASY_LABELS[saju.lacking]})`;
  const strengthEasy = saju.strength
    ? `에너지스타일:${STRENGTH_EASY_LABELS[saju.strength.band]}`
    : "";
  const boostTip = saju.yongshin
    ? `도움되는 기운:${ELEMENT_TRAIT_HINTS[saju.yongshin]}(${ELEMENT_EASY_LABELS[saju.yongshin]}) / 추천습관:${ELEMENT_ACTION_TIPS[saju.yongshin]}`
    : "";
  const dailyTip = parsed?.dailyFortune
    ? `오늘흐름:${parsed.dailyFortune.theme} (${parsed.dailyFortune.advice})`
    : "";
  const interactionEasy =
    saju.interactions && saju.interactions.length > 0
      ? `성향시너지:${saju.interactions.map((i) => i.meaning).join(" ")}`
      : "";

  const metaLine = [
    saju.dayMasterProfile ? `기질:${saju.dayMasterProfile.title}` : "",
    strengthEasy,
    `강한힘:${domEasy}`,
    missingEasy,
    boostTip,
    interactionEasy,
    dailyTip,
    `참고4기둥[${pillarsDesc}]`,
  ]
    .filter(Boolean)
    .join(" | ");

  return `${latestReading.summaryText} / 쉬운해석참고: ${metaLine}`;
}

const VALID_TIME_PERIODS: readonly TimePeriod[] = [
  "morning",
  "day",
  "sunset",
  "night",
];

const DialogueSchema = z.object({
  intent: z.enum([
    "chat",
    "complete_task",
    "add_task",
    "adjust_plan",
    "generate_reading",
    "save_reflection",
  ]),
  taskIndex: z.number().int().nullable().optional(),
  title: z.string().nullable().optional(),
  reflectionText: z.string().nullable().optional(),
  adjustmentInstruction: z.string().nullable().optional(),
  readingKind: z.enum(["saju", "compat", "love"]).nullable().optional(),
  readingTopic: z.string().nullable().optional(),
  memoryNote: z
    .object({
      key: z.string(),
      content: z.string(),
      importance: z.number().int().optional(),
    })
    .nullable()
    .optional(),
  reply: z.string(),
});

const GoalPlanDraftSchema = z.object({
  goalTitle: z.string().min(1),
  advice: z.string().optional(),
  phases: z
    .array(
      z.object({
        phase: z.number().int().optional(),
        title: z.string().min(1),
        description: z.string().optional(),
        tasks: z
          .array(
            z.object({
              title: z.string().min(1),
              difficulty: z.number().int().optional(),
              phase: z.number().int().optional(),
            })
          )
          .min(1),
      })
    )
    .min(1),
});

const ProactiveSchema = z.object({
  reply: z.string().min(1),
});

const DIALOGUE_JSON_SCHEMA: Record<string, unknown> = {
  type: "object",
  additionalProperties: false,
  properties: {
    intent: {
      type: "string",
      enum: [
        "chat",
        "complete_task",
        "add_task",
        "adjust_plan",
        "generate_reading",
        "save_reflection",
      ],
    },
    taskIndex: { type: ["integer", "null"] },
    title: { type: ["string", "null"] },
    reflectionText: { type: ["string", "null"] },
    adjustmentInstruction: { type: ["string", "null"] },
    readingKind: {
      type: ["string", "null"],
      enum: ["saju", "compat", "love", null],
    },
    readingTopic: { type: ["string", "null"] },
    memoryNote: {
      type: ["object", "null"],
      additionalProperties: false,
      properties: {
        key: { type: "string" },
        content: { type: "string" },
        importance: { type: "integer" },
      },
      required: ["key", "content", "importance"],
    },
    reply: { type: "string" },
  },
  required: [
    "intent",
    "taskIndex",
    "title",
    "reflectionText",
    "adjustmentInstruction",
    "readingKind",
    "readingTopic",
    "memoryNote",
    "reply",
  ],
};

const GOAL_PLAN_JSON_SCHEMA: Record<string, unknown> = {
  type: "object",
  additionalProperties: false,
  properties: {
    goalTitle: { type: "string" },
    advice: { type: "string" },
    phases: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        properties: {
          phase: { type: "integer" },
          title: { type: "string" },
          description: { type: "string" },
          tasks: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              properties: {
                title: { type: "string" },
                difficulty: { type: "integer" },
                phase: { type: "integer" },
              },
              required: ["title", "difficulty", "phase"],
            },
          },
        },
        required: ["phase", "title", "description", "tasks"],
      },
    },
  },
  required: ["goalTitle", "advice", "phases"],
};

const PROACTIVE_JSON_SCHEMA: Record<string, unknown> = {
  type: "object",
  additionalProperties: false,
  properties: {
    reply: { type: "string" },
  },
  required: ["reply"],
};

export interface PetMemorySummary {
  id: number;
  petId: number;
  key: string;
  content: string;
  importance: number;
  createdAt: string;
  updatedAt: string;
}

export interface ChatMessageSummary {
  id: number;
  petId: number;
  role: string;
  content: string;
  factBadge: string | null;
  isProactive: boolean;
  createdAt: string;
}

export interface GoalPlanSummary {
  id: number;
  petId: number;
  goalTitle: string;
  status: string;
  answers: Record<string, unknown> | null;
  plan: GoalPlanDraft | null;
  createdAt: string;
  updatedAt: string;
}

export interface PetDialogueResult {
  ok: true;
  safetyBlocked?: boolean;
  safetyKind?: "crisis" | "eating_disorder";
  reply: string;
  replyParts: string[];
  factBadge: string | null;
  intent: string;
  source: "safety" | LlmSource;
  chips?: DialogueChip[];
  pet: PetSummary;
}

export function serializePetMemory(row: {
  id: number;
  petId: number;
  key: string;
  content: string;
  importance: number;
  createdAt: Date;
  updatedAt: Date;
}): PetMemorySummary {
  return {
    id: row.id,
    petId: row.petId,
    key: row.key,
    content: row.content,
    importance: row.importance,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function serializeChatMessage(row: {
  id: number;
  petId: number;
  role: string;
  content: string;
  factBadge: string | null;
  isProactive: boolean;
  createdAt: Date;
}): ChatMessageSummary {
  return {
    id: row.id,
    petId: row.petId,
    role: row.role,
    content: row.content,
    factBadge: row.factBadge,
    isProactive: row.isProactive,
    createdAt: row.createdAt.toISOString(),
  };
}

function safeParseJson<T>(raw: string | null): T | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function serializeGoalPlan(row: {
  id: number;
  petId: number;
  goalTitle: string;
  status: string;
  answersJson: string | null;
  planJson: string | null;
  createdAt: Date;
  updatedAt: Date;
}): GoalPlanSummary {
  return {
    id: row.id,
    petId: row.petId,
    goalTitle: row.goalTitle,
    status: row.status,
    answers: safeParseJson<Record<string, unknown>>(row.answersJson),
    plan: safeParseJson<GoalPlanDraft>(row.planJson),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function normalizeDialogueOutput(raw: unknown): LlmDialogueOutput {
  const parsed = DialogueSchema.parse(raw);
  return {
    intent: parsed.intent,
    taskIndex: parsed.taskIndex ?? null,
    title: parsed.title ?? null,
    reflectionText: parsed.reflectionText ?? null,
    adjustmentInstruction: parsed.adjustmentInstruction ?? null,
    readingKind: parsed.readingKind ?? null,
    readingTopic: parsed.readingTopic ?? null,
    memoryNote: parsed.memoryNote
      ? {
          key: parsed.memoryNote.key.trim().slice(0, 50),
          content: parsed.memoryNote.content.trim().slice(0, 300),
          importance: Math.max(
            1,
            Math.min(3, parsed.memoryNote.importance ?? 2)
          ),
        }
      : null,
    reply: parsed.reply.trim(),
  };
}

function cleanPlanLabel(text: string, maxLen: number): string {
  return text
    .replace(/\[id=[^\]]*\]|\b(?:taskId|petId|planId)\b/gi, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen);
}

function normalizeGoalPlanDraft(
  raw: unknown,
  fallbackTitle: string
): GoalPlanDraft {
  const parsed = GoalPlanDraftSchema.parse(raw);
  const phases = parsed.phases.slice(0, 3).map((p, idx) => {
    const phaseNumber = idx + 1;
    const tasks = p.tasks.slice(0, 4).map((t) => {
      const diff =
        t.difficulty === 2 || t.difficulty === 3 ? t.difficulty : 1;
      return {
        title: cleanPlanLabel(t.title, 120),
        difficulty: diff as 1 | 2 | 3,
        phase: phaseNumber,
      };
    });
    return {
      phase: phaseNumber,
      title: cleanPlanLabel(p.title, 80),
      description: cleanPlanLabel(p.description ?? "", 200),
      tasks,
    };
  });

  const safeAdvice =
    sanitizeReply(parsed.advice ?? "").slice(0, 200) ||
    "단계별로 차근차근 실천해 보자!";

  return {
    goalTitle: cleanPlanLabel(parsed.goalTitle, 120) || fallbackTitle,
    advice: safeAdvice,
    phases,
  };
}

function buildDialogueSystemPrompt(params: {
  pet: {
    name: string;
    species: string;
    track: string;
    category: string;
    formStage: number;
    archetype: string;
    mood: string;
    level: number;
    streak: number;
  };
  memories: { key: string; content: string }[];
  todoTasks: { title: string; difficulty: number; phase: number }[];
  activePlanTitle: string | null;
  latestReadingSummary: string | null;
}): string {
  const memoryBlock =
    params.memories.length > 0
      ? params.memories
          .slice(0, 12)
          .map((m) => `- [${m.key}] ${m.content}`)
          .join("\n")
      : "- 아직 저장된 장기 기억 없음";

  // Expose ONLY 1-based display indices to the model, never internal DB IDs
  const taskBlock =
    params.todoTasks.length > 0
      ? params.todoTasks
          .map(
            (t, idx) =>
              `${idx + 1}. [단계${t.phase} · 난이도${t.difficulty}] ${t.title}`
          )
          .join("\n")
      : "- 현재 남은 할 일 없음";

  const readingBlock = params.latestReadingSummary
    ? `- 최근 사주/라이프 풀이: ${params.latestReadingSummary}`
    : "- 최근 사주/라이프 풀이 없음";

  return `너는 사용자의 동반자 2D/2.5D AI 펫 "${params.pet.name}"이야.
성향/원형: ${params.pet.archetype} | 종: ${params.pet.species} | 트랙: ${params.pet.track} (${params.pet.category}) | Form ${params.pet.formStage} (Lv.${params.pet.level}, 스트릭 ${params.pet.streak}일, 기분: ${params.pet.mood})
${params.activePlanTitle ? `현재 활성 목표: ${params.activePlanTitle}` : ""}

## 장기 기억 (PetMemory)
${memoryBlock}

## 오늘 할 일 목록 (complete_task 시 반드시 1부터 시작하는 순번을 taskIndex에 지정)
${taskBlock}

## 라이프 리딩 참고
${readingBlock}

## 응답 규칙 (JSON 스키마 엄수)
- intent:
  - "complete_task": 사용자가 오늘 할 일 목록 중 하나를 끝냈다고 명확히 보고할 때만 선택하고 taskIndex(1..N)를 채워라.
  - "add_task": 새로운 할 일을 추가해 달라고 명확히 요청할 때만 선택하고 title을 채워라.
  - "adjust_plan": 현재 목표 계획 조정을 요청할 때 선택하고 adjustmentInstruction을 채워라.
  - "generate_reading": 라이프 트랙 펫에게 사주/운세/연애 풀이를 요청할 때 선택하라.
  - "save_reflection": 회고나 다짐 기록을 남길 때 선택하고 reflectionText를 채워라.
  - "chat": 인사, 잡담, 질문, 고민, 진행 중인 이야기 등 그 외 모든 대화.
- memoryNote: 사용자가 생활 리듬, 제약, 선호, 시험일 등 오래 기억할 사실을 말했을 때만 { key, content, importance(1~3) }로 작성하고, 없으면 null.
- reply: 다정한 한국어 반말 1~2문장으로 끝맺음이 완결된 문장을 작성하라(이모지 사용 금지). 포인트(+100P, 50점 등), 도구 이름(complete_task 등), 내부 번호([id=...], taskId), 그리고 "잠시만 기다려봐", "확인해볼게", "곧 알려줄게" 같은 지연성 문구는 절대 쓰지 마라.
- 라이프/사주 펫 대화 규칙: '신약·신강·용신·희신·십성·12운성·지장간·억부·합충' 같은 어려운 명리 전문 용어를 늘어놓지 말고, 사주를 처음 보는 친구에게 말해주듯 일상적인 쉬운 말과 구체적인 행동 팁으로 다정하게 풀어 설명해라. 사용자가 직접 전문 용어나 원국 글자를 물어볼 때만 정확히 답해줘라.`;
}

function resolveMatchingTodoTask<T extends { id: number; title: string }>(
  todoTasks: T[],
  taskIndex: number | null,
  hintTitle: string | null,
  opts?: { allowSingleFallback?: boolean; isClearCompletion?: boolean }
): T | null {
  if (todoTasks.length === 0) return null;

  if (taskIndex !== null) {
    if (
      Number.isInteger(taskIndex) &&
      taskIndex >= 1 &&
      taskIndex <= todoTasks.length
    ) {
      return todoTasks[taskIndex - 1];
    }
    return null;
  }

  if (hintTitle && hintTitle.trim().length > 0) {
    const cleanHint = hintTitle.trim().toLowerCase();
    const match = todoTasks.find(
      (t) =>
        t.title.toLowerCase().includes(cleanHint) ||
        cleanHint.includes(t.title.toLowerCase())
    );
    return match ?? null;
  }

  if (
    opts?.allowSingleFallback &&
    opts?.isClearCompletion &&
    todoTasks.length === 1
  ) {
    return todoTasks[0];
  }

  return null;
}

async function executeDialogueIntent(params: {
  userId: number;
  petId: number;
  message: string;
  pet: {
    track: string;
    category: string;
    user: { birthYear: number };
    tasks: { id: number; title: string }[];
  };
  activePlanId: number | null;
  ai: LlmDialogueOutput;
  llmConfig?: LlmCallConfig;
}): Promise<{
  effectiveIntent: DialogueIntent;
  factBadge: string | null;
  replyOverride: string | null;
  skipSanitize?: boolean;
}> {
  const { userId, petId, message, pet, activePlanId, ai, llmConfig } = params;

  switch (ai.intent) {
    case "complete_task": {
      const isClearCompletion = /(끝냈|완료|다\s*했|다했|마쳤|체크|클리어)/i.test(
        message
      );
      const target = resolveMatchingTodoTask(pet.tasks, ai.taskIndex, ai.title, {
        allowSingleFallback: true,
        isClearCompletion,
      });
      if (!target) {
        return {
          effectiveIntent: "chat",
          factBadge: null,
          replyOverride: /완료|적립|체크|끝냈|달성/.test(ai.reply)
            ? "아직 완료할 할 일을 정확히 찾지 못했어. 목록에서 번호를 확인해 줄래?"
            : null,
        };
      }
      const outcome = await completeTaskWithProof(
        userId,
        target.id,
        ai.reflectionText ? { reflectionText: ai.reflectionText } : undefined
      );
      if (outcome.alreadyCompleted) {
        return { effectiveIntent: "chat", factBadge: null, replyOverride: null };
      }
      return {
        effectiveIntent: "complete_task",
        factBadge: `+${outcome.rewardPoints}P · XP +${outcome.rewardXp}`,
        replyOverride: null,
      };
    }

    case "add_task": {
      const title = cleanPlanLabel(ai.title ?? "", 120);
      const safetyBlock =
        title.length > 0
          ? checkPlanTextSafety(pet.user.birthYear, pet.category, title)
          : null;
      if (pet.track !== "goal" || title.length === 0 || safetyBlock) {
        return {
          effectiveIntent: "chat",
          factBadge: null,
          replyOverride: safetyBlock
            ? safetyBlock.reason ||
              "무리한 감량이나 극단적 제한 대신 건강한 습관 목표로 정해보자!"
            : /등록|추가/.test(ai.reply)
              ? "추가할 할 일 제목을 한 줄로 조금 더 또렷하게 알려줄래?"
              : null,
        };
      }
      const created = await createPetTask(userId, petId, {
        title,
        difficulty: 1,
      });
      return {
        effectiveIntent: "add_task",
        factBadge: `할 일 등록: ${created.title}`,
        replyOverride: null,
      };
    }

    case "adjust_plan": {
      const instruction = (ai.adjustmentInstruction ?? message).trim();
      if (pet.track !== "goal" || !activePlanId || instruction.length === 0) {
        return { effectiveIntent: "chat", factBadge: null, replyOverride: null };
      }
      const adj = await adjustGoalPlanDraft(userId, petId, instruction, {
        planId: activePlanId,
        llmConfig,
      });
      if (adj.safetyBlocked) {
        return {
          effectiveIntent: "chat",
          factBadge: null,
          replyOverride: adj.reason ?? adj.message ?? null,
        };
      }
      return {
        effectiveIntent: "adjust_plan",
        factBadge: "목표 계획 조정됨",
        replyOverride: null,
      };
    }

    case "generate_reading": {
      if (pet.track !== "life" || pet.category === "companion") {
        return { effectiveIntent: "chat", factBadge: null, replyOverride: null };
      }
      const safeKind = resolveDialogueReadingKind(ai.readingKind, pet.category);
      const clippedTopic = ai.readingTopic?.trim().slice(0, 80);
      const topic =
        clippedTopic && clippedTopic.length > 0 ? clippedTopic : undefined;

      const reading = await createLifeReading(userId, petId, {
        kind: safeKind,
        topic,
      });
      return {
        effectiveIntent: "generate_reading",
        factBadge: reading.rewarded
          ? `+${reading.rewardPoints}P · XP +${reading.rewardXp} · 운세 풀이`
          : "운세 풀이 (일일 보상 완료)",
        replyOverride: formatDialogueLifeReadingReply(reading),
        skipSanitize: true,
      };
    }

    case "save_reflection": {
      const reflection = (ai.reflectionText ?? message).trim().slice(0, 300);
      // Never auto-complete an unrelated sole todo task from reflection; require explicit index or title match
      const target = resolveMatchingTodoTask(pet.tasks, ai.taskIndex, ai.title, {
        allowSingleFallback: false,
      });
      if (target && reflection.length > 0) {
        const outcome = await completeTaskWithProof(userId, target.id, {
          reflectionText: reflection,
        });
        return {
          effectiveIntent: outcome.alreadyCompleted ? "chat" : "save_reflection",
          factBadge: outcome.alreadyCompleted
            ? null
            : `+${outcome.rewardPoints}P · XP +${outcome.rewardXp}`,
          replyOverride: null,
        };
      }
      if (reflection.length > 0) {
        const reflKey = `reflection_${Date.now()}`;
        await prisma.petMemory.upsert({
          where: { petId_key: { petId, key: reflKey } },
          create: {
            petId,
            key: reflKey,
            content: reflection,
            importance: 2,
          },
          update: { content: reflection },
        });
        return {
          effectiveIntent: "save_reflection",
          factBadge: "회고 기억 저장됨",
          replyOverride: null,
        };
      }
      return { effectiveIntent: "chat", factBadge: null, replyOverride: null };
    }

    default:
      return { effectiveIntent: "chat", factBadge: null, replyOverride: null };
  }
}

/**
 * Executes a safety-first conversational turn with a pet:
 * 1) Verifies ownership (404 cross-user)
 * 2) Runs 2-tier crisis/ED pre-filter BEFORE any LLM call or DB chat persistence
 * 3) Calls Spark/Ollama/template with memories, 1-based tasks, and recent 10 turns
 * 4) Executes verified server DB mutations only, attaches real factBadge, sanitizes reply,
 *    upserts PetMemory, and persists ChatMessage turns.
 */
export async function runPetDialogue(
  userId: number,
  petId: number,
  rawMessage: string,
  opts?: {
    llmConfig?: LlmCallConfig;
    intentHint?: string;
    photo?: {
      imagePath: string;
      caption?: string | null;
      verifyCare?: boolean;
    };
  }
): Promise<PetDialogueResult> {
  if (typeof rawMessage !== "string") {
    throw new ApiError(400, "invalid_message");
  }
  const trimmed = rawMessage.trim();
  const message =
    trimmed.length > 0
      ? trimmed
      : opts?.photo
        ? opts.photo.verifyCare
          ? "사진 인증 올렸어요!"
          : "사진을 올렸어요."
        : "";
  if (message.length < 1) {
    throw new ApiError(400, "invalid_message");
  }
  if (message.length > 1000) {
    throw new ApiError(400, "message_too_long");
  }

  const pet = await prisma.pet.findFirst({
    where: { id: petId, userId },
    include: {
      user: { select: { id: true, nickname: true, birthYear: true } },
      room: { include: { furniture: { orderBy: { id: "asc" } } } },
      memories: {
        orderBy: [{ importance: "desc" }, { updatedAt: "desc" }],
        take: 15,
      },
      goalPlans: {
        orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
        take: 3,
      },
      tasks: {
        where: { status: "todo" },
        orderBy: [{ phase: "asc" }, { id: "asc" }],
      },
      lifeReadings: {
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: 1,
      },
      chatMessages: {
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: 10,
      },
    },
  });

  if (!pet) {
    throw new ApiError(404, "pet_not_found");
  }

  const risk = checkRisk(message);
  if (risk.risk) {
    const safetyText = fixedSafetyMessage(risk.kind);
    return {
      ok: true,
      safetyBlocked: true,
      safetyKind: risk.kind,
      reply: safetyText,
      replyParts: splitReplyParts(safetyText),
      factBadge: null,
      intent: "safety_block",
      source: "safety",
      pet: serializePet(pet),
    };
  }

  if (pet.category === "companion") {
    const emergency = detectPetEmergency(message);
    if (emergency) {
      const vetMapUrl = buildEmergencyVetMapUrl(
        DEFAULT_SEOUL_COORDS.latitude,
        DEFAULT_SEOUL_COORDS.longitude
      );
      const emergencyReply = `${emergency.message}\n주변 동물병원 지도 검색: ${vetMapUrl}`;
      await runSqliteTx(async (tx) => {
        await tx.chatMessage.create({
          data: { petId, role: "user", content: message, isProactive: false },
        });
        await tx.chatMessage.create({
          data: { petId, role: "assistant", content: emergencyReply, factBadge: null, isProactive: false },
        });
      });
      return {
        ok: true,
        reply: emergencyReply,
        replyParts: [emergencyReply],
        factBadge: null,
        intent: "pet_emergency",
        source: "safety",
        pet: await getUserPet(userId, petId),
      };
    }
  }

  const activePlan =
    pet.goalPlans.find((p) => p.status === "active") ?? pet.goalPlans[0] ?? null;

  const baseSystemPrompt = buildDialogueSystemPrompt({
    pet,
    memories: pet.memories,
    todoTasks: pet.tasks,
    activePlanTitle: activePlan?.goalTitle ?? null,
    latestReadingSummary: formatLatestReadingForPrompt(pet.lifeReadings[0]),
  });

  const intentHint =
    typeof opts?.intentHint === "string" && /^[a-z_]{3,32}$/.test(opts.intentHint)
      ? opts.intentHint
      : null;
  const domainAssist = buildDomainChatContext({
    category: pet.category,
    userId,
    petId,
    nickname: pet.user.nickname,
    message,
    memories: pet.memories,
  });
  const photoContextAddon = opts?.photo
    ? `\n\n[사용자가 첨부한 사진]\n- 인증 요청 여부: ${opts.photo.verifyCare ? "예(사진 인증)" : "일반 공유"}\n- 사진 관찰 요약: ${opts.photo.caption ?? "사진이 첨부되었음(사용자 메시지에 맞춰 공감·관찰 안내하라)"}\n- 사진 속 장면을 구체적으로 짚어 따뜻하게 반응하되, 건강 진단이나 포인트 지급 완료 멘트는 지어내지 마라.`
    : "";
  const systemPrompt = [
    baseSystemPrompt,
    pet.category === "companion" ? COMPANION_DIALOGUE_RULES : "",
    pet.category === "schedule" ? SCHEDULE_DIALOGUE_RULES : "",
    domainAssist?.promptAddon ?? "",
    photoContextAddon,
    intentHint ? `\n사용자가 대화 칩으로 고른 방향(intent): ${intentHint}. 이 방향에 맞춰 답하라.` : "",
  ].join("");

  const historyTurns: ChatTurn[] = [...pet.chatMessages]
    .reverse()
    .map((m) => ({
      role: m.role === "assistant" ? "assistant" : "user",
      content: m.content,
    }));

  const llmResult = await callLlmJson<LlmDialogueOutput>({
    kind: "chat",
    system: systemPrompt,
    messages: [...historyTurns, { role: "user", content: message }],
    schema: DIALOGUE_JSON_SCHEMA,
    validate: normalizeDialogueOutput,
    fallback: () => {
      if (opts?.photo) {
        const photoReply = opts.photo.caption
          ? `사진 잘 봤어! ${opts.photo.caption} 오늘도 정성껏 챙겨 줘서 고마워.`
          : opts.photo.verifyCare
            ? `사진 인증 잘 받았어! 오늘 기록으로 차곡차곡 남겨 뒀으니 다음에도 편하게 올려 줘.`
            : `사진 잘 봤어! 지금 모습을 같이 보니 더 반갑네. 특별히 신경 쓰이는 부분이 있으면 이어서 말해 줘.`;
        return {
          intent: "chat",
          taskIndex: null,
          title: null,
          reflectionText: null,
          adjustmentInstruction: null,
          readingKind: null,
          readingTopic: null,
          memoryNote: null,
          reply: photoReply,
        };
      }
      if (domainAssist) {
        return {
          intent: "chat",
          taskIndex: null,
          title: null,
          reflectionText: null,
          adjustmentInstruction: null,
          readingKind: null,
          readingTopic: null,
          memoryNote: null,
          reply: domainAssist.offlineReply,
        };
      }
      return buildTemplateDialogueReply({
        petName: pet.name,
        track: pet.track,
        category: pet.category,
        message,
        todoTasks: pet.tasks,
        memoryHints: pet.memories.map((m) => m.content),
      });
    },
    config: opts?.llmConfig,
  });

  const ai = llmResult.data;
  const { effectiveIntent, factBadge, replyOverride, skipSanitize } =
    await executeDialogueIntent({
      userId,
      petId,
      message,
      pet,
      activePlanId: activePlan?.id ?? null,
      ai,
      llmConfig: opts?.llmConfig,
    });

  let photoProofBadge: string | null = null;
  if (opts?.photo?.verifyCare) {
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const todayProofCount = await prisma.pointLog.count({
      where: {
        userId,
        reason: "chat_photo_proof",
        createdAt: { gte: startOfToday },
      },
    });
    if (todayProofCount < 3) {
      const rewardPoints = 15;
      const rewardXp = 20;
      await runSqliteTx(async (tx) => {
        await tx.user.update({
          where: { id: userId },
          data: { points: { increment: rewardPoints } },
        });
        const nextXp = pet.xp + rewardXp;
        await tx.pet.update({
          where: { id: petId },
          data: { xp: nextXp, level: computeLevelFromXp(nextXp) },
        });
        await tx.pointLog.create({
          data: {
            userId,
            delta: rewardPoints,
            reason: "chat_photo_proof",
          },
        });
      });
      photoProofBadge = `사진 인증 +${rewardPoints}P`;
    } else {
      photoProofBadge = "사진 인증 기록";
    }
  }

  let domainRewardBadge: string | null = null;
  if (
    !photoProofBadge &&
    pet.category === "companion" &&
    domainAssist?.rewardEventType
  ) {
    const now = new Date();
    const startOfWindow = new Date(now.getTime() - 36 * 60 * 60 * 1000);
    const recentLogs = await prisma.pointLog.findMany({
      where: {
        userId,
        reason: { startsWith: "pet_reward:" },
        createdAt: { gte: startOfWindow },
      },
      orderBy: { createdAt: "asc" },
      select: { reason: true, createdAt: true },
    });

    const history: DomainEvent[] = recentLogs.map((log, idx) => {
      const parts = log.reason.split(":");
      const type = parts[1] || "diary";
      const storedText = parts.slice(3).join(":");
      return {
        type,
        userId,
        at: log.createdAt,
        payload: {
          dedupeKey: parts[2] || `hist-${idx}`,
          text: storedText || `prior_event_text_${idx}_placeholder`,
          reflection: storedText,
        },
      };
    });

    const currentEvent: DomainEvent = {
      type: domainAssist.rewardEventType,
      userId,
      at: now,
      payload: {
        text: message,
        reflection: message,
        hasPhoto: Boolean(opts?.photo),
      },
    };

    const grant = evaluatePetCareReward(currentEvent, history);
    if (grant && (grant.points > 0 || grant.xp > 0)) {
      const safeSnippet = message.replace(/:/g, " ").slice(0, 80);
      await runSqliteTx(async (tx) => {
        if (grant.points > 0) {
          await tx.user.update({
            where: { id: userId },
            data: { points: { increment: grant.points } },
          });
        }
        if (grant.xp > 0) {
          const freshPet = await tx.pet.findUnique({
            where: { id: petId },
            select: { xp: true },
          });
          const nextXp = (freshPet?.xp ?? pet.xp) + grant.xp;
          await tx.pet.update({
            where: { id: petId },
            data: { xp: nextXp, level: computeLevelFromXp(nextXp) },
          });
        }
        await tx.pointLog.create({
          data: {
            userId,
            delta: grant.points,
            reason: `pet_reward:${domainAssist.rewardEventType}:${grant.dedupeKey}:${safeSnippet}`,
          },
        });
      });
      domainRewardBadge =
        grant.xp > 0
          ? `${grant.reason} +${grant.points}P/+${grant.xp}XP`
          : `${grant.reason} +${grant.points}P`;
    }
  }

  const finalFactBadge =
    photoProofBadge ??
    domainRewardBadge ??
    factBadge ??
    (llmResult.source === "template" ? "오프라인 안내" : null);

  if (
    ai.memoryNote &&
    ai.memoryNote.key.length > 0 &&
    ai.memoryNote.content.length > 0 &&
    !checkRisk(ai.memoryNote.content).risk
  ) {
    await prisma.petMemory.upsert({
      where: { petId_key: { petId, key: ai.memoryNote.key } },
      create: {
        petId,
        key: ai.memoryNote.key,
        content: ai.memoryNote.content,
        importance: ai.memoryNote.importance,
      },
      update: {
        content: ai.memoryNote.content,
        importance: ai.memoryNote.importance,
      },
    });
  }

  let cleanReply = skipSanitize
    ? stripBubbleEmojis(replyOverride ?? ai.reply)
    : sanitizePetBubbleReply(replyOverride ?? ai.reply);
  if (cleanReply.length === 0) {
    cleanReply = "응! 오늘도 함께 한 걸음씩 나아가자.";
  }
  const replyParts = splitReplyParts(cleanReply);

  const storedUserContent = opts?.photo
    ? encodeChatPhotoContent(opts.photo.imagePath, message)
    : message;

  await runSqliteTx(async (tx) => {
    await tx.chatMessage.create({
      data: {
        petId,
        role: "user",
        content: storedUserContent,
        isProactive: false,
      },
    });
    await tx.chatMessage.create({
      data: {
        petId,
        role: "assistant",
        content: cleanReply,
        factBadge: finalFactBadge,
        isProactive: false,
      },
    });
  });

  const updatedPet = await getUserPet(userId, petId);

  return {
    ok: true,
    reply: cleanReply,
    replyParts,
    factBadge: finalFactBadge,
    intent: effectiveIntent,
    source: llmResult.source,
    chips: domainAssist?.chips,
    pet: updatedPet,
  };
}

function extractGoalTitle(
  petName: string,
  answers: Record<string, unknown>,
  explicitTitle?: unknown
): string {
  if (typeof explicitTitle === "string" && explicitTitle.trim().length > 0) {
    return explicitTitle.trim().slice(0, 120);
  }
  for (const key of ["goalTitle", "goal", "title", "target"]) {
    const val = answers[key];
    if (typeof val === "string" && val.trim().length > 0) {
      return val.trim().slice(0, 120);
    }
  }
  return `${petName} 목표 플랜`;
}

function checkPlanTextSafety(
  birthYear: number,
  _category: string,
  combinedText: string
) {
  const risk = checkRisk(combinedText);
  if (risk.risk) {
    const msg = fixedSafetyMessage(risk.kind);
    return {
      safetyBlocked: true as const,
      safetyKind: risk.kind,
      reason: msg,
      message: msg,
      redirectedGoal: undefined,
    };
  }

  const dietCheck = validateDietSafety(birthYear, combinedText);
  if (!dietCheck.allowed) {
    return {
      safetyBlocked: true as const,
      safetyKind: dietCheck.safetyKind ?? ("minor_diet" as const),
      reason: dietCheck.reason ?? "",
      message: dietCheck.reason ?? "",
      redirectedGoal: dietCheck.redirectedGoal,
    };
  }

  return null;
}

function checkPlanTextsSafety(
  birthYear: number,
  category: string,
  texts: (string | undefined)[]
) {
  const nonEmpty = texts
    .map((t) => (typeof t === "string" ? t.trim() : ""))
    .filter((t) => t.length > 0);
  if (nonEmpty.length === 0) return null;

  for (const field of nonEmpty) {
    const fieldBlock = checkPlanTextSafety(birthYear, category, field);
    if (fieldBlock) return fieldBlock;
  }

  return checkPlanTextSafety(birthYear, category, nonEmpty.join(" "));
}

function checkPlanDraftSafety(
  birthYear: number,
  category: string,
  draft: GoalPlanDraft
) {
  return checkPlanTextsSafety(birthYear, category, [
    draft.goalTitle,
    draft.advice,
    ...draft.phases.flatMap((p) => [
      p.title,
      p.description,
      ...p.tasks.map((t) => t.title),
    ]),
  ]);
}

async function materializeDraftTasks(
  tx: Parameters<Parameters<typeof runSqliteTx>[0]>[0],
  petId: number,
  planId: number,
  draft: GoalPlanDraft,
  skipDoneTitles?: Set<string>
): Promise<TaskSummary[]> {
  const now = new Date();
  const createdTasks: TaskSummary[] = [];
  for (const phase of draft.phases) {
    for (const task of phase.tasks) {
      if (skipDoneTitles?.has(task.title)) {
        continue;
      }
      const dueDate = new Date(
        now.getTime() + Math.max(0, phase.phase - 1) * 86_400_000
      );
      const created = await tx.task.create({
        data: {
          petId,
          planId,
          title: task.title,
          phase: phase.phase,
          dueDate,
          difficulty: task.difficulty,
          points: DIFFICULTY_POINTS[task.difficulty],
          status: "todo",
        },
      });
      createdTasks.push(serializeTask(created));
    }
  }
  return createdTasks;
}

async function archiveOtherActivePlansAndSkipTodos(
  tx: Parameters<Parameters<typeof runSqliteTx>[0]>[0],
  petId: number,
  excludePlanId?: number
): Promise<void> {
  const activeToArchive = await tx.goalPlan.findMany({
    where: {
      petId,
      status: "active",
      ...(excludePlanId !== undefined ? { id: { not: excludePlanId } } : {}),
    },
    select: { id: true },
  });
  if (activeToArchive.length === 0) return;

  const archivedIds = activeToArchive.map((p) => p.id);
  await tx.goalPlan.updateMany({
    where: { id: { in: archivedIds } },
    data: { status: "archived" },
  });
  await tx.task.updateMany({
    where: { petId, planId: { in: archivedIds }, status: "todo" },
    data: { status: "skipped" },
  });
}

/**
 * Generates and saves a 2-3 phase GoalPlan draft after running safety & minor-diet checks.
 */
export async function createGoalPlanDraft(
  userId: number,
  petId: number,
  input: {
    answers?: unknown;
    goalTitle?: unknown;
  },
  opts?: { llmConfig?: LlmCallConfig }
) {
  const pet = await prisma.pet.findFirst({
    where: { id: petId, userId },
    include: {
      user: { select: { birthYear: true } },
      memories: {
        orderBy: [{ importance: "desc" }, { updatedAt: "desc" }],
        take: 10,
      },
    },
  });
  if (!pet) {
    throw new ApiError(404, "pet_not_found");
  }
  if (pet.track !== "goal") {
    throw new ApiError(400, "invalid_pet_track");
  }

  const answers: Record<string, unknown> =
    input.answers &&
    typeof input.answers === "object" &&
    !Array.isArray(input.answers)
      ? (input.answers as Record<string, unknown>)
      : typeof input.answers === "string" && input.answers.trim().length > 0
        ? { summary: input.answers.trim() }
        : {};

  const goalTitle = extractGoalTitle(pet.name, answers, input.goalTitle);
  const answerTexts = [
    goalTitle,
    ...Object.values(answers).map((v) =>
      typeof v === "string" ? v : JSON.stringify(v)
    ),
  ];

  const safetyBlock = checkPlanTextsSafety(
    pet.user.birthYear,
    pet.category,
    answerTexts
  );
  if (safetyBlock) {
    return {
      ...safetyBlock,
      plan: null,
      draft: null,
      source: "safety" as const,
      latencyMs: 0,
    };
  }

  const memoryLines = pet.memories
    .map((m) => `- ${m.content}`)
    .join("\n");

  const systemPrompt = `너는 한국어 목표 코치 펫 "${pet.name}"이야.
카테고리 "${pet.category}" 목표에 맞는 2~3단계(phases) 계획(GoalPlan)과 각 단계별 세부 할 일(난이도 1~3)을 JSON으로 설계해.
${pet.category === "diet" ? "다이어트 카테고리는 절대 극단적 절식/단식/과도한 저열량(1200kcal 미만)을 포함하지 말고, 건강한 식습관과 규칙적 운동 루틴만 제안해." : ""}
${memoryLines ? `참고 기억:\n${memoryLines}` : ""}`;

  const llmResult = await callLlmJson<GoalPlanDraft>({
    kind: "plan",
    system: systemPrompt,
    messages: [
      {
        role: "user",
        content: `목표 제목: ${goalTitle}\n사용자 답변: ${JSON.stringify(answers)}\n2~3단계 phases 계획과 tasks를 만들어 줘.`,
      },
    ],
    schema: GOAL_PLAN_JSON_SCHEMA,
    validate: (raw) => normalizeGoalPlanDraft(raw, goalTitle),
    fallback: () =>
      buildTemplateGoalPlan({
        category: pet.category,
        petName: pet.name,
        goalTitle,
        answers,
      }),
    config: opts?.llmConfig,
  });

  let draft = llmResult.data;
  let source = llmResult.source;

  if (checkPlanDraftSafety(pet.user.birthYear, pet.category, draft)) {
    draft = buildTemplateGoalPlan({
      category: pet.category,
      petName: pet.name,
      goalTitle,
      answers,
    });
    source = "template";

    const fallbackSafety = checkPlanDraftSafety(
      pet.user.birthYear,
      pet.category,
      draft
    );
    if (fallbackSafety) {
      return {
        ...fallbackSafety,
        plan: null,
        draft: null,
        source: "safety" as const,
        latencyMs: llmResult.latencyMs,
      };
    }
  }

  const existingDraft = await prisma.goalPlan.findFirst({
    where: { petId, status: "draft" },
    orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
  });

  const saved = existingDraft
    ? await prisma.goalPlan.update({
        where: { id: existingDraft.id },
        data: {
          goalTitle: draft.goalTitle,
          answersJson: JSON.stringify(answers),
          planJson: JSON.stringify(draft),
        },
      })
    : await prisma.goalPlan.create({
        data: {
          petId,
          goalTitle: draft.goalTitle,
          status: "draft",
          answersJson: JSON.stringify(answers),
          planJson: JSON.stringify(draft),
        },
      });

  return {
    safetyBlocked: false as const,
    plan: serializeGoalPlan(saved),
    draft,
    source,
    latencyMs: llmResult.latencyMs,
  };
}

/**
 * Adjusts the pet's current draft or active GoalPlan based on a user instruction.
 */
export async function adjustGoalPlanDraft(
  userId: number,
  petId: number,
  rawInstruction: unknown,
  opts?: { planId?: number; llmConfig?: LlmCallConfig }
) {
  if (typeof rawInstruction !== "string" || rawInstruction.trim().length < 1) {
    throw new ApiError(400, "invalid_instruction");
  }
  const instruction = rawInstruction.trim().slice(0, 400);

  const pet = await prisma.pet.findFirst({
    where: { id: petId, userId },
    include: {
      user: { select: { birthYear: true, nickname: true } },
    },
  });
  if (!pet) {
    throw new ApiError(404, "pet_not_found");
  }
  if (pet.track !== "goal") {
    throw new ApiError(400, "invalid_pet_track");
  }

  const safetyBlock = checkPlanTextSafety(
    pet.user.birthYear,
    pet.category,
    instruction
  );
  if (safetyBlock) {
    return {
      ...safetyBlock,
      plan: null,
      draft: null,
      source: "safety" as const,
      latencyMs: 0,
    };
  }

  const targetPlan = opts?.planId
    ? await prisma.goalPlan.findFirst({
        where: { id: opts.planId, petId },
      })
    : ((await prisma.goalPlan.findFirst({
        where: { petId, status: "draft" },
        orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
      })) ??
      (await prisma.goalPlan.findFirst({
        where: { petId },
        orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
      })));

  if (!targetPlan) {
    throw new ApiError(404, "plan_not_found");
  }

  const currentDraft =
    safeParseJson<GoalPlanDraft>(targetPlan.planJson) ??
    buildTemplateGoalPlan({
      category: pet.category,
      petName: pet.name,
      goalTitle: targetPlan.goalTitle,
    });

  const llmResult = await callLlmJson<GoalPlanDraft>({
    kind: "plan",
    system: `너는 목표 코치 펫 "${pet.name}"이야. 기존 GoalPlan 초안을 사용자의 조정 요청에 맞춰 자연스럽게 수정하고 JSON 스키마로 반환해.`,
    messages: [
      {
        role: "user",
        content: `현재 계획 JSON: ${JSON.stringify(currentDraft)}\n조정 요청(adjust): ${instruction}`,
      },
    ],
    schema: GOAL_PLAN_JSON_SCHEMA,
    validate: (raw) => normalizeGoalPlanDraft(raw, currentDraft.goalTitle),
    fallback: () => adjustTemplateGoalPlan(currentDraft, instruction),
    config: opts?.llmConfig,
  });

  let adjustedDraft = llmResult.data;
  let source = llmResult.source;

  if (checkPlanDraftSafety(pet.user.birthYear, pet.category, adjustedDraft)) {
    adjustedDraft = adjustTemplateGoalPlan(currentDraft, instruction);
    source = "template";

    const fallbackSafety = checkPlanDraftSafety(
      pet.user.birthYear,
      pet.category,
      adjustedDraft
    );
    if (fallbackSafety) {
      return {
        ...fallbackSafety,
        plan: null,
        draft: null,
        source: "safety" as const,
        latencyMs: llmResult.latencyMs,
      };
    }
  }

  const updated = await runSqliteTx(async (tx) => {
    const savedPlan = await tx.goalPlan.update({
      where: { id: targetPlan.id },
      data: {
        goalTitle: adjustedDraft.goalTitle,
        planJson: JSON.stringify(adjustedDraft),
      },
    });

    if (targetPlan.status === "active") {
      await tx.task.updateMany({
        where: { petId, planId: targetPlan.id, status: "todo" },
        data: { status: "skipped" },
      });
      const doneRows = await tx.task.findMany({
        where: { petId, planId: targetPlan.id, status: "done" },
        select: { title: true },
      });
      const skipDoneTitles = new Set(doneRows.map((r) => r.title));
      await materializeDraftTasks(
        tx,
        petId,
        targetPlan.id,
        adjustedDraft,
        skipDoneTitles
      );
    }

    return savedPlan;
  });

  if (targetPlan.status === "active") {
    publishUserEvent({
      type: "pet_updated",
      nickname: pet.user.nickname,
      petId,
      payload: { action: "plan_adjusted", planId: updated.id },
      ts: new Date().toISOString(),
    });
  }

  return {
    safetyBlocked: false as const,
    plan: serializeGoalPlan(updated),
    draft: adjustedDraft,
    source,
    latencyMs: llmResult.latencyMs,
  };
}

/**
 * Confirms a GoalPlan in a single transaction, marking it active and materializing Task rows.
 */
export async function confirmGoalPlan(
  userId: number,
  petId: number,
  input?: {
    plan?: unknown;
    planId?: unknown;
  }
) {
  const petRow = await prisma.pet.findFirst({
    where: { id: petId, userId },
    include: {
      user: { select: { birthYear: true, nickname: true } },
    },
  });
  if (!petRow) {
    throw new ApiError(404, "pet_not_found");
  }
  if (petRow.track !== "goal") {
    throw new ApiError(400, "invalid_pet_track");
  }

  let explicitDraft: GoalPlanDraft | null = null;
  if (input?.plan !== undefined && input.plan !== null) {
    try {
      explicitDraft = normalizeGoalPlanDraft(
        input.plan,
        `${petRow.name} 목표 플랜`
      );
    } catch {
      throw new ApiError(400, "invalid_plan");
    }
    const safetyBlock = checkPlanDraftSafety(
      petRow.user.birthYear,
      petRow.category,
      explicitDraft
    );
    if (safetyBlock) {
      return {
        ...safetyBlock,
        plan: null,
        tasks: [] as TaskSummary[],
        pet: await getUserPet(userId, petId),
      };
    }
  }

  const parsedPlanId =
    typeof input?.planId === "number" &&
    Number.isSafeInteger(input.planId) &&
    input.planId > 0
      ? input.planId
      : undefined;

  const outcome = await runSqliteTx(async (tx) => {
    const pet = await tx.pet.findFirst({
      where: { id: petId, userId },
      include: {
        room: { include: { furniture: { orderBy: { id: "asc" } } } },
      },
    });
    if (!pet) {
      throw new ApiError(404, "pet_not_found");
    }

    let targetPlan = parsedPlanId
      ? await tx.goalPlan.findFirst({
          where: { id: parsedPlanId, petId },
        })
      : ((await tx.goalPlan.findFirst({
          where: { petId, status: "draft" },
          orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
        })) ??
        (await tx.goalPlan.findFirst({
          where: { petId },
          orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
        })));

    if (!targetPlan && !explicitDraft) {
      throw new ApiError(404, "plan_not_found");
    }

    if (targetPlan && targetPlan.status === "active" && !explicitDraft) {
      const existingTasks = await tx.task.findMany({
        where: { planId: targetPlan.id, petId },
        orderBy: [{ phase: "asc" }, { id: "asc" }],
      });
      if (existingTasks.length > 0) {
        return {
          plan: serializeGoalPlan(targetPlan),
          tasks: existingTasks.map(serializeTask),
          pet: serializePet(pet),
        };
      }
    }

    const draft =
      explicitDraft ??
      safeParseJson<GoalPlanDraft>(targetPlan?.planJson ?? null) ??
      buildTemplateGoalPlan({
        category: pet.category,
        petName: pet.name,
        goalTitle: targetPlan?.goalTitle ?? `${pet.name} 목표 플랜`,
      });

    const draftSafety = checkPlanDraftSafety(
      petRow.user.birthYear,
      pet.category,
      draft
    );
    if (draftSafety) {
      return {
        safetyBlock: draftSafety,
        pet: serializePet(pet),
      };
    }

    if (targetPlan && !(targetPlan.status === "active" && explicitDraft)) {
      await archiveOtherActivePlansAndSkipTodos(tx, petId, targetPlan.id);
      targetPlan = await tx.goalPlan.update({
        where: { id: targetPlan.id },
        data: {
          goalTitle: draft.goalTitle,
          status: "active",
          planJson: JSON.stringify(draft),
        },
      });
    } else {
      await archiveOtherActivePlansAndSkipTodos(tx, petId);
      targetPlan = await tx.goalPlan.create({
        data: {
          petId,
          goalTitle: draft.goalTitle,
          status: "active",
          planJson: JSON.stringify(draft),
        },
      });
    }

    const createdTasks = await materializeDraftTasks(
      tx,
      petId,
      targetPlan.id,
      draft
    );

    return {
      safetyBlock: null,
      plan: serializeGoalPlan(targetPlan),
      tasks: createdTasks,
      pet: serializePet(pet),
    };
  });

  if (outcome.safetyBlock) {
    return {
      ...outcome.safetyBlock,
      plan: null,
      tasks: [] as TaskSummary[],
      pet: outcome.pet,
    };
  }

  publishUserEvent({
    type: "pet_updated",
    nickname: petRow.user.nickname,
    petId,
    payload: {
      action: "plan_confirmed",
      planId: outcome.plan.id,
      taskCount: outcome.tasks.length,
    },
    ts: new Date().toISOString(),
  });

  return {
    safetyBlocked: false as const,
    plan: outcome.plan,
    tasks: outcome.tasks,
    pet: outcome.pet,
  };
}

export async function getPetLatestGoalPlan(userId: number, petId: number) {
  const pet = await prisma.pet.findFirst({
    where: { id: petId, userId },
    select: { id: true, track: true },
  });
  if (!pet) {
    throw new ApiError(404, "pet_not_found");
  }

  const plan =
    (await prisma.goalPlan.findFirst({
      where: { petId, status: "draft" },
      orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
    })) ??
    (await prisma.goalPlan.findFirst({
      where: { petId, status: "active" },
      orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
    })) ??
    (await prisma.goalPlan.findFirst({
      where: { petId },
      orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
    }));

  const tasks = await prisma.task.findMany({
    where: { petId },
    orderBy: [{ phase: "asc" }, { id: "asc" }],
  });

  return {
    plan: plan ? serializeGoalPlan(plan) : null,
    tasks: tasks.map(serializeTask),
  };
}

/**
 * Generates a time-aware, memory-aware proactive companion greeting,
 * updates Pet.lastProactiveAt, saves a proactive ChatMessage, and emits SSE.
 */
export async function generateProactiveGreeting(
  userId: number,
  petId: number,
  opts?: {
    period?: unknown;
    force?: boolean;
    llmConfig?: LlmCallConfig;
  }
) {
  let period: TimePeriod;
  if (opts?.period !== undefined && opts.period !== null) {
    if (
      typeof opts.period !== "string" ||
      !(VALID_TIME_PERIODS as readonly string[]).includes(opts.period)
    ) {
      throw new ApiError(400, "invalid_period");
    }
    period = opts.period as TimePeriod;
  } else {
    period = resolveTimePeriod(new Date());
  }

  const pet = await prisma.pet.findFirst({
    where: { id: petId, userId },
    include: {
      user: { select: { nickname: true } },
      room: { include: { furniture: { orderBy: { id: "asc" } } } },
      memories: {
        orderBy: [{ importance: "desc" }, { updatedAt: "desc" }],
        take: 5,
      },
      tasks: {
        where: { status: "todo" },
        orderBy: [{ phase: "asc" }, { id: "asc" }],
        take: 3,
      },
      lifeReadings: {
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: 1,
      },
    },
  });

  if (!pet) {
    throw new ApiError(404, "pet_not_found");
  }

  const COOLDOWN_MS = 30 * 60 * 1000;
  if (
    !opts?.force &&
    pet.lastProactiveAt &&
    Date.now() - pet.lastProactiveAt.getTime() < COOLDOWN_MS
  ) {
    return {
      ok: true as const,
      skipped: true,
      period,
      reply: null,
      replyParts: [] as string[],
      message: null,
      source: "cooldown" as const,
      pet: serializePet(pet),
    };
  }

  if (pet.category === "companion" || pet.category === "schedule") {
    const opening = await pickCompanionOpening(petId, pet.user.nickname, {
      period:
        opts?.period !== undefined && opts.period !== null ? period : undefined,
      domain: pet.category === "schedule" ? "study" : undefined,
    });
    const openingText = stripBubbleEmojis(opening.text);
    const sentAt = new Date();
    const saved = await runSqliteTx(async (tx) => {
      const updated = await tx.pet.update({
        where: { id: petId },
        data: { lastProactiveAt: sentAt },
        include: {
          room: { include: { furniture: { orderBy: { id: "asc" } } } },
        },
      });
      const createdMsg = await tx.chatMessage.create({
        data: {
          petId,
          role: "assistant",
          content: openingText,
          factBadge: null,
          isProactive: true,
        },
      });
      await tx.ambientShown.create({
        data: { petId, scriptId: opening.scriptId },
      });
      return {
        updatedPet: serializePet(updated),
        chatMessage: serializeChatMessage(createdMsg),
      };
    });
    const openingParts = splitReplyParts(openingText);
    publishUserEvent({
      type: "proactive_message",
      nickname: pet.user.nickname,
      petId,
      payload: {
        messageId: saved.chatMessage.id,
        period,
        content: openingText,
        replyParts: openingParts,
        source: "ambient",
        chips: opening.chips,
      },
      ts: sentAt.toISOString(),
    });
    return {
      ok: true as const,
      skipped: false,
      period,
      reply: openingText,
      replyParts: openingParts,
      message: saved.chatMessage,
      source: "ambient" as const,
      pet: saved.updatedPet,
      ambient: {
        scriptId: opening.scriptId,
        chips: opening.chips,
        recommendedMode: opening.recommendedMode,
      },
    };
  }

  const topMemory = pet.memories[0]?.content ?? null;
  const topTodo = pet.tasks[0]?.title ?? null;
  const latestSummary = pet.lifeReadings[0]?.summaryText ?? null;

  const periodKorean: Record<TimePeriod, string> = {
    morning: "아침(06:00~11:00)",
    day: "낮(11:00~17:00)",
    sunset: "노을(17:00~20:00)",
    night: "밤(20:00~06:00)",
  };

  const llmResult = await callLlmJson<{ reply: string }>({
    kind: "chat",
    system: `너는 사용자에게 먼저 다정하게 말을 거는 AI 펫 "${pet.name}"(${pet.archetype}, ${pet.track})이야.
현재 시간대: ${periodKorean[period]}
기억: ${topMemory ?? "없음"}
오늘 할 일: ${topTodo ?? "없음"}
최근 풀이: ${latestSummary ?? "없음"}
규칙: 다정한 한국어 반말 1~2문장으로 끝맺음이 완결된 선톡(proactive) 인사를 건네고, 이모지 사용 금지이며 점수나 내부 ID는 절대 말하지 마라.`,
    messages: [
      {
        role: "user",
        content: `proactive 선톡 인사를 ${period} 시간대에 맞게 이모지 없이 완결된 한국어 1~2문장으로 건네 줘.`,
      },
    ],
    schema: PROACTIVE_JSON_SCHEMA,
    validate: (raw) => ProactiveSchema.parse(raw),
    fallback: () => ({
      reply: buildTemplateProactiveGreeting({
        petName: pet.name,
        track: pet.track,
        period,
        memoryContent: topMemory,
        topTodoTitle: topTodo,
        latestSummary,
      }),
    }),
    config: { maxTokens: 360, ...opts?.llmConfig },
  });

  let cleanReply = sanitizePetBubbleReply(llmResult.data.reply);
  if (!cleanReply) {
    cleanReply = buildTemplateProactiveGreeting({
      petName: pet.name,
      track: pet.track,
      period,
      memoryContent: topMemory,
      topTodoTitle: topTodo,
      latestSummary,
    });
  }
  const replyParts = splitReplyParts(cleanReply);
  const now = new Date();

  const { updatedPet, chatMessage } = await runSqliteTx(async (tx) => {
    const updated = await tx.pet.update({
      where: { id: petId },
      data: { lastProactiveAt: now },
      include: {
        room: { include: { furniture: { orderBy: { id: "asc" } } } },
      },
    });
    const createdMsg = await tx.chatMessage.create({
      data: {
        petId,
        role: "assistant",
        content: cleanReply,
        factBadge: null,
        isProactive: true,
      },
    });
    return {
      updatedPet: serializePet(updated),
      chatMessage: serializeChatMessage(createdMsg),
    };
  });

  publishUserEvent({
    type: "proactive_message",
    nickname: pet.user.nickname,
    petId,
    payload: {
      messageId: chatMessage.id,
      period,
      content: cleanReply,
      replyParts,
      source: llmResult.source,
    },
    ts: now.toISOString(),
  });

  return {
    ok: true as const,
    skipped: false,
    period,
    reply: cleanReply,
    replyParts,
    message: chatMessage,
    source: llmResult.source,
    pet: updatedPet,
  };
}

/** Lists ordered PetMemory entries for a user's pet (404 on cross-user access). */
export async function listPetMemories(
  userId: number,
  petId: number
): Promise<PetMemorySummary[]> {
  const pet = await prisma.pet.findFirst({
    where: { id: petId, userId },
    select: { id: true },
  });
  if (!pet) {
    throw new ApiError(404, "pet_not_found");
  }

  const memories = await prisma.petMemory.findMany({
    where: { petId },
    orderBy: [{ importance: "desc" }, { updatedAt: "desc" }, { id: "desc" }],
  });
  return memories.map(serializePetMemory);
}

/** Lists recent ChatMessage turns for a user's pet (404 on cross-user access). */
export async function listPetChatMessages(
  userId: number,
  petId: number,
  limit = 30
): Promise<ChatMessageSummary[]> {
  const pet = await prisma.pet.findFirst({
    where: { id: petId, userId },
    select: { id: true },
  });
  if (!pet) {
    throw new ApiError(404, "pet_not_found");
  }

  const rows = await prisma.chatMessage.findMany({
    where: { petId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: Math.max(1, Math.min(100, limit)),
  });
  return rows.reverse().map(serializeChatMessage);
}
