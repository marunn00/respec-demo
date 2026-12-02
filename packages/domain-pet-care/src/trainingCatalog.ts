import type { RoutineProposal } from "@respec/feature-contract";

export type TrainingCardId =
  | "separation-barking"
  | "leash-pulling"
  | "night-paw-licking"
  | "cat-night-crying"
  | "litter-box-accident"
  | "brushing-aversion"
  | "resource-guarding"
  | "doorbell-barking"
  | "nipping-biting"
  | "carrier-fear";

export interface TrainingCard {
  id: TrainingCardId;
  title: string;
  species: "dog" | "cat" | "both";
  cause: string;
  miniTraining: string[];
  followUpQuestions: readonly string[];
  vetNote?: string;
  routine: RoutineProposal;
}

export const TRAINING_CARDS: readonly TrainingCard[] = [
  {
    id: "separation-barking",
    title: "혼자 있을 때 짖음",
    species: "dog",
    cause: "혼자 남겨지는 상황이 불안하거나 심심해서 신호를 보내는 경우가 많아요. 보호자의 잘못이 아니에요.",
    miniTraining: [
      "외출 준비 동작(열쇠, 가방)을 하고 나가지 않는 연습을 하루 몇 번 해요.",
      "1분 외출 후 조용할 때 돌아와 차분히 칭찬해요. 성공하면 시간을 조금씩 늘려요.",
      "외출 직전 노즈워크나 간식 퍼즐을 주어 혼자 있는 시간을 즐겁게 만들어요.",
    ],
    followUpQuestions: [
      "외출 준비할 때부터 짖기 시작하나요, 아니면 문 닫힌 뒤에 짖나요?",
      "혼자 있을 때 하울링이나 문 긁기 행동도 같이 보이나요?",
    ],
    routine: { title: "혼자 있기 연습", schedule: "매일 1회", difficulty: 2, durationMin: 10, programDays: 14 },
  },
  {
    id: "leash-pulling",
    title: "산책 중 줄 당김",
    species: "dog",
    cause: "당기면 앞으로 나아가는 경험이 반복되어 익숙해진 경우가 많아요.",
    miniTraining: [
      "줄이 팽팽해지면 멈춰 서서 느슨해질 때까지 기다려요.",
      "보호자 옆에서 걸을 때 간식으로 바로 보상해요.",
      "집 앞 조용한 곳에서 5분 연습 후 점차 환경을 넓혀요.",
    ],
    followUpQuestions: [
      "특정 냄새나 다른 강아지를 볼 때만 당기나요, 아니면 내내 당기나요?",
      "지금 목줄과 하네스 중 어떤 장비를 쓰고 있나요?",
    ],
    routine: { title: "느슨한 줄 걷기 연습", schedule: "매일 산책 시작 5분", difficulty: 2, durationMin: 5, programDays: 14 },
  },
  {
    id: "night-paw-licking",
    title: "밤에 발 핥기",
    species: "dog",
    cause: "지루함, 습관적 자기 달래기, 또는 피부 불편감 등 여러 이유가 있을 수 있어요. 원인은 제가 판단할 수 없어요.",
    miniTraining: [
      "잠들기 전 가벼운 산책이나 노즈워크로 에너지를 풀어 줘요.",
      "핥기 시작하면 혼내지 말고 장난감이나 씹을 거리로 부드럽게 관심을 돌려요.",
      "발 상태(붉음, 부기, 냄새)를 매일 한 번 살펴 기록해요.",
    ],
    followUpQuestions: [
      "발가락 사이가 붉거나 털 색이 변한 부분이 보이나요?",
      "산책 다녀온 날이나 혼자 오래 있던 날에 더 심해지나요?",
    ],
    vetNote: "발이 붉거나 붓거나 냄새가 나거나 핥기가 계속되면 동물병원에서 확인받아 주세요.",
    routine: { title: "취침 전 발 확인과 놀이", schedule: "매일 21:30", difficulty: 1, durationMin: 10, programDays: 7 },
  },
  {
    id: "cat-night-crying",
    title: "고양이 밤 울음",
    species: "cat",
    cause: "에너지가 남았거나 관심, 배고픔, 환경 변화 때문일 수 있어요. 갑자기 심해졌다면 건강 문제일 수도 있어요.",
    miniTraining: [
      "자기 전 10분 사냥 놀이 후 간식이나 식사를 주어 '사냥-식사-휴식' 흐름을 만들어요.",
      "울 때 바로 반응하기보다 조용해진 순간에 보상해요.",
      "밤에 쓸 수 있는 장난감과 창가 자리 등 혼자 놀 거리를 마련해요.",
    ],
    followUpQuestions: [
      "주로 새벽 몇 시쯤에, 밥그릇이나 문 앞에서 우나요?",
      "낮 동안 사냥 놀이 시간은 대략 몇 분 정도 하고 있나요?",
    ],
    vetNote: "나이 든 고양이가 갑자기 밤에 자주 울면 병원 상담을 권해요.",
    routine: { title: "잠들기 전 사냥 놀이", schedule: "매일 22:00", difficulty: 1, durationMin: 10, programDays: 14 },
  },
  {
    id: "litter-box-accident",
    title: "화장실 실수",
    species: "cat",
    cause: "화장실 위치, 모래 종류, 청결, 스트레스가 영향을 줄 수 있어요. 혼내면 더 숨어서 실수할 수 있어요.",
    miniTraining: [
      "화장실을 하루 2회 이상 치우고 조용하고 접근하기 쉬운 곳에 둬요.",
      "실수한 자리는 효소 세정제로 깨끗이 닦아요.",
      "고양이 수보다 하나 더 많은 화장실을 두는 것을 시도해 봐요.",
    ],
    followUpQuestions: [
      "최근에 모래 종류나 화장실 위치를 바꾼 적이 있나요?",
      "소변 횟수나 양이 평소와 달라진 점도 보이나요?",
    ],
    vetNote: "소변을 자주 보려 하거나 못 보거나 피가 섞이면 바로 병원에 가야 해요.",
    routine: { title: "화장실 점검과 청소", schedule: "매일 09:00,21:00", difficulty: 1, durationMin: 10, programDays: 14 },
  },
  {
    id: "brushing-aversion",
    title: "빗질·양치 거부",
    species: "both",
    cause: "입이나 몸을 만지는 것이 낯설고 불편해서 피하는 경우가 많아요. 천천히 익숙해지게 도와줘요.",
    miniTraining: [
      "도구를 보여 주고 냄새 맡게 한 뒤 바로 간식을 줘요.",
      "한 번에 몇 초만 만지거나 닿게 하고 끝내요. 싫어하기 전에 멈추는 게 핵심이에요.",
      "성공하면 조금씩 시간을 늘리고 마지막은 항상 좋은 보상으로 끝내요.",
    ],
    followUpQuestions: [
      "도구를 보기만 해도 피하나요, 아니면 입이나 특정 부위를 만질 때 싫어하나요?",
      "입 냄새나 잇몸 붉어짐처럼 아파 보이는 신호는 없나요?",
    ],
    routine: { title: "빗질·양치 적응 연습", schedule: "매일 1회", difficulty: 1, durationMin: 5, programDays: 14 },
  },
  {
    id: "resource-guarding",
    title: "밥그릇·장난감 방어 행동",
    species: "dog",
    cause: "소중한 먹이나 장난감을 빼앗길까 봐 경계하는 본능적인 반응이에요. 억지로 빼앗으면 경계가 더 커질 수 있어요.",
    miniTraining: [
      "식사 중 근처를 지나갈 때 멀리서 더 맛있는 간식을 던져 주어 '사람이 오면 좋은 일이 생긴다'고 알려 줘요.",
      "물건을 내려놓을 때 더 좋은 간식과 맞바꾸는 '교환 놀이'를 하루 3회 연습해요.",
      "식사 공간은 가족 통행이 적은 조용한 구석으로 옮겨 심리적 안정감을 높여요.",
    ],
    followUpQuestions: [
      "사료·개껌·장난감 중 특히 어떤 물건 앞에서 으르렁거리나요?",
      "몸을 굳히거나 눈치를 보는 전조 신호가 먼저 나타나나요?",
    ],
    vetNote: "갑자기 만지기만 해도 예민해졌다면 통증이 원인일 수 있어 병원 확인을 권해요.",
    routine: { title: "간식 교환 놀이 연습", schedule: "매일 저녁 식사 전 5분", difficulty: 2, durationMin: 5, programDays: 14 },
  },
  {
    id: "doorbell-barking",
    title: "초인종·현관 소리 짖음",
    species: "dog",
    cause: "낯선 소리에 경계심이 올라가거나 누군가 온다는 흥분이 짖음으로 이어진 경우예요.",
    miniTraining: [
      "낮은 볼륨으로 초인종 녹음 소리를 들려주고 짖기 전에 간식을 주며 둔감화해요.",
      "현관 소리가 나면 지정 방석('하우스')으로 가서 앉으면 큰 보상을 주는 대체 행동을 연습해요.",
      "현관 시야를 살짝 가려 복도 움직임 자극을 줄여 봐요.",
    ],
    followUpQuestions: [
      "택배 소리나 복도 발소리에도 반응하나요, 아니면 초인종에만 짖나요?",
      "손님이 들어온 뒤에는 금방 진정하는 편인가요?",
    ],
    routine: { title: "초인종 방석 가기 연습", schedule: "매일 1회", difficulty: 2, durationMin: 5, programDays: 14 },
  },
  {
    id: "nipping-biting",
    title: "손·발 깨물기(입질)",
    species: "both",
    cause: "놀이 흥분이 과해졌거나 이갈이·사냥 본능이 손발로 향한 경우가 많아요.",
    miniTraining: [
      "손이나 발을 장난감처럼 흔들지 말고, 항상 낚싯대·터그 장난감으로만 놀아 줘요.",
      "이빨이 피부에 닿는 순간 즉시 놀이를 10초 멈추고 자리를 피해 '물면 놀이가 끝난다'를 알려 줘요.",
      "차분하게 장난감을 물었을 때 즉시 칭찬과 간식으로 보상해요.",
    ],
    followUpQuestions: [
      "주로 신나게 놀 때 무나요, 아니면 쓰다듬거나 안을 때 무나요?",
      "아직 이갈이 시기(생후 6개월 미만)인가요?",
    ],
    routine: { title: "장난감 전용 놀이 10분", schedule: "매일 저녁 1회", difficulty: 1, durationMin: 10, programDays: 14 },
  },
  {
    id: "carrier-fear",
    title: "이동장·병원 거부",
    species: "both",
    cause: "이동장이 병원이나 무서운 외출의 신호로 기억되어 피하는 경우가 많아요.",
    miniTraining: [
      "이동장 문을 열어 거실에 상시 두고 안에 익숙한 담요와 간식을 넣어 '안전한 숨숨집'으로 만들어요.",
      "스스로 들어가면 문은 닫지 않은 채 칭찬하고 간식을 줘요.",
      "문을 3초 닫았다 열기 → 살짝 들어 올리기 순으로 며칠에 걸쳐 단계를 올려요.",
    ],
    followUpQuestions: [
      "이동장을 꺼내기만 해도 숨나요, 아니면 문을 닫을 때 힘들어하나요?",
      "차량 이동 중 침 흘림이나 멀미 증상도 함께 있나요?",
    ],
    routine: { title: "이동장 간식 숨숨집 연습", schedule: "매일 5분", difficulty: 1, durationMin: 5, programDays: 14 },
  },
];

export function getTrainingCard(id: string): TrainingCard | undefined {
  return TRAINING_CARDS.find((c) => c.id === id);
}

export function trainingCardToRoutineProposal(card: TrainingCard): RoutineProposal {
  return { ...card.routine };
}

