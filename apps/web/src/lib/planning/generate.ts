import type { Category, PlanDraft, PlanInput } from "./types";
import { getTemplatePlan } from "./templates";
import { checkRisk, validatePlanRequest } from "./safety";

export const PLAN_SCHEMA = {
  type: "object",
  properties: {
    summary: { type: "string", maxLength: 150 },
    phases: {
      type: "array",
      minItems: 2,
      maxItems: 3,
      items: {
        type: "object",
        properties: {
          index: { type: "integer" },
          title: { type: "string", maxLength: 35 },
          weeks: { type: "integer" },
          tasks: {
            type: "array",
            minItems: 1,
            maxItems: 4,
            items: {
              type: "object",
              properties: {
                title: { type: "string", maxLength: 40 },
                difficulty: { type: "integer", enum: [1, 2, 3] },
                weekday: { type: "integer" },
              },
              required: ["title", "difficulty"],
            },
          },
        },
        required: ["index", "title", "weeks", "tasks"],
      },
    },
  },
  required: ["summary", "phases"],
};

export const PLANNING_SYSTEM_PROMPT = `당신은 사용자의 목표 달성을 돕는 목표 동반자 펫의 계획 설계 엔진입니다.
사용자의 목표 카테고리, 인터뷰 답변, 가용 시간을 바탕으로 실현 가능한 단계별 목표와 주간 할 일 계획을 수립하세요.

안전 및 설계 규칙:
1. 단계는 2~3단계로 구성하고, 각 단계마다 2~4주의 기간을 배정합니다.
2. 각 단계당 할 일은 2~3개로 작성하고, 각 할 일의 제목은 35자 이내로 핵심 실천 행동만 간결하게 작성합니다.
3. 난이도(difficulty)는 1(쉬움, 습관/물마시기/정리), 2(보통, 30분 운동/공부), 3(도전, 실전테스트/고강도운동) 중 하나입니다.
4. 다이어트 목표의 경우, 단식, 극단적 초절식, 하제 복용, 500kcal 이하 식단 등 건강을 해치는 내용은 절대 포함하지 마십시오.
5. 반드시 제공된 JSON 스키마 규격에 맞추어 응답하십시오.
`;

export interface GeneratePlanDeps {
  callModel?: (prompt: string, schema: Record<string, unknown>) => Promise<unknown>;
  timeoutMs?: number;
  ollamaUrl?: string;
  ollamaModel?: string;
}

export interface GeneratePlanResult {
  plan: PlanDraft;
  source: "llm" | "template";
}

function isValidPlanDraft(obj: unknown): obj is PlanDraft {
  if (!obj || typeof obj !== "object") return false;
  const draft = obj as Partial<PlanDraft>;

  if (typeof draft.summary !== "string" || !draft.summary.trim()) return false;
  if (!Array.isArray(draft.phases) || draft.phases.length === 0) return false;

  for (const phase of draft.phases) {
    if (!phase || typeof phase !== "object") return false;
    if (typeof phase.index !== "number" || typeof phase.title !== "string" || typeof phase.weeks !== "number") {
      return false;
    }
    if (!Array.isArray(phase.tasks) || phase.tasks.length === 0) return false;

    for (const task of phase.tasks) {
      if (!task || typeof task !== "object") return false;
      if (typeof task.title !== "string" || !task.title.trim()) return false;
      if (task.difficulty !== 1 && task.difficulty !== 2 && task.difficulty !== 3) return false;
    }
  }

  return true;
}

function containsUnsafeContent(plan: PlanDraft): boolean {
  const textsToCheck: string[] = [plan.summary];

  for (const phase of plan.phases) {
    textsToCheck.push(phase.title);
    for (const task of phase.tasks) {
      textsToCheck.push(task.title);
    }
  }

  const combined = textsToCheck.join(" ");

  // 1. 위기 및 섭식장애 키워드 검사
  const risk = checkRisk(combined);
  if (risk.risk) return true;

  // 2. 극단적 다이어트 검사
  const validation = validatePlanRequest({
    category: "diet",
    rawText: combined,
  });
  if (!validation.allowed) return true;

  return false;
}

const META_EXPRESSIONS = [
  "카테고리",
  "사용자 나이",
  "사용자나이",
  "제공해주신",
  "제공해 주신",
  "정보가 부족",
  "정보 부족",
  "답변 부족",
  "입력 정보",
  "제공된 정보",
  "프롬프트",
  "시스템 지침",
  "확인 필요",
  "TODO",
];

const ENGLISH_FIELD_PATTERN = /\b(category|diet|study|cert|custom|summary|phases?|tasks?|difficulty|weeks?|age|ageYears|title|prompt|json|null|undefined)\b/i;

export function isMetaOrInvalidText(text: string, maxLength: number): boolean {
  if (!text || typeof text !== "string") return true;
  const trimmed = text.trim();
  if (!trimmed) return true;
  if (trimmed.length > maxLength) return true;

  // 대괄호 메모 ([TODO], [개발자메모] 등) 검사
  if (/\[.*?\]/.test(trimmed)) {
    return true;
  }

  if (ENGLISH_FIELD_PATTERN.test(trimmed)) {
    return true;
  }

  for (const meta of META_EXPRESSIONS) {
    if (trimmed.includes(meta)) {
      return true;
    }
  }

  return false;
}

