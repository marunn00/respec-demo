export interface PlanTaskDraft {
  title: string;
  difficulty: number;
  weekday?: number;
}

export interface PlanPhaseDraft {
  index: number;
  title: string;
  weeks: number;
  tasks: PlanTaskDraft[];
}

export interface PlanDraft {
  summary: string;
  phases: PlanPhaseDraft[];
}

export interface QuestionOption {
  label: string;
  tag?: string;
}

export interface InterviewQuestion {
  key: string;
  question: string;
  options: QuestionOption[] | null;
}

export function nextQuestion(
  category: string,
  answers: Record<string, string>
): InterviewQuestion | null {
  const questions: Record<string, InterviewQuestion[]> = {
    study: [
      {
        key: "target",
        question: "어떤 분야나 과목을 공부하고 싶어?",
        options: [
          { label: "코딩/개발", tag: "인기" },
          { label: "외국어/어학" },
          { label: "자격증/시험" },
          { label: "교양/독서" },
        ],
      },
      {
        key: "duration",
        question: "목표 기간은 얼마나 생각하고 있어?",
        options: [
          { label: "2주 (단기)" },
          { label: "1개월 (집중)" },
          { label: "3개월 (꾸준히)" },
        ],
      },
      {
        key: "dailyTime",
        question: "하루에 몇 분 정도 집중할 수 있어?",
        options: [
          { label: "30분" },
          { label: "1시간" },
          { label: "2시간 이상" },
        ],
      },
    ],
    diet: [
      {
        key: "target",
        question: "다이어트에서 가장 집중하고 싶은 것은?",
        options: [
          { label: "규칙적인 식습관" },
          { label: "유산소 운동" },
          { label: "근력 운동" },
          { label: "수분 섭취/간식 줄이기" },
        ],
      },
      {
        key: "duration",
        question: "목표 기간은 얼마나 생각하고 있어?",
        options: [
          { label: "2주" },
          { label: "4주" },
          { label: "8주" },
        ],
      },
    ],
    cert: [
      {
        key: "target",
        question: "어떤 자격증 시험을 준비해?",
        options: [
          { label: "어학 (TOEIC 등)" },
          { label: "IT/기사 시험" },
          { label: "전문 자격" },
        ],
      },
      {
        key: "duration",
        question: "시험까지 남은 기간은?",
        options: [
          { label: "1개월" },
          { label: "2개월" },
          { label: "3개월 이상" },
        ],
      },
    ],
    custom: [
      {
        key: "target",
        question: "이루고 싶은 목표를 간단히 알려줘!",
        options: null,
      },
      {
        key: "duration",
        question: "목표 기간은 얼마로 잡을까?",
        options: [
          { label: "2주" },
          { label: "4주" },
        ],
      },
    ],
  };

  const list = questions[category] || questions.custom;
  for (const q of list) {
    if (!answers[q.key]) {
      return q;
    }
  }
  return null;
}

export async function generatePlan(
  input: {
    category: string;
    answers?: Record<string, string>;
    instruction?: string;
  },
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  deps?: unknown
): Promise<{ plan: PlanDraft; source: "llm" | "template" }> {
  const cat = input.category || "study";
  let summary = "맞춤형 목표 달성 계획";
  let task1 = "기초 개념 정리하기";
  let task2 = "실습 문제 풀어보기";

  if (cat === "diet") {
    summary = "건강한 생활 습관 형성 계획";
    task1 = "물 2L 마시기";
    task2 = "가벼운 유산소 30분";
  } else if (cat === "cert") {
    summary = "자격증 합격을 위한 단계별 학습";
    task1 = "기출문제 1회분 풀기";
    task2 = "오답 노트 정리";
  } else if (cat === "study") {
    summary = "매일 꾸준한 공부 습관 만들기";
    task1 = "핵심 요약 복습 30분";
    task2 = "연습 과제 1개 완료";
  }

  if (input.instruction) {
    summary += ` (${input.instruction} 반영)`;
  }

  const plan: PlanDraft = {
    summary,
    phases: [
      {
        index: 1,
        title: "1단계: 기초 습관 형성",
        weeks: 2,
        tasks: [
          { title: task1, difficulty: 1 },
          { title: task2, difficulty: 2 },
        ],
      },
    ],
  };

  return { plan, source: "template" };
}
