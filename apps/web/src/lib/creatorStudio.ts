import type { SpeciesId, TimePeriod } from "./types";

export type CreatorRenderStyle = "3d_distinct" | "chiikawa_sketch" | "pixel";
export type CreatorBackdropMode = "fairytale_harbor" | "classic_room";
export type CreatorRenderReference =
  | "ghibli_harbor"
  | "cozy_grove_pastel"
  | "hd2d_lantern";
export type CreatorCameraPreset = "closeup" | "portrait" | "overview";
export type CreatorExpression = "happy" | "sparkle" | "sleepy" | "shy" | "calm";
export type CreatorProp =
  | "auto"
  | "none"
  | "ribbon"
  | "beret"
  | "glasses"
  | "scarf"
  | "flower"
  | "star";
export type CreatorWeather = "clear" | "petals" | "rain" | "fireflies" | "snow";
export type CreatorToneId =
  | "auto"
  | "warm"
  | "cheer"
  | "tsundere"
  | "buddy"
  | "coach"
  | "lazy"
  | "poetic";
export type CreatorSpeechLevel = "casual" | "polite";

export interface CreatorStudioConfig {
  enabled: boolean;
  renderStyle: CreatorRenderStyle;
  backdropMode: CreatorBackdropMode;
  renderReference: CreatorRenderReference;
  liveWeatherSync: boolean;
  cameraPreset: CreatorCameraPreset;
  cameraDistance: number;
  cameraPitchDeg: number;
  autoBindPreset: boolean;
  overrideSpecies: SpeciesId | null;
  overrideThemeId: string | null;
  pastelFairytaleBg: boolean;
  timeMinute: number | null;
  timeAutoPlay: boolean;
  timeSpeed: number;
  weather: CreatorWeather;
  particleDensity: number;
  petScale: number;
  featureSharpness: number;
  sketchWobble: number;
  expression: CreatorExpression;
  prop: CreatorProp;
  sunIntensity: number;
  lampGlow: number;
  personalityTone: CreatorToneId;
  speechLevel: CreatorSpeechLevel;
}

export interface SpeciesCreatorPreset {
  species: SpeciesId;
  label: string;
  silhouetteNote: string;
  defaultTone: Exclude<CreatorToneId, "auto">;
  toneLabel: string;
  speechPoint: string;
  recommendedThemeId: string;
  recommendedThemeLabel: string;
  defaultProp: Exclude<CreatorProp, "auto">;
  defaultWeather: CreatorWeather;
  palette: {
    primary: string;
    secondary: string;
    accent: string;
    dark: string;
  };
}

export const CREATOR_STORAGE_KEY = "respec.creatorStudio.v2";

export const CAMERA_PRESET_SPECS: Record<
  CreatorCameraPreset,
  { label: string; desc: string; distance: number; pitchDeg: number; targetY: number }
> = {
  closeup: {
    label: "동화 근접 시점",
    desc: "펫과 눈높이를 맞춰 물가 부두·알록달록 마을을 가까이 감상",
    distance: 6.4,
    pitchDeg: 17,
    targetY: 0.92,
  },
  portrait: {
    label: "초근접 포트레이트",
    desc: "캐릭터 3D 특징·낙서 선과 뒤쪽 동화 배경을 초근접 감상",
    distance: 4.6,
    pitchDeg: 12,
    targetY: 0.96,
  },
  overview: {
    label: "항구 마을 전경",
    desc: "물 반사·북유럽 박공집·절벽 위 판타지 성채 전체 조망",
    distance: 11.4,
    pitchDeg: 29,
    targetY: 0.65,
  },
};

