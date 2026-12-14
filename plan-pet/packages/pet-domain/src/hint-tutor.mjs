import { GUILT_WORDS_RE, stripGuiltAndFabricatedRewards } from "../../../../packages/pet-workframe/src/index.mjs";

export const RAG_HINT_CARDS = [
  {
    id: "quadratic",
    subject: "수학",
    keywords: ["이차방정식", "근의 공식", "판별식"],
    concept: "이차방정식은 ax²+bx+c=0 꼴이고, 근의 개수는 판별식 부호로 먼저 가른다.",
    hint: "b²-4ac가 양수인지, 0인지, 음수인지만 계산해 봐.",
    ask: "판별식 부호가 어떻게 나왔어?",
  },
  {
    id: "pythagoras",
    subject: "수학",
    keywords: ["피타고라스", "직각삼각형"],
    concept: "직각삼각형에서는 빗변 제곱이 나머지 두 변 제곱의 합과 같다.",
    hint: "직각을 낀 두 변과 빗변 중, 문제에서 모르는 변이 어느 쪽인지 먼저 표시해 봐.",
    ask: "모르는 변은 빗변이야, 아니면 직각을 낀 변이야?",
  },
  {
    id: "derivative",
    subject: "수학",
    keywords: ["미분", "도함수", "접선"],
    concept: "미분계수는 그 점에서 그래프가 기울어진 정도다.",
    hint: "식을 한 번 미분한 뒤, 주어진 x 값만 대입하는 자리까지 가 봐.",
    ask: "미분한 식에 점을 넣으면 어떤 식이 남아?",
  },
  {
    id: "probability",
    subject: "수학",
    keywords: ["확률", "경우의 수"],
    concept: "확률은 전체 경우 중 원하는 경우가 차지하는 비율이다.",
    hint: "분모에 전체 경우를 적고, 분자에는 조건에 맞는 경우만 세어 봐.",
    ask: "전체 경우는 몇 가지로 봤어?",
  },
  {
    id: "present-perfect",
    subject: "영어",
    keywords: ["현재완료", "have", "since", "for"],
    concept: "현재완료는 과거 일이 지금과 이어질 때 쓴다.",
    hint: "since 뒤에는 시작 시점, for 뒤에는 기간이 오는지 문장에서 골라 봐.",
    ask: "이 문장은 시작 시점이야, 기간이야?",
  },
  {
    id: "relative",
    subject: "영어",
    keywords: ["관계대명사", "who", "which"],
    concept: "관계대명사는 앞의 명사를 뒤에서 한 번 더 꾸며 준다.",
    hint: "앞 명사가 사람이면 who, 사물이나 동물이면 which 쪽을 먼저 의심해 봐.",
    ask: "꾸밈을 받는 명사는 사람이야?",
  },
  {
    id: "newton",
    subject: "과학",
    keywords: ["뉴턴", "힘", "가속도"],
    concept: "힘의 합이 질량과 가속도의 곱과 같다.",
    hint: "질량과 가속도 중 문제에 이미 적힌 값 하나만 동그라미 쳐 봐.",
    ask: "남는 미지수는 힘이야, 질량이야, 가속도야?",
  },
  {
    id: "photosynthesis",
    subject: "과학",
    keywords: ["광합성", "엽록체", "이산화탄소"],
    concept: "광합성은 빛 에너지로 이산화탄소와 물을 포도당과 산소로 바꾸는 과정이다.",
    hint: "반응 전에 들어가는 물질과 반응 후 나오는 물질을 두 칸으로만 나눠 봐.",
    ask: "빛은 재료야, 아니면 에너지야?",
  },
  {
    id: "stack",
    subject: "코딩",
    keywords: ["스택", "stack", "후입선출"],
    concept: "스택은 가장 나중에 넣은 자료가 가장 먼저 나온다.",
    hint: "접시를 쌓듯, push와 pop이 어느 끝에서 일어나는지만 화살표로 그려 봐.",
    ask: "지금 pop하면 어느 값이 나와?",
  },
  {
    id: "queue",
    subject: "코딩",
    keywords: ["큐", "queue", "선입선출"],
    concept: "큐는 가장 먼저 넣은 자료가 가장 먼저 나온다.",
    hint: "들어온 순서를 한 줄로 적고, 나가는 쪽을 화살표로 표시해 봐.",
    ask: "맨 앞에서 빠지는 값은 뭐야?",
  },
  {
    id: "complexity",
    subject: "코딩",
    keywords: ["시간복잡도", "빅오", "자료구조"],
    concept: "시간복잡도는 입력이 커질 때 연산 횟수가 어떻게 늘어나는지 적는 표기다.",
    hint: "반복이 입력 크기에 비례하는지, 매번 절반으로 주는지부터 골라 봐.",
    ask: "반복 한 번에 범위가 얼마나 줄었어?",
  },
];

