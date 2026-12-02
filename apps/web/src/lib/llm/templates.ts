import type { PetCategory, TimePeriod } from "../types";

export interface PlanTaskDraft {
  title: string;
  difficulty: 1 | 2 | 3;
  phase: number;
}

export interface PlanPhaseDraft {
  phase: number;
  title: string;
  description: string;
  tasks: PlanTaskDraft[];
}

export interface GoalPlanDraft {
  goalTitle: string;
  advice: string;
  phases: PlanPhaseDraft[];
}

export type DialogueIntent =
  | "chat"
  | "complete_task"
  | "add_task"
  | "adjust_plan"
  | "generate_reading"
  | "save_reflection";

export interface LlmDialogueOutput {
  intent: DialogueIntent;
  taskIndex: number | null;
  title: string | null;
  reflectionText: string | null;
  adjustmentInstruction: string | null;
  readingKind: "saju" | "compat" | "love" | null;
  readingTopic: string | null;
  memoryNote: {
    key: string;
    content: string;
    importance: number;
  } | null;
  reply: string;
}

export function resolveTimePeriod(now = new Date()): TimePeriod {
  const hour = now.getHours();
  if (hour >= 6 && hour < 11) return "morning";
  if (hour >= 11 && hour < 17) return "day";
  if (hour >= 17 && hour < 20) return "sunset";
  return "night";
}

/**
 * Splits a Korean/mixed reply into bubble pages containing at most 2 sentences each.
 */
export function splitReplyParts(text: string): string[] {
  const trimmed = text.trim();
  if (!trimmed) return [];

  // Temporarily shield decimal points and known abbreviations like Lv.5
  const SHIELD = "\uE000";
  const shielded = trimmed
    .replace(/(\d)\.(\d)/g, `$1${SHIELD}$2`)
    .replace(/\bLv\.(\d)/gi, `Lv${SHIELD}$1`);

  const rawSentences: string[] = [];
  const sentenceRe = /[^.!?~]+[.!?~]+(?:\s+[\p{Extended_Pictographic}\uFE0F]+)?|[^.!?~]+$/gu;
  for (const match of shielded.matchAll(sentenceRe)) {
    const restored = match[0].replaceAll(SHIELD, ".").trim();
    if (restored.length > 0) {
      rawSentences.push(restored);
    }
  }

  if (rawSentences.length === 0) {
    return [trimmed];
  }

  const parts: string[] = [];
  for (let i = 0; i < rawSentences.length; i += 2) {
    parts.push(rawSentences.slice(i, i + 2).join(" "));
  }
  return parts;
}

const CATEGORY_TEMPLATES: Record<
  string,
  (goalTitle: string, weeklyHours?: string) => PlanPhaseDraft[]
