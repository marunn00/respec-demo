import type { Category, InterviewQuestion } from "./types";

export const INTERVIEW_QUESTIONS: Record<Category, InterviewQuestion[]> = {
  diet: [
    {
      key: "goal_type",
      question: "이번 다이어트에서 가장 집중하고 싶은 부분은 무엇인가요?",
      options: [
        { label: "체중 감량", tag: "감량" },
        { label: "건강한 식습관 형성", tag: "식단" },
        { label: "체력 및 운동 습관 증진", tag: "운동" },
        { label: "야식 및 간식 줄이기", tag: "생활습관" },
      ],
    },
    {
      key: "target_period",
      question: "목표를 진행할 기간은 어느 정도로 생각하시나요?",
      options: [
        { label: "4주 집중", tag: "4주" },
        { label: "8주 꾸준히", tag: "8주" },
        { label: "12주 장기 습관", tag: "12주" },
      ],
    },
    {
      key: "available_time",
      question: "하루에 식단이나 운동에 투자할 수 있는 시간은 어느 정도인가요?",
      options: [
        { label: "매일 20~30분", tag: "가볍게" },
        { label: "하루 1시간", tag: "표준" },
        { label: "주 3~4회 1시간 이상", tag: "집중" },
      ],
    },
    {
      key: "preference",
      question: "선호하는 운동이나 관리 방식이 있으신가요?",
      options: [
        { label: "홈트레이닝 및 스트레칭" },
        { label: "야외 조깅 및 산책" },
        { label: "헬스장 및 기구 운동" },
        { label: "식단 기록 및 식습관 위주" },
      ],
    },
    {
      key: "motivation",
      question: "이번 목표를 꼭 달성하고 싶은 가장 큰 이유는 무엇인가요?",
      options: [
        { label: "가볍고 활기찬 일상을 위해" },
        { label: "자신감 회복을 위해" },
        { label: "체력 증진과 건강 관리를 위해" },
      ],
    },
  ],
  study: [
    {
      key: "target",
      question: "어떤 분야나 과목을 공부하고 싶으신가요?",
      options: [
        { label: "외국어 및 어학 회화" },
        { label: "프로그래밍 및 IT 기술" },
        { label: "전공 및 업무 역량 강화" },
        { label: "독서 및 교양" },
      ],
    },
    {
      key: "current_level",
      question: "현재 해당 분야의 이해도나 수준은 어느 정도인가요?",
      options: [
        { label: "처음 시작하는 입문자" },
        { label: "기초 개념은 알고 있는 단계" },
        { label: "중급 이상, 실전 역량 필요" },
      ],
    },
    {
      key: "target_period",
      question: "목표를 달성하고 싶은 기간은 어느 정도인가요?",
      options: [
        { label: "4주 단기 완성" },
        { label: "8주 체계적 완성" },
        { label: "12주 심화 마스터" },
      ],
    },
    {
      key: "available_time",
      question: "하루에 공부에 집중할 수 있는 시간은 얼마나 되나요?",
      options: [
        { label: "하루 30분 자투리" },
        { label: "하루 1시간" },
        { label: "하루 2시간 이상 몰입" },
      ],
    },
    {
      key: "routine_preference",
      question: "선호하는 공부 시간대나 스타일이 있으신가요?",
      options: [
        { label: "출퇴근/등하교 자투리 시간" },
        { label: "퇴근/하교 후 저녁 시간" },
        { label: "주말 집중 몰입" },
      ],
    },
  ],
  cert: [
    {
      key: "exam_name",
      question: "준비하시는 시험이나 자격증은 무엇인가요?",
      options: [
        { label: "기사 / 산업기사" },
        { label: "어학 (토익 / 오픽 / 토스)" },
        { label: "공무원 / 전문 자격" },
        { label: "IT / 컴퓨터 관련 자격증" },
      ],
    },
    {
      key: "exam_date",
      question: "시험일까지 남은 기간은 어느 정도인가요?",
      options: [
        { label: "1개월 이내 (벼락치기/마무리)" },
        { label: "2~3개월 (표준 대비)" },
        { label: "6개월 이상 (차근차근)" },
      ],
    },
    {
      key: "current_level",
      question: "현재 시험 준비 상태는 어디쯤인가요?",
      options: [
        { label: "기본서 및 개념 학습 시작" },
        { label: "개념 완료 후 기출문제 풀이 중" },
        { label: "실전 모의고사 및 오답 정리 단계" },
      ],
    },
    {
      key: "available_time",
      question: "매일 수험 공부에 투자할 수 있는 시간은 어느 정도인가요?",
      options: [
        { label: "하루 1~2시간" },
        { label: "하루 3~4시간" },
        { label: "전업 수험 (5시간 이상)" },
      ],
    },
    {
      key: "focus_area",
      question: "가장 보완하고 싶은 취약 영역은 무엇인가요?",
      options: [
        { label: "이론 및 필수 개념 암기" },
        { label: "기출문제 풀이 속도 및 정확도" },
        { label: "고난도 및 킬러 문항 공략" },
      ],
    },
  ],
  custom: [
    {
      key: "target",
      question: "이루고 싶은 구체적인 목표가 무엇인지 알려주세요!",
      options: [
        { label: "새로운 좋은 습관 만들기" },
        { label: "나쁜 습관 고치기" },
        { label: "개인 프로젝트 완성하기" },
      ],
    },
    {
      key: "target_period",
      question: "목표를 진행할 기간은 어느 정도로 잡고 계신가요?",
      options: [
        { label: "4주 집중" },
        { label: "8주 꾸준히" },
        { label: "12주 장기 프로젝트" },
      ],
    },
    {
      key: "available_time",
      question: "하루 또는 주당 투자할 수 있는 시간은 얼마인가요?",
      options: [
        { label: "매일 15~30분" },
        { label: "하루 1시간" },
        { label: "주말 집중 2~3시간" },
      ],
    },
    {
      key: "restrictions",
      question: "목표를 진행할 때 특별히 주의하거나 피해야 할 점이 있나요?",
      options: [
        { label: "무리하지 않고 쉬운 난이도 유지" },
        { label: "시간 약속 꼭 지키기" },
        { label: "실패해도 자책하지 않고 다시 시작하기" },
      ],
    },
    {
      key: "motivation",
      question: "이 목표를 달성했을 때 어떤 보상이나 변화를 기대하시나요?",
      options: [
        { label: "스스로에 대한 성취감과 뿌듯함" },
        { label: "더 나은 일상 루틴" },
        { label: "가시적인 결과물 완성" },
      ],
    },
  ],
};

