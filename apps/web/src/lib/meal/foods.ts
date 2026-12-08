/**
 * 식단 펫 음식 카탈로그와 규칙 기반 인식기.
 * - 값은 1회 제공량 기준 근사치(프로토타입 45종). 식약처 식품영양성분 DB 가져오기로 교체 예정.
 * - LLM은 이 목록의 code 안에서만 고를 수 있고, 숫자는 항상 여기서 계산한다.
 */

export type FoodRole = "main" | "side" | "snack" | "drink";

export interface FoodItem {
  /** Recognised in logs but not offered as a suggestion (keeps plan-tuned suggestion sets stable). */
  recognizeOnly?: boolean;
  code: string;
  name: string;
  aliases: string[];
  servingG: number;
  kcal: number;
  carbG: number;
  proteinG: number;
  fatG: number;
  sugarG: number;
  sodiumMg: number;
  role: FoodRole;
  places: string[];
  sweetDrink: boolean;
}

export const FOOD_CATALOG: readonly FoodItem[] = [
  {code: "F01", name: "공기밥", aliases: ["밥", "흰밥", "쌀밥"], servingG: 210, kcal: 310, carbG: 68, proteinG: 6, fatG: 1, sugarG: 0, sodiumMg: 5, role: "side", places: ["식당", "집"], sweetDrink: false},
  {code: "F02", name: "현미밥", aliases: ["잡곡밥"], servingG: 210, kcal: 300, carbG: 64, proteinG: 7, fatG: 2, sugarG: 0, sodiumMg: 5, role: "side", places: ["식당", "집"], sweetDrink: false},
  {code: "F03", name: "김치찌개", aliases: [], servingG: 400, kcal: 230, carbG: 12, proteinG: 16, fatG: 13, sugarG: 4, sodiumMg: 1700, role: "main", places: ["식당", "집"], sweetDrink: false},
  {code: "F04", name: "된장찌개", aliases: [], servingG: 400, kcal: 170, carbG: 14, proteinG: 12, fatG: 7, sugarG: 4, sodiumMg: 1600, role: "main", places: ["식당", "집"], sweetDrink: false},
  {code: "F05", name: "제육덮밥", aliases: ["제육 덮밥"], servingG: 450, kcal: 750, carbG: 105, proteinG: 30, fatG: 22, sugarG: 14, sodiumMg: 1500, role: "main", places: ["식당"], sweetDrink: false},
  {code: "F06", name: "비빔밥", aliases: [], servingG: 500, kcal: 600, carbG: 92, proteinG: 22, fatG: 16, sugarG: 9, sodiumMg: 1200, role: "main", places: ["식당", "집"], sweetDrink: false},
  {code: "F07", name: "김밥(1줄)", aliases: ["김밥"], servingG: 230, kcal: 420, carbG: 68, proteinG: 12, fatG: 11, sugarG: 5, sodiumMg: 900, role: "main", places: ["편의점", "식당"], sweetDrink: false},
  {code: "F08", name: "삼각김밥", aliases: ["주먹김밥", "참치마요"], servingG: 110, kcal: 220, carbG: 34, proteinG: 5, fatG: 7, sugarG: 2, sodiumMg: 450, role: "main", places: ["편의점"], sweetDrink: false},
  {code: "F09", name: "컵라면", aliases: [], servingG: 110, kcal: 480, carbG: 64, proteinG: 9, fatG: 21, sugarG: 4, sodiumMg: 1700, role: "main", places: ["편의점"], sweetDrink: false},
  {code: "F10", name: "라면", aliases: ["봉지라면"], servingG: 550, kcal: 520, carbG: 79, proteinG: 11, fatG: 17, sugarG: 4, sodiumMg: 1800, role: "main", places: ["집", "식당"], sweetDrink: false},
  {code: "F11", name: "떡볶이", aliases: ["떡뽁이"], servingG: 250, kcal: 400, carbG: 82, proteinG: 8, fatG: 4, sugarG: 18, sodiumMg: 1100, role: "main", places: ["식당"], sweetDrink: false},
  {code: "F12", name: "순두부찌개", aliases: ["순두부"], servingG: 400, kcal: 220, carbG: 10, proteinG: 15, fatG: 14, sugarG: 3, sodiumMg: 1500, role: "main", places: ["식당"], sweetDrink: false},
  {code: "F13", name: "닭가슴살 샐러드", aliases: ["닭가슴살샐러드", "치킨샐러드"], servingG: 250, kcal: 220, carbG: 12, proteinG: 30, fatG: 6, sugarG: 6, sodiumMg: 500, role: "main", places: ["편의점", "식당"], sweetDrink: false},
  {code: "F14", name: "닭가슴살", aliases: ["닭가슴"], servingG: 100, kcal: 110, carbG: 0, proteinG: 23, fatG: 1.5, sugarG: 0, sodiumMg: 60, role: "side", places: ["편의점", "집"], sweetDrink: false},
  {code: "F15", name: "그릭요거트", aliases: ["요거트", "요구르트"], servingG: 150, kcal: 140, carbG: 8, proteinG: 14, fatG: 6, sugarG: 6, sodiumMg: 60, role: "snack", places: ["편의점", "집"], sweetDrink: false},
  {code: "F16", name: "바나나", aliases: [], servingG: 120, kcal: 105, carbG: 27, proteinG: 1.3, fatG: 0.4, sugarG: 14, sodiumMg: 1, role: "snack", places: ["편의점", "집"], sweetDrink: false},
  {code: "F17", name: "사과", aliases: [], servingG: 200, kcal: 105, carbG: 28, proteinG: 0.5, fatG: 0.3, sugarG: 21, sodiumMg: 2, role: "snack", places: ["집"], sweetDrink: false},
  {code: "F18", name: "우유", aliases: ["흰우유"], servingG: 200, kcal: 130, carbG: 10, proteinG: 6, fatG: 7, sugarG: 10, sodiumMg: 100, role: "drink", places: ["편의점", "집"], sweetDrink: false},
  {code: "F19", name: "바나나우유", aliases: ["바나나 우유"], servingG: 240, kcal: 200, carbG: 31, proteinG: 6, fatG: 6, sugarG: 27, sodiumMg: 110, role: "drink", places: ["편의점"], sweetDrink: true},
  {code: "F20", name: "아메리카노", aliases: ["커피"], servingG: 355, kcal: 10, carbG: 2, proteinG: 0.5, fatG: 0, sugarG: 0, sodiumMg: 10, role: "drink", places: ["편의점", "식당"], sweetDrink: false},
  {code: "F21", name: "카페라떼", aliases: ["라떼"], servingG: 355, kcal: 180, carbG: 14, proteinG: 10, fatG: 9, sugarG: 13, sodiumMg: 140, role: "drink", places: ["식당", "편의점"], sweetDrink: false},
  {code: "F22", name: "바닐라라떼", aliases: ["바닐라 라떼"], servingG: 355, kcal: 250, carbG: 35, proteinG: 9, fatG: 8, sugarG: 30, sodiumMg: 140, role: "drink", places: ["식당", "편의점"], sweetDrink: true},
  {code: "F23", name: "콜라", aliases: ["탄산", "사이다"], servingG: 355, kcal: 150, carbG: 39, proteinG: 0, fatG: 0, sugarG: 39, sodiumMg: 15, role: "drink", places: ["편의점", "식당"], sweetDrink: true},
  {code: "F24", name: "후라이드치킨(2조각)", aliases: ["치킨"], servingG: 180, kcal: 520, carbG: 18, proteinG: 32, fatG: 36, sugarG: 1, sodiumMg: 900, role: "main", places: ["식당"], sweetDrink: false},
  {code: "F25", name: "피자(1조각)", aliases: ["피자"], servingG: 120, kcal: 300, carbG: 33, proteinG: 13, fatG: 13, sugarG: 4, sodiumMg: 650, role: "main", places: ["식당"], sweetDrink: false},
  {code: "F26", name: "햄버거", aliases: ["버거"], servingG: 230, kcal: 520, carbG: 47, proteinG: 25, fatG: 26, sugarG: 9, sodiumMg: 1000, role: "main", places: ["식당"], sweetDrink: false},
  {code: "F27", name: "제육볶음", aliases: ["제육"], servingG: 150, kcal: 330, carbG: 12, proteinG: 20, fatG: 22, sugarG: 9, sodiumMg: 700, role: "side", places: ["식당", "집"], sweetDrink: false},
  {code: "F28", name: "계란후라이", aliases: ["달걀후라이", "계란"], servingG: 50, kcal: 90, carbG: 0.4, proteinG: 6, fatG: 7, sugarG: 0, sodiumMg: 95, role: "side", places: ["집"], sweetDrink: false},
  {code: "F29", name: "삶은계란", aliases: ["구운계란", "맥반석계란"], servingG: 50, kcal: 75, carbG: 0.6, proteinG: 6.3, fatG: 5, sugarG: 0.5, sodiumMg: 62, role: "snack", places: ["편의점", "집"], sweetDrink: false},
  {code: "F30", name: "두부(반모)", aliases: ["두부"], servingG: 150, kcal: 120, carbG: 3, proteinG: 13, fatG: 7, sugarG: 1, sodiumMg: 10, role: "side", places: ["집"], sweetDrink: false},
  {code: "F31", name: "미역국", aliases: [], servingG: 300, kcal: 70, carbG: 4, proteinG: 5, fatG: 4, sugarG: 1, sodiumMg: 800, role: "side", places: ["식당", "집"], sweetDrink: false},
  {code: "F32", name: "햄치즈 샌드위치", aliases: ["샌드위치"], servingG: 180, kcal: 400, carbG: 40, proteinG: 18, fatG: 18, sugarG: 6, sodiumMg: 900, role: "main", places: ["편의점"], sweetDrink: false},
  {code: "F33", name: "단백질 도시락", aliases: ["편의점 도시락", "도시락"], servingG: 350, kcal: 480, carbG: 60, proteinG: 30, fatG: 14, sugarG: 8, sodiumMg: 1100, role: "main", places: ["편의점"], sweetDrink: false},
  {code: "F34", name: "주먹밥", aliases: [], servingG: 100, kcal: 180, carbG: 36, proteinG: 4, fatG: 2, sugarG: 1, sodiumMg: 350, role: "main", places: ["편의점"], sweetDrink: false},
  {code: "F35", name: "오트밀(우유)", aliases: ["오트밀"], servingG: 250, kcal: 280, carbG: 40, proteinG: 12, fatG: 8, sugarG: 12, sodiumMg: 120, role: "main", places: ["집"], sweetDrink: false},
  {code: "F36", name: "고구마", aliases: ["군고구마"], servingG: 150, kcal: 190, carbG: 45, proteinG: 2, fatG: 0.2, sugarG: 10, sodiumMg: 60, role: "snack", places: ["편의점", "집"], sweetDrink: false},
  {code: "F37", name: "프로틴바", aliases: ["단백질바"], servingG: 45, kcal: 190, carbG: 20, proteinG: 15, fatG: 7, sugarG: 6, sodiumMg: 150, role: "snack", places: ["편의점"], sweetDrink: false},
  {code: "F38", name: "짜장면", aliases: ["자장면"], servingG: 650, kcal: 800, carbG: 130, proteinG: 22, fatG: 22, sugarG: 12, sodiumMg: 2400, role: "main", places: ["식당"], sweetDrink: false},
  {code: "F39", name: "짬뽕", aliases: [], servingG: 900, kcal: 690, carbG: 95, proteinG: 34, fatG: 18, sugarG: 10, sodiumMg: 3500, role: "main", places: ["식당"], sweetDrink: false},
  {code: "F40", name: "돈까스", aliases: ["돈가스"], servingG: 300, kcal: 700, carbG: 60, proteinG: 30, fatG: 37, sugarG: 8, sodiumMg: 1100, role: "main", places: ["식당"], sweetDrink: false},
  {code: "F41", name: "채소 샐러드", aliases: ["샐러드", "야채"], servingG: 150, kcal: 40, carbG: 7, proteinG: 2, fatG: 0.5, sugarG: 4, sodiumMg: 30, role: "side", places: ["편의점", "식당", "집"], sweetDrink: false},
  {code: "F42", name: "감자칩", aliases: ["과자", "포테이토칩"], servingG: 60, kcal: 330, carbG: 32, proteinG: 4, fatG: 21, sugarG: 1, sodiumMg: 300, role: "snack", places: ["편의점"], sweetDrink: false},
  {code: "F43", name: "아이스크림", aliases: [], servingG: 100, kcal: 210, carbG: 24, proteinG: 4, fatG: 11, sugarG: 20, sodiumMg: 80, role: "snack", places: ["편의점"], sweetDrink: false},
  {code: "F44", name: "단백질 쉐이크", aliases: ["프로틴", "쉐이크"], servingG: 300, kcal: 160, carbG: 8, proteinG: 25, fatG: 3, sugarG: 4, sodiumMg: 200, role: "drink", places: ["편의점", "집"], sweetDrink: false},
  {code: "F45", name: "김치", aliases: [], servingG: 50, kcal: 15, carbG: 2.5, proteinG: 1, fatG: 0.3, sugarG: 1, sodiumMg: 450, role: "side", places: ["식당", "집"], sweetDrink: false},
  // Common dishes (typical one-serving approximations; the pet says numbers are approximate).
  {recognizeOnly: true, code: "F46", name: "김치볶음밥", aliases: ["김볶"], servingG: 400, kcal: 650, carbG: 90, proteinG: 15, fatG: 22, sugarG: 5, sodiumMg: 1500, role: "main", places: ["식당","집"], sweetDrink: false},
  {recognizeOnly: true, code: "F47", name: "볶음밥", aliases: ["새우볶음밥"], servingG: 400, kcal: 680, carbG: 95, proteinG: 18, fatG: 22, sugarG: 4, sodiumMg: 1300, role: "main", places: ["식당"], sweetDrink: false},
  {recognizeOnly: true, code: "F48", name: "칼국수", aliases: ["바지락칼국수"], servingG: 700, kcal: 530, carbG: 90, proteinG: 20, fatG: 8, sugarG: 4, sodiumMg: 2600, role: "main", places: ["식당"], sweetDrink: false},
  {recognizeOnly: true, code: "F49", name: "물냉면", aliases: ["냉면"], servingG: 800, kcal: 550, carbG: 105, proteinG: 20, fatG: 5, sugarG: 15, sodiumMg: 2700, role: "main", places: ["식당"], sweetDrink: false},
  {recognizeOnly: true, code: "F50", name: "비빔냉면", aliases: [], servingG: 550, kcal: 600, carbG: 110, proteinG: 17, fatG: 10, sugarG: 25, sodiumMg: 2300, role: "main", places: ["식당"], sweetDrink: false},
  {recognizeOnly: true, code: "F51", name: "국밥", aliases: ["돼지국밥", "순대국밥", "순대국"], servingG: 750, kcal: 650, carbG: 75, proteinG: 35, fatG: 22, sugarG: 3, sodiumMg: 2500, role: "main", places: ["식당"], sweetDrink: false},
  {recognizeOnly: true, code: "F52", name: "우동", aliases: [], servingG: 600, kcal: 450, carbG: 85, proteinG: 15, fatG: 5, sugarG: 5, sodiumMg: 2400, role: "main", places: ["식당"], sweetDrink: false},
  {recognizeOnly: true, code: "F53", name: "초밥(10개)", aliases: ["초밥", "스시"], servingG: 300, kcal: 480, carbG: 80, proteinG: 25, fatG: 6, sugarG: 10, sodiumMg: 1100, role: "main", places: ["식당"], sweetDrink: false},
  {recognizeOnly: true, code: "F54", name: "크림 파스타", aliases: ["파스타", "까르보나라"], servingG: 400, kcal: 750, carbG: 80, proteinG: 22, fatG: 38, sugarG: 6, sodiumMg: 1200, role: "main", places: ["식당"], sweetDrink: false},
  {recognizeOnly: true, code: "F55", name: "토마토 파스타", aliases: [], servingG: 400, kcal: 560, carbG: 85, proteinG: 18, fatG: 15, sugarG: 12, sodiumMg: 1000, role: "main", places: ["식당"], sweetDrink: false},
  {recognizeOnly: true, code: "F56", name: "오므라이스", aliases: [], servingG: 450, kcal: 700, carbG: 95, proteinG: 20, fatG: 25, sugarG: 15, sodiumMg: 1300, role: "main", places: ["식당"], sweetDrink: false},
  {recognizeOnly: true, code: "F57", name: "카레라이스", aliases: ["카레"], servingG: 450, kcal: 650, carbG: 105, proteinG: 15, fatG: 18, sugarG: 8, sodiumMg: 1500, role: "main", places: ["식당","집"], sweetDrink: false},
  {recognizeOnly: true, code: "F58", name: "쌀국수", aliases: [], servingG: 650, kcal: 450, carbG: 75, proteinG: 22, fatG: 6, sugarG: 5, sodiumMg: 2300, role: "main", places: ["식당"], sweetDrink: false},
  {recognizeOnly: true, code: "F59", name: "마라탕", aliases: [], servingG: 600, kcal: 650, carbG: 40, proteinG: 30, fatG: 40, sugarG: 5, sodiumMg: 3000, role: "main", places: ["식당"], sweetDrink: false},
  {recognizeOnly: true, code: "F60", name: "부대찌개", aliases: [], servingG: 500, kcal: 520, carbG: 30, proteinG: 28, fatG: 30, sugarG: 5, sodiumMg: 2500, role: "main", places: ["식당"], sweetDrink: false},
  {recognizeOnly: true, code: "F61", name: "불고기 덮밥", aliases: ["불고기"], servingG: 450, kcal: 700, carbG: 100, proteinG: 28, fatG: 18, sugarG: 18, sodiumMg: 1300, role: "main", places: ["식당"], sweetDrink: false},
  {recognizeOnly: true, code: "F62", name: "떡국", aliases: [], servingG: 600, kcal: 600, carbG: 105, proteinG: 20, fatG: 10, sugarG: 3, sodiumMg: 2000, role: "main", places: ["집","식당"], sweetDrink: false},
  {recognizeOnly: true, code: "F63", name: "육개장", aliases: [], servingG: 600, kcal: 300, carbG: 15, proteinG: 25, fatG: 15, sugarG: 3, sodiumMg: 2500, role: "main", places: ["식당"], sweetDrink: false}
] as FoodItem[];

