import type { RoutineProposal } from "@respec/feature-contract";
import type { DogAge, DogSize } from "./speciesRules";

export interface WalkWeatherInput {
  temperatureC: number;
  apparentTempC?: number;
  precipitationMm?: number;
  windSpeedKmh?: number;
  uvIndex?: number;
  pm25?: number;
  observedAt?: string;
}

export type WalkSafetyLevel = "safe" | "caution" | "indoor_recommended";

export interface WalkSafetyReport {
  level: WalkSafetyLevel;
  score: number;
  asphaltBurnRisk: boolean;
  coldRisk: boolean;
  reasons: string[];
  guidance: string;
  recommendedDurationMin: number;
  indoorAlternative?: RoutineProposal;
}

const INDOOR_NOSEWORK: RoutineProposal = {
  title: "실내 노즈워크·터그 놀이 15분",
  schedule: "오늘 산책 대신",
  difficulty: 1,
  durationMin: 15,
};

/**
 * Deterministic outdoor walk safety evaluator for dogs (cats always stay indoor).
 * Weather data comes from Open-Meteo or local override; no LLM estimation is used.
 */
export function evaluateWalkSafety(
  weather: WalkWeatherInput,
  opts?: {
    species?: "dog" | "cat" | "none";
    dogSize?: DogSize;
    dogAge?: DogAge;
  }
): WalkSafetyReport {
  if (opts?.species === "cat") {
    return {
      level: "indoor_recommended",
      score: 100,
      asphaltBurnRisk: false,
      coldRisk: false,
      reasons: ["고양이는 안전한 실내 놀이 환경이 기본이에요."],
      guidance: "외출 산책 대신 실내에서 10분 사냥 놀이와 창가 구경으로 에너지를 풀어 주세요.",
      recommendedDurationMin: 10,
      indoorAlternative: {
        title: "실내 낚싯대 사냥 놀이 10분",
        schedule: "오늘 저녁",
        difficulty: 1,
        durationMin: 10,
      },
    };
  }

  const temp = weather.temperatureC;
  const apparent = weather.apparentTempC ?? temp;
  const rain = weather.precipitationMm ?? 0;
  const wind = weather.windSpeedKmh ?? 0;
  const uv = weather.uvIndex ?? 0;
  const pm25 = weather.pm25 ?? 0;

  const isSensitive =
    opts?.dogSize === "small" || opts?.dogAge === "puppy" || opts?.dogAge === "senior";

  let score = 100;
  const reasons: string[] = [];

  const asphaltBurnRisk = temp >= 28 || (temp >= 25 && uv >= 8);
  const coldRisk = apparent <= 0 || (isSensitive && apparent <= 4);

  if (temp >= 31 || apparent >= 33) {
    score -= 60;
    reasons.push(`폭염·노면 화상 위험(기온 ${temp.toFixed(1)}°C): 아스팔트 표면이 매우 뜨거워요.`);
  } else if (asphaltBurnRisk) {
    score -= 35;
    reasons.push(`더위·아스팔트 주의(기온 ${temp.toFixed(1)}°C, UV ${uv.toFixed(1)}): 해 진 뒤 산책하거나 손등으로 바닥 온도를 확인하세요.`);
  }

  if (apparent <= -5) {
    score -= 55;
    reasons.push(`한파 경보 수준(체감 ${apparent.toFixed(1)}°C): 저체온·발바닥 동상 위험이 있어요.`);
  } else if (coldRisk) {
    score -= 30;
    reasons.push(`추위 주의(체감 ${apparent.toFixed(1)}°C): 방한복을 챙기고 짧게 산책하세요.`);
  }

  if (rain >= 5) {
    score -= 45;
    reasons.push(`강한 비(${rain.toFixed(1)}mm/h): 미끄럼과 체온 저하 위험이 커요.`);
  } else if (rain >= 1) {
    score -= 20;
    reasons.push(`비 내림(${rain.toFixed(1)}mm/h): 우비를 챙기고 산책 후 발 사이를 완전히 말려 주세요.`);
  }

  if (pm25 >= 76) {
    score -= 50;
    reasons.push(`초미세먼지 매우 나쁨(PM2.5 ${Math.round(pm25)}): 호흡기 보호를 위해 실내 놀이를 권장해요.`);
  } else if (pm25 >= 36) {
    score -= 25;
    reasons.push(`초미세먼지 나쁨(PM2.5 ${Math.round(pm25)}): 산책 시간을 줄이고 귀가 후 발·털을 닦아 주세요.`);
  }

  if (wind >= 40) {
    score -= 25;
    reasons.push(`강풍(${Math.round(wind)}km/h): 낙하물과 눈 자극에 주의하세요.`);
  }

  score = Math.max(0, Math.min(100, score));

  if (score < 50) {
    return {
      level: "indoor_recommended",
      score,
      asphaltBurnRisk,
      coldRisk,
      reasons,
      guidance: "지금은 야외 산책보다 실내 노즈워크·터그 놀이로 에너지를 풀어 주는 게 안전해요. 배변만 필요하다면 5분 이내로 짧게 다녀오세요.",
      recommendedDurationMin: 5,
      indoorAlternative: { ...INDOOR_NOSEWORK },
    };
  }

  if (score < 80) {
    return {
      level: "caution",
      score,
      asphaltBurnRisk,
      coldRisk,
      reasons,
      guidance: "산책은 가능하지만 환경 조건에 주의가 필요해요. 물을 챙기고 15~20분 내외로 컨디션을 보며 조절해 주세요.",
      recommendedDurationMin: 20,
      indoorAlternative: { ...INDOOR_NOSEWORK },
    };
  }

  return {
    level: "safe",
    score,
    asphaltBurnRisk: false,
    coldRisk: false,
    reasons: reasons.length > 0 ? reasons : [`산책하기 쾌적한 날씨예요(기온 ${temp.toFixed(1)}°C).`],
    guidance: "산책하기 좋은 컨디션이에요! 물과 배변 봉투를 챙겨 여유롭게 다녀오세요.",
    recommendedDurationMin: isSensitive ? 25 : 35,
  };
}
