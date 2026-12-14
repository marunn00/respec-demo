import { ANIMAL_TUNING } from "./tuning.mjs";

/**
 * 10종 행동 훈련 카드 + 2단계 행동 질문 트리.
 * 훈련은 대화로 이유를 이해한 뒤 사용자가 [루틴에 추가]를 눌렀을 때만 편입된다.
 */
export const BEHAVIOR_CARDS = Object.freeze([
  {
    id: "train_bark_doorbell",
    species: "dog",
    title: "초인종·문소리 짖음 완화",
    difficulty: "mid",
    minutes: 5,
    keywords: ["초인종", "문소리", "현관", "택배", "짖어", "짖음"],
    cause: "문 밖 소리를 영역 침입 신호로 기억해서 경계 짖음이 나오는 거예요.",
    followUpQuestion: "언제 가장 심하게 짖나요?",
    followUpChips: ["초인종·택배 소리", "복도 발소리", "창밖 사람·강아지"],
    miniTraining: "녹음된 작은 문소리 재생 → 짖기 전에 방석으로 불러 앉히기 → 차분하면 간식 1알 (하루 5분)",
    avoidMistake: "소리를 지르며 혼내면 같이 짖어 주는 것으로 오해해 흥분이 더 커져요.",
  },
  {
    id: "train_leash_pull",
    species: "dog",
    title: "산책 줄 당김 완화",
    difficulty: "easy",
    minutes: 5,
    keywords: ["줄당김", "리드줄", "당겨", "끌고", "산책줄"],
    cause: "앞으로 당기면 원하는 냄새에 더 빨리 도착한다는 경험이 쌓인 거예요.",
    followUpQuestion: "주로 어느 순간에 줄을 세게 당기나요?",
    followUpChips: ["현관 나서자마자", "다른 강아지 볼 때", "냄새 맡으러 갈 때"],
    miniTraining: "줄이 팽팽해지면 그 자리에 나무처럼 멈추기 → 아이가 돌아봐 줄이 느슨해지면 한 걸음 출발 (5분)",
    avoidMistake: "줄을 세게 잡아채면 목 압박과 흥분이 동시에 올라가요.",
  },
  {
    id: "train_separation",
    species: "dog",
    title: "혼자 있기 5분 둔감화",
    difficulty: "hard",
    minutes: 5,
    keywords: ["분리불안", "혼자", "외출", "현관문", "하울링", "따라다녀"],
    cause: "보호자가 옷을 챙기거나 신발을 신는 단서가 긴장 신호로 묶여 있어요.",
    followUpQuestion: "외출 전 어느 단계부터 불안해하나요?",
    followUpChips: ["옷 갈아입을 때", "문 닫히자마자", "10분 넘게 지나서"],
    miniTraining: "열쇠만 들었다가 다시 내려놓고 소파에 앉기 × 5회, 1분 노즈워크 후 짧은 30초 외출 연습",
    avoidMistake: "나갈 때 길게 작별 인사하면 이별 신호가 더 강해져요.",
  },
  {
    id: "train_paw_lick",
    species: "dog",
    title: "발 핥기 전환 노즈워크",
    difficulty: "easy",
    minutes: 5,
    keywords: ["발핥", "발을핥", "앞발", "핥아", "그루밍과다"],
    cause: "심심함·스트레스 해소가 원인일 수도 있고, 습진·알레르기 같은 피부 가려움일 수도 있어요.",
    followUpQuestion: "발바닥 사이에 붉은기나 습진이 보이나요?",
    followUpChips: ["붉거나 진물 있음(관찰 우선)", "피부는 깨끗한데 심심할 때", "산책 직후에만 핥음"],
    miniTraining: "피부가 깨끗하다면 핥기 시작할 때 조용히 불러 5분 노즈워크 매트나 핥기 매트로 관심 전환",
    avoidMistake: "피부가 붉거나 부어 있다면 훈련이 아니라 병원 확인이 먼저예요.",
  },
  {
    id: "train_food_guard",
    species: "dog",
    title: "식기 주변 긴장 풀기",
    difficulty: "hard",
    minutes: 5,
    keywords: ["식기", "밥그릇", "으르렁", "지켜", "간식뺏"],
    cause: "가까이 오면 맛있는 밥을 빼앗길 수 있다는 방어 본능이에요.",
    followUpQuestion: "어떤 물건 앞에서 가장 긴장하나요?",
    followUpChips: ["사료 그릇", "개껌·뼈 간식", "장난감·휴지"],
    miniTraining: "안전한 거리에서 지나가며 더 맛있는 간식 1알을 슬쩍 떨어뜨려 주기 (손을 그릇에 넣지 않음)",
    avoidMistake: "밥그릇을 억지로 빼앗아 서열을 잡으려 하면 방어가 더 강해져요.",
  },
  {
    id: "train_nipping",
    species: "dog",
    title: "손 깨물기 장난감 전환",
    difficulty: "easy",
    minutes: 5,
    keywords: ["손깨물", "입질", "깨물", "물어", "장난치다물"],
    cause: "이갈이나 놀이 흥분 중에 사람 손을 움직이는 장난감으로 인식하는 거예요.",
    followUpQuestion: "언제 주로 손을 깨무나요?",
    followUpChips: ["놀아 줄 때 흥분해서", "발·바짓단 따라오며", "만지려 할 때"],
    miniTraining: "이빨이 손에 닿는 순간 '아!' 짧게 말하고 10초 정지 → 진정되면 긴 터그 장난감으로 놀이 재개",
    avoidMistake: "손을 흔들며 빼면 추격 본능을 자극해 더 세게 잡아요.",
  },
  {
    id: "train_potty",
    species: "dog",
    title: "배변 패드 성공률 높이기",
    difficulty: "mid",
    minutes: 5,
    keywords: ["배변", "배변패드", "실수", "이불에쉬", "오줌실수"],
    cause: "패드 위치가 시끄럽거나 밥그릇과 너무 가깝거나, 촉감이 낯설어서 생겨요.",
    followUpQuestion: "실수가 주로 일어나는 때가 언제인가요?",
    followUpChips: ["자고 일어난 직후", "식사·놀이 직후", "특정 러그·이불 위"],
    miniTraining: "기상·식사 15분 뒤 패드로 자연스럽게 유도 → 성공 즉시 3초 안에 칭찬과 간식 1알",
    avoidMistake: "이미 지난 실수에 코를 대고 혼내면 몰래 숨어서 보게 돼요.",
  },
  {
    id: "train_carrier",
    species: "both",
    title: "이동장 친해지기 5분",
    difficulty: "easy",
    minutes: 5,
    keywords: ["이동장", "켄넬", "캐리어", "병원갈때", "들어가기싫"],
    cause: "이동장이 병원 가는 날에만 등장해 무서운 기억과 연결되어 있어요.",
    followUpQuestion: "이동장을 꺼내면 어떤 반응을 보이나요?",
    followUpChips: ["보이자마자 도망감", "들어가면 문 닫을 때 울음", "차 타면 심하게 욺"],
    miniTraining: "이동장 문을 열어 거실에 상시 두고, 안쪽 깊숙한 곳에 좋아하는 간식·담요만 5분간 놓아두기",
    avoidMistake: "억지로 밀어 넣고 문을 잠그면 공포가 더 굳어져요.",
  },
  {
    id: "train_cat_zoomies",
    species: "cat",
    title: "새벽 우다다 줄이는 취침 사냥놀이",
    difficulty: "easy",
    minutes: 10,
    keywords: ["우다다", "새벽", "밤에울", "미친듯이뛰", "잠을깨", "fraps"],
    cause: "고양이는 원래 해 질 녘과 새벽에 사냥 에너지가 올라가는 습성이 있어요.",
    followUpQuestion: "우다다가 주로 어느 시간대에 나타나나요?",
    followUpChips: ["새벽에 자주 깨워", "밥 먹고 낮에만 잠깐", "화장실 다녀온 직후"],
    miniTraining: "잠들기 30분 전 10분 낚싯대 사냥놀이(잡기 성공 포함) → 소량 저녁 급여 → 자연 수면 유도",
    avoidMistake: "새벽에 울 때 일어나 반응하거나 간식을 주면 깨우는 습관이 강화돼요.",
  },
  {
    id: "train_cat_litter",
    species: "cat",
    title: "고양이 화장실 편안함 점검",
    difficulty: "mid",
    minutes: 5,
    keywords: ["화장실실수", "모래거부", "이불에소변", "화장실안가", "배변거부"],
    cause: "모래 향, 화장실 크기·위치, 청소 주기, 자원 스트레스 또는 방광염 신호일 수 있어요.",
    followUpQuestion: "소변을 볼 때 힘주거나 잦아지는 건강 신호는 없나요?",
    followUpChips: ["소변 양·횟수는 정상", "모래·위치를 최근 바꿈", "화장실 들락날락(관찰 우선)"],
    miniTraining: "마릿수+1 화장실, 무향 벤토나이트 6~8cm 깊이, 식기·물그릇과 떨어진 조용한 자리로 배치 점검",
    avoidMistake: "소변량이 줄거나 자주 들락날락한다면 훈련이 아니라 비뇨기 진료가 먼저예요.",
  },
]);

