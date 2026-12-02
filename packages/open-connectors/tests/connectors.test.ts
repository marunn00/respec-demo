import { describe, expect, it } from "vitest";
import {
  buildEmergencyVetMapUrl,
  fetchNeisAcademicSchedule,
  fetchOpenMeteoWalkWeather,
  probeActivityWatch,
  probeAnkiConnect,
  queryNearbyPetPlaces,
  readMacCalendarUpcoming,
} from "../src/index";

describe("open-connectors", () => {
  it("parses Open-Meteo response and falls back cleanly on network error", async () => {
    const okRes = await fetchOpenMeteoWalkWeather({
      fetchImpl: (async () =>
        new Response(
          JSON.stringify({
            current: {
              time: "2026-12-02T14:00",
              temperature_2m: 31.5,
              apparent_temperature: 34.0,
              precipitation: 0,
              wind_speed_10m: 6,
            },
            hourly: { uv_index: Array(24).fill(8.5) },
          }),
          { status: 200 }
        )) as typeof fetch,
    });
    expect(okRes.available).toBe(true);
    expect(okRes.source).toBe("open-meteo");
    expect(okRes.weather.temperatureC).toBe(31.5);
    expect(okRes.weather.uvIndex).toBe(8.5);

    const failRes = await fetchOpenMeteoWalkWeather({
      fetchImpl: (async () => {
        throw new Error("offline");
      }) as typeof fetch,
    });
    expect(failRes.available).toBe(false);
    expect(failRes.source).toBe("fallback");
    expect(failRes.weather.temperatureC).toBe(18);
  });

  it("queries OSM Overpass vet clinics and always exposes fallback map URL", async () => {
    const okRes = await queryNearbyPetPlaces({
      latitude: 37.5665,
      longitude: 126.978,
      kind: "veterinary",
      fetchImpl: (async () =>
        new Response(
          JSON.stringify({
            elements: [
              {
                id: 101,
                lat: 37.567,
                lon: 126.979,
                tags: { "name:ko": "행복24시동물병원", phone: "02-1234-5678" },
              },
            ],
          }),
          { status: 200 }
        )) as typeof fetch,
    });
    expect(okRes.available).toBe(true);
    expect(okRes.places[0].name).toBe("행복24시동물병원");
    expect(okRes.places[0].phone).toBe("02-1234-5678");
    expect(buildEmergencyVetMapUrl(37.5665, 126.978)).toContain("openstreetmap.org");
  });

  it("probes local ActivityWatch and AnkiConnect without throwing when unavailable", async () => {
    const awOk = await probeActivityWatch({
      fetchImpl: (async () =>
        new Response(JSON.stringify({ hostname: "macbook", version: "0.13" }), { status: 200 })) as typeof fetch,
    });
    expect(awOk.available).toBe(true);
    expect(awOk.hostname).toBe("macbook");

    const ankiOk = await probeAnkiConnect({
      fetchImpl: (async () =>
        new Response(JSON.stringify({ result: 42, error: null }), { status: 200 })) as typeof fetch,
    });
    expect(ankiOk.available).toBe(true);
    expect(ankiOk.reviewedToday).toBe(42);

    const ankiDown = await probeAnkiConnect({
      fetchImpl: (async () => {
        throw new Error("ECONNREFUSED");
      }) as typeof fetch,
    });
    expect(ankiDown.available).toBe(false);
  });

  it("returns unsupported_os cleanly for macCalendar on non-darwin", async () => {
    const res = await readMacCalendarUpcoming({ platform: "linux" });
    expect(res.supported).toBe(false);
    expect(res.status).toBe("unsupported_os");
  });

  it("extracts NEIS exam dates when configured and handles missing key cleanly", async () => {
    const unconfigured = await fetchNeisAcademicSchedule({
      fromYmd: "2026-12-01",
      toYmd: "2026-12-31",
    });
    expect(unconfigured.configured).toBe(false);

    const ok = await fetchNeisAcademicSchedule({
      apiKey: "test-key",
      officeCode: "B10",
      schoolCode: "7010057",
      fromYmd: "2026-12-01",
      toYmd: "2026-12-31",
      fetchImpl: (async () =>
        new Response(
          JSON.stringify({
            SchoolSchedule: [
              { head: [] },
              {
                row: [
                  { AA_YMD: "20261214", EVENT_NM: "2학기 기말고사" },
                  { AA_YMD: "20261230", EVENT_NM: "겨울방학식" },
                ],
              },
            ],
          }),
          { status: 200 }
        )) as typeof fetch,
    });
    expect(ok.available).toBe(true);
    expect(ok.examDates).toEqual(["2026-12-14"]);
    expect(ok.events[1].isVacation).toBe(true);
  });
});
