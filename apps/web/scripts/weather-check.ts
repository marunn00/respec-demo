/**
 * Live check of the Open-Meteo provider for one city (no DB, no user data).
 *   npx tsx scripts/weather-check.ts [도시]
 */
import { findCity } from "../src/lib/weather/cities";
import { airGrade, conditionKo, outfitFor } from "../src/lib/weather/mapping";
import { createOpenMeteoProvider } from "../src/lib/weather/openMeteo";

async function main() {
  const city = findCity(process.argv[2] ?? "서울") ?? findCity("서울")!;
  const cell = { lat: Math.round(city.lat * 10) / 10, lon: Math.round(city.lon * 10) / 10 };
  const t0 = Date.now();
  const b = await createOpenMeteoProvider().fetchBundle(cell);
  const today = b.daily[0];
  console.log(`${city.name} (${cell.lat}, ${cell.lon}) in ${Date.now() - t0} ms`);
  console.log(`now: ${conditionKo(b.current.condition)} ${b.current.temperatureC}°C (feels ${b.current.feelsLikeC}), cloud ${b.current.cloudCover}%, intensity ${b.current.intensity}, day=${b.current.isDay}`);
  console.log(`today: ${today?.minC}~${today?.maxC}°C, rain max ${today?.precipitationProbabilityMax}%, sun ${today?.sunrise} → ${today?.sunset}`);
  console.log(`air: PM10 ${b.air.pm10}, PM2.5 ${b.air.pm25} → ${airGrade(b.air.pm10, b.air.pm25)}`);
  console.log(`outfit: ${today ? outfitFor(today.minC, today.maxC) : "-"}; hourly points: ${b.hourly.length}, days: ${b.daily.length}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