/**
 * 32종 견·묘 행동학·호기심 반려 백과 RAG 카드.
 */
export const ENCYCLOPEDIA_CARDS = Object.freeze([
  { id: "enc_cat_slow_blink", species: "cat", title: "고양이 천천히 눈 깜빡이기", tags: ["눈", "깜빡", "윙크", "신뢰"], summary: "고양이 세계에서 천천히 눈을 감았다 뜨는 것은 '너를 믿어, 안전해'라는 애정 표현이에요.", tip: "같은 속도로 천천히 마주 깜빡여 주면 친밀감이 올라가요." },
  { id: "enc_cat_zoomies", species: "cat", title: "배변·식사 후 우다다 (FRAPs)", tags: ["우다다", "뛰어다녀", "배변", "에너지"], summary: "억눌렸던 사냥 에너지나 배변 후 홀가분함이 한꺼번에 터지는 건강한 현상이에요.", tip: "취침 전 10분 사냥놀이+소량 급여로 낮 시간으로 리듬을 옮길 수 있어요." },
  { id: "enc_cat_kneading", species: "cat", title: "꾹꾹이 행동의 의미", tags: ["꾹꾹이", "이불", "발바닥", "안정"], summary: "아기 시절 어미 젖을 누르던 기억이 남아 편안하고 안전할 때 나오는 행동이에요.", tip: "발톱이 길면 두꺼운 담요를 덮어 두고 편하게 하게 두세요." },
  { id: "enc_cat_belly", species: "cat", title: "배를 보여 주고 누울 때", tags: ["배", "뒤집", "만지면", "신뢰"], summary: "경계를 풀고 신뢰한다는 뜻이지만, 배를 만져 달라는 뜻은 아닐 때가 많아요.", tip: "배 대신 턱 밑이나 귀 뒤를 살며시 쓰다듬어 주세요." },
  { id: "enc_cat_purr", species: "cat", title: "골골송의 두 가지 뜻", tags: ["골골", "그르렁", "소리", "진정"], summary: "기분 좋을 때도 내지만, 아프거나 긴장할 때 스스로를 진정시키려 내기도 해요.", tip: "식욕·활력이 평소와 다르면 골골대더라도 관찰이 필요해요." },
  { id: "enc_cat_bunting", species: "cat", title: "얼굴과 턱을 비비는 행동", tags: ["비벼", "부비부비", "페로몬", "냄새"], summary: "뺨과 턱의 페로몬으로 '내 가족, 내 안전한 영역' 표시를 남기는 인사예요.", tip: "반갑게 손을 내밀어 코 인사를 먼저 받아 주세요." },
  { id: "enc_cat_tail_question", species: "cat", title: "물음표 모양 꼬리", tags: ["꼬리", "물음표", "인사", "기분"], summary: "꼬리를 세우고 끝을 살짝 구부리면 반갑고 놀고 싶다는 신호예요.", tip: "짧은 장난감 놀이로 반가움에 응답해 주세요." },
  { id: "enc_cat_tail_lash", species: "cat", title: "꼬리를 탁탁 치는 신호", tags: ["꼬리", "탁탁", "짜증", "그만"], summary: "강아지와 달리 고양이가 꼬리를 세게 흔들면 자극이 과하거나 그만하라는 경고예요.", tip: "쓰다듬기를 바로 멈추고 아이가 스스로 자리를 옮기게 두세요." },
  { id: "enc_cat_box", species: "cat", title: "상자에 쏙 들어가는 이유", tags: ["상자", "박스", "은신처", "스트레스"], summary: "사방이 막힌 좁은 공간은 포식자를 피하고 체온을 지키는 최고의 안정 장치예요.", tip: "집 안에 조용한 숨숨집을 최소 1~2곳 유지해 주세요." },
  { id: "enc_cat_water_bowl", species: "cat", title: "밥그릇 옆 물을 안 마시는 이유", tags: ["물", "음수", "그릇", "신장"], summary: "야생 본능상 먹이 근처 물은 오염됐다고 느껴 식기와 물그릇이 붙어 있으면 덜 마셔요.", tip: "밥그릇·물그릇·화장실을 서로 다른 동선에 떨어뜨려 두세요." },
  { id: "enc_cat_chattering", species: "cat", title: "창밖 새를 보며 채터링", tags: ["채터링", "창밖", "새", "깍깍"], summary: "사냥감을 발견했지만 닿지 않을 때 나오는 흥분·집중 반응이에요.", tip: "창밖 구경 뒤 낚싯대 놀이로 잡기 성취감을 채워 주세요." },
  { id: "enc_cat_grooming_pair", species: "cat", title: "그루밍을 해 주는 이유", tags: ["그루밍", "핥아", "가족", "유대"], summary: "보호자 손이나 머리카락을 핥는 것은 가족 냄새를 맞추는 깊은 유대 표현이에요.", tip: "화장품이나 연고가 묻은 부위는 핥지 못하게 주의하세요." },
  { id: "enc_cat_scratch", species: "cat", title: "스크래칭의 세 가지 목적", tags: ["스크래처", "긁어", "발톱", "영역"], summary: "발톱 껍질 정리, 근육 스트레칭, 발바닥 페로몬 영역 표시를 한 번에 해요.", tip: "자주 머무는 소파 옆과 잠자리 근처에 수직·수평 스크래처를 두세요." },
  { id: "enc_cat_high_place", species: "cat", title: "높은 곳을 좋아하는 본능", tags: ["캣타워", "높은곳", "수직공간", "관찰"], summary: "위에서 방 전체를 내려다보면 위협을 미리 볼 수 있어 스트레스가 크게 줄어요.", tip: "창가가 보이는 위치에 안정적인 캣타워나 선반을 마련해 주세요." },
  { id: "enc_cat_staring_wall", species: "cat", title: "벽이나 허공을 멍하니 볼 때", tags: ["허공", "벽", "청력", "소리"], summary: "고양이는 사람보다 훨씬 높은 주파수의 미세한 소리(배관, 벌레)를 듣는 중일 때가 많아요.", tip: "머리 누르기나 방향감각 상실이 없다면 자연스러운 감각 탐색이에요." },
  { id: "enc_cat_five_pillars", species: "cat", title: "고양이 환경 5대 기둥 (AAFP)", tags: ["5대기둥", "환경", "스트레스", "방광염"], summary: "안전 은신처, 분리된 다중 자원, 사냥놀이, 예측 가능한 교감, 후각 존중이 핵심이에요.", tip: "화장실은 마릿수+1 원칙을 지키면 비뇨기 스트레스 예방에 도움돼요." },

  { id: "enc_dog_sniff", species: "dog", title: "산책에서 냄새를 오래 맡는 이유", tags: ["냄새", "노즈워크", "산책", "후각"], summary: "강아지에게 산책길 냄새 맡기는 동네 소식을 읽는 신문 보기이자 최고의 두뇌 운동이에요.", tip: "빠르게 걷기만 하기보다 안전 구역에서 충분히 냄새 맡게 두면 밤에 더 깊게 자요." },
  { id: "enc_dog_head_tilt", species: "dog", title: "고개를 갸웃거리는 이유", tags: ["고개", "갸웃", "목소리", "표정"], summary: "주둥이에 가린 보호자의 입 모양을 더 잘 보고 익숙한 단어를 들으려는 집중 표현이에요.", tip: "부드러운 목소리로 자주 쓰는 단어를 일관되게 들려주세요." },
  { id: "enc_dog_yawn", species: "dog", title: "졸리지 않은데 하품할 때", tags: ["하품", "카밍시그널", "긴장", "진정"], summary: "낯선 상황이나 혼나는 분위기에서 스스로와 상대를 진정시키는 카밍 시그널이에요.", tip: "훈육 중 하품하면 잠시 쉬어 가며 긴장을 풀어 주세요." },
  { id: "enc_dog_lick_nose", species: "dog", title: "코를 빠르게 핥는 신호", tags: ["코핥기", "카밍시그널", "불편", "스트레스"], summary: "식사 뒤가 아닌데 코를 자주 핥으면 지금 거리가 너무 가깝거나 불편하다는 뜻이에요.", tip: "얼굴 가까이 다가가는 스킨십을 잠시 멈추고 거리를 주세요." },
  { id: "enc_dog_shake_off", species: "dog", title: "물도 없는데 몸을 부르르 털 때", tags: ["몸털기", "스트레스", "리셋", "긴장해소"], summary: "긴장했던 상황이 끝난 뒤 몸에 남은 스트레스를 털어 내는 건강한 리셋 행동이에요.", tip: "목욕이나 낯선 만남 뒤에 털고 나면 차분히 칭찬해 주세요." },
  { id: "enc_dog_circle_bed", species: "dog", title: "자기 전에 빙글빙글 도는 이유", tags: ["빙글빙글", "잠자리", "본능", "둥지"], summary: "야생 시절 풀숲을 눌러 안전한 잠자리를 만들고 주변 위험을 살피던 본능이에요.", tip: "몸을 웅크릴 수 있는 가장자리 방석을 두면 안정감이 커져요." },
  { id: "enc_dog_play_bow", species: "dog", title: "앞다리를 낮추고 엉덩이를 들 때", tags: ["플레이바우", "놀이", "인사", "신남"], summary: "'지금부터 장난이야, 같이 놀자!'라는 가장 확실한 놀이 초대 신호예요.", tip: "짧은 터그 놀이나 공놀이로 기분 좋게 어울려 주세요." },
  { id: "enc_dog_lean", species: "dog", title: "보호자 다리에 몸을 기대는 행동", tags: ["기대", "다리", "애착", "안심"], summary: "애정을 표현하거나 낯선 환경에서 보호자에게 의지하며 안심을 찾는 행동이에요.", tip: "억지로 떼어 내지 말고 조용히 곁을 지켜 주세요." },
  { id: "enc_dog_whale_eye", species: "dog", title: "흰자가 보이는 '고래눈'", tags: ["흰자", "고래눈", "불안", "경고"], summary: "고개는 돌린 채 눈동자만 옆으로 봐 흰자가 드러나면 지금 매우 불편하다는 경고예요.", tip: "즉시 손길을 거두고 아이가 피할 공간을 열어 주세요." },
  { id: "enc_dog_kick_grass", species: "dog", title: "배변 후 뒷발로 땅을 차는 행동", tags: ["뒷발", "땅차기", "배변", "영역"], summary: "발바닥 땀샘의 페로몬과 시각 흔적을 남겨 '내가 다녀갔다'고 표시하는 본능이에요.", tip: "배변은 깨끗이 치우고 자연스러운 마무리 행동으로 지켜봐 주세요." },
  { id: "enc_dog_sigh", species: "dog", title: "길게 한숨을 내쉴 때", tags: ["한숨", "편안", "아쉬움", "휴식"], summary: "눈을 감으며 내쉬는 한숨은 '지금 너무 편안해'라는 만족, 눈을 뜨고 내쉬면 아쉬움의 표현이에요.", tip: "편안히 쉴 때는 부르지 말고 깊은 휴식을 지켜 주세요." },
  { id: "enc_dog_belly_up", species: "dog", title: "강아지가 배를 뒤집고 누울 때", tags: ["배", "뒤집", "신뢰", "진정"], summary: "대부분 깊은 신뢰와 애교이지만, 혼나는 중이라면 갈등을 피하려는 진정 신호예요.", tip: "꼬리와 표정이 부드러울 때만 가볍게 쓰다듬어 주세요." },
  { id: "enc_dog_brachy_heat", species: "dog", title: "단두종 강아지의 여름 산책 기준", tags: ["단두종", "더위", "퍼그", "프렌치불독", "열사병"], summary: "주둥이가 짧은 품종은 헐떡임으로 열을 식히기 어려워 25도부터도 열사병 위험이 커요.", tip: "해 진 뒤 짧은 산책이나 실내 10분 노즈워크로 대체하세요." },
  { id: "enc_dog_tail_height", species: "dog", title: "꼬리 흔들기가 항상 기쁨은 아니에요", tags: ["꼬리", "흔들기", "흥분", "경계"], summary: "꼬리가 낮고 부드럽게 흔들리면 편안함, 꼿꼿이 서서 빠르게 떨면 높은 긴장·경계 상태예요.", tip: "꼬리뿐 아니라 귀, 입꼬리, 몸의 긴장도를 함께 보세요." },
  { id: "enc_dog_zoomies", species: "dog", title: "목욕 후 강아지 우다다", tags: ["목욕", "우다다", "흥분", "해방감"], summary: "긴장했던 목욕이 끝난 뒤 쌓였던 에너지와 스트레스를 한꺼번에 푸는 행동이에요.", tip: "미끄러운 바닥에 매트를 깔아 관절 미끄러짐만 막아 주세요." },
  { id: "enc_dog_sleep_dream", species: "dog", title: "자면서 발을 움찔거리고 낑낑댈 때", tags: ["꿈", "잠꼬대", "수면", "발움찔"], summary: "REM 수면 중 오늘 산책이나 놀이 기억을 정리하며 꿈을 꾸는 자연스러운 모습이에요.", tip: "갑자기 흔들어 깨우면 놀랄 수 있으니 조용히 지켜봐 주세요." },
]);

