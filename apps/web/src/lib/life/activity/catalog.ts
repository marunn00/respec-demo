/**
 * Life-sim activity catalogue: what a pet can do in the village and its room.
 * Durations are REAL minutes (kept short so the village feels lively in a demo).
 * Hours are Asia/Seoul. Effects are applied to needs when the activity finishes.
 */
import type { ActivitySpot, PetActivityKind } from "../../contracts";

export type NeedKey = "hunger" | "energy" | "fun" | "social";
export type Needs = Record<NeedKey, number>;

export interface ActivityDef {
  kind: PetActivityKind;
  /** Present-tense Korean label for the UI ("텃밭 가꾸는 중"). */
  label: string;
  /** Candidate spots; the selector picks one (seeded). */
  spots: ActivitySpot[];
  emote: string;
  minMinutes: number;
  maxMinutes: number;
  /** Need deltas applied on completion. */
  effects: Partial<Needs>;
  /** [startHour, endHour) windows in KST; fractional hours allowed. Empty = any waking hour. */
  windows: [number, number][];
  /** Personality weight per pet family. */
  weight: { saju: number; meal: number; other: number; weather?: number };
  /** Needs another pet of the same user. */
  social?: boolean;
  /** Diary sentence object part, e.g. "텃밭을 가꿨어" (subject is added by the diary). */
  diary: string;
  /** Inner thoughts (반말, ≤24 chars). */
  thoughts: string[];
}

export const MEAL_WINDOWS: [number, number][] = [
  [7, 9],
  [11.5, 14],
  [17.5, 20.5],
];