export const FOOD_BY_CODE: ReadonlyMap<string, FoodItem> = new Map(
  FOOD_CATALOG.map((f) => [f.code, f])
);

export const PORTIONS = [0.5, 1, 1.5, 2] as const;
export type Portion = (typeof PORTIONS)[number];

/** 사용자 등록 음식을 앞에 붙인 목록 (내 음식이 우선). */
export function catalogWith(extra: readonly FoodItem[] = []): readonly FoodItem[] {
  return extra.length ? [...extra, ...FOOD_CATALOG] : FOOD_CATALOG;
}

export function findFood(code: string, extra: readonly FoodItem[] = []): FoodItem | undefined {
  return extra.find((f) => f.code === code) ?? FOOD_BY_CODE.get(code);
}

/** "아침에 깍두기 조금 먹었어" → "깍두기". 못 찾은 음식 이름을 사람이 알아보게 정리한다. */
export function cleanFoodName(part: string): string {
  return part
    .replace(/(오늘|어제|아까|방금|아침|점심|저녁|야식|간식|브런치)\s*(에|으로|로|은|는)?/g, " ")
    .replace(/(편의점|식당|집|회사|학교|카페)\s*(에서|서)?/g, " ")
    .replace(/(먹었|마셨|먹음|마심|먹고\s*왔|해치웠|먹어\s*치웠)\S*/g, " ")
    .replace(/(반\s*(만|공기|그릇|개)|절반|조금|곱빼기|많이|한\s*(개|그릇|줄|잔|공기)|두\s*(개|그릇|줄|잔|공기)|\d+\s*(개|그릇|줄|잔|공기|인분|g))/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/(을|를|은|는|도|만)$/u, "")
    .trim()
    .slice(0, 30);
}

