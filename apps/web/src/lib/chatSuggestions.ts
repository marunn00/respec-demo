import { extractChatPhotoContent } from "./chatPhotoFormat";
import type { PetCategory, PetTrack } from "./types";

export type SuggestionReason = "followup" | "frequent" | "recent" | "popular";

export interface ChatQuestionSuggestion {
  id: string;
  text: string;
  reason: SuggestionReason;
  badge: string;
  count?: number;
}

interface FollowupRule {
  pattern: RegExp;
  questions: string[];
}

const FOLLOWUP_RULES: Record<"companion" | "schedule" | "goal" | "life", FollowupRule[]> = {
  companion: [
    {
      pattern: /배변|패드|실수|소변|대변|오줌|똥|마킹/,
      questions: [
        "배변 훈련 7일 루틴으로 정리해서 추천해 줘",
        "배변 실수했을 때 냄새 제거랑 대처 순서 알려 줘",
      ],
    },
    {
      pattern: /밥|사료|식욕|안\s*먹|거부|구토|설사|아파|기력|병원|증상/,
      questions: [
        "동물병원 가기 전에 기록해 둘 증상 체크리스트 알려 줘",
        "물 마시는 양이랑 배변 상태는 어떻게 확인하면 좋아?",
      ],
    },
    {
      pattern: /짖|분리불안|혼자|외출|하울링|낑낑/,
      questions: [
        "외출 전에 분리불안 줄이는 5분 연습 알려 줘",
        "초인종이나 외부 소리 짖음 줄이는 훈련법 알려 줘",
      ],
    },
    {
      pattern: /산책|줄당김|흥분|리드줄|하네스|입질|물/,
      questions: [
        "산책 줄당김 고치는 멈춤 연습 단계별로 알려 줘",
        "산책 끝나고 집에서 진정시키는 노즈워크 추천해 줘",
      ],
    },
    {
      pattern: /사진|인증|간식|놀이|칭찬|목욕|양치/,
      questions: [
        "오늘 돌봄 루틴 다음으로 챙기면 좋은 활동 추천해 줘",
        "하루 적정 간식 양이랑 칭찬 타이밍 알려 줘",
      ],
    },
  ],
  schedule: [
    {
      pattern: /시간표|학원|학교|빈\s*시간|언제|공부/,
      questions: [
        "학원 끝나고 집에 와서 30분 복습 루틴 짜 줘",
        "오늘 남은 시간 기준으로 과목 우선순위 3개 정해 줘",
      ],
    },
    {
      pattern: /수학|영어|국어|과학|시험|숙제|복습|암기/,
      questions: [
        "시험 전에 틀린 문제 오답 정리하는 빠른 방법 알려 줘",
        "오늘 숙제랑 복습을 25분 단위로 쪼개 줘",
      ],
    },
    {
      pattern: /피곤|졸려|집중|미루|힘들|지쳐/,
      questions: [
        "지칠 때 15분만 집중해서 끝내는 최소 공부법 알려 줘",
        "학원 이동 시간이나 쉬는 시간에 가볍게 할 복습 추천해 줘",
      ],
    },
  ],
  goal: [
    {
      pattern: /운동|다이어트|식단|걷기|헬스|러닝/,
      questions: [
        "오늘 15분 안에 끝낼 수 있는 최소 운동 루틴 추천해 줘",
        "오늘 할 일 완료하고 내일 강도 조금 조정해 줘",
      ],
    },
    {
      pattern: /공부|시험|자격증|어학|영어|코딩|취업/,
      questions: [
        "오늘 공부 체크리스트를 3단계로 나눠서 추가해 줘",
        "집중력 떨어질 때 바로 시작할 첫 10분 행동 알려 줘",
      ],
    },
    {
      pattern: /플랜|계획|루틴|할\s*일|조정|체크/,
      questions: [
        "오늘 일정이 빡빡한데 플랜을 가볍게 조정해 줘",
        "지금 바로 끝낼 수 있는 제일 쉬운 할 일 하나 골라 줘",
      ],
    },
  ],
  life: [
    {
      pattern: /사주|운세|오늘|오행|재물|직장|금전/,
      questions: [
        "오늘 시간대별로 조심할 점 하나만 짚어 줘",
        "이번 주 흐름에서 집중하면 좋은 행동 키워드 알려 줘",
      ],
    },
    {
      pattern: /연애|궁합|썸|짝사랑|인간관계|친구|가족/,
      questions: [
        "상대방과 대화가 잘 풀리는 오늘의 한마디 추천해 줘",
        "관계에서 피하면 좋은 말이나 타이밍 알려 줘",
      ],
    },
  ],
};