export const ACTIVITIES: Record<PetActivityKind, ActivityDef> = {
  sleep: {
    kind: "sleep", label: "새근새근 자는 중", spots: ["room:bed"], emote: "zzz",
    minMinutes: 30, maxMinutes: 480, effects: { energy: 20 }, windows: [[23, 24], [0, 7]],
    weight: { saju: 1, meal: 1, other: 1 }, diary: "푹 잤어",
    thoughts: ["음냐… 별 꿈 꿨다", "오늘도 수고했어", "내일 또 놀자"],
  },
  nap: {
    kind: "nap", label: "잠깐 낮잠 자는 중", spots: ["room:bed", "bench"], emote: "zzz",
    minMinutes: 4, maxMinutes: 10, effects: { energy: 25 }, windows: [[12, 17.5]],
    weight: { saju: 0.8, meal: 0.8, other: 1 }, diary: "달콤한 낮잠을 잤어",
    thoughts: ["딱 오 분만 더…", "햇볕이 포근해", "꾸벅꾸벅"],
  },
  cook: {
    kind: "cook", label: "맛있는 거 만드는 중", spots: ["kitchen_stove", "room:stove"], emote: "food",
    minMinutes: 5, maxMinutes: 12, effects: { hunger: 10, fun: 10 }, windows: [[6.5, 9], [11, 13.5], [17, 20]],
    weight: { saju: 0.3, meal: 3, other: 0.8 }, diary: "보글보글 요리를 했어",
    thoughts: ["간이 딱 맞아", "냄새 좋다!", "오늘은 뭐 만들지"],
  },
  eat: {
    kind: "eat", label: "냠냠 밥 먹는 중", spots: ["room:table"], emote: "food",
    minMinutes: 4, maxMinutes: 8, effects: { hunger: 45, energy: 5 }, windows: MEAL_WINDOWS,
    weight: { saju: 1, meal: 2, other: 1 }, diary: "든든하게 밥을 먹었어",
    thoughts: ["꼭꼭 씹어 먹자", "배부르다", "역시 밥이 최고야"],
  },
  tidy_home: {
    kind: "tidy_home", label: "집 정리하는 중", spots: ["room:center"], emote: "sparkle",
    minMinutes: 4, maxMinutes: 9, effects: { fun: 5 }, windows: [[8, 21]],
    weight: { saju: 1, meal: 1, other: 1 }, diary: "집을 깨끗이 정리했어",
    thoughts: ["반짝반짝해졌다", "먼지야 안녕", "정리하니 개운해"],
  },
  decorate: {
    kind: "decorate", label: "방 꾸미는 중", spots: ["room:center"], emote: "sparkle",
    minMinutes: 4, maxMinutes: 8, effects: { fun: 15 }, windows: [[10, 20]],
    weight: { saju: 0.6, meal: 0.6, other: 0.6 }, diary: "방을 새로 꾸몄어",
    thoughts: ["여기가 더 예쁘겠다", "분위기 바꿔 볼까", "마음에 쏙 들어"],
  },
  garden: {
    kind: "garden", label: "텃밭 가꾸는 중", spots: ["garden_bed"], emote: "leaf",
    minMinutes: 5, maxMinutes: 15, effects: { fun: 15, energy: -5 }, windows: [[7, 18]],
    weight: { saju: 0.5, meal: 3, other: 1 }, diary: "텃밭을 가꿨어",
    thoughts: ["상추가 쑥쑥 컸네", "흙냄새 좋아", "곧 수확할 수 있겠다"],
  },
  water_plants: {
    kind: "water_plants", label: "텃밭에 물 주는 중", spots: ["garden_bed", "flower_field", "well"], emote: "leaf",
    minMinutes: 3, maxMinutes: 7, effects: { fun: 8 }, windows: [[7, 11], [16, 19]],
    weight: { saju: 0.5, meal: 2.5, other: 1 }, diary: "꽃과 텃밭에 물을 줬어",
    thoughts: ["목마르지? 자 여기", "무럭무럭 자라라", "물방울 반짝인다"],
  },
  fish: {
    kind: "fish", label: "부두에서 낚시하는 중", spots: ["pier"], emote: "fish",
    minMinutes: 6, maxMinutes: 15, effects: { fun: 20, hunger: 5 }, windows: [[6, 18]],
    weight: { saju: 0.6, meal: 2, other: 1 }, diary: "부두에서 낚시를 했어",
    thoughts: ["입질이 왔다!", "오늘은 큰 거 잡자", "바다 냄새 좋다"],
  },
  read: {
    kind: "read", label: "책 읽는 중", spots: ["bench", "room:desk"], emote: "book",
    minMinutes: 5, maxMinutes: 15, effects: { fun: 15 }, windows: [[8, 22.5]],
    weight: { saju: 3, meal: 0.7, other: 1.2 }, diary: "책을 읽었어",
    thoughts: ["이 문장 마음에 든다", "한 장만 더 읽자", "별자리 이야기 재밌어"],
  },
  stargaze: {
    kind: "stargaze", label: "망원경으로 별 보는 중", spots: ["observatory_scope", "beach"], emote: "star",
    minMinutes: 6, maxMinutes: 15, effects: { fun: 25 }, windows: [[18.5, 23]],
    weight: { saju: 3, meal: 0.4, other: 0.8 }, diary: "별을 관측했어",
    thoughts: ["오늘 별이 유난히 밝아", "저건 무슨 별자리지", "소원 하나 빌어야지"],
  },
  stroll: {
    kind: "stroll", label: "느긋하게 산책하는 중", spots: ["beach", "flower_field", "plaza_fountain"], emote: "music",
    minMinutes: 4, maxMinutes: 10, effects: { fun: 12, energy: -5 }, windows: [[7, 21]],
    weight: { saju: 2, meal: 1, other: 1.2 }, diary: "동네를 한 바퀴 산책했어",
    thoughts: ["바람 시원하다", "오늘 날씨 딱이야", "발걸음이 가벼워"],
  },
  chat_friend: {
    kind: "chat_friend", label: "친구랑 수다 떠는 중", spots: ["plaza_fountain"], emote: "heart",
    minMinutes: 5, maxMinutes: 10, effects: { social: 35, fun: 10 }, windows: [[10, 21]],
    weight: { saju: 1.6, meal: 1.6, other: 1.6 }, social: true, diary: "광장 분수에서 친구랑 수다를 떨었어",
    thoughts: ["그 얘기 진짜야?", "같이 있으니 좋다", "하하 웃겨"],
  },
  visit_friend: {
    kind: "visit_friend", label: "친구 집에 놀러 간 중", spots: ["friend_door"], emote: "heart",
    minMinutes: 5, maxMinutes: 10, effects: { social: 40, fun: 10 }, windows: [[10, 20]],
    weight: { saju: 1.3, meal: 1.3, other: 1.3 }, social: true, diary: "친구 집에 놀러 갔어",
    thoughts: ["똑똑, 나 왔어", "집 예쁘다", "다음엔 우리 집 와"],
  },
  exercise: {
    kind: "exercise", label: "몸 푸는 중", spots: ["beach", "plaza_fountain", "room:center"], emote: "sweat",
    minMinutes: 4, maxMinutes: 10, effects: { energy: -10, fun: 10, hunger: -10 }, windows: [[7, 20]],
    weight: { saju: 0.8, meal: 1, other: 1 }, diary: "땀 흘리며 운동했어",
    thoughts: ["하나, 둘, 하나, 둘", "개운하다!", "조금만 더 힘내자"],
  },
  daydream: {
    kind: "daydream", label: "멍하니 구름 보는 중", spots: ["flower_field", "bench"], emote: "sparkle",
    minMinutes: 3, maxMinutes: 8, effects: { fun: 10, energy: 5 }, windows: [[9, 22]],
    weight: { saju: 2.5, meal: 0.6, other: 1 }, diary: "꽃밭에서 멍하니 쉬었어",
    thoughts: ["구름이 토끼 같아", "아무 생각 안 하기", "평화롭다"],
  },
};

