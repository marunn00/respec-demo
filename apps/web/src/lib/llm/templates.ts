import type { PetCategory, TimePeriod } from "../types";
import { now as clockNow } from "../life/clock";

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

export function resolveTimePeriod(now = clockNow()): TimePeriod {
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
      title: "핵심 개념 잡고 매일 공부 시간 정하기",
      description: `${goalTitle} 기초 범위를 정리하고, 매일 공부할 시간을 정해요.`,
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
      title: "실전 문제 풀고 오답 다시 보기",
      description: "틀린 유형 위주로 다시 풀어요.",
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
      title: "모의 점검하고 컨디션 맞추기",
      description: "실제 시험처럼 시간을 재고 마지막 점검을 해요.",
      tasks: [
        {
          title: "실전 모의 점검 후 취약 파트 1개 집중 보완하기",
          difficulty: 3,
          phase: 3,
        },
      ],
    },
  ],
  cert: (goalTitle) => [
    {
      phase: 1,
      title: "출제 범위 확인하고 기출 풀어 보기",
      description: `${goalTitle} 자주 나오는 단원부터 순서를 정해요.`,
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
      title: "자주 나오는 단원 풀고 오답 정리하기",
      description: "자주 나오는 문제 유형을 반복해서 풀어요.",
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
      title: "시간 재고 실전처럼 풀기",
      description: "시험 시간 배분을 정하고 자주 하는 실수를 점검해요.",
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
      title: "물 마시기와 생활 습관 만들기",
      description: `${goalTitle}, 무리 없는 습관부터 시작해요.`,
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
      title: "고른 식사와 걷기 늘리기",
      description: "끼니를 고르게 먹고 움직이는 시간을 조금씩 늘려요.",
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
      title: "가고 싶은 곳 정리하기",
      description: `${goalTitle} 가고 싶은 곳과 큰 일정을 정해요.`,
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
      title: "세부 일정과 준비물 정리하기",
      description: "이동 순서와 예산을 정해요.",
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
      title: "처음 해 보기",
      description: `${goalTitle}, 오늘 바로 할 수 있는 일부터 정해요.`,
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
      description: "잘하는 것보다 해 보는 데 의미를 둬요.",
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
        title: "작게 시작하기",
        description: `${title}, 부담 없는 일부터 시작해요.`,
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
        title: "습관 굳히고 중간 점검하기",
        description: "꾸준히 할 수 있는 속도로 맞춰요.",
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
    advice: `첫 단계부터 하나씩 해 보자. 막히면 나한테 말해 줘.`,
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
      ? "할 일 수를 줄이고 쉬운 것부터 남겨 뒀어."
      : makeHarder
        ? "단계마다 할 일을 하나씩 더 넣었어."
        : `"${instruction.trim().slice(0, 24)}" 말한 대로 계획을 고쳤어.`,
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
      ? `'${params.memoryHints[0].slice(0, 22)}' 얘기한 거 기억하고 있어.`
      : "";

  if (
    params.track === "life" &&
    ["saju", "compat", "love", "custom_life"].includes(params.category) &&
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
      reply: `오늘 기운 풀이 가져왔어. 카드에서 같이 보자. ${memoryLead}`.trim(),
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
        reply: `'${params.todoTasks[idx - 1]?.title ?? "할 일"}' 끝낸 거 체크해 뒀어. 수고했어.`,
      };
    }
  }

  const nextTaskHint =
    params.todoTasks.length > 0
      ? `남은 건 '${params.todoTasks[0].title}'야. 이거 하나만 해 볼래?`
      : "오늘 남은 할 일은 없어.";

  return {
    intent: "chat",
    taskIndex: null,
    title: null,
    reflectionText: null,
    adjustmentInstruction: null,
    readingKind: null,
    readingTopic: null,
    memoryNote: null,
    reply: warmChatReply(params.category, msg, memoryLead || (params.track === "goal" && params.category !== "meal" ? nextTaskHint : "")),
  };
}

/**
 * No-LLM small talk, in each pet's voice (2026-12-10: "응, 듣고 있어. 오늘 남은 할 일은 없어." read as rude).
 * 식단 = 먹보 수다쟁이 친구, 날씨 = 다정한 동네 친구, others = warm friend.
 */
