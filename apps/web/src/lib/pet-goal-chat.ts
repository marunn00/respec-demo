import { prisma } from "@/lib/db";
import { completeTask, addTask } from "@/lib/tasks";
import { computeStreak } from "@/lib/streak";
import {
  checkRisk,
  fixedSafetyMessage,
  nextQuestion,
  generatePlan,
  getTemplatePlan,
  Category,
  PlanDraft,
} from "@/lib/planning";
import {
  sanitizeReply,
  getTimeoutMs,
  FALLBACK_REPLY,
} from "@/lib/pet-structured";
import { PET_GOAL_STRUCTURED_SYSTEM_PROMPT } from "@/lib/pet-prompt";

export type Intent =
  | "chat"
  | "complete_task"
  | "add_task"
  | "adjust_plan"
  | "start_goal"
  | "answer_interview";

export interface GoalPetAction {
  type: "open_goal_create" | "open_plan" | "open_tasks";
}

export interface GoalPetResponse {
  reply: string;
  replyParts: string[];
  source: "ollama-structured" | "fallback";
  intent: Intent;
  action: GoalPetAction | null;
}

/**
 * 말풍선 표시용 2문장 이내 분할 (splitReply)
 */
export function splitReply(text: string): string[] {
  if (!text || typeof text !== "string") return [];
  const trimmed = text.trim();
  if (!trimmed) return [];

  const sentences: string[] = [];
  const regex = /[^.!?~\n]+(?:[.!?~]+[\s\p{Extended_Pictographic}\u200d\uFE0F]*|$)/gu;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(trimmed)) !== null) {
    const s = match[0].trim();
    if (s) {
      sentences.push(s);
    }
  }

  if (sentences.length <= 2) {
    return [sentences.join(" ")];
  }

  const parts: string[] = [];
  for (let i = 0; i < sentences.length; i += 2) {
    if (i + 1 < sentences.length) {
      parts.push(`${sentences[i]} ${sentences[i + 1]}`);
    } else {
      parts.push(sentences[i]);
    }
  }

  return parts;
}

/**
 * 사용자의 발화가 명확한 완료 표현인지 검사하는 보수적 패턴
 * - '끝냈어', '다 했어', '완료', '해결했어', '마쳤어' 등 명확한 완료 표현만 허용
 * - 부정·미완료·희망·의문·가정 표현('아직', '안 끝', '못 끝', '않', '싶', 'ㄹ까', '면', 'ㄹ게', '중')은 제외
 */
export function isClearCompletionExpression(message: string): boolean {
  if (!message || typeof message !== "string") return false;
  const trimmed = message.trim();
  if (!trimmed) return false;

  // 1. 부정, 희망, 미완료, 미래, 의문, 조건 키워드 차단
  const negativePatterns = [
    /아직/i,
    /안\s*(?:끝|다|했|완료|마쳤)/i,
    /못\s*(?:끝|다|했|완료|마쳤)/i,
    /(?:않|안)\s*(?:아|았|었|겠|을|다)/i,
    /않(?:았|겠|고|아|다|으면)/i,
    /싶(?:어|다|은|네|어요)/i, // 희망: 끝내고 싶어, 다 하고 싶어
    /(?:ㄹ까|을까|나요|가요|\?)\s*$/i, // 질문
    /(?:끝|하|마치)면/i, // 가정
    /(?:끝|하|마치)(?:낼게|할게|겠)/i, // 약속
    /(?:하는|끝내는)\s*중/i, // 진행 중
  ];

  for (const neg of negativePatterns) {
    if (neg.test(trimmed)) {
      return false;
    }
  }

  // 2. 명확한 완료 표현 매칭
  const completionPositivePatterns = [
    /다\s*(?:했|마쳤|끝|완료)/i,
    /끝(?:냈|남|냄|났|!)/i,
    /완료/i,
    /해결(?:했|함)/i,
    /마쳤/i,
  ];

  return completionPositivePatterns.some((pattern) => pattern.test(trimmed));
}

/**
 * 계획 초안 수정 서비스 함수
 */
