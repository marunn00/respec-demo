import type { WeatherBundle } from "@/lib/apiClient";
import type { DayCell } from "./DateStrip";
import { CONDITION_LABEL, dailyRows, tempLabel } from "@/components/weather/weatherModel";

export function kstDateString(date: Date): string {
  const k = new Date(date.getTime() + 9 * 3600_000);
  return k.toISOString().slice(0, 10);
}

/** Always returns 7 KST days ending on `now`'s KST date so DateStrip stays visible for all 3 pets. */
export function buildDateStripDays(
  now: Date,
  mealWeek?: { date: string; status: "none" | "under" | "in" | "over"; waterDone: boolean }[] | null
): DayCell[] {
  const byDate = new Map((mealWeek ?? []).map((w) => [w.date, w]));
  const todayKst = kstDateString(now);
  const anchor = new Date(`${todayKst}T12:00:00+09:00`).getTime();
  const out: DayCell[] = [];
  for (let offset = -6; offset <= 0; offset += 1) {
    const d = new Date(anchor + offset * 86_400_000);
    const dateStr = kstDateString(d);
    const match = byDate.get(dateStr);
    out.push({
      date: dateStr,
      status: match?.status ?? "none",
      waterDone: match?.waterDone ?? false,
    });
  }
  return out;
}

/** Deterministic weather pet copy: `todayLine` is pet speech (반말, no emoji); `outingTip` is app chrome (해요체). */
export function buildWeatherPetCopy(
  petName: string,
  weather: WeatherBundle | null,
  now: Date
): { todayLine: string; outingTip: string; badges: string[] } {
  const w = weather?.now;
  if (!w) {
    return {
      todayLine: "아직 하늘 소식을 받아오는 중이야. 지역을 정하면 바로 알려 줄게",
      outingTip: "외출 시각과 지역을 정하면 비나 미세먼지 소식을 미리 챙겨 드려요.",
      badges: [],
    };
  }

  const today = dailyRows(weather?.forecast, now)[0];
  const rainPct = today?.rain ?? (w.precipitationMm > 0 ? 70 : 0);
  const temp = Math.round(w.temperatureC);
  const rainy = w.condition === "rain" || w.condition === "heavy_rain" || w.condition === "drizzle" || w.condition === "thunder" || rainPct >= 50;
  const snowy = w.condition === "snow";
  const badAir = w.airGrade === "나쁨" || w.airGrade === "매우나쁨";

  let todayLine = `${w.locationName} 지금 ${tempLabel(w.temperatureC)}야. `;
  if (rainy) {
    todayLine += "비가 오거나 올 것 같아, 우산 꼭 챙겨 나가";
  } else if (snowy) {
    todayLine += "눈이 내려서 길이 미끄러울 수 있어, 따뜻하게 입어";
  } else if (badAir) {
    todayLine += `공기가 ${w.airGrade} 쪽이라 마스크 챙기는 게 좋겠어`;
  } else if (temp <= 5) {
    todayLine += "바람이 차가워. 목도리나 두꺼운 겉옷 잊지 마";
  } else if (temp >= 27) {
    todayLine += "꽤 더운 날이야. 물 자주 마시면서 쉬엄쉬엄 걸어";
  } else {
    todayLine += `${CONDITION_LABEL[w.condition]} 날씨라 걷기 무난해. 잠깐 바깥 공기 마셔도 좋겠다`;
  }

  const tips: string[] = [];
  if (rainy) tips.push(`비 확률 ${rainPct}% · 접이식 우산을 챙기세요.`);
  else if (snowy) tips.push("눈 예보가 있어요. 미끄럼 주의하고 방한에 신경 쓰세요.");

  if (temp <= 5) tips.push(`현재 ${temp}° · 도톰한 겉옷과 목도리를 권해요.`);
  else if (temp <= 15) tips.push(`현재 ${temp}° · 가벼운 니트나 겉옷이 알맞아요.`);
  else if (temp >= 27) tips.push(`현재 ${temp}° · 시원한 옷차림과 수분 보충이 좋아요.`);
  else tips.push(`현재 ${temp}° · 활동하기 편한 기온이에요.`);

  if (badAir) tips.push(`미세먼지 ${w.airGrade}, 외출 시 마스크를 챙기세요.`);
  if (weather?.location?.outingTime) tips.push(`외출 예정 ${weather.location.outingTime} 전에 다시 확인해요.`);

  const badges: string[] = [`${w.locationName} ${tempLabel(w.temperatureC)}`, CONDITION_LABEL[w.condition]];
  if (today) badges.push(`${today.min} / ${today.max}`, `비 ${today.rain}%`);
  if (w.airGrade) badges.push(`미세먼지 ${w.airGrade}`);

  void petName;
  return {
    todayLine,
    outingTip: tips.join(" "),
    badges,
  };
}