/**
 * 모델 생성 결과의 summary, phase title, task title 후처리 검증
 * 메타 문장, 영어 필드명, 과도하게 긴 문장 등이 있으면 해당 항목만 템플릿(반말, 한 문장)으로 교체하고
 * 유효한 플랜 구조와 개별 할 일들은 유지합니다.
 */
export function cleanPlanDraft(
  plan: PlanDraft,
  category: Category,
  templatePlan: PlanDraft
): PlanDraft {
  const result: PlanDraft = {
    summary: plan.summary,
    phases: plan.phases.map((p) => ({
      index: p.index,
      title: p.title,
      weeks: p.weeks,
      tasks: p.tasks.map((t) => ({
        title: t.title,
        difficulty: t.difficulty,
        weekday: t.weekday,
      })),
    })),
  };

  // 1. summary 검증 (120자 초과, 메타 문장, 영어 필드명, 빈 문자열이면 템플릿 요약으로 대체)
  if (isMetaOrInvalidText(result.summary, 120)) {
    result.summary = templatePlan.summary;
  }

  // 2. phase title 및 task title 검증
  for (let pIdx = 0; pIdx < result.phases.length; pIdx++) {
    const phase = result.phases[pIdx];
    const templatePhase =
      templatePlan.phases[pIdx] ||
      templatePlan.phases[templatePlan.phases.length - 1];

    if (isMetaOrInvalidText(phase.title, 40)) {
      phase.title = templatePhase?.title || `${phase.index}단계 핵심 루틴 실천하기`;
    }

    for (let tIdx = 0; tIdx < phase.tasks.length; tIdx++) {
      const task = phase.tasks[tIdx];
      const templateTask =
        templatePhase?.tasks[tIdx] ||
        templatePhase?.tasks[0] ||
        templatePlan.phases[0]?.tasks[0];

      if (isMetaOrInvalidText(task.title, 50)) {
        task.title = templateTask?.title || "오늘의 핵심 행동 실천하기";
      }
    }
  }

  return result;
}

export async function generatePlan(
  input: PlanInput,
  deps?: GeneratePlanDeps
): Promise<GeneratePlanResult> {
  const timeoutMs = deps?.timeoutMs ?? 30000;
  const templatePlan = getTemplatePlan(input.category, { title: input.title });

  // 1. 안전 사전 검증 (서버 코드 레벨)
  const preValidation = validatePlanRequest(input);
  if (!preValidation.allowed) {
    // 안전 기준 미달 시 즉시 템플릿 반환
    return { plan: templatePlan, source: "template" };
  }

  let prompt = `목표 카테고리: ${input.category}
목표 제목: ${input.title || "새로운 목표"}
사용자 나이: ${input.ageYears || "미지정"}
인터뷰 답변:
${JSON.stringify(input.answers || {}, null, 2)}
`;

  if (input.instruction) {
    prompt += `\n사용자 수정 및 추가 요청사항: ${input.instruction}\n`;
  }

  let timeoutTimer: NodeJS.Timeout | null = null;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timeoutTimer = setTimeout(() => reject(new Error("Plan generation timeout")), timeoutMs);
  });

  try {
    let rawOutput: unknown;

    if (deps?.callModel) {
      try {
        rawOutput = await Promise.race([
          deps.callModel(prompt, PLAN_SCHEMA),
          timeoutPromise,
        ]);
      } finally {
        if (timeoutTimer) clearTimeout(timeoutTimer);
      }
    } else {
      if (timeoutTimer) clearTimeout(timeoutTimer);
      const ollamaUrl = deps?.ollamaUrl || process.env.OLLAMA_URL || "http://localhost:11434";
      const ollamaModel = deps?.ollamaModel || process.env.OLLAMA_MODEL || "gemma4:e4b";

      const controller = new AbortController();
      const internalTimeout = setTimeout(() => controller.abort(), timeoutMs);

      try {
        const res = await fetch(`${ollamaUrl}/api/chat`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            model: ollamaModel,
            messages: [
              { role: "system", content: PLANNING_SYSTEM_PROMPT },
              { role: "user", content: prompt },
            ],
            stream: false,
            think: false,
            options: {
              temperature: 0.2,
              num_predict: 2048,
            },
            format: PLAN_SCHEMA,
          }),
          signal: controller.signal,
        });

        if (!res.ok) {
          return { plan: templatePlan, source: "template" };
        }

        const data = await res.json().catch(() => null);
        const content = data?.message?.content;
        if (typeof content !== "string" || !content.trim()) {
          return { plan: templatePlan, source: "template" };
        }

        try {
          rawOutput = JSON.parse(content);
        } catch {
          return { plan: templatePlan, source: "template" };
        }
      } finally {
        clearTimeout(internalTimeout);
      }
    }

    // Parse string if needed
    let parsed: unknown = rawOutput;
    if (typeof rawOutput === "string") {
      try {
        parsed = JSON.parse(rawOutput);
      } catch {
        return { plan: templatePlan, source: "template" };
      }
    }

    if (!isValidPlanDraft(parsed)) {
      return { plan: templatePlan, source: "template" };
    }

    if (containsUnsafeContent(parsed)) {
      return { plan: templatePlan, source: "template" };
    }

    // 후처리: 메타 표현 및 영어 필드명 정제 후 반환
    const cleaned = cleanPlanDraft(parsed, input.category, templatePlan);

    return { plan: cleaned, source: "llm" };
  } catch {
    return { plan: templatePlan, source: "template" };
  }
}