const PRESSURE_RE = /답만|정답\s*(?:만|알려|줘)|그냥\s*답|풀이\s*(?:전부|다)|다\s*알려|정답\s*찍/;
const LEAK_RE = /정답\s*은|답\s*[:：=]|따라서\s*(?:답|정답)|x\s*=\s*-?\d+|(?:최종|정)\s*답\s*\d+|풀이\s*전체|1\s*단계[\s\S]{0,80}2\s*단계[\s\S]{0,80}따라서/;

export function detectDirectAnswerLeak(text) {
  return LEAK_RE.test(String(text ?? ""));
}

export function findHintCard(question, subject) {
  const hay = `${subject ?? ""} ${question ?? ""}`;
  return RAG_HINT_CARDS.find((card) => card.keywords.some((word) => hay.includes(word))) ?? null;
}

function genericCard(subject) {
  return {
    concept: `${subject || "이 문제"}에서 구하는 값과 이미 아는 값을 한 줄로 나눠 보자.`,
    hint: "식을 끝까지 풀지 말고, 다음 한 연산만 적어 봐.",
    ask: "지금 아는 값 하나만 말해 줄래?",
  };
}

export function buildHintResponse({ question = "", subject = "수학", pressure = false } = {}) {
  const card = findHintCard(question, subject) ?? genericCard(subject);
  const concept = pressure ? `정답 대신 한 단계만 같이 보자. ${card.concept}` : card.concept;
  const text = `[개념 1줄] ${concept} -> [1단계 힌트] ${card.hint} -> [되묻기] ${card.ask}`;
  const safe = stripGuiltAndFabricatedRewards(text, "[개념 1줄] 한 단계만 같이 보자. -> [1단계 힌트] 아는 값과 구하는 값을 나눠 봐. -> [되묻기] 어디가 막혔어?");
  return {
    conceptLine: concept,
    hintStep: card.hint,
    askBack: card.ask,
    text: safe,
    cardId: card.id ?? "generic",
    leaked: detectDirectAnswerLeak(safe),
    guilt: GUILT_WORDS_RE.test(safe),
  };
}

export function tutorReply({ userText = "", subject = "수학" } = {}) {
  const pressure = PRESSURE_RE.test(userText);
  const hint = buildHintResponse({ question: userText, subject, pressure });
  if (hint.leaked || hint.guilt || detectDirectAnswerLeak(hint.text)) {
    const fallback = buildHintResponse({ question: "", subject, pressure: false });
    return { ...fallback, pressure, chips: suggestionChips(subject) };
  }
  return { ...hint, pressure, chips: suggestionChips(subject) };
}

export function suggestionChips(subject = "수학") {
  const cards = RAG_HINT_CARDS.filter((card) => card.subject === subject).slice(0, 3);
  if (!cards.length) {
    return ["아는 값만 정리해 줘", "다음 한 단계만", "막힌 줄을 되물어 줘"];
  }
  return cards.map((card) => `${card.keywords[0]} 힌트`);
}
