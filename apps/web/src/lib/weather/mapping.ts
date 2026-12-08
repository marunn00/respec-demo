/** Pure weather mappings: WMO code → condition, intensity, Korean air grade, outfit tips. */
import type { AirGrade, WeatherCondition } from "../contracts";

/** WMO weather interpretation codes (Open-Meteo `weather_code`). */
export function wmoToCondition(code: number): WeatherCondition {
  if (code === 0 || code === 1) return "clear";
  if (code === 2) return "partly_cloudy";
  if (code === 3) return "cloudy";
  if (code === 45 || code === 48) return "fog";
  if ([51, 53, 55, 56, 57].includes(code)) return "drizzle";
  if ([61, 63, 66, 80, 81].includes(code)) return "rain";
  if ([65, 67, 82].includes(code)) return "heavy_rain";
  if ([71, 73, 75, 77, 85, 86].includes(code)) return "snow";
  if ([95, 96, 99].includes(code)) return "thunder";
  return "cloudy";
}

/** 0..1 rendering strength from precipitation (mm/h) or cloud cover (%). */
export function intensityFor(condition: WeatherCondition, precipitationMm: number, cloudCover: number): number {
  const clamp = (v: number) => Math.round(Math.max(0, Math.min(1, v)) * 100) / 100;
  switch (condition) {
    case "drizzle":
      return clamp(0.2 + precipitationMm / 4);
    case "rain":
      return clamp(0.35 + precipitationMm / 10);
    case "heavy_rain":
      return clamp(Math.max(0.7, precipitationMm / 15));
    case "snow":
      return clamp(0.3 + precipitationMm / 6);
    case "thunder":
      return clamp(Math.max(0.8, precipitationMm / 15));
    case "fog":
      return 0.6;
    default:
      return clamp(cloudCover / 100);
  }
}

export const WET_CONDITIONS: ReadonlySet<WeatherCondition> = new Set(["drizzle", "rain", "heavy_rain", "snow", "thunder"]);
/** Weather that keeps pets indoors (drizzle is still fine for a stroll). */
export const INDOOR_CONDITIONS: ReadonlySet<WeatherCondition> = new Set(["rain", "heavy_rain", "snow", "thunder"]);

const AIR_RANK: AirGrade[] = ["좋음", "보통", "나쁨", "매우나쁨"];

/** 한국 환경부 미세먼지 등급. PM10: ≤30/≤80/≤150, PM2.5: ≤15/≤35/≤75. The worse of the two wins. */
export function airGrade(pm10: number | null | undefined, pm25: number | null | undefined): AirGrade | null {
  const g10 = typeof pm10 === "number" ? (pm10 <= 30 ? 0 : pm10 <= 80 ? 1 : pm10 <= 150 ? 2 : 3) : -1;
  const g25 = typeof pm25 === "number" ? (pm25 <= 15 ? 0 : pm25 <= 35 ? 1 : pm25 <= 75 ? 2 : 3) : -1;
  const g = Math.max(g10, g25);
  return g < 0 ? null : AIR_RANK[g];
}

export function airIsBad(grade: AirGrade | null | undefined): boolean {
  return grade === "나쁨" || grade === "매우나쁨";
}

/** Deterministic 옷차림 tip (반말) by the day's average temperature. */
export function outfitFor(minC: number, maxC: number): string {
  const avg = (minC + maxC) / 2;
  if (avg >= 28) return "반팔이랑 반바지면 충분해";
  if (avg >= 23) return "반팔에 얇은 셔츠 하나 챙기자";
  if (avg >= 20) return "얇은 가디건이나 긴팔이 딱이야";
  if (avg >= 17) return "얇은 니트나 맨투맨 입자";
  if (avg >= 12) return "자켓이나 가디건 걸치고 나가";
  if (avg >= 9) return "트렌치코트나 야상이 좋겠어";
  if (avg >= 5) return "코트에 니트 꼭 챙겨";
  return "패딩이랑 목도리로 꽁꽁 싸매";
}

const CONDITION_KO: Record<WeatherCondition, string> = {
  clear: "맑음",
  partly_cloudy: "구름 조금",
  cloudy: "흐림",
  fog: "안개",
  drizzle: "이슬비",
  rain: "비",
  heavy_rain: "강한 비",
  snow: "눈",
  thunder: "뇌우",
};

export function conditionKo(c: WeatherCondition): string {
  return CONDITION_KO[c];
}