export function getFood(code: string): FoodItem | undefined {
  return FOOD_BY_CODE.get(code);
}

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, "");

/** 이름·별칭이 문장에 포함되면 가장 긴 일치 길이를 점수로 돌려준다. */
export function foodScore(food: FoodItem, text: string): number {
  const t = norm(text);
  let best = 0;
  for (const n of [food.name.replace(/\(.*\)/, ""), ...food.aliases]) {
    const k = norm(n);
    if (k && t.includes(k)) best = Math.max(best, k.length);
  }
  return best;
}

/** LLM에 줄 후보: 문장과 맞는 음식을 앞에, 나머지를 뒤에 붙여 최대 limit개. */
export function searchCandidates(text: string, limit = 30, extra: readonly FoodItem[] = []): FoodItem[] {
  const all = catalogWith(extra);
  const scored = all.map((f) => ({ f, s: foodScore(f, text) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s)
    .map((x) => x.f);
  // 내 음식은 문장과 안 맞아도 후보에 남긴다 (자주 먹는 것이라서)
  const mine = extra.filter((f) => !scored.includes(f));
  const rest = FOOD_CATALOG.filter((f) => !scored.includes(f));
  return [...scored, ...mine, ...rest].slice(0, limit + Math.min(mine.length, 20));
}

/** 검색창용: 일치하는 음식만. */
export function searchFoods(query: string, limit = 12, extra: readonly FoodItem[] = []): FoodItem[] {
  const q = query.trim();
  const all = catalogWith(extra);
  if (!q) return all.slice(0, limit);
  return all.map((f) => ({ f, s: foodScore(f, q) || (norm(f.name).includes(norm(q)) ? 1 : 0) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s)
    .slice(0, limit)
    .map((x) => x.f);
}

export interface RecognizedItem {
  code: string;
  portion: Portion;
  sure: boolean;
}

/** LLM이 실패했을 때 쓰는 규칙 기반 인식(템플릿 폴백). */
const CONNECTIVES = ["이랑", "랑", "하고", "과", "와", "이나", "나"] as const;
const FOOD_SUFFIX_I = /(볶이|구이|말이|박이|무침이)$/;
const STOP_WORDS = /^(오늘|어제|아까|방금|아침|점심|저녁|야식|간식|브런치|편의점|식당|집|회사|학교|카페|그리고|또|좀|많이|조금|반|절반|곱빼기|한|두|세|개|그릇|줄|잔|공기|인분)$/;

function matchesAnyFood(word: string, all: readonly FoodItem[]): boolean {
  const k = norm(word);
  return k.length > 0 && all.some((f) => [f.name.replace(/\(.*\)/, ""), ...f.aliases].some((n) => norm(n) === k || (k.length >= 2 && norm(n).includes(k) && k.length >= norm(n).length - 1)));
}

/**
 * 한 어절에서 연결 조사(이랑/랑/하고/과/와)를 떼어 낸다.
 * "사과"처럼 조사처럼 끝나는 음식 이름은 그대로 두고, "떡볶이랑"은 "떡볶이"(이랑 → 랑만 뗌)로 본다.
 */
export function splitConnective(word: string, all: readonly FoodItem[]): { base: string; joined: boolean } {
  if (matchesAnyFood(word, all)) return { base: word, joined: false };
  for (const c of CONNECTIVES) {
    if (!word.endsWith(c) || word.length <= c.length) continue;
    if (c === "이랑") {
      const keepI = word.slice(0, -1); // "떡볶이랑" → "떡볶이"
      const dropI = word.slice(0, -2); // "김밥이랑" → "김밥"
      if (matchesAnyFood(keepI, all)) return { base: keepI, joined: true };
      if (matchesAnyFood(dropI, all)) return { base: dropI, joined: true };
      return { base: FOOD_SUFFIX_I.test(keepI) ? keepI : dropI, joined: true };
    }
    return { base: word.slice(0, -c.length), joined: true };
  }
  return { base: word, joined: false };
}

function portionOf(seg: string): Portion {
  if (/두\s*(개|그릇|줄|공기|잔)|2\s*(개|그릇|줄|공기|잔|인분)/.test(seg)) return 2;
  if (/곱빼기|많이|1\.5/.test(seg)) return 1.5;
  if (/반\s*(만|공기|그릇|개)?|절반|조금/.test(seg)) return 0.5;
  return 1;
}

export function ruleRecognize(text: string, extra: readonly FoodItem[] = []): { items: RecognizedItem[]; unmatched: string[] } {
  const all = catalogWith(extra);
  // 1) 쉼표·줄바꿈·"그리고"로 큰 단위, 2) 어절의 연결 조사로 작은 단위(구절)를 나눈다.
  const segments: string[][] = [];
  for (const chunk of (text || "").split(/[,，+\n]|그리고/)) {
    let cur: string[] = [];
    for (const w of chunk.trim().split(/\s+/).filter(Boolean)) {
      const { base, joined } = splitConnective(w, all);
      if (base) cur.push(base);
      if (joined) {
        segments.push(cur);
        cur = [];
      }
    }
    if (cur.length) segments.push(cur);
  }

  const items: RecognizedItem[] = [];
  const unmatched: string[] = [];
  for (const words of segments) {
    const seg = words.join(" ");
    // 구절 안의 음식을 긴 이름부터 (예: "닭가슴살 샐러드" > "샐러드")
    const hits = all
      .map((f) => ({ f, s: foodScore(f, seg) }))
      .filter((x) => x.s > 0)
      .sort((a, b) => b.s - a.s);
    const taken: { f: FoodItem; s: number }[] = [];
    const usedKeys: string[] = [];
    for (const h of hits) {
      const keys = [h.f.name.replace(/\(.*\)/, ""), ...h.f.aliases].map(norm).filter((k) => k && norm(seg).includes(k));
      const key = keys.sort((a, b) => b.length - a.length)[0] ?? "";
      if (usedKeys.some((u) => u.includes(key))) continue; // 더 긴 이름에 포함된 짧은 매치는 버림
      usedKeys.push(key);
      taken.push(h);
    }
    const portion = portionOf(seg);
    taken.forEach((t, idx) => {
      // "계란말이"처럼 이름 일부만 맞으면(앞뒤로 2글자 이상 더 붙음) 확인 필요 + 직접 입력 후보
      const key = usedKeys[idx];
      const word = words.find((w) => norm(w).includes(key)) ?? key;
      const extraChars = norm(cleanFoodName(word)).length - key.length;
      const partial = extraChars >= 2;
      if (partial) {
        const nm = cleanFoodName(word);
        if (nm && !unmatched.includes(nm)) unmatched.push(nm);
      }
      if (!items.some((i) => i.code === t.f.code)) items.push({ code: t.f.code, portion, sure: t.s >= 2 && !partial });
    });
    // 매치되지 않은 낱말 → 못 찾은 음식 후보
    const rest = words
      .filter((w) => !usedKeys.some((k) => norm(w).length > 0 && (k.includes(norm(w)) || norm(w).includes(k))))
      .map((w) => cleanFoodName(w))
      .filter((w) => w && !STOP_WORDS.test(w) && !/(먹|마시|마셨|했|싶|어$|요$)/.test(w));
    if (rest.length && taken.length === 0) {
      const name = cleanFoodName(rest.join(" "));
      if (name && !unmatched.includes(name)) unmatched.push(name);
    }
  }
  return { items, unmatched };
}

export interface ItemNutrition {
  code: string;
  name: string;
  portion: number;
  grams: number;
  kcal: number;
  carbG: number;
  proteinG: number;
  fatG: number;
  sugarG: number;
  sodiumMg: number;
}

const r1 = (n: number) => Math.round(n * 10) / 10;

export function itemNutrition(code: string, portion: number, extra: readonly FoodItem[] = []): ItemNutrition {
  const f = findFood(code, extra);
  if (!f) throw new Error(`unknown_food:${code}`);
  return {
    code,
    name: f.name,
    portion,
    grams: Math.round(f.servingG * portion),
    kcal: Math.round(f.kcal * portion),
    carbG: r1(f.carbG * portion),
    proteinG: r1(f.proteinG * portion),
    fatG: r1(f.fatG * portion),
    sugarG: r1(f.sugarG * portion),
    sodiumMg: Math.round(f.sodiumMg * portion),
  };
}