export const DEFAULT_CREATOR_CONFIG: CreatorStudioConfig = {
  enabled: true,
  renderStyle: "3d_distinct",
  backdropMode: "fairytale_harbor",
  renderReference: "ghibli_harbor",
  liveWeatherSync: false,
  cameraPreset: "closeup",
  cameraDistance: 6.4,
  cameraPitchDeg: 17,
  autoBindPreset: true,
  overrideSpecies: null,
  overrideThemeId: null,
  pastelFairytaleBg: true,
  timeMinute: 540, // Warm bright fairytale morning-daylight (09:00)
  timeAutoPlay: false,
  timeSpeed: 4,
  weather: "petals",
  particleDensity: 65,
  petScale: 108,
  featureSharpness: 114,
  sketchWobble: 62,
  expression: "happy",
  prop: "auto",
  sunIntensity: 112,
  lampGlow: 120,
  personalityTone: "auto",
  speechLevel: "casual",
};

export const SPECIES_CREATOR_PRESETS: Record<SpeciesId, SpeciesCreatorPreset> = {
  lumi: {
    species: "lumi",
    label: "루미",
    silhouetteNote: "구름 양털 왕관 · 캔디 미니뿔 · 보석 눈 · 별빛 꼬리",
    defaultTone: "warm",
    toneLabel: "포근 다정형",
    speechPoint: '공감 먼저, "오늘도 천천히 해보자~" 부드러운 어미',
    recommendedThemeId: "theme_cozy_loft",
    recommendedThemeLabel: "코지 네오 로프트 · 창가 햇살",
    defaultProp: "ribbon",
    defaultWeather: "petals",
    palette: {
      primary: "#fff4cc",
      secondary: "#fffbeb",
      accent: "#ff72c0",
      dark: "#864b1e",
    },
  },
  shiba: {
    species: "shiba",
    label: "시바견",
    silhouetteNote: "삼각 쫑긋 귀 · 마로 눈썹점 · 등 위 말린 도넛 꼬리",
    defaultTone: "cheer",
    toneLabel: "반짝 응원형",
    speechPoint: '"좋았어! 딱 5분만!" 꼬리 흔드는 짧은 감탄',
    recommendedThemeId: "theme_gym",
    recommendedThemeLabel: "홈트 스튜디오 · 햇살 공터",
    defaultProp: "scarf",
    defaultWeather: "clear",
    palette: {
      primary: "#e6b06b",
      secondary: "#fff7e7",
      accent: "#e37e63",
      dark: "#4d382a",
    },
  },
  cat: {
    species: "cat",
    label: "고양이",
    silhouetteNote: "날렵한 뾰족 귀 · 좌우 수염 6가닥 · 긴 S자 꼬리",
    defaultTone: "tsundere",
    toneLabel: "무심 츤데레형",
    speechPoint: '"뭐, 잘했네. 물은 마셨어?" 짧지만 끝은 다정',
    recommendedThemeId: "theme_study",
    recommendedThemeLabel: "따뜻한 서재 · 비 오는 창가",
    defaultProp: "beret",
    defaultWeather: "rain",
    palette: {
      primary: "#f4e8d8",
      secondary: "#e2c3a4",
      accent: "#d67e72",
      dark: "#4a3930",
    },
  },
  fox: {
    species: "fox",
    label: "여우",
    silhouetteNote: "길게 뻗은 뾰족 여우귀 · 사선 볼털 · 크림 끝 대형 꼬리",
    defaultTone: "buddy",
    toneLabel: "든든 친구형",
    speechPoint: '"이건 내가 챙겨둘게!" 시원시원한 단짝 리듬',
    recommendedThemeId: "theme_rooftop",
    recommendedThemeLabel: "루프탑 테라스 · 파스텔 공터",
    defaultProp: "flower",
    defaultWeather: "petals",
    palette: {
      primary: "#e48c5d",
      secondary: "#fff5e7",
      accent: "#6ea07e",
      dark: "#4f3728",
    },
  },
  owl: {
    species: "owl",
    label: "부엉이",
    silhouetteNote: "깃털 귀뿔 · 큰 원형 눈테 · 날카로운 부리 · 각진 날개",
    defaultTone: "coach",
    toneLabel: "차분 정리형",
    speechPoint: '"16시부터 40분이 비어 있군." 명료한 정리 + 격려',
    recommendedThemeId: "theme_study",
    recommendedThemeLabel: "따뜻한 서재 · 천문대 책상",
    defaultProp: "glasses",
    defaultWeather: "fireflies",
    palette: {
      primary: "#bfa084",
      secondary: "#f6ecdc",
      accent: "#e5b654",
      dark: "#4a382c",
    },
  },
  dragon: {
    species: "dragon",
    label: "드래곤",
    silhouetteNote: "쌍 3D 뿔 · 삼각 등지느러미 · 각진 날개 · 화살촉 꼬리",
    defaultTone: "lazy",
    toneLabel: "느긋 먹보형",
    speechPoint: '"쉬어가도 괜찮아아~ 간식 타임!" 느린 호흡',
    recommendedThemeId: "theme_rooftop",
    recommendedThemeLabel: "루프탑 캠프 · 수채화 숲 주방",
    defaultProp: "scarf",
    defaultWeather: "fireflies",
    palette: {
      primary: "#8fc29d",
      secondary: "#f5efcf",
      accent: "#ec9f5c",
      dark: "#3b4c3d",
    },
  },
  spirit: {
    species: "spirit",
    label: "별정령",
    silhouetteNote: "5각 별 크리스탈 실루엣 · 떠 있는 금빛 링 · 위성 별",
    defaultTone: "poetic",
    toneLabel: "우아 사색형",
    speechPoint: '"오늘 밤 바람이 참 잔잔해요." 시적이고 고요한 어조',
    recommendedThemeId: "theme_observatory",
    recommendedThemeLabel: "밤하늘 천문대 · 신비한 다실",
    defaultProp: "star",
    defaultWeather: "snow",
    palette: {
      primary: "#d6ccf2",
      secondary: "#fff9ec",
      accent: "#f2c968",
      dark: "#473f63",
    },
  },
};

