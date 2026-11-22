import type { PlanDraft, PlanInput } from "./types";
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

  const timeoutPromise = new Promise<never>((_, reject) =>
    setTimeout(() => reject(new Error("Plan generation timeout")), timeoutMs)
  );

  try {
    let rawOutput: unknown;

    if (deps?.callModel) {
      rawOutput = await Promise.race([
        deps.callModel(prompt, PLAN_SCHEMA),
        timeoutPromise,
      ]);
    } else {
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

    return { plan: parsed, source: "llm" };
  } catch {
    return { plan: templatePlan, source: "template" };
  }
}