async function adjustGoalPlan(
  user: { id: number; birthYear?: number | null },
  goal: { id: number; category: string; title: string | null; interviewJson: string | null; planJson: string | null },
  instruction: string
): Promise<{ ok: boolean }> {
  try {
    const currentYear = new Date().getFullYear();
    const ageYears = user.birthYear ? currentYear - user.birthYear : 20;

    let answers: Record<string, string> = {};
    if (goal.interviewJson) {
      try {
        answers = JSON.parse(goal.interviewJson);
      } catch {
        answers = {};
      }
    }

    let existingPlan: PlanDraft | null = null;
    if (goal.planJson) {
      try {
        existingPlan = JSON.parse(goal.planJson);
      } catch {
        existingPlan = null;
      }
    }

    let resultPlan: PlanDraft;
    try {
      const genResult = await generatePlan(
        {
          category: goal.category as Category,
          title: goal.title || undefined,
          ageYears,
          answers,
          instruction,
        },
        { timeoutMs: 30000 }
      );
      resultPlan = genResult.plan;
    } catch {
      resultPlan =
        existingPlan ||
        getTemplatePlan(goal.category as Category, {
          title: goal.title || undefined,
        });
    }

    await prisma.goal.update({
      where: { id: goal.id },
      data: { planJson: JSON.stringify(resultPlan) },
    });
    return { ok: true };
  } catch {
    return { ok: false };
  }
}

/**
 * 목표 컨텍스트가 있는 펫 대화 (Ollama format JSON Schema 1-턴 구조화 출력)
 */