const DEFAULT_QUESTIONS: Record<"companion" | "schedule" | "goal" | "life", string[]> = {
  companion: [
    "강아지가 배변을 자꾸 딴 곳에 봐요, 어떻게 고칠까요?",
    "강아지가 요새 밥을 잘 안 먹는데 뭘 확인해야 할까요?",
    "산책할 때 줄을 너무 당겨요, 쉬운 연습 알려 줘",
    "혼자 두면 짖고 불안해해요, 외출 전 연습법 알려 줘",
  ],
  schedule: [
    "내 시간표 기준으로 오늘 언제 공부하는 게 제일 좋아?",
    "학원 끝나고 30분 복습 루틴 만들어 줘",
    "집중 안 될 때 15분 최소 공부 계획 세워 줘",
    "시험 대비로 오늘 우선순위 과목 3개 정리해 줘",
  ],
  goal: [
    "오늘 꼭 끝내야 할 핵심 할 일 3개 추천해 줘",
    "지금 15분 안에 시작할 수 있는 작은 행동 알려 줘",
    "오늘 진행 상황 점검하고 계획 조금 조정해 줘",
    "의욕이 떨어질 때 루틴 유지하는 팁 알려 줘",
  ],
  life: [
    "오늘 내 사주·운세 흐름 핵심만 알려 줘",
    "오늘 인간관계나 연애에서 신경 쓸 점 있어?",
    "이번 주 집중하면 좋은 행운 포인트 알려 줘",
    "지금 고민되는 선택에 대해 가볍게 조언해 줘",
  ],
};

function resolveBucket(
  category: PetCategory,
  track: PetTrack
): "companion" | "schedule" | "goal" | "life" {
  if (category === "companion") return "companion";
  if (category === "schedule") return "schedule";
  return track === "life" ? "life" : "goal";
}

function normalizeQuestionKey(text: string): string {
  return text
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/[?.!~…]+$/g, "")
    .trim();
}

function cleanUserQuestion(rawContent: string): string {
  const { text } = extractChatPhotoContent(rawContent);
  return text.replace(/\s+/g, " ").trim();
}

export function buildRecommendedQuestions(input: {
  category: PetCategory;
  track: PetTrack;
  messages: Array<{ role: string; content: string }>;
  limit?: number;
}): ChatQuestionSuggestion[] {
  const limit = Math.max(1, Math.min(5, input.limit ?? 3));
  const bucket = resolveBucket(input.category, input.track);

  const userQuestions = input.messages
    .filter((m) => m.role === "user")
    .map((m) => cleanUserQuestion(m.content))
    .filter((text) => text.length >= 2 && text.length <= 120);

  const stats = new Map<
    string,
    { key: string; text: string; count: number; lastIdx: number }
  >();
  userQuestions.forEach((text, idx) => {
    const key = normalizeQuestionKey(text);
    if (!key) return;
    const prev = stats.get(key);
    stats.set(key, {
      key,
      text,
      count: (prev?.count ?? 0) + 1,
      lastIdx: idx,
    });
  });

  const result: ChatQuestionSuggestion[] = [];
  const seen = new Set<string>();
  const push = (
    text: string,
    reason: SuggestionReason,
    badge: string,
    count?: number
  ) => {
    if (result.length >= limit) return;
    const key = normalizeQuestionKey(text);
    if (!key || seen.has(key)) return;
    seen.add(key);
    result.push({
      id: `${reason}-${result.length + 1}-${key.slice(0, 16)}`,
      text,
      reason,
      badge,
      count,
    });
  };

  // 1) Previous-question contextual follow-up from the latest user turn
  const latestQuestion = userQuestions[userQuestions.length - 1] ?? null;
  const followups: string[] = [];
  if (latestQuestion) {
    for (const rule of FOLLOWUP_RULES[bucket]) {
      if (rule.pattern.test(latestQuestion)) {
        followups.push(...rule.questions);
      }
    }
  }
  if (followups.length > 0) {
    push(followups[0], "followup", "이전 질문 연계");
  }

  // 2) Frequently asked user questions (count >= 2), ranked by frequency then recency
  const frequentList = Array.from(stats.values())
    .filter((entry) => entry.count >= 2)
    .sort((a, b) => b.count - a.count || b.lastIdx - a.lastIdx);

  for (const item of frequentList) {
    push(item.text, "frequent", `자주 물음 · ${item.count}회`, item.count);
  }

  // 3) Second contextual follow-up if available
  if (followups.length > 1) {
    push(followups[1], "followup", "이전 질문 연계");
  }

  // 4) Earlier distinct user question (not the exact message just sent) as quick re-ask
  const latestKey = latestQuestion ? normalizeQuestionKey(latestQuestion) : null;
  const earlierRecent = Array.from(stats.values())
    .filter((entry) => entry.count === 1 && entry.key !== latestKey)
    .sort((a, b) => b.lastIdx - a.lastIdx);
  if (earlierRecent.length > 0 && result.length < limit - 1) {
    push(earlierRecent[0].text, "recent", "이전 질문");
  }

  // 5) Fill remaining slots with domain starter questions
  for (const starter of DEFAULT_QUESTIONS[bucket]) {
    push(starter, "popular", "예시 질문");
  }

  return result;
}
