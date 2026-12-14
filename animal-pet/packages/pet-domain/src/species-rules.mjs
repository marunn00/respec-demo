import { ANIMAL_TUNING } from "./tuning.mjs";

export const DOG_CARE_ACTIONS = Object.freeze([
  { id: "walk", label: "산책 기록", primary: true },
  { id: "meal", label: "식사 기록", primary: true },
  { id: "bowel", label: "배변 기록", primary: true },
  { id: "brushing", label: "양치 기록", primary: false },
]);

export const CAT_CARE_ACTIONS = Object.freeze([
  { id: "water", label: "음수 기록", primary: true },
  { id: "litterbox", label: "화장실 기록", primary: true },
  { id: "hunting_play", label: "사냥놀이 기록", primary: true },
  { id: "grooming", label: "빗질 기록", primary: false },
]);

export const AAFP_PILLARS = Object.freeze([
  { id: "hide", label: "안전한 은신처", detail: "숨숨집이나 높은 자리가 항상 비어 있나요?" },
  { id: "resources", label: "분리된 자원", detail: "밥그릇, 물그릇, 화장실, 잠자리를 서로 떨어뜨렸나요?" },
  { id: "hunt", label: "사냥놀이", detail: "사냥, 잡기, 식사, 그루밍, 잠으로 이어지는 짧은 놀이가 있나요?" },
  { id: "predict", label: "예측 가능한 교감", detail: "부르기 전에 다가가 만지지 않고, 거절하면 멈추나요?" },
  { id: "scent", label: "후각 존중", detail: "무향 모래를 쓰고, 낯선 향으로 집을 덮지 않았나요?" },
]);

const NOSEWORK = Object.freeze({
  title: "실내 10분 노즈워크",
  minutes: 10,
  steps: [
    "종이컵 세 개 중 하나에만 간식을 숨깁니다.",
    "아이가 코로 찾게 두고, 찾으면 바로 먹게 합니다.",
    "10분이 지나면 물그릇을 확인하고 놀이를 끝냅니다.",
  ],
});

export function listCareActions(species) {
  const rows = species === "cat" ? CAT_CARE_ACTIONS : DOG_CARE_ACTIONS;
  return rows.map((row) => ({ ...row }));
}

export function primaryCareActions(species) {
  return listCareActions(species).filter((row) => row.primary);
}

export function derMultiplier({ species, neutered, ageStage, activityLevel }) {
  const neut = Boolean(neutered);
  const act = activityLevel === "low" || activityLevel === "high" ? activityLevel : "normal";
  if (species === "cat") {
    if (ageStage === "baby") return 2.5;
    if (ageStage === "senior") return neut ? 1.1 : 1.2;
    if (act === "low") return neut ? 1.0 : 1.2;
    if (act === "high") return neut ? 1.4 : 1.6;
    return neut ? 1.2 : 1.4;
  }
  if (ageStage === "baby") return 3.0;
  if (ageStage === "senior") return neut ? 1.4 : 1.6;
  if (act === "low") return neut ? 1.4 : 1.6;
  if (act === "high") return neut ? 2.0 : 2.5;
  return neut ? 1.6 : 1.8;
}

export function calculateFeedingAndWater({
  species,
  weightKg,
  neutered = false,
  ageStage = "adult",
  activityLevel = "normal",
} = {}) {
  const weight = Number(weightKg);
  if (!Number.isFinite(weight) || weight <= 0 || weight > 120) {
    return { ok: false, code: "WEIGHT_REQUIRED" };
  }
  const sp = species === "cat" ? "cat" : "dog";
  const rer = 70 * weight ** 0.75;
  const multiplier = derMultiplier({ species: sp, neutered, ageStage, activityLevel });
  const der = rer * multiplier;
  const treatCapKcal = der * ANIMAL_TUNING.TREAT_CAP_RATIO;
  const water =
    sp === "cat"
      ? {
          minMl: weight * ANIMAL_TUNING.CAT_WATER_ML_PER_KG_MIN,
          maxMl: weight * ANIMAL_TUNING.CAT_WATER_ML_PER_KG_MAX,
          targetMl: weight * 50,
        }
      : { minMl: null, maxMl: null, targetMl: null, note: "깨끗한 물을 늘 두세요. 고양이 40~60ml 기준은 쓰지 않습니다." };
  return {
    ok: true,
    species: sp,
    weightKg: weight,
    rer,
    multiplier,
    der,
    treatCapKcal,
    treatCapRatio: ANIMAL_TUNING.TREAT_CAP_RATIO,
    water,
    bcsChecks: [
      "갈비뼈를 살며시 누르면 뼈가 만져지나요?",
      "위에서 보면 허리 라인이 들어가 있나요?",
      "옆에서 보면 배가 살짝 들려 있나요?",
    ],
    notice: "이 값은 처방식이 아닙니다. 사료 포장의 열량과 함께 수의사 상담에 쓰세요.",
  };
}