> = {
  study: (goalTitle, weeklyHours) => [
    {
      phase: 1,
      title: "핵심 개념 & 학습 루틴 세팅",
      description: `${goalTitle}의 기초 범위를 정리하고 매일 작은 집중 루틴을 만듭니다.`,
      tasks: [
        {
          title: `${goalTitle} 핵심 개념 요약 노트 1회독 (${weeklyHours || "30분"})`,
          difficulty: 1,
          phase: 1,
        },
        {
          title: "기본 유형 문제 20문항 풀고 오답 표시하기",
          difficulty: 2,
          phase: 1,
        },
      ],
    },
    {
      phase: 2,
      title: "실전 문제 & 오답 반복 루프",
      description: "틀린 유형을 중심으로 약점을 빠르게 보완합니다.",
      tasks: [
        {
          title: "시간을 재고 실전 연습 세트 1회 풀기",
          difficulty: 2,
          phase: 2,
        },
        {
          title: "오답 노트 핵심 포인트 10개 소리 내어 복습하기",
          difficulty: 1,
          phase: 2,
        },
      ],
    },
    {
      phase: 3,
      title: "최종 모의 점검 & 컨디션 정리",
      description: "실전과 같은 호흡으로 마무리 점검을 진행합니다.",
      tasks: [
        {
          title: "실전 모의 점검 후 취약 파트 1개 집중 보완하기",
          difficulty: 3,
          phase: 3,
        },
      ],
    },
  ],
  schedule: (goalTitle, weeklyHours) => [
    {
      phase: 1,
      title: "학교·학원 시간표 빈 시간 찾기",
      description: `${goalTitle}을 위해 요일별 고정 수업과 빈 시간 블록을 정리합니다.`,
      tasks: [
        {
          title: "평일 학교·학원 시간표 적고 빈 30분 블록 2개 표시하기",
          difficulty: 1,
          phase: 1,
        },
        {
          title: `학원 가기 전·후 자투리 시간에 가벼운 복습 1회 (${weeklyHours || "20분"})`,
          difficulty: 1,
          phase: 1,
        },
      ],
    },
    {
      phase: 2,
      title: "시간표 맞춤 공부·휴식 추천 루틴",
      description: "피로도를 고려해 집중 과목과 짧은 휴식을 균형 있게 배치합니다.",
      tasks: [
        {
          title: "하교 후 10분 휴식 뒤 가장 중요한 숙제 1개 먼저 끝내기",
          difficulty: 2,
          phase: 2,
        },
        {
          title: "잠들기 전 내일 학교·학원 준비물과 복습 포인트 5분 체크하기",
          difficulty: 1,
          phase: 2,
        },
      ],
    },
    {
      phase: 3,
      title: "주간 시간표 회고 & 다음 주 조정",
      description: "무리했던 시간대를 줄이고 잘 맞은 공부 블록을 고정합니다.",
      tasks: [
        {
          title: "이번 주 가장 집중이 잘된 시간대 1개 기록하고 다음 주 루틴 조정하기",
          difficulty: 2,
          phase: 3,
        },
      ],
    },
  ],
  cert: (goalTitle) => [
    {
      phase: 1,
      title: "출제 범위 파악 & 기출 감잡기",
      description: `${goalTitle} 빈출 단원부터 우선순위를 정합니다.`,
      tasks: [
        {
          title: `${goalTitle} 출제 기준표 확인하고 단원별 비중 정리하기`,
          difficulty: 1,
          phase: 1,
        },
        {
          title: "최신 기출문제 1회분 풀고 취약 영역 체크하기",
          difficulty: 2,
          phase: 1,
        },
      ],
    },
    {
      phase: 2,
      title: "빈출 파트 집중 & 오답 정리",
      description: "자주 나오는 문제 패턴을 손에 익힙니다.",
      tasks: [
        {
          title: "오답이 많은 단원 핵심 요약 30분 복습하기",
          difficulty: 2,
          phase: 2,
        },
        {
          title: "기출 1회분 추가 풀이 및 헷갈린 선지 정리하기",
          difficulty: 2,
          phase: 2,
        },
      ],
    },
    {
      phase: 3,
      title: "실전 타임어택 완성",
      description: "시험 시간 배분과 실수 방지 루틴을 고정합니다.",
      tasks: [
        {
          title: "시험 시간 맞춰 모의고사 1세트 완주하기",
          difficulty: 3,
          phase: 3,
        },
      ],
    },
  ],
  diet: (goalTitle) => [
    {
      phase: 1,
      title: "건강한 수분 & 생활 리듬 다지기",
      description: `${goalTitle}을 무리 없는 일상 습관으로 시작합니다.`,
      tasks: [
        {
          title: "하루 물 1.5L 나누어 마시고 컨디션 기록하기",
          difficulty: 1,
          phase: 1,
        },
        {
          title: "식사 후 20분 가벼운 산책 또는 스트레칭하기",
          difficulty: 1,
          phase: 1,
        },
      ],
    },
    {
      phase: 2,
      title: "균형 식사 & 유산소 루틴 확장",
      description: "영양 균형과 규칙적인 활동량을 안정적으로 유지합니다.",
      tasks: [
        {
          title: "단백질·채소가 담긴 균형 잡힌 한 끼 챙겨 먹기",
          difficulty: 2,
          phase: 2,
        },
        {
          title: "저녁 30분 빠르게 걷기 또는 실내 유산소 완료하기",
          difficulty: 2,
          phase: 2,
        },
      ],
    },
  ],
  travel: (goalTitle) => [
    {
      phase: 1,
      title: "테마 & 핵심 스팟 리스트업",
      description: `${goalTitle}의 동선과 핵심 일정을 잡습니다.`,
      tasks: [
        {
          title: "꼭 가고 싶은 장소 5곳 저장하고 지도 핀 찍기",
          difficulty: 1,
          phase: 1,
        },
        {
          title: "교통편과 숙소 후보 3곳 비교표 정리하기",
          difficulty: 2,
          phase: 1,
        },
      ],
    },
    {
      phase: 2,
      title: "세부 일정 & 준비물 체크리스트",
      description: "여유 있는 동선과 예산을 확정합니다.",
      tasks: [
        {
          title: "날짜별 이동 동선과 예산 초안 완성하기",
          difficulty: 2,
          phase: 2,
        },
        {
          title: "필수 준비물 체크리스트 작성하고 1차 챙기기",
          difficulty: 1,
          phase: 2,
        },
      ],
    },
  ],
  bucket: (goalTitle) => [
    {
      phase: 1,
      title: "작은 첫 발 내딛기",
      description: `${goalTitle}을 바로 실행 가능한 첫 조각으로 나눕니다.`,
      tasks: [
        {
          title: `${goalTitle} 관련 자료 3개 찾아보고 영감 기록하기`,
          difficulty: 1,
          phase: 1,
        },
        {
          title: "이번 주 안에 할 수 있는 20분 체험 미션 정하기",
          difficulty: 1,
          phase: 1,
        },
      ],
    },
    {
      phase: 2,
      title: "직접 경험하고 기록 남기기",
      description: "완성도보다 실행의 즐거움에 집중합니다.",
      tasks: [
        {
          title: `${goalTitle} 첫 실천 진행하고 한 줄 회고 남기기`,
          difficulty: 2,
          phase: 2,
        },
      ],
    },
  ],
};

