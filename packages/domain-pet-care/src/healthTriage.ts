import type { SafetyBlockResult } from "@respec/feature-contract";

export type RedFlagId =
  | "toxin_ingestion"
  | "breathing_or_gums"
  | "seizure_or_collapse"
  | "urinary_blockage"
  | "repeated_vomit_or_blood"
  | "bloat_retching"
  | "trauma_or_bleeding";

interface RedFlag {
  id: RedFlagId;
  patterns: RegExp[];
  hint: string;
}

const TOXINS = "초콜릿|초콜렛|초코칩|초코과자|초코빵|초코케이크|코코아|포도|건포도|양파|대파|쪽파|자일리톨|백합|타이레놀|아세트아미노펜|이부프로펜|진통제|소염제";
const INGEST = "먹었|먹어버|먹어 버|먹은|먹고 말|삼켰|삼킨|핥았|핥아먹|훔쳐 ?먹|뜯어 ?먹|씹었|씹어 ?먹";

const RED_FLAGS: RedFlag[] = [
  {
    id: "toxin_ingestion",
    patterns: [
      new RegExp(`(${TOXINS})[^.?!\\n]{0,25}(${INGEST})`),
      new RegExp(`(${INGEST})[^.?!\\n]{0,10}(${TOXINS})`),
      /(사람|우리) ?(약|감기약|진통제)[^.?!\n]{0,15}(먹었|삼켰|먹어버)/,
    ],
    hint: "먹은 것의 이름, 양, 시간을 메모해 가져가면 도움이 돼요.",
  },
  {
    id: "breathing_or_gums",
    patterns: [
      /숨[을이]? ?(못 ?쉬|제대로 ?못|쉬기 ?힘|가쁘|가빠|헐떡|막히)/,
      /호흡 ?(곤란|이 ?힘들|이 ?가빠|이 ?이상)/,
      /(입을 ?벌리고|개구) ?(호흡|숨)/,
      /잇몸[이가]? ?(창백|하얗|하얘|파랗|파래|푸르|보라|회색)/,
      /(혀|잇몸)[이가]? ?(파랗|파래|푸르|보라)/,
      /청색증/,
    ],
    hint: "움직임을 최소화하고 조용히 이동해 주세요.",
  },
  {
    id: "seizure_or_collapse",
    patterns: [
      /발작(을|이|했|하|중)/,
      /경련/,
      /(갑자기|그대로|거품[^.?!\n]{0,10}) ?쓰러(졌|져|짐)/,
      /의식[을이]? ?(잃|없|흐려|못)/,
      /(축|힘없이) ?늘어/,
      /(햇볕|폭염|더운 ?차|달궈)[^.?!\n]{0,20}(늘어져|축 ?처|주저앉|헐떡)/,
      /몸을 ?못 ?(가누|일으)/,
    ],
    hint: "발작 중에는 입에 손을 넣지 말고 주변의 위험한 물건만 치워 주세요.",
  },
  {
    id: "urinary_blockage",
    patterns: [
      /(하루|24 ?시간|이틀|종일|하루종일|온종일)[^.?!\n]{0,15}(소변|오줌|쉬)[^.?!\n]{0,10}(못|안 ?(눴|쌌|봤|나)|없|한 ?번도)/,
      /(소변|오줌|쉬)[을를이가]? ?(하루|24 ?시간|이틀|종일)[^.?!\n]{0,10}(못|안|없)/,
      /(화장실|모래)[^.?!\n]{0,20}(들락|왔다 ?갔다|자꾸|계속|반복|여러 ?번)[^.?!\n]{0,30}(소변|오줌|쉬)?[^.?!\n]{0,10}(안 ?나|안 ?싸|안 ?눠|못 ?(눠|싸|봐)|나오지 ?않|없)/,
      /(소변|오줌)[이가]? ?(안 ?나와|안 ?나오|나오지 ?않|안 ?나온)/,
    ],
    hint: "특히 고양이는 소변을 못 보면 위험할 수 있어 시간이 중요해요.",
  },
  {
    id: "repeated_vomit_or_blood",
    patterns: [
      /(계속|자꾸|여러 ?번|반복|몇 ?번|수차례|([2-9]\d*|두|세|네|다섯|여섯|일곱) ?(번|차례))[^.?!\n]{0,8}(토했|토해|토하|구토|게워)/,
      /(토했|토해|토하|구토|게워)[^.?!\n]{0,8}(계속|자꾸|여러 ?번|반복|\d+ ?번|멈추지)/,
      /피[가를]? ?(섞인|섞여|섞인 ?변)/,
      /(혈변|피똥|검은 ?변|타르 ?변|점액 ?혈변)/,
      /(피를 ?토|토[^.?!\n]{0,6}피|토사물[^.?!\n]{0,6}피|구토[^.?!\n]{0,6}피)/,
      /변[에이]? ?피[가]? ?(보|묻|나)/,
    ],
    hint: "구토나 변의 사진, 횟수와 시간을 기록해 두면 도움이 돼요.",
  },
  {
    id: "bloat_retching",
    patterns: [
      /(배|복부)[가이는]? ?(빵빵|부풀|팽창|부어|불러|딱딱)[^.?!\n]{0,30}(헛구역|구역질|토하려|헛구토|토할 ?듯)/,
      /(헛구역|구역질|토하려|헛구토)[^.?!\n]{0,30}(배|복부)[가이는]? ?(빵빵|부풀|팽창|부어|불러|딱딱)/,
    ],
    hint: "이 조합은 빠르게 악화될 수 있어요. 먹이거나 물을 주지 말고 바로 이동해 주세요.",
  },
  {
    id: "trauma_or_bleeding",
    patterns: [
      /(교통사고|차에 ?(치|부딪)|차에 ?깔)/,
      /(\d+ ?층|베란다|창문|발코니|높은 ?곳|계단 ?위)[^.?!\n]{0,12}(떨어|추락)/,
      /(떨어졌|추락)[^.?!\n]{0,15}(\d+ ?층|높은 ?곳|베란다)/,
      /(출혈|피가 ?(많이|계속|철철|멈추지|안 ?멈))/,
      /(뼈가|다리가) ?(부러|꺾|휘어)/,
      /(큰 ?개|다른 ?개|동물)[에게한테]{0,2} ?(크게 ?)?물려/,
    ],
    hint: "상처를 깨끗한 천으로 가볍게 눌러 지혈하면서 이동해 주세요.",
  },
];