function skyOf({ tempC, precipMm, pm25 }) {
  if (precipMm >= 1 && tempC <= 0) return "snow";
  if (precipMm >= 1) return "rain";
  if (pm25 >= ANIMAL_TUNING.WALK_PM25_YELLOW) return "dust";
  if (tempC >= ANIMAL_TUNING.WALK_HEAT_C) return "hot";
  if (tempC <= ANIMAL_TUNING.WALK_COLD_C) return "snow";
  return "clear";
}

export function evaluateWalkSafety(
  {
    tempC = 20,
    precipMm = 0,
    windKmh = 0,
    uvIndex = 0,
    pm25 = 0,
    brachycephalic = false,
    ageStage = "adult",
  } = {},
  tuning = ANIMAL_TUNING,
) {
  const reasons = [];
  let level = "green";
  const raise = (next, reason) => {
    reasons.push(reason);
    if (next === "red" || level === "green") level = next;
    if (next === "red") level = "red";
  };
  const heatLine = brachycephalic ? tuning.WALK_HEAT_BRACHY_C : tuning.WALK_HEAT_C;
  if (tempC >= tuning.WALK_HEAT_C) {
    raise("red", `기온 ${tempC}도는 바닥이 뜨거울 수 있어요.`);
  } else if (brachycephalic && tempC >= tuning.WALK_HEAT_BRACHY_C) {
    raise("yellow", `단두종은 ${tuning.WALK_HEAT_BRACHY_C}도부터 더위에 주의해요.`);
  }
  if (tempC <= tuning.WALK_COLD_RED_C) raise("red", "영하로 많이 내려가 밖에 오래 있기 어려워요.");
  else if (tempC <= tuning.WALK_COLD_C) raise("yellow", "0도 아래라 산책 시간을 짧게 잡는 편이 안전해요.");
  if (precipMm >= tuning.WALK_RAIN_RED_MM) raise("red", "비가 많아 미끄럽고 체온이 떨어지기 쉬워요.");
  else if (precipMm >= tuning.WALK_RAIN_YELLOW_MM) raise("yellow", "비가 와요. 젖은 채 오래 두지 마세요.");
  if (uvIndex >= tuning.WALK_UV_RED) raise("red", "자외선이 매우 높아요.");
  else if (uvIndex >= tuning.WALK_UV_YELLOW) raise("yellow", "자외선이 높아요. 그늘과 짧은 시간이 좋아요.");
  if (pm25 >= tuning.WALK_PM25_RED) raise("red", "먼지가 매우 나빠 실내가 더 안전해요.");
  else if (pm25 >= tuning.WALK_PM25_YELLOW) raise("yellow", "먼지가 나빠요. 코를 많이 쓰는 산책은 미루세요.");
  if (windKmh >= tuning.WALK_WIND_YELLOW_KMH) raise("yellow", "바람이 강해요.");
  if (ageStage === "senior" && level === "yellow" && (tempC >= heatLine || tempC <= tuning.WALK_COLD_C)) {
    reasons.push("노령견은 같은 날씨도 더 부담될 수 있어요.");
  }
  const headline =
    level === "red"
      ? "지금은 바깥 산책보다 실내 10분 놀이가 안전해요."
      : level === "yellow"
        ? "나간다 해도 짧게, 불편하면 바로 실내로 돌아오세요."
        : "산책하기 무난한 날씨예요. 발바닥과 숨소리를 보면서 가세요.";
  return {
    level,
    headline,
    reasons,
    heatLineC: heatLine,
    brachycephalic: Boolean(brachycephalic),
    sky: skyOf({ tempC, precipMm, pm25 }),
    indoorAlternative: NOSEWORK,
    inputs: { tempC, precipMm, windKmh, uvIndex, pm25, brachycephalic: Boolean(brachycephalic), ageStage },
  };
}