export function nextQuestion(
  category: Category,
  answers: Record<string, string>
): InterviewQuestion | null {
  const questions = INTERVIEW_QUESTIONS[category] || INTERVIEW_QUESTIONS.custom;

  for (const q of questions) {
    if (!answers[q.key] || answers[q.key].trim() === "") {
      return q;
    }
  }

  return null;
}

export interface ParsedAnswer {
  value: string;
  normalized?: {
    hoursPerDay?: number;
    minutesPerDay?: number;
    daysPerWeek?: number;
    weeks?: number;
    targetKg?: number;
    targetDeltaKg?: number;
    [key: string]: unknown;
  };
}

export function parseAnswer(key: string, raw: string): ParsedAnswer {
  const value = raw.trim();
  const normalized: NonNullable<ParsedAnswer["normalized"]> = {};

  // 1. 시간 파싱 ("하루 2시간", "1시간", "2시간 30분", "30분")
  const hourMatch = value.match(/(\d+(?:\.\d+)?)\s*시간/);
  const minMatch = value.match(/(\d+)\s*분/);

  if (hourMatch) {
    normalized.hoursPerDay = parseFloat(hourMatch[1]);
  }
  if (minMatch) {
    normalized.minutesPerDay = parseInt(minMatch[1], 10);
    if (!normalized.hoursPerDay) {
      normalized.hoursPerDay = normalized.minutesPerDay / 60;
    }
  }

  // 2. 빈도 파싱 ("주 3회", "주 5일", "매일")
  const weekDayMatch = value.match(/주\s*(\d+)\s*[일회번]/);
  if (weekDayMatch) {
    normalized.daysPerWeek = parseInt(weekDayMatch[1], 10);
  } else if (value.includes("매일")) {
    normalized.daysPerWeek = 7;
  }

  // 3. 기간 파싱 ("4주", "8주", "2개월")
  const weekMatch = value.match(/(\d+)\s*주/);
  const monthMatch = value.match(/(\d+)\s*개?월/);
  if (weekMatch) {
    normalized.weeks = parseInt(weekMatch[1], 10);
  } else if (monthMatch) {
    normalized.weeks = parseInt(monthMatch[1], 10) * 4;
  }

  // 4. 체중 파싱 ("5kg 감량", "65kg")
  const lossMatch = value.match(/(\d+(?:\.\d+)?)\s*kg\s*감량/);
  const targetWeightMatch = value.match(/(\d+(?:\.\d+)?)\s*kg(?!\s*감량)/);
  if (lossMatch) {
    normalized.targetDeltaKg = parseFloat(lossMatch[1]);
  } else if (targetWeightMatch) {
    normalized.targetKg = parseFloat(targetWeightMatch[1]);
  }

  return {
    value,
    normalized,
  };
}