export const ALL_KINDS = Object.keys(ACTIVITIES) as PetActivityKind[];

/** Kinds a busy pet may drop to join a friend. */
export const INTERRUPTIBLE: ReadonlySet<PetActivityKind> = new Set([
  "daydream", "stroll", "read", "tidy_home", "exercise", "water_plants", "fish", "garden",
]);

export type PetFamily = "saju" | "meal" | "weather" | "other";

/** Weather pets: sky watchers who love a walk, a book and clouds. Others fall back to `other`. */
export const WEATHER_WEIGHTS: Partial<Record<PetActivityKind, number>> = {
  daydream: 3, stroll: 2.5, stargaze: 2.2, read: 1.8, water_plants: 1.2, garden: 0.8, fish: 1, exercise: 1,
};

export function weightFor(def: ActivityDef, fam: PetFamily): number {
  if (fam === "weather") return WEATHER_WEIGHTS[def.kind] ?? def.weight.weather ?? def.weight.other;
  return def.weight[fam];
}

/** Spots that keep a pet dry. */
export function isIndoorSpot(spot: ActivitySpot): boolean {
  return spot.startsWith("room:") || spot === "home_door" || spot === "friend_door";
}

export function familyOf(category: string): PetFamily {
  if (category === "weather") return "weather";
  if (category === "saju" || category === "compat" || category === "love") return "saju";
  if (category === "meal" || category === "diet") return "meal";
  return "other";
}

export function inWindows(hour: number, windows: [number, number][]): boolean {
  if (windows.length === 0) return true;
  return windows.some(([a, b]) => hour >= a && hour < b);
}

/** Agenda wording → activity kinds it encourages (the pet's "today I want to …"). */
export const INTENT_KEYWORDS: [RegExp, PetActivityKind[]][] = [
  [/(별|관측|하늘)/, ["stargaze"]],
  [/(책|독서|공부)/, ["read"]],
  [/(산책|걷)/, ["stroll"]],
  [/(텃밭|정원|채소)/, ["garden", "water_plants"]],
  [/(물\s*주|꽃)/, ["water_plants"]],
  [/(요리|밥\s*짓|만들)/, ["cook"]],
  [/(점심|저녁|아침|식사|먹)/, ["eat", "cook"]],
  [/(낚시|바다)/, ["fish"]],
  [/(청소|정리)/, ["tidy_home"]],
  [/(꾸미|인테리어)/, ["decorate"]],
  [/(운동|스트레칭|체조)/, ["exercise"]],
  [/(친구|놀러|수다)/, ["chat_friend", "visit_friend"]],
  [/(멍|쉬|휴식|구름)/, ["daydream", "nap"]],
];
