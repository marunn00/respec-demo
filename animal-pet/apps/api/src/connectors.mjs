import { fetchJsonWithTimeout } from "../../../../packages/pet-workframe/src/index.mjs";
import { ANIMAL_TUNING } from "../../../packages/pet-domain/src/index.mjs";

/**
 * 구/시 단위 근사 좌표만 사용해 개인 집 주소 노출을 차단한다.
 */
export const DISTRICT_COORDS = Object.freeze({
  "서울 강남구": { lat: 37.5172, lon: 127.0473 },
  "서울 마포구": { lat: 37.5663, lon: 126.9019 },
  "서울 송파구": { lat: 37.5145, lon: 127.1059 },
  "경기 성남시": { lat: 37.4201, lon: 127.1262 },
  "부산 해운대구": { lat: 35.1631, lon: 129.1635 },
  "대구 수성구": { lat: 35.8582, lon: 128.6306 },
  "인천 연수구": { lat: 37.4102, lon: 126.6783 },
  "대전 유성구": { lat: 36.3623, lon: 127.3562 },
  "광주 서구": { lat: 35.1520, lon: 126.8895 },
});

export function resolveDistrictCoords(region) {
  const key = String(region ?? "서울 강남구").trim();
  return { region: DISTRICT_COORDS[key] ? key : "서울 강남구", ...(DISTRICT_COORDS[key] ?? DISTRICT_COORDS["서울 강남구"]) };
}

/**
 * Open-Meteo 무키 기상 API (3초 하드 타임아웃, 실패 시 오프라인 안전 기본값 반환).
 */
export async function fetchDistrictWeather(
  region,
  { timeoutMs = ANIMAL_TUNING.CONNECTOR_TIMEOUT_MS, fetchImpl = globalThis.fetch, lookup } = {},
) {
  const loc = resolveDistrictCoords(region);
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${loc.lat}&longitude=${loc.lon}` +
    `&current=temperature_2m,precipitation,wind_speed_10m,uv_index&timezone=Asia%2FSeoul`;
  try {
    const data = await fetchJsonWithTimeout(url, { timeoutMs, fetchImpl, lookup });
    const cur = data?.current ?? {};
    return {
      source: "open-meteo",
      region: loc.region,
      tempC: Number.isFinite(Number(cur.temperature_2m)) ? Number(cur.temperature_2m) : 20,
      precipMm: Number.isFinite(Number(cur.precipitation)) ? Number(cur.precipitation) : 0,
      windKmh: Number.isFinite(Number(cur.wind_speed_10m)) ? Number(cur.wind_speed_10m) : 8,
      uvIndex: Number.isFinite(Number(cur.uv_index)) ? Number(cur.uv_index) : 3,
      pm25: 18,
    };
  } catch {
    return {
      source: "offline_fallback",
      region: loc.region,
      tempC: 21,
      precipMm: 0,
      windKmh: 7,
      uvIndex: 3,
      pm25: 18,
      note: "실시간 기상 연결이 지연되어 기본 쾌적 기준으로 표시해요. 나가기 전 바깥 날씨를 함께 확인해 주세요.",
    };
  }
}

/**
 * OpenStreetMap Overpass API 반경 3km 동물병원 검색 (3초 하드 타임아웃, 실패 시 지도 링크 폴백).
 */
export async function fetchNearbyVetClinics(
  region,
  { radiusM = ANIMAL_TUNING.CLINIC_RADIUS_M, timeoutMs = ANIMAL_TUNING.CONNECTOR_TIMEOUT_MS, fetchImpl = globalThis.fetch, lookup } = {},
) {
  const loc = resolveDistrictCoords(region);
  const fallbackLinks = {
    naverMap: `https://map.naver.com/p/search/${encodeURIComponent(`${loc.region} 24시 동물병원`)}`,
    kakaoMap: `https://map.kakao.com/?q=${encodeURIComponent(`${loc.region} 24시 동물병원`)}`,
  };
  const query = `[out:json][timeout:3];(node["amenity"="veterinary"](around:${radiusM},${loc.lat},${loc.lon});way["amenity"="veterinary"](around:${radiusM},${loc.lat},${loc.lon}););out center 6;`;
  try {
    const data = await fetchJsonWithTimeout("https://overpass-api.de/api/interpreter", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: `data=${encodeURIComponent(query)}`,
      timeoutMs,
      fetchImpl,
      lookup,
    });
    const clinics = (data?.elements ?? [])
      .map((el) => ({
        name: el.tags?.name || el.tags?.["name:ko"] || "주변 동물병원",
        phone: el.tags?.phone || el.tags?.["contact:phone"] || null,
        openingHours: el.tags?.opening_hours || null,
        lat: el.lat ?? el.center?.lat ?? loc.lat,
        lon: el.lon ?? el.center?.lon ?? loc.lon,
      }))
      .slice(0, 5);
    return { source: "osm-overpass", region: loc.region, radiusM, clinics, mapLinks: fallbackLinks };
  } catch {
    return {
      source: "offline_fallback",
      region: loc.region,
      radiusM,
      clinics: [],
      mapLinks: fallbackLinks,
      note: "병원 목록 자동 조회가 지연되었어요. 아래 지도 버튼으로 24시 동물병원을 바로 열어 주세요.",
    };
  }
}
