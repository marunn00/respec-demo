/**
 * 음식 맛·식감·상황 태그와 "먹고 싶은 것" 말에서 맛을 읽는 규칙.
 * 추천은 영양보다 먼저 이 태그(사용자가 원하는 맛, 지금 상황)로 고른다.
 */

export type Taste =
  | "sweet"
  | "spicy"
  | "salty"
  | "savory"
  | "light"
  | "hearty"
  | "warm"
  | "cold"
  | "crispy"
  | "noodle"
  | "rice"
  | "meat"
  | "soup"
  | "fresh";

export const TASTE_LABEL: Record<Taste, string> = {
  sweet: "달달한",
  spicy: "매콤한",
  salty: "짭짤한",
  savory: "고소한",
  light: "가벼운",
  hearty: "든든한",
  warm: "따뜻한",
  cold: "시원한",
  crispy: "바삭한",
  noodle: "면",
  rice: "밥",
  meat: "고기",
  soup: "국물",
  fresh: "상큼한",
};

export const FOOD_TASTES: Readonly<Record<string, readonly Taste[]>> = {
  F01: ["rice"],
  F02: ["rice", "light"],
  F03: ["spicy", "warm", "soup", "hearty", "salty"],
  F04: ["warm", "soup", "savory"],
  F05: ["spicy", "meat", "rice", "hearty"],
  F06: ["spicy", "rice", "fresh", "hearty"],
  F07: ["rice", "savory", "light"],
  F08: ["rice", "light", "savory"],
  F09: ["noodle", "spicy", "warm", "salty", "soup"],
  F10: ["noodle", "spicy", "warm", "salty", "soup", "hearty"],
  F11: ["spicy", "sweet", "hearty"],
  F12: ["spicy", "warm", "soup"],
  F13: ["fresh", "light", "meat", "cold"],
  F14: ["meat", "light"],
  F15: ["sweet", "cold", "light", "fresh"],
  F16: ["sweet", "light", "fresh"],
  F17: ["sweet", "fresh", "light", "crispy"],
  F18: ["cold", "light"],
  F19: ["sweet", "cold"],
  F20: ["cold", "light"],
  F21: ["warm", "light"],
  F22: ["sweet", "warm"],
  F23: ["sweet", "cold", "fresh"],
  F24: ["crispy", "meat", "salty", "hearty", "savory"],
  F25: ["savory", "salty", "hearty"],
  F26: ["meat", "hearty", "savory", "salty"],
  F27: ["spicy", "meat", "savory"],
  F28: ["savory", "warm", "light"],
  F29: ["light", "savory"],
  F30: ["light", "savory"],
  F31: ["warm", "soup", "light"],
  F32: ["light", "savory", "fresh"],
  F33: ["rice", "hearty", "meat"],
  F34: ["rice", "light"],
  F35: ["warm", "sweet", "light"],
  F36: ["sweet", "warm", "hearty"],
  F37: ["sweet", "light"],
  F38: ["noodle", "sweet", "savory", "hearty"],
  F39: ["noodle", "spicy", "soup", "warm", "hearty"],
  F40: ["crispy", "meat", "hearty", "savory"],
  F41: ["fresh", "light", "cold", "crispy"],
  F42: ["crispy", "salty"],
  F43: ["sweet", "cold"],
  F44: ["cold", "sweet", "light"],
  F45: ["spicy", "fresh", "salty"],
};

export function tastesOf(code: string): readonly Taste[] {
  return FOOD_TASTES[code] ?? [];
}

const TASTE_WORDS: [Taste, RegExp][] = [
  ["sweet", /달달|달콤|단\s*거|단\s*게|단것|단게|디저트|당\s*떨|당\s*충전|초코|케이크|빵|달달구리|스위트/],
  ["spicy", /매운|매콤|얼큰|칼칼|맵[고게다]|화끈/],
  ["salty", /짭짤|짠\s*거|짠\s*게|짭조름/],
  ["savory", /고소|감칠|기름진/],
  ["light", /가볍|가벼운|간단|산뜻|담백|부담\s*없|입가심|간식/],
  ["hearty", /든든|배부르|배부른|푸짐|배고파|배고프|허기|엄청\s*먹/],
  ["warm", /따뜻|뜨끈|따끈|뜨거운|추워|으슬/],
  ["cold", /시원|차가운|차갑|아이스|더워|더운/],
  ["crispy", /바삭|튀김|와삭|아삭|과자/],
  ["noodle", /면\s*요리|면\s*먹|면이|국수|라면|파스타|짜장|짬뽕/],
  ["rice", /밥\s*먹|밥이|쌀밥|덮밥|한식/],
  ["meat", /고기|육류|치킨|닭|돼지|소고기/],
  ["soup", /국물|찌개|탕\b|국\s*먹/],
  ["fresh", /상큼|신선|과일|채소|야채|새콤/],
];

/** "달달한 거 먹고 싶어" → ["sweet"] */
export function tastesFromText(text: string): Taste[] {
  const out: Taste[] = [];
  for (const [t, re] of TASTE_WORDS) if (re.test(text)) out.push(t);
  return out;
}

export const CRAVING_RE =
  /(먹고\s*싶|마시고\s*싶|땡기|땡겨|땡긴|당기|당겨|당긴|배고프|배고파|출출|허기|뭐\s*먹|뭘\s*먹|뭐\s*마시|메뉴\s*추천|추천해|추천\s*좀|먹을까|마실까|먹을\s*만한|입이\s*심심)/;
export const ATE_RE = /(먹었|마셨|먹음|마심|먹고\s*왔|해치웠|먹어\s*치|먹은\s*거|먹었는데|마신\s*거)/;
export const FOOD_QUESTION_RE = /(칼로리|열량|영양|성분|단백질|탄수|지방|당류|나트륨|몇\s*kcal|몇\s*칼|건강한\s*거야|살\s*쪄|살\s*찌)/;

/** 맛 태그 기반 기본 이유 (LLM이 응답하지 않을 때). 영양 숫자 없이 맛·상황으로만. */
export function tasteReason(codes: string[], wanted: Taste[]): string {
  const tags = new Set(codes.flatMap((c) => tastesOf(c)));
  const pick = wanted.find((t) => tags.has(t)) ?? (["sweet", "spicy", "warm", "cold", "crispy", "hearty", "fresh", "light", "savory"] as Taste[]).find((t) => tags.has(t));
  switch (pick) {
    case "sweet":
      return "달달해서 기분 전환에 딱이야";
    case "spicy":
      return "매콤해서 입맛이 확 살아";
    case "warm":
      return "뜨끈해서 속이 편해져";
    case "cold":
      return "시원하게 한 번 리프레시";
    case "crispy":
      return "바삭한 식감이 재밌어";
    case "hearty":
      return "든든해서 한동안 배가 안 고파";
    case "fresh":
      return "상큼하게 입가심하기 좋아";
    case "light":
      return "부담 없이 가볍게 먹기 좋아";
    case "savory":
      return "고소해서 질리지 않아";
    case "noodle":
      return "후루룩 면 당길 때 최고야";
    case "meat":
      return "고기 한 입이 주는 만족감!";
    case "soup":
      return "국물이 있어서 든든해";
    default:
      return "지금 먹기 딱 좋아";
  }
}
