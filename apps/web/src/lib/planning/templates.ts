import type { Category, PlanDraft } from "./types";

export const TEMPLATES: Record<Category, PlanDraft> = {
  diet: {
    summary: "지속 가능한 식습관과 규칙적인 신체 활동을 통해 건강한 생활 루틴을 만들어가는 계획입니다.",
    phases: [
      {
        index: 1,
        title: "기초 식습관 및 수분 섭취 루틴",
        weeks: 2,
        tasks: [
          { title: "아침 기상 후 미온수 한 잔 마시기", difficulty: 1 },
          { title: "저녁 8시 이후 야식 및 당류 음료 피하기", difficulty: 2 },
          { title: "가벼운 스트레칭 및 20분 산책", difficulty: 1 },
        ],
      },
      {
        index: 2,
        title: "활동량 증진 및 균형 잡힌 식단 실천",
        weeks: 2,
        tasks: [
          { title: "매 끼니 채소 한 접시 함께 먹기", difficulty: 2 },
          { title: "일상 속 걷기 6,000보 달성하기", difficulty: 2 },
          { title: "주 3회 30분 유산소 운동", difficulty: 3 },
        ],
      },
      {
        index: 3,
        title: "건강한 라이프스타일 정착",
        weeks: 4,
        tasks: [
          { title: "주 2회 맨몸 근력 운동 진행하기", difficulty: 2 },
          { title: "식사 일기 기록하고 한 주 돌아보기", difficulty: 1 },
          { title: "주말 규칙적인 수면과 식사 시간 지키기", difficulty: 2 },
        ],
      },
    ],
  },
  study: {
    summary: "매일 일정한 학습 시간을 확보하고 핵심 개념을 익혀 성취도를 높이는 단계별 학습 계획입니다.",
    phases: [
      {
        index: 1,
        title: "학습 루틴 형성 및 기초 정리",
        weeks: 2,
        tasks: [
          { title: "학습 목표 범위 1단원 개념 읽기", difficulty: 1 },
          { title: "매일 30분 집중 학습 시간 지키기", difficulty: 2 },
          { title: "오늘 배운 핵심 내용 3줄 요약하기", difficulty: 1 },
        ],
      },
      {
        index: 2,
        title: "심화 학습 및 적용 문제 풀이",
        weeks: 3,
        tasks: [
          { title: "심화 예제 풀이 및 취약 파트 분석", difficulty: 2 },
          { title: "일일 복습 및 오답 노트 작성", difficulty: 2 },
          { title: "주간 학습 진도율 점검하기", difficulty: 1 },
        ],
      },
      {
        index: 3,
        title: "실전 모의 및 완성",
        weeks: 3,
        tasks: [
          { title: "실전 테스트 1회 풀고 피드백하기", difficulty: 3 },
          { title: "오답 노트 누적 복습", difficulty: 2 },
          { title: "전체 핵심 요약집 복습하기", difficulty: 2 },
        ],
      },
    ],
  },
  cert: {
    summary: "출제 경향 파악부터 기출 분석, 실전 모의고사까지 자격증 취득을 위한 체계적인 대비 계획입니다.",
    phases: [
      {
        index: 1,
        title: "출제 경향 파악 및 기본 개념서 정독",
        weeks: 3,
        tasks: [
          { title: "시험 요강 및 최근 출제 경향 확인하기", difficulty: 1 },
          { title: "기본서 핵심 파트 매일 1장 정독", difficulty: 2 },
          { title: "단원별 기본 문제 풀이 및 개념 확인", difficulty: 2 },
        ],
      },
      {
        index: 2,
        title: "기출문제 풀이 및 취약 영역 보완",
        weeks: 3,
        tasks: [
          { title: "최근 3개년 기출문제 회차별 풀이", difficulty: 3 },
          { title: "오답 문항 개념 재확인 및 정리", difficulty: 2 },
          { title: "자주 틀리는 빈출 공식/용어 암기", difficulty: 2 },
        ],
      },
      {
        index: 3,
        title: "실전 시간 배분 훈련 및 최종 정리",
        weeks: 2,
        tasks: [
          { title: "실제 시험 시간 맞춰 모의고사 1회 완주", difficulty: 3 },
          { title: "최종 핵심 요약 노트 회독하기", difficulty: 2 },
          { title: "시험 전날 준비물 및 유의사항 점검", difficulty: 1 },
        ],
      },
    ],
  },
  custom: {
    summary: "설정한 목표를 일상에서 지속 가능한 작은 습관으로 쪼개어 차근차근 달성하는 맞춤 계획입니다.",
    phases: [
      {
        index: 1,
        title: "시작하기와 첫 루틴 만들기",
        weeks: 2,
        tasks: [
          { title: "목표를 위한 준비물 및 환경 정돈하기", difficulty: 1 },
          { title: "매일 15분 이상 목표 행동 실천하기", difficulty: 1 },
          { title: "실천 일지 한 줄 기록하기", difficulty: 1 },
        ],
      },
      {
        index: 2,
        title: "실천 강화 및 지속성 높이기",
        weeks: 3,
        tasks: [
          { title: "실천 분량이나 시간 점진적으로 늘리기", difficulty: 2 },
          { title: "주간 달성률 점검 및 피드백하기", difficulty: 2 },
          { title: "방해 요인 줄이기 위한 환경 재정비", difficulty: 1 },
        ],
      },
      {
        index: 3,
        title: "습관 정착 및 성과 기념",
        weeks: 3,
        tasks: [
          { title: "독립적으로 루틴 유지하기", difficulty: 2 },
          { title: "전체 목표 달성도 회고하기", difficulty: 2 },
          { title: "스스로를 위한 성취 축하하기", difficulty: 1 },
        ],
      },
    ],
  },
};

export function getTemplatePlan(
  category: Category,
  options?: { title?: string }
): PlanDraft {
  const base = TEMPLATES[category] || TEMPLATES.custom;
  const plan: PlanDraft = JSON.parse(JSON.stringify(base));

  if (options?.title) {
    plan.summary = `[${options.title}] ${plan.summary}`;
  }

  return plan;
}
