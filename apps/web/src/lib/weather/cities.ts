/**
 * Curated Korean cities / 시군 with coordinates (city hall area). We deliberately do not use a
 * geocoding API: Open-Meteo's geocoder mis-resolves many Korean names.
 */
export interface KoreanCity {
  name: string;
  lat: number;
  lon: number;
}

export const KOREAN_CITIES: readonly KoreanCity[] = [
  { name: "서울", lat: 37.5665, lon: 126.978 },
  { name: "부산", lat: 35.1796, lon: 129.0756 },
  { name: "인천", lat: 37.4563, lon: 126.7052 },
  { name: "대구", lat: 35.8714, lon: 128.6014 },
  { name: "대전", lat: 36.3504, lon: 127.3845 },
  { name: "광주", lat: 35.1595, lon: 126.8526 },
  { name: "울산", lat: 35.5384, lon: 129.3114 },
  { name: "세종", lat: 36.48, lon: 127.289 },
  { name: "수원", lat: 37.2636, lon: 127.0286 },
  { name: "성남", lat: 37.42, lon: 127.1267 },
  { name: "고양", lat: 37.6584, lon: 126.832 },
  { name: "용인", lat: 37.2411, lon: 127.1776 },
  { name: "창원", lat: 35.2279, lon: 128.6811 },
  { name: "청주", lat: 36.6424, lon: 127.489 },
  { name: "전주", lat: 35.8242, lon: 127.148 },
  { name: "천안", lat: 36.8151, lon: 127.1139 },
  { name: "포항", lat: 36.019, lon: 129.3435 },
  { name: "제주", lat: 33.4996, lon: 126.5312 },
  { name: "서귀포", lat: 33.2541, lon: 126.56 },
  { name: "강릉", lat: 37.7519, lon: 128.8761 },
  { name: "춘천", lat: 37.8813, lon: 127.7298 },
  { name: "원주", lat: 37.3422, lon: 127.9202 },
  { name: "김해", lat: 35.2285, lon: 128.8894 },
  { name: "안산", lat: 37.3219, lon: 126.8309 },
  { name: "안양", lat: 37.3943, lon: 126.9568 },
  { name: "남양주", lat: 37.636, lon: 127.2165 },
  { name: "화성", lat: 37.1995, lon: 126.8312 },
  { name: "평택", lat: 36.9921, lon: 127.1129 },
  { name: "의정부", lat: 37.7381, lon: 127.0337 },
  { name: "파주", lat: 37.7599, lon: 126.7802 },
  { name: "구미", lat: 36.1195, lon: 128.3446 },
  { name: "진주", lat: 35.18, lon: 128.1076 },
  { name: "목포", lat: 34.8118, lon: 126.3922 },
  { name: "여수", lat: 34.7604, lon: 127.6622 },
  { name: "순천", lat: 34.9507, lon: 127.4872 },
  { name: "경주", lat: 35.8562, lon: 129.2247 },
  { name: "안동", lat: 36.5684, lon: 128.7294 },
  { name: "군산", lat: 35.9676, lon: 126.7369 },
  { name: "속초", lat: 38.207, lon: 128.5918 },
  { name: "통영", lat: 34.8544, lon: 128.4332 },
];

export function findCity(name: string): KoreanCity | null {
  const n = name.trim().replace(/(특별시|광역시|특별자치시|특별자치도|시|군)$/, "");
  return KOREAN_CITIES.find((c) => c.name === n) ?? null;
}

/** Nearest curated city for a device position (used as the display name). */
export function nearestCity(lat: number, lon: number): KoreanCity {
  let best = KOREAN_CITIES[0];
  let bestD = Infinity;
  for (const c of KOREAN_CITIES) {
    const d = (c.lat - lat) ** 2 + ((c.lon - lon) * Math.cos((lat * Math.PI) / 180)) ** 2;
    if (d < bestD) {
      bestD = d;
      best = c;
    }
  }
  return best;
}