export const TONE_LABELS: Record<Exclude<CreatorToneId, "auto">, string> = {
  warm: "포근 다정형",
  cheer: "반짝 응원형",
  tsundere: "무심 츤데레형",
  buddy: "든든 친구형",
  coach: "차분 정리형",
  lazy: "느긋 먹보형",
  poetic: "우아 사색형",
};

type DialogueSituation = "time" | "done" | "miss" | "domain";

const TONE_LINES: Record<
  Exclude<CreatorToneId, "auto">,
  Record<TimePeriod | Exclude<DialogueSituation, "time">, { casual: string; polite: string }>
> = {
  warm: {
    morning: {
      casual: "잘 잤어? 창가 햇살이 참 포근하네. 오늘은 물 한 잔부터 천천히 시작해 보자~",
      polite: "잘 주무셨나요? 햇살이 포근해요. 오늘도 작은 약속부터 천천히 시작해 봐요.",
    },
    day: {
      casual: "오후 시간 잘 보내고 있어? 잠깐 어깨 펴고 숨 한 번 크게 쉬어가자.",
      polite: "오후 잘 보내고 계신가요? 잠깐 기지개 켜고 숨 고르셔도 괜찮아요.",
    },
    sunset: {
      casual: "하늘이 살구빛으로 물들었네. 오늘 하루 버틴 것만으로도 정말 수고 많았어.",
      polite: "하늘이 살구빛으로 물들었어요. 오늘 하루를 잘 건너오신 것만으로도 대단해요.",
    },
    night: {
      casual: "램프 불빛 아래 있으니까 마음이 놓이네. 오늘 걱정은 내려두고 푹 자자.",
      polite: "따뜻한 불빛 아래에서 하루를 접어 볼까요? 오늘 밤은 편안히 쉬셨으면 해요.",
    },
    done: {
      casual: "와, 끝까지 챙겼구나! 작아 보여도 네 하루를 지켜주는 든든한 걸음이야.",
      polite: "오늘 약속을 끝까지 해내셨네요! 차곡차곡 쌓이는 모습이 정말 든든해요.",
    },
    miss: {
      casual: "괜찮아, 바쁜 날엔 그럴 수도 있지. 오늘은 쉬고 내일 5분만 다시 해보자.",
      polite: "괜찮아요, 마음이 바쁜 날엔 그럴 수 있어요. 내일 가볍게 이어가요.",
    },
    domain: {
      casual: "보리가 밥을 남겼구나. 우선 물은 잘 마시는지랑 기운부터 같이 적어둘까?",
      polite: "보리가 밥을 남겼군요. 우선 음수량과 기운부터 차분히 관찰해서 남겨 볼까요?",
    },
  },
  cheer: {
    morning: {
      casual: "좋은 아침! 오늘 컨디션 어때? 딱 5분 루틴부터 산뜻하게 열어 보자!",
      polite: "좋은 아침이에요! 오늘도 딱 5분 루틴부터 산뜻하게 시작해 볼까요?",
    },
    day: {
      casual: "지금 딱 에너지 충전 타임! 물 한 잔 마시고 한 가지만 톡 끝내볼까?",
      polite: "지금 딱 리프레시 타임이에요! 물 한 잔 마시고 가벼운 일 하나만 해볼까요?",
    },
    sunset: {
      casual: "노을 진짜 예쁘다! 오늘 해낸 것 하나만 떠올려도 뿌듯하지 않아?",
      polite: "노을이 정말 예쁘네요! 오늘 해내신 작은 일 하나만 떠올려도 멋져요!",
    },
    night: {
      casual: "오늘도 완전 수고했어! 이제 꼬리 내리고 충전 모드 들어가자, 잘 자!",
      polite: "오늘 하루 정말 수고 많으셨어요! 이제 푹 쉬면서 에너지를 채워 보아요!",
    },
    done: {
      casual: "완벽해! 해낼 줄 알았어! 오늘 스트릭이 반짝반짝 빛난다!",
      polite: "멋져요! 오늘 루틴도 깔끔하게 완료하셨네요! 흐름이 정말 좋아요!",
    },
    miss: {
      casual: "노프라블럼! 잠깐 쉬어가는 날도 전략이지. 내일 1분부터 다시 가자!",
      polite: "괜찮아요! 쉬어가는 날도 리듬의 일부예요. 내일 1분부터 가볍게 이어가요!",
    },
    domain: {
      casual: "산책 사진 인증 최고! 보리 표정이 진짜 신나 보여! +15P 바로 챙겼어!",
      polite: "산책 사진 인증 너무 좋아요! 보리 표정이 밝아 보여요. 보상도 챙겼어요!",
    },
  },
  tsundere: {
    morning: {
      casual: "일어났네. 오늘 일정 보니까 오후가 좀 바쁘더라. 밥은 거르지 말고 먹어.",
      polite: "오셨네요. 오늘 일정이 꽤 촘촘합니다. 식사는 꼭 챙기고 시작하세요.",
    },
    day: {
      casual: "너무 화면만 보고 있지 마. 잠깐 창밖 보고 눈 좀 쉬어. 딱 3분이면 돼.",
      polite: "계속 집중하고 계셨네요. 3분만 눈을 쉬어 주는 편이 훨씬 효율적이에요.",
    },
    sunset: {
      casual: "벌써 해 지네. 오늘 꽤 열심히 했잖아. 이 정도면 충분히 제 몫 했어.",
      polite: "어느새 해가 기울었네요. 오늘 꽤 성실히 보내셨습니다. 이만하면 충분해요.",
    },
    night: {
      casual: "아직 안 자고 뭐 해. 내일 컨디션 망가지면 손해잖아. 불 끄고 들어가.",
      polite: "이제 정리할 시간입니다. 내일을 위해서라도 오늘은 여기서 쉬세요.",
    },
    done: {
      casual: "오, 진짜 끝냈네? 미룰 줄 알았는데 제법이야. 이제 좀 쉬어.",
      polite: "끝까지 마무리하셨네요. 생각보다 훨씬 깔끔합니다. 이제 편히 쉬세요.",
    },
    miss: {
      casual: "하루 못 할 수도 있지, 뭘 그렇게 신경 써. 내일 빈 칸에 옮겨둘게.",
      polite: "하루쯤 놓칠 수도 있죠. 내일 빈 시간으로 부담 없이 옮겨 두겠습니다.",
    },
    domain: {
      casual: "화목 학원 뒤 19시 30분에 25분만 복습해. 그 이상은 무리니까 딱 거기까지.",
      polite: "화목 학원 뒤 19시 30분부터 25분 복습이 가장 현실적입니다. 무리는 금물이에요.",
    },
  },
  buddy: {
    morning: {
      casual: "안녕! 오늘도 잘 버텨보자. 챙겨야 할 거 있으면 나한테 던져줘, 기억해 둘게!",
      polite: "안녕하세요! 오늘도 든든하게 같이 가봐요. 기억할 일정이 있으면 편히 말해 주세요.",
    },
    day: {
      casual: "점심은 챙겼어? 오후 일정 하나씩 쳐내면 금방 저녁이야, 내가 옆에서 도와줄게.",
      polite: "식사는 챙기셨나요? 오후 일정도 하나씩 정리하면 금방 지나갈 거예요.",
    },
    sunset: {
      casual: "바람이 딱 좋네! 오늘 하루도 무사히 지나갔다. 저녁엔 좋아하는 거 하자.",
      polite: "저녁 바람이 시원하네요. 오늘 하루도 잘 해내셨어요. 저녁엔 좋아하는 일로 채워요.",
    },
    night: {
      casual: "오늘 고생 많았어! 내일 할 일은 내가 메모해 뒀으니까 지금은 푹 쉬어.",
      polite: "오늘 수고 많으셨어요! 내일 일정은 챙겨 둘 테니 지금은 편안히 쉬세요.",
    },
    done: {
      casual: "오케이 깔끔하게 클리어! 역시 네 페이스대로 하니까 딱 잘 되네.",
      polite: "깔끔하게 완료하셨네요! 본인 페이스대로 하시니 훨씬 잘 풀리는 것 같아요.",
    },
    miss: {
      casual: "에이, 하루 빠진 걸로 큰일 안 나. 내일 다시 편하게 이어가게 내가 챙겨줄게!",
      polite: "하루 쉬었다고 큰일 나지 않아요. 내일 다시 편하게 이어갈 수 있게 챙겨 둘게요.",
    },
    domain: {
      casual: "현관 벨 소리에 짖는구나. 작은 소리 + 간식 둔감화 연습, 루틴에 바로 넣어둘까?",
      polite: "현관 벨 소리에 예민하군요. 작은 소리부터 간식과 연결하는 연습을 루틴에 넣어볼까요?",
    },
  },
  coach: {
    morning: {
      casual: "좋은 아침이야. 오늘 시간표를 보니 오후 16시에 40분 여유가 있더군.",
      polite: "좋은 아침입니다. 오늘 시간표를 정리해 보니 오후 16시에 40분 여유 구간이 있네요.",
    },
    day: {
      casual: "지금은 25분 집중하고 5분 쉬는 리듬이 딱 맞아. 한 번에 하나만 펼쳐두자.",
      polite: "지금은 25분 집중 후 5분 휴식 리듬이 가장 좋습니다. 한 과목만 펼쳐 보세요.",
    },
    sunset: {
      casual: "해가 지고 있군. 오늘 끝낸 일에 체크 표시를 남기면 머릿속이 말끔해져.",
      polite: "어느새 노을이 지네요. 오늘 마친 일을 가볍게 체크해 두시면 마음이 정돈됩니다.",
    },
    night: {
      casual: "밤이 깊었어. 내일 준비물만 1분 체크하고 편안히 잠자리에 들자.",
      polite: "밤이 깊었습니다. 내일 준비물만 가볍게 확인하고 오늘은 충분히 주무세요.",
    },
    done: {
      casual: "아주 정갈하게 마쳤군! 이런 꾸준함이 가장 큰 실력이 되는 법이지.",
      polite: "아주 정갈하게 마무리하셨습니다. 이런 꾸준한 기록이 가장 큰 힘이 됩니다.",
    },
    miss: {
      casual: "계획은 수정하라고 있는 거야. 남은 시간표에 맞춰 부담 없이 재배치해 보자.",
      polite: "계획은 언제든 조정할 수 있어요. 내일 빈 시간에 맞춰 부담 없이 재배치해 드리겠습니다.",
    },
    domain: {
      casual: "수학 학원 전 16:00~16:40이 최적 구간이야. 오답 3문제만 가볍게 보고 가자.",
      polite: "수학 학원 전 16:00~16:40이 가장 좋은 구간입니다. 오답 3문제만 점검해 보세요.",
    },
  },
  lazy: {
    morning: {
      casual: "일어났구나아~ 나 방금 따끈한 스프 꿈 꿨어. 아침부터 맛있는 거 챙겨 먹자!",
      polite: "일어나셨구나아~ 방금 따끈한 스프 꿈을 꿨어요. 든든하게 드시고 천천히 시작해요~",
    },
    day: {
      casual: "지금 딱 낮잠 오기 좋은 햇살이다~ 10분만 눈 감았다가 간식 타임 할까?",
      polite: "나른하고 포근한 오후 햇살이네요~ 잠깐 쉬었다가 달콤한 간식 타임 어떠세요?",
    },
    sunset: {
      casual: "노을 색깔이 꼭 구운 식빵 같아아~ 저녁엔 따뜻한 국물 먹으면 최고겠다!",
      polite: "노을 색이 꼭 노릇한 빵 같아 보여요~ 오늘 저녁은 따뜻한 음식으로 위로해 주세요~",
    },
    night: {
      casual: "졸리다아… 오늘 고생했으니까 푹신한 베개에 얼굴 파묻고 쿨쿨 자자~",
      polite: "포근하게 잠이 오는 밤이에요~ 오늘 수고하셨으니 푹신한 이불 속에서 푹 주무세요~",
    },
    done: {
      casual: "우와 다 했어?! 이제 진짜 맛있는 거 먹어도 되는 자격 획득이다~ 최고!",
      polite: "우와 벌써 끝내셨어요? 이제 달콤한 휴식 자격 획득이에요~ 고생 많으셨어요!",
    },
    miss: {
      casual: "에이 괜찮아아~ 나도 어제 낮잠 자다 깜빡했는걸. 내일 다시 하면 되지 뭐!",
      polite: "에이 괜찮아요~ 저도 깜빡할 때가 많거든요. 내일 다시 느긋하게 해보면 되죠!",
    },
    domain: {
      casual: "4시부터 5시까지 비어 있네! 20분만 쓱 보고 바로 간식 먹으면 딱 좋겠다~",
      polite: "오후 4시에 빈 시간이 있네요! 20분만 가볍게 보고 바로 쉬시면 딱 좋을 것 같아요~",
    },
  },
  poetic: {
    morning: {
      casual: "오늘 아침 공기가 참 맑네. 마음에 남기고 싶은 기분 하나만 고르며 시작해 보자.",
      polite: "오늘 아침 공기가 참 맑아요. 하루 끝에 남기고 싶은 기분 하나를 떠올리며 시작해 볼까요?",
    },
    day: {
      casual: "햇살이 천천히 기우는 오후네. 잠시 따뜻한 차 한 잔의 여백을 허락해 줘도 좋아.",
      polite: "햇살이 천천히 흐르는 오후예요. 잠시 따뜻한 차 한 잔만큼의 여백을 두셔도 좋습니다.",
    },
    sunset: {
      casual: "저녁 하늘이 부드럽게 번지고 있어. 오늘 마음을 스친 감정 하나를 조용히 적어둘까?",
      polite: "저녁 하늘이 수채화처럼 번지고 있어요. 오늘 마음을 스친 생각 하나를 남겨 볼까요?",
    },
    night: {
      casual: "별빛과 램프 불빛이 나란히 머무는 밤이야. 오늘의 작은 성실함이 네 밤을 지켜줄 거야.",
      polite: "별빛과 램프가 나란히 머무는 밤이에요. 오늘의 조용한 성실함이 편안한 잠으로 이어지길 바라요.",
    },
    done: {
      casual: "차분히 끝까지 마쳤구나. 조용히 쌓아 올린 시간이 오늘을 더 빛나게 해줘.",
      polite: "차분히 마무리하셨네요. 조용히 쌓아 올린 시간이 오늘 저녁을 더 편안하게 감싸 줄 거예요.",
    },
    miss: {
      casual: "달도 매일 모양이 다르잖아. 오늘은 잠시 비워두는 날로 남겨두어도 충분해.",
      polite: "달도 매일 조금씩 모양이 바뀌잖아요. 오늘은 마음을 비워두는 날로 남겨두어도 충분해요.",
    },
    domain: {
      casual: "생각이 많을 땐 가장 작은 약속 하나만 남기면 편해져. 오늘 꼭 지키고 싶은 건 뭐야?",
      polite: "마음이 복잡할 땐 가장 작은 약속 하나만 남기면 편해져요. 오늘 지키고 싶은 한 가지는 무엇인가요?",
    },
  },
};

