import { describe, expect, it } from "vitest";
import type { WeatherForecastDto, WeatherNowDto } from "@/lib/contracts";
import {
  conditionIcon,
  dailyRows,
  FALLBACK_CITIES,
  hourlyStrip,
  isNightAt,
  parseWeatherCard,
  roundCoord,
  searchCities,
  tempLabel,
  validOutingTime,
  weatherChip,
} from "@/components/weather/weatherModel";
import { cardFromServer } from "@/components/chat/chatModel";

const NOW = new Date("2026-12-05T05:00:00.000Z"); // 14:00 KST
const SUN = { sunrise: "2026-12-04T22:35:00.000Z", sunset: "2026-12-05T08:14:00.000Z" }; // 07:35 / 17:14 KST

const now: WeatherNowDto = {
  locationName: "서울",
  condition: "rain",
  intensity: 0.6,
  temperatureC: 8.6,
  feelsLikeC: 5.2,
  precipitationMm: 1.2,
  cloudCover: 90,
  windKmh: 12,
  isDay: true,
  sunrise: SUN.sunrise,
  sunset: SUN.sunset,
  airGrade: "보통",
  updatedAt: NOW.toISOString(),
};

describe("weather view models", () => {
  it("header chip: own icon set + rounded temp, null without data", () => {
    expect(weatherChip(now)).toEqual({ icon: "rain", temp: "9°", label: "서울 비 9°" });
    expect(weatherChip(null)).toBeNull();
    expect(conditionIcon("clear", false)).toBe("moon");
    expect(tempLabel(-0.4)).toBe("0°");
  });

  it("night follows real sunrise/sunset, falls back to 19–6 h", () => {
    expect(isNightAt(NOW, SUN)).toBe(false); // 14:00
    expect(isNightAt(new Date("2026-12-05T08:30:00.000Z"), SUN)).toBe(true); // 17:30 after sunset 17:14
    expect(isNightAt(new Date("2026-12-04T22:20:00.000Z"), SUN)).toBe(true); // 07:20 before sunrise
    expect(isNightAt(new Date("2026-12-05T09:30:00.000Z"), null)).toBe(false); // 18:30 fallback day
    expect(isNightAt(new Date("2026-12-05T10:30:00.000Z"), null)).toBe(true); // 19:30 fallback night
  });

  it("hourly strip starts now and labels hours in KST", () => {
    const forecast: WeatherForecastDto = {
      hourly: Array.from({ length: 30 }, (_, i) => ({
        at: new Date(NOW.getTime() + (i - 2) * 3600_000).toISOString(),
        temperatureC: 8 + i * 0.1,
        precipitationProbability: i * 5,
        condition: "cloudy" as const,
      })),
      daily: [],
    };
    const strip = hourlyStrip(forecast, NOW);
    expect(strip[0].hour).toBe("지금");
    expect(strip[1].hour).toBe("14시");
    expect(strip).toHaveLength(24);
    expect(strip[23].rain).toBe(100);
  });

  it("3-day rows: 오늘, 내일, weekday", () => {
    const rows = dailyRows(
      {
        hourly: [],
        daily: ["2026-12-05", "2026-12-06", "2026-12-07"].map((date) => ({
          date,
          minC: 1,
          maxC: 9.5,
          precipitationProbabilityMax: 60,
          condition: "rain" as const,
          sunrise: SUN.sunrise,
          sunset: SUN.sunset,
        })),
      },
      NOW
    );
    expect(rows.map((r) => r.label)).toEqual(["오늘", "내일", "월요일"]);
    expect(rows[0]).toMatchObject({ min: "1°", max: "10°", rain: 60, condition: "비" });
  });

  it("weather chat card parses the server card and survives odd shapes", () => {
    const card = cardFromServer({
      kind: "weather",
      locationName: "서울",
      condition: "rain",
      minC: 2,
      maxC: 9,
      rainProbability: 70,
      airGrade: "나쁨",
      tip: "우산 챙기고 얇은 패딩",
    });
    expect(card).toMatchObject({ kind: "weather", data: { condition: "rain", rainProbability: 70, airGrade: "나쁨" } });
    // W4's server card (lib/weather/petCopy WeatherCard): popMax + outfit
    const real = cardFromServer({ kind: "weather", locationName: "서울", condition: "snow", minC: -3, maxC: 2, popMax: 60, airGrade: null, outfit: "두꺼운 패딩" });
    expect(real).toMatchObject({ kind: "weather", data: { rainProbability: 60, tip: "두꺼운 패딩", airGrade: null } });
    expect(parseWeatherCard({ condition: "volcano" })).toBeNull();
  });

  it("city search, coordinate rounding and outing time", () => {
    expect(searchCities(FALLBACK_CITIES, "부").map((c) => c.name)[0]).toBe("부산");
    expect(searchCities(FALLBACK_CITIES, "").length).toBe(FALLBACK_CITIES.length);
    expect(roundCoord(37.56789)).toBe(37.6);
    expect(validOutingTime("08:30")).toBe(true);
    expect(validOutingTime("24:00")).toBe(false);
  });
});