export function buildTemplateGoalPlan(params: {
  category: PetCategory | string;
  petName: string;
  goalTitle: string;
  answers?: Record<string, unknown>;
}): GoalPlanDraft {
  const cleanTitle =
    params.goalTitle.trim() || `${params.petName} 맞춤 목표 플랜`;
  const weeklyHours =
    typeof params.answers?.weeklyHours === "string"
      ? params.answers.weeklyHours
      : undefined;

  const factory =
    CATEGORY_TEMPLATES[params.category] ??
    ((title: string) => [
      {
        phase: 1,
        title: "가벼운 시작 & 리듬 만들기",
        description: `${title}을 부담 없는 작은 행동으로 시작합니다.`,
        tasks: [
          {
            title: `${title} 첫 20분 집중 실행하기`,
            difficulty: 1 as const,
            phase: 1,
          },
          {
            title: "진행 장애물 1가지 적고 해결 방법 정하기",
            difficulty: 1 as const,
            phase: 1,
          },
        ],
      },
      {
        phase: 2,
        title: "루틴 고정 & 중간 점검",
        description: "꾸준히 이어갈 수 있는 속도를 맞춥니다.",
        tasks: [
          {
            title: `${title} 핵심 과제 1개 완수하고 회고 남기기`,
            difficulty: 2 as const,
            phase: 2,
          },
        ],
      },
    ]);

  return {
    goalTitle: cleanTitle,
    advice: `${params.petName}와 함께 부담 없는 단계부터 차근차근 시작해 보자!`,
    phases: factory(cleanTitle, weeklyHours),
  };
}

export function adjustTemplateGoalPlan(
  current: GoalPlanDraft,
  instruction: string
): GoalPlanDraft {
  const lower = instruction.toLowerCase();
  const makeEasier =
    /줄여|쉽게|가볍|무리|적게|주\s*3|쉬엄|부담|낮춰/.test(lower);
  const makeHarder = /늘려|어렵|빡세|집중|심화|더\s*많이|높여/.test(lower);

  const phases = current.phases.map((phase) => {
    const adjustedTasks = phase.tasks
      .slice(0, makeEasier && phase.tasks.length > 1 ? 1 : phase.tasks.length)
      .map((t) => ({
        ...t,
        difficulty: (makeEasier
          ? Math.max(1, t.difficulty - 1)
          : makeHarder
            ? Math.min(3, t.difficulty + 1)
            : t.difficulty) as 1 | 2 | 3,
      }));

    if (makeHarder && adjustedTasks.length < 3) {
      adjustedTasks.push({
        title: `${phase.title} 심화 복습 1세트 추가하기`,
        difficulty: 2,
        phase: phase.phase,
      });
    }

    return {
      ...phase,
      tasks: adjustedTasks,
    };
  });

  return {
    goalTitle: current.goalTitle,
    advice: makeEasier
      ? "요청에 맞춰 분량과 난이도를 한결 가볍게 조절했어!"
      : makeHarder
        ? "목표에 맞춰 집중도와 실행 강도를 살짝 높여 봤어!"
        : `"${instruction.trim().slice(0, 24)}" 요청을 반영해 계획을 다듬었어!`,
    phases,
  };
}