export function warmChatReply(category: string, msg: string, tail = ""): string {
  const pick = (lines: string[]) => lines[[...msg].reduce((a, c) => a + c.charCodeAt(0), 0) % lines.length];
  const tired = /피곤|힘들|지쳐|우울|속상|짜증/.test(msg);
  const hello = /안녕|하이|hi|hello|왔어/i.test(msg);
  const thanks = /고마|땡큐|thx/i.test(msg);
  let line: string;
  if (category === "meal" || category === "diet") {
    line = tired
      ? pick(["헉, 오늘 많이 힘들었구나. 맛있는 거 하나 먹고 푹 쉬자!", "고생했어! 이럴 땐 따끈한 국물이 최고인데. 뭐가 제일 힘들었어?"])
      : hello
        ? pick(["왔구나! 나 방금 간식 생각하고 있었어. 오늘 하루 어땠어?", "안녕안녕! 오늘 맛있는 거 먹었어?"])
        : thanks
          ? pick(["헤헤 나도 고마워! 다음에 맛있는 거 먹으면 꼭 자랑해 줘.", "별말을! 우리 사이에 뭘."])
          : pick(["오 진짜? 더 얘기해 줘! 듣다 보니 나 배고파졌어.", "그랬구나! 그래서 어떻게 됐어?", "헉 궁금해. 자세히 말해 줘!"]);
  } else if (category === "weather") {
    line = tired
      ? pick(["고생 많았어. 오늘은 따뜻하게 입고 일찍 쉬자.", "많이 지쳤구나. 따뜻한 차 한 잔 하면서 쉬어, 내일 날씨는 내가 봐 둘게."])
      : hello
        ? pick(["안녕! 밖에 춥진 않았어? 오늘 하루는 어땠어?", "왔구나, 반가워. 오늘 바깥 공기 어땠어?"])
        : thanks
          ? pick(["별말을. 감기 안 걸리게 따뜻하게 지내, 알겠지?", "나야말로 고마워. 나갈 때 겉옷 꼭 챙겨."])
          : pick(["그랬구나. 더 얘기해 줘, 듣고 있어.", "오, 그래서 어떻게 됐어?", "응응, 그 얘기 궁금하다."]);
  } else if (category === "book") {
    line = tired ? "오늘은 책갈피만 꽂아 두자. 내일 같이 이어 읽으면 돼."
      : hello ? "왔구나! 오늘은 어떤 책을 펼쳐 볼까?"
      : thanks ? "나도 네가 들려주는 책 얘기가 좋아."
      : pick(["그 부분에서 어떤 생각이 들었어?", "네 마음에 남은 문장이 궁금해."]);
  } else if (category === "study") {
    // 옆자리 공부 친구 (이수용's study pet): small next step, never shame.
    line = tired
      ? pick(["오늘 고생 많았어. 10분만 하고 쉬어도 충분해.", "많이 지쳤구나. 오늘은 하나만 같이 하자."])
      : hello
        ? pick(["왔구나! 오늘 분량 같이 볼래?", "안녕! 오늘은 뭐부터 해 볼까?"])
        : thanks
          ? pick(["나도 고마워! 방금 한 거 한 줄로 설명해 주면 더 좋고.", "별말을! 내일도 같이 하자."])
          : pick(["그랬구나. 더 얘기해 줘.", "응응, 그 부분 나한테 한 줄로 설명해 줄래?"]);
  } else {
    line = tired
      ? pick(["오늘 고생 많았어. 잠깐 쉬어 가자.", "많이 지쳤구나. 내가 옆에 있을게."])
      : hello
        ? pick(["안녕! 오늘 하루 어땠어?", "왔구나, 반가워!"])
        : thanks
          ? "나도 고마워!"
          : pick(["그랬구나. 더 얘기해 줘.", "응응, 그래서 어떻게 됐어?"]);
  }
  return tail ? `${line} ${tail}` : line;
}

export function buildTemplateProactiveGreeting(params: {
  petName: string;
  track: string;
  /** Pet category decides the topic: a weather pet never opens with saju (QA 2026-12-06). */
  category?: string | null;
  period: TimePeriod;
  memoryContent?: string | null;
  topTodoTitle?: string | null;
  latestSummary?: string | null;
}): string {
  const periodPrefix: Record<TimePeriod, string> = {
    morning: "좋은 아침이야.",
    day: "오후다.",
    sunset: "벌써 저녁이네.",
    night: "밤이 됐네.",
  };

  if (params.memoryContent) {
    return `${periodPrefix[params.period]} 예전에 말한 '${params.memoryContent.slice(0, 26)}', 기억하고 있어. 오늘은 어떻게 돼 가?`;
  }

  if (params.category === "weather") {
    const weatherLine: Record<TimePeriod, string> = {
      morning: "나가기 전에 오늘 하늘 같이 볼래? 우산이나 겉옷 필요한지 챙겨 줄게.",
      day: "창밖 하늘 한번 볼까? 오후 날씨 바뀌면 바로 알려 줄게.",
      sunset: "저녁 공기가 달라지는 시간이야. 내일 날씨도 미리 봐 둘까?",
      night: "오늘 하루 고생 많았어. 내일 아침 날씨는 내가 먼저 챙겨 둘게.",
    };
    return `${periodPrefix[params.period]} ${weatherLine[params.period]}`;
  }

  if (params.category === "book") {
    return `${periodPrefix[params.period]} 같이 한 장 읽을까? 마음에 남는 문장이 있으면 들려줘.`;
  }

  if (params.category === "study") {
    return `${periodPrefix[params.period]} 오늘 분량 같이 볼래? 10분만 해도 충분해.`;
  }

  if (params.category === "meal") {
    return `${periodPrefix[params.period]} 오늘 뭐 먹었어? 편할 때 한 끼만 같이 남겨 보자.`;
  }

  if (params.category === "saju" || (params.track === "life" && !params.category)) {
    return `${periodPrefix[params.period]} ${params.latestSummary ? "오늘 기운 풀이는 카드에 정리해 뒀어. 궁금한 거 있으면 물어봐." : "오늘 사주 기운 아직 안 봤지? 같이 볼래?"}`;
  }

  if (params.topTodoTitle) {
    return `${periodPrefix[params.period]} 오늘은 '${params.topTodoTitle.slice(0, 26)}'부터 해 볼까?`;
  }

  return `${periodPrefix[params.period]} 오늘 컨디션 어때? 하고 싶은 거 하나만 말해 줘.`;
}

function hasFinalConsonant(word: string): boolean {
  const ch = word.charCodeAt(word.length - 1);
  return ch >= 0xac00 && ch <= 0xd7a3 && (ch - 0xac00) % 28 !== 0;
}