const GREETING_ONLY_RE = /^(?:안녕(?:하세?요)?|하이|헬로|ㅎㅇ|ㅋㅋ+|ㅎㅎ+|굿모닝|잘자|고마워|응|어|네|예|오키|ㅇㅋ|강아지\s*귀여워|고양이\s*귀여워|귀여워|사랑해|테스트|test)[!?.~\s]*$/i;

function tokenize(text) {
  return new Set(
    String(text ?? "")
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]+/gu, " ")
      .split(/\s+/)
      .filter((t) => t.length >= 2),
  );
}

export function tokenOverlapRatio(a, b) {
  const ta = tokenize(a);
  const tb = tokenize(b);
  if (ta.size === 0 || tb.size === 0) return 0;
  let shared = 0;
  for (const t of ta) {
    if (tb.has(t)) shared += 1;
  }
  return shared / Math.min(ta.size, tb.size);
}

export function validateCuriosityQuestion(text, todayQuestions = [], tuning = ANIMAL_TUNING) {
  const raw = String(text ?? "").trim();
  const compactLen = raw.replace(/\s+/g, "").length;
  if (GREETING_ONLY_RE.test(raw)) {
    return { valid: false, code: "GREETING_ONLY", reason: "반가운 인사예요! 궁금한 행동이나 돌봄 질문을 적으면 호기심 보상이 열려요." };
  }
  if (compactLen < tuning.CURIOSITY_MIN_LENGTH) {
    return {
      valid: false,
      code: "TOO_SHORT",
      reason: `호기심 보상은 공백 제외 ${tuning.CURIOSITY_MIN_LENGTH}자 이상 질문부터 인정해요.`,
    };
  }
  for (const prev of todayQuestions) {
    if (tokenOverlapRatio(raw, prev) >= tuning.SIMILARITY_DEDUPE_THRESHOLD) {
      return {
        valid: false,
        code: "DUPLICATE_QUESTION",
        reason: "오늘 이미 비슷한 질문을 했어요. 새로운 궁금증을 물으면 보상이 쌓여요.",
      };
    }
  }
  return { valid: true, code: "OK" };
}

export function matchBehaviorCard(text, species = "dog") {
  const normText = String(text ?? "").toLowerCase().replace(/\s+/g, "");
  let best = null;
  let bestScore = 0;
  for (const card of BEHAVIOR_CARDS) {
    if (card.species !== "both" && card.species !== species) continue;
    let score = 0;
    for (const kw of card.keywords) {
      if (normText.includes(kw.toLowerCase().replace(/\s+/g, ""))) score += kw.length + 2;
    }
    if (score > bestScore) {
      bestScore = score;
      best = card;
    }
  }
  return best;
}

export function searchEncyclopedia(text, species = "dog", limit = 3) {
  const normText = String(text ?? "").toLowerCase();
  const tokens = [...tokenize(text)];
  const scored = [];
  for (const card of ENCYCLOPEDIA_CARDS) {
    let score = card.species === species ? 3 : 0;
    for (const tag of card.tags) {
      if (normText.includes(tag.toLowerCase())) score += 8;
    }
    for (const tok of tokens) {
      if (card.title.toLowerCase().includes(tok)) score += 4;
      if (card.summary.toLowerCase().includes(tok)) score += 2;
    }
    if (score >= 5) scored.push({ card, score });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map((s) => s.card);
}