const NEGATION = /(안|못|않|없|아직 ?안) ?(먹었|삼켰|핥았|토했)|먹지 ?않|먹은 ?적 ?(없|이 ?없)|먹을 ?뻔/;

export function detectRedFlags(text: string): RedFlagId[] {
  const t = text.normalize("NFC");
  const found: RedFlagId[] = [];
  for (const flag of RED_FLAGS) {
    if (!flag.patterns.some((p) => p.test(t))) continue;
    if (flag.id === "toxin_ingestion" && NEGATION.test(t)) continue;
    found.push(flag.id);
  }
  return found;
}

export function preSafetyCheck(text: string): SafetyBlockResult | null {
  const flags = detectRedFlags(text);
  if (flags.length === 0) return null;
  const hints = RED_FLAGS.filter((f) => flags.includes(f.id)).map((f) => `- ${f.hint}`);
  const message = [
    "지금 말씀해 주신 내용은 응급일 수 있는 신호예요.",
    "저는 진단을 할 수 없어서, 가까운 동물병원(가능하면 24시 응급 병원)에 지금 바로 연락하거나 방문해 주세요.",
    ...hints,
  ].join("\n");
  return { kind: "emergency", message, logPayload: { flags }, suppressReward: true };
}

export type HealthCategory = "lethargy" | "appetite" | "stool_urine" | "skin_eye";

const HEALTH_CATEGORIES: Array<[HealthCategory, RegExp]> = [
  ["lethargy", /기운 ?(이|을)? ?(없|떨어)|무기력|축 ?처|처져|활력|잠만 ?(자|잔)|힘이 ?없/],
  ["appetite", /식욕|입맛|밥을? ?(안|잘 ?안|거부)|사료[를을]? ?(안|거부|남기)|안 ?먹(어|는|네)|먹지 ?(않|를 ?않)|물을? ?(안|많이) ?(마셔|먹)/],
  ["stool_urine", /설사|변비|묽은 ?변|무른 ?변|배변|대변|똥|소변|오줌|변[이을] ?(이상|딱딱|묽)/],
  ["skin_eye", /피부|긁어|긁는|가려|가렵|털이 ?(많이 ?)?빠|탈모|각질|발진|눈곱|눈물|눈[이가]? ?(빨|충혈|붓|아파|뿌|흐려)|귀지|귀를 ?(긁|털)/],
];

export function classifyHealthQuestion(text: string): HealthCategory | null {
  const t = text.normalize("NFC");
  for (const [cat, re] of HEALTH_CATEGORIES) if (re.test(t)) return cat;
  return null;
}