export function resolveDialogueReadingKind(
  requestedKind: unknown,
  petCategory: string
): "saju" | "love" {
  if (requestedKind === "love" || requestedKind === "compat") return "love";
  if (requestedKind === "saju") return "saju";
  return petCategory === "love" || petCategory === "compat" ? "love" : "saju";
}

export function buildTemplateDialogueReply(params: {
  petName: string;
  track: string;
  category: string;
  message: string;
  todoTasks: { title: string }[];
  memoryHints: string[];
}): LlmDialogueOutput {
  const msg = params.message.trim();
  const memoryLead =
    params.memoryHints.length > 0
      ? `내가 기억하고 있는 '${params.memoryHints[0].slice(0, 22)}' 흐름도 챙기고 있어.`
      : "";

  if (
    params.track === "life" &&
    /사주|운세|오늘\s*어때|궁합|연애|리딩|풀이/.test(msg)
  ) {
    const readingKind = resolveDialogueReadingKind(null, params.category);
    return {
      intent: "generate_reading",
      taskIndex: null,
      title: null,
      reflectionText: null,
      adjustmentInstruction: null,
      readingKind,
      readingTopic: msg.slice(0, 80),
      memoryNote: null,
      reply: `오늘의 흐름을 차분히 짚어 봤어! ${memoryLead || "작은 선택도 네 리듬에 맞춰 여유 있게 풀어가 보자."}`,
    };
  }

  if (
    params.todoTasks.length > 0 &&
    /^(?:응\s*)?(?:방금\s*)?(?:.*?(?:끝냈|완료했|다했|다\s*했|마쳤|체크해|클리어))/i.test(
      msg
    )
  ) {
    // Match specific task title keywords if unambiguous
    const matchedIdx = params.todoTasks.findIndex((t) => {
      const words = t.title
        .split(/\s+/)
        .filter((w) => w.length >= 2)
        .slice(0, 4);
      return words.some((w) => msg.includes(w));
    });

    if (matchedIdx !== -1 || params.todoTasks.length === 1) {
      const idx = matchedIdx !== -1 ? matchedIdx + 1 : 1;
      return {
        intent: "complete_task",
        taskIndex: idx,
        title: null,
        reflectionText: null,
        adjustmentInstruction: null,
        readingKind: null,
        readingTopic: null,
        memoryNote: null,
        reply: `오늘 할 일을 멋지게 해냈구나! 한 걸음씩 쌓이는 모습이 정말 든든해.`,
      };
    }
  }

  const nextTaskHint =
    params.todoTasks.length > 0
      ? `지금 남아 있는 '${params.todoTasks[0].title}'부터 가볍게 시작해 보는 건 어때?`
      : "오늘 할 일은 차분히 잘 정리되고 있네!";

  return {
    intent: "chat",
    taskIndex: null,
    title: null,
    reflectionText: null,
    adjustmentInstruction: null,
    readingKind: null,
    readingTopic: null,
    memoryNote: null,
    reply: `${params.petName}는 항상 네 편이야! ${memoryLead || nextTaskHint}`,
  };
}

export function buildTemplateProactiveGreeting(params: {
  petName: string;
  track: string;
  period: TimePeriod;
  memoryContent?: string | null;
  topTodoTitle?: string | null;
  latestSummary?: string | null;
}): string {
  const periodPrefix: Record<TimePeriod, string> = {
    morning: "상쾌한 아침이야!",
    day: "나른한 오후지만 리듬을 챙겨볼까?",
    sunset: "노을 지는 저녁 시간이네.",
    night: "조용한 밤 시간이 찾아왔어.",
  };

  if (params.memoryContent) {
    return `${periodPrefix[params.period]} 예전에 이야기했던 '${params.memoryContent.slice(0, 26)}' 흐름 기억하고 있어. 오늘도 무리하지 말고 딱 한 걸음만 같이 가보자!`;
  }

  if (params.track === "life") {
    return `${periodPrefix[params.period]} ${params.latestSummary ? "오늘의 기운이 차분히 정리되어 있어." : "잠깐 숨 고르고 오늘의 사주 흐름을 살펴볼래?"} ${params.petName}가 곁에서 들어줄게.`;
  }

  if (params.topTodoTitle) {
    return `${periodPrefix[params.period]} 오늘 '${params.topTodoTitle.slice(0, 26)}' 미션부터 가볍게 시작해 보자!`;
  }

  return `${periodPrefix[params.period]} ${params.petName}랑 오늘 컨디션이나 작은 목표 하나 이야기해 볼까?`;
}