export async function callGoalPet(
  nickname: string,
  message: string,
  goalId?: number
): Promise<GoalPetResponse> {
  const trimmedNickname = typeof nickname === "string" ? nickname.trim() : "";
  const trimmedMessage = typeof message === "string" ? message.trim() : "";

  // 1. 안전 사전 검사: 모델 호출 전에 checkRisk 실행 (위기/섭식 신호 감지 시 모델 호출 및 메시지 저장 차단)
  const riskCheck = checkRisk(trimmedMessage);
  if (riskCheck.risk && riskCheck.kind) {
    const safetyReply = fixedSafetyMessage(riskCheck.kind);
    return {
      reply: safetyReply,
      replyParts: splitReply(safetyReply),
      source: "fallback",
      intent: "chat",
      action: null,
    };
  }

  // 사용자 및 활성 목표 조회
  const user = trimmedNickname
    ? await prisma.user.findUnique({
        where: { nickname: trimmedNickname },
        include: {
          goals: {
            include: {
              tasks: {
                orderBy: { id: "asc" },
              },
            },
          },
        },
      })
    : null;

  if (!user) {
    return {
      reply: FALLBACK_REPLY,
      replyParts: [FALLBACK_REPLY],
      source: "fallback",
      intent: "chat",
      action: null,
    };
  }

  const effectiveGoalId = goalId ?? user.activeGoalId ?? user.goals[0]?.id;
  const activeGoal = effectiveGoalId
    ? user.goals.find((g) => g.id === effectiveGoalId) ||
      (await prisma.goal.findFirst({
        where: { id: effectiveGoalId, userId: user.id },
        include: { tasks: { orderBy: { id: "asc" } } },
      }))
    : null;

  if (!activeGoal) {
    return {
      reply: FALLBACK_REPLY,
      replyParts: [FALLBACK_REPLY],
      source: "fallback",
      intent: "chat",
      action: null,
    };
  }

  // 2. 프롬프트 컨텍스트 준비: 연속 달성일, 오늘 할 일 목록 (DB ID 대신 1-based 순번 사용), 최근 8턴 대화, 초안 상태
  const streak = await computeStreak(user.id, new Date());

  const tasksText =
    activeGoal.tasks.length > 0
      ? activeGoal.tasks
          .map(
            (t, idx) =>
              `${idx + 1}. ${t.title} (상태: ${t.status}, 난이도: ${t.difficulty}, 점수: ${t.points}P)`
          )
          .join("\n")
      : "없음";

  const recentMessages = await prisma.chatMessage.findMany({
    where: { goalId: activeGoal.id },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 8,
  });
  recentMessages.reverse();

  const messagesText =
    recentMessages.length > 0
      ? recentMessages
          .map((m) => `${m.role === "user" ? "사용자" : "펫"}: ${m.content}`)
          .join("\n")
      : "없음";

  const planningDraft = await prisma.goal.findFirst({
    where: { userId: user.id, status: "planning" },
  });
  const interviewDraft = await prisma.goal.findFirst({
    where: { userId: user.id, status: "interview" },
  });

  const planningDraftText = planningDraft
    ? `있음 (제목: "${planningDraft.title}", 카테고리: ${planningDraft.category})`
    : "없음";

  const interviewDraftText = interviewDraft
    ? `있음 (제목: "${interviewDraft.title}", 카테고리: ${interviewDraft.category})`
    : "없음";

  const systemPrompt = PET_GOAL_STRUCTURED_SYSTEM_PROMPT.replace(
    "{{PET_NAME}}",
    activeGoal.petName
  )
    .replace("{{PET_SPECIES}}", activeGoal.petSpecies)
    .replace("{{GOAL_TITLE}}", activeGoal.title)
    .replace("{{GOAL_CATEGORY}}", activeGoal.category)
    .replace("{{GOAL_STATUS}}", activeGoal.status)
    .replace("{{STREAK}}", String(streak))
    .replace("{{TODAY_TASKS}}", tasksText)
    .replace("{{PLANNING_DRAFT_INFO}}", planningDraftText)
    .replace("{{INTERVIEW_DRAFT_INFO}}", interviewDraftText)
    .replace("{{RECENT_MESSAGES}}", messagesText);

  // 3. Ollama 1회 호출 (format JSON 스키마 적용, taskId 대신 taskIndex)
  const formatSchema = {
    type: "object",
    properties: {
      intent: {
        type: "string",
        enum: [
          "chat",
          "complete_task",
          "add_task",
          "adjust_plan",
          "start_goal",
          "answer_interview",
        ],
      },
      taskIndex: { type: "integer" },
      title: { type: "string" },
      reply: { type: "string" },
    },
    required: ["intent", "taskIndex", "title", "reply"],
  };

  const timeoutMs = getTimeoutMs();
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  const ollamaUrl = process.env.OLLAMA_URL || "http://localhost:11434";
  const ollamaModel = process.env.OLLAMA_MODEL || "gemma4:e4b";

  try {
    const res = await fetch(`${ollamaUrl}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: ollamaModel,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: `[nickname=${nickname}] ${message}` },
        ],
        stream: false,
        think: false,
        options: {
          temperature: 0.2,
          num_predict: 200,
        },
        format: formatSchema,
      }),
      signal: controller.signal,
    });

    if (!res.ok) {
      return {
        reply: FALLBACK_REPLY,
        replyParts: [FALLBACK_REPLY],
        source: "fallback",
        intent: "chat",
        action: null,
      };
    }

    const data = await res.json().catch(() => null);
    const assistantContent = data?.message?.content;
    if (typeof assistantContent !== "string" || !assistantContent.trim()) {
      return {
        reply: FALLBACK_REPLY,
        replyParts: [FALLBACK_REPLY],
        source: "fallback",
        intent: "chat",
        action: null,
      };
    }

    // 4. JSON 파싱
    let parsed: {
      intent?: unknown;
      taskIndex?: unknown;
      taskId?: unknown;
      title?: unknown;
      reply?: unknown;
    };
    try {
      parsed = JSON.parse(assistantContent);
    } catch {
      return {
        reply: FALLBACK_REPLY,
        replyParts: [FALLBACK_REPLY],
        source: "fallback",
        intent: "chat",
        action: null,
      };
    }

    if (!parsed || typeof parsed !== "object") {
      return {
        reply: FALLBACK_REPLY,
        replyParts: [FALLBACK_REPLY],
        source: "fallback",
        intent: "chat",
        action: null,
      };
    }

    let rawIntent = parsed.intent;
    const rawIndex =
      typeof parsed.taskIndex === "number"
        ? parsed.taskIndex
        : typeof parsed.taskId === "number"
        ? parsed.taskId
        : Number(parsed.taskIndex ?? parsed.taskId) || 0;
    const rawTitle = parsed.title;
    let reply = typeof parsed.reply === "string" ? parsed.reply : "";

    const validIntents: Intent[] = [
      "chat",
      "complete_task",
      "add_task",
      "adjust_plan",
      "start_goal",
      "answer_interview",
    ];

    if (!validIntents.includes(rawIntent as Intent)) {
      rawIntent = "chat";
    }

    let intent = rawIntent as Intent;
    let action: GoalPetAction | null = null;
    let executedFact: string | null = null;

    // 미완료 할 일 목록
    const uncompletedTasks = activeGoal.tasks.filter((t) => t.status !== "done");

    // 1-based sequential index (1..activeGoal.tasks.length) -> 실제 DB Task 매핑
    let targetTask =
      rawIndex >= 1 && rawIndex <= activeGoal.tasks.length
        ? activeGoal.tasks[rawIndex - 1]
        : rawIndex > 0
        ? activeGoal.tasks.find((t) => t.id === rawIndex) || null
        : null;

    const isCompletionPhrase = isClearCompletionExpression(trimmedMessage);

    // 사용자가 완료 표현을 사용했을 때의 자동 완료 및 다중 과제 확인 처리
    if (isCompletionPhrase) {
      if (uncompletedTasks.length === 1) {
        // 남은 미완료 할 일이 정확히 1개이면 모델이 순번을 지목하지 못해도(또는 chat으로 분류해도) 해당 할 일 완료 처리
        targetTask = uncompletedTasks[0];
        intent = "complete_task";
      } else if (uncompletedTasks.length >= 2 && !targetTask) {
        // 미완료가 2개 이상인데 모델이 특정 할 일을 지목하지 못한 경우: 거짓 성공 방지를 위해 완료하지 않고 어떤 것인지 되묻는다
        intent = "chat";
        action = { type: "open_tasks" };
        reply = "어떤 할 일을 끝냈어? 남은 할 일 중에 알려줘 🙂";
        targetTask = null;
      }
    }

    // 5. 의도(intent)별 처리 및 서버 사실 문구 결합
    if (intent === "complete_task") {
      if (!targetTask) {
        // 일치하는 할 일을 지목할 수 없으면 chat으로 처리
        intent = "chat";
        action = null;
      } else {
        const compResult = await completeTask(user.id, targetTask.id);
        if (compResult.ok && compResult.alreadyCompleted) {
          reply = "이미 완료한 할 일이야, 중복 포인트는 안 돼 😅";
          action = { type: "open_tasks" };
        } else if (compResult.ok) {
          executedFact = `→ +${compResult.reward}P (총 ${compResult.points}P)`;
          action = { type: "open_tasks" };
          intent = "complete_task";
          if (isCompletionPhrase && uncompletedTasks.length === 1 && (!reply || reply.includes("어떤 할 일"))) {
            reply = "오늘 할 일 완료했구나! 정말 대단해 👏";
          }
        } else {
          reply = "잠깐 연결이 안 되네 😢";
          action = null;
        }
      }
    } else if (intent === "add_task") {
      const taskTitle = typeof rawTitle === "string" ? rawTitle.trim() : "";
      if (!taskTitle) {
        // 제목이 불분명하면 chat으로 처리
        intent = "chat";
        action = null;
      } else {
        const addResult = await addTask(user.id, {
          goalId: activeGoal.id,
          title: taskTitle,
          difficulty: 1,
        });
        if (addResult.ok && addResult.task) {
          executedFact = `→ 할 일 추가: ${addResult.task.title}`;
          action = { type: "open_tasks" };
        } else {
          reply = "잠깐 연결이 안 되네 😢";
          action = null;
        }
      }
    } else if (intent === "start_goal") {
      // 서버는 목표를 생성하지 않고 열기 액션만 전달
      action = { type: "open_goal_create" };
    } else if (intent === "adjust_plan") {
      if (!planningDraft) {
        reply = "조정할 수 있는 계획 초안이 없어 🙂";
        action = null;
      } else {
        const adjustResult = await adjustGoalPlan(user, planningDraft, message);
        if (adjustResult.ok) {
          executedFact = "→ 계획 조정 완료";
          action = { type: "open_plan" };
        } else {
          reply = "계획 조정 중 오류가 발생했어 😢";
          action = null;
        }
      }
    } else if (intent === "answer_interview") {
      if (!interviewDraft) {
        intent = "chat";
        action = null;
      } else {
        let answers: Record<string, string> = {};
        if (interviewDraft.interviewJson) {
          try {
            answers = JSON.parse(interviewDraft.interviewJson);
          } catch {
            answers = {};
          }
        }
        const nextQ = nextQuestion(interviewDraft.category as Category, answers);
        if (nextQ) {
          answers[nextQ.key] = message.trim();
        } else {
          answers[`answer_${Object.keys(answers).length + 1}`] = message.trim();
        }
        await prisma.goal.update({
          where: { id: interviewDraft.id },
          data: { interviewJson: JSON.stringify(answers) },
        });
        action = null;
      }
    } else {
      // intent === "chat"
      action = null;
    }

    // 6. 모델 답변 정제 (도구명 및 점수 허위 주장 제거)
    const cleanedReply = sanitizeReply(reply);
    let finalReply = cleanedReply;
    if (executedFact) {
      finalReply = cleanedReply ? `${cleanedReply} ${executedFact}` : executedFact;
    }
    if (!finalReply.trim()) {
      finalReply = FALLBACK_REPLY;
    }

    // 7. 대화 기록 저장 (위기 검사 통과한 정상 대화만 저장)
    await prisma.chatMessage.create({
      data: {
        goalId: activeGoal.id,
        role: "user",
        content: message,
      },
    });
    await prisma.chatMessage.create({
      data: {
        goalId: activeGoal.id,
        role: "pet",
        content: finalReply,
      },
    });

    const replyParts = splitReply(finalReply);

    return {
      reply: finalReply,
      replyParts,
      source: "ollama-structured",
      intent,
      action,
    };
  } catch (err) {
    console.error("Error in callGoalPet:", err);
    return {
      reply: FALLBACK_REPLY,
      replyParts: [FALLBACK_REPLY],
      source: "fallback",
      intent: "chat",
      action: null,
    };
  } finally {
    clearTimeout(timeoutId);
  }
}