export function resolveCreatorTone(
  species: SpeciesId,
  config: CreatorStudioConfig
): Exclude<CreatorToneId, "auto"> {
  if (config.personalityTone !== "auto") {
    return config.personalityTone;
  }
  return SPECIES_CREATOR_PRESETS[species].defaultTone;
}

export function resolveCreatorProp(
  species: SpeciesId,
  config: CreatorStudioConfig
): Exclude<CreatorProp, "auto"> {
  if (config.prop !== "auto") {
    return config.prop;
  }
  return SPECIES_CREATOR_PRESETS[species].defaultProp;
}

export function buildCreatorSampleLine(
  species: SpeciesId,
  config: CreatorStudioConfig,
  situation: DialogueSituation,
  period: TimePeriod
): { text: string; toneLabel: string; speechPoint: string } {
  const toneId = resolveCreatorTone(species, config);
  const preset = SPECIES_CREATOR_PRESETS[species];
  const key = situation === "time" ? period : situation;
  const line = TONE_LINES[toneId][key][config.speechLevel];
  return {
    text: line,
    toneLabel: TONE_LABELS[toneId],
    speechPoint: preset.speechPoint,
  };
}

export function formatMinuteClock(minute: number): string {
  const m = ((Math.floor(minute) % 1440) + 1440) % 1440;
  const hh = String(Math.floor(m / 60)).padStart(2, "0");
  const mm = String(m % 60).padStart(2, "0");
  return `${hh}:${mm}`;
}

export function loadCreatorStudioConfig(): CreatorStudioConfig {
  if (typeof window === "undefined") return { ...DEFAULT_CREATOR_CONFIG };
  try {
    const raw = window.localStorage.getItem(CREATOR_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_CREATOR_CONFIG };
    const parsed = JSON.parse(raw) as Partial<CreatorStudioConfig>;
    return { ...DEFAULT_CREATOR_CONFIG, ...parsed };
  } catch {
    return { ...DEFAULT_CREATOR_CONFIG };
  }
}

export function saveCreatorStudioConfig(config: CreatorStudioConfig): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(CREATOR_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage errors
  }
}
