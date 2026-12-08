import { getSolarTermsByYear, lunarToSolar } from "@fullstackfamily/manseryeok";
import type { Season, SeasonDto } from "../contracts";
import { kstDateKey, now as clockNow } from "../life/clock";

interface TermMeta {
  key: string;
  season: Season;
}

const TERM_META_BY_INDEX: Record<number, TermMeta> = {
  0: { key: "ipchun", season: "spring" },       // 입춘
  1: { key: "usu", season: "spring" },          // 우수
  2: { key: "gyeongchip", season: "spring" },   // 경칩
  3: { key: "chunbun", season: "spring" },      // 춘분
  4: { key: "cheongmyeong", season: "spring" }, // 청명
  5: { key: "gogu", season: "spring" },         // 곡우
  6: { key: "ipha", season: "summer" },         // 입하
  7: { key: "soman", season: "summer" },        // 소만
  8: { key: "mangjong", season: "summer" },     // 망종
  9: { key: "haji", season: "summer" },         // 하지
  10: { key: "soseo", season: "summer" },       // 소서
  11: { key: "daeseo", season: "summer" },      // 대서
  12: { key: "ipchu", season: "autumn" },       // 입추
  13: { key: "cheoseo", season: "autumn" },     // 처서
  14: { key: "baengno", season: "autumn" },     // 백로
  15: { key: "chubun", season: "autumn" },      // 추분
  16: { key: "hallo", season: "autumn" },       // 한로
  17: { key: "sanggang", season: "autumn" },    // 상강
  18: { key: "ipdong", season: "winter" },      // 입동
  19: { key: "soseol", season: "winter" },      // 소설
  20: { key: "daeseol", season: "winter" },     // 대설
  21: { key: "dongji", season: "winter" },      // 동지
  22: { key: "sohan", season: "winter" },       // 소한
  23: { key: "daehan", season: "winter" },      // 대한
};

interface ResolvedTerm {
  key: string;
  name: string;
  season: Season;
  startsAt: string; // ISO +09:00
  ms: number;
  dateKey: string;
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function termsAroundYear(year: number): ResolvedTerm[] {
  const out: ResolvedTerm[] = [];
  for (const y of [year - 1, year, year + 1]) {
    let list: ReturnType<typeof getSolarTermsByYear> = [];
    try {
      list = getSolarTermsByYear(y);
    } catch {
      continue;
    }
    for (const t of list) {
      const meta = TERM_META_BY_INDEX[t.index] ?? { key: `term_${t.index}`, season: "spring" as Season };
      const dateKey = `${t.year}-${pad2(t.month)}-${pad2(t.day)}`;
      const startsAt = `${dateKey}T${pad2(t.hour)}:${pad2(t.minute)}:00+09:00`;
      out.push({
        key: meta.key,
        name: t.name,
        season: meta.season,
        startsAt,
        ms: Date.parse(startsAt),
        dateKey,
      });
    }
  }
  out.sort((a, b) => a.ms - b.ms);
  return out;
}

function safeLunarToSolarKey(year: number, month: number, day: number): string | null {
  try {
    const r = lunarToSolar(year, month, day, false);
    return `${r.solar.year}-${pad2(r.solar.month)}-${pad2(r.solar.day)}`;
  } catch {
    return null;
  }
}

interface HolidayMatch {
  holiday: { key: string; name: string };
  festivalId: string;
}

function resolveHoliday(dateKey: string, currentTermKey: string, currentTermDate: string): {
  holiday: SeasonDto["holiday"];
  festivalId: string | null;
} {
  const year = Number(dateKey.slice(0, 4));
  const mmdd = dateKey.slice(5);

  const checks: Array<{ target: string | null; match: HolidayMatch }> = [
    { target: `${year}-01-01`, match: { holiday: { key: "new_year", name: "새해 첫날" }, festivalId: "new_year_sunrise" } },
    { target: safeLunarToSolarKey(year, 1, 1), match: { holiday: { key: "seollal", name: "설날" }, festivalId: "seollal_kite" } },
    { target: safeLunarToSolarKey(year - 1, 12, 30), match: { holiday: { key: "seollal_eve", name: "설 전날" }, festivalId: "seollal_kite" } },
    { target: safeLunarToSolarKey(year, 1, 15), match: { holiday: { key: "daeboreum", name: "정월대보름" }, festivalId: "daeboreum_moon" } },
    { target: safeLunarToSolarKey(year, 5, 5), match: { holiday: { key: "dano", name: "단오" }, festivalId: "dano_iris" } },
    { target: safeLunarToSolarKey(year, 7, 7), match: { holiday: { key: "chilseok", name: "칠석" }, festivalId: "chilseok_milkyway" } },
    { target: safeLunarToSolarKey(year, 8, 15), match: { holiday: { key: "chuseok", name: "추석" }, festivalId: "chuseok_lanterns" } },
    { target: `${year}-12-25`, match: { holiday: { key: "christmas", name: "겨울 축제" }, festivalId: "first_snow" } },
  ];

  for (const c of checks) {
    if (c.target === dateKey) return c.match;
  }

  if (currentTermKey === "dongji" && currentTermDate === dateKey) {
    return { holiday: { key: "dongji", name: "동지" }, festivalId: "dongji_patjuk" };
  }
  if (currentTermKey === "cheongmyeong") {
    return { holiday: null, festivalId: "cherry_blossoms" };
  }
  if (currentTermKey === "daeseol") {
    return { holiday: null, festivalId: "first_snow" };
  }
  return { holiday: null, festivalId: null };
}

/** Computes current Korean 24-solar-term season, next term D-day, and holiday/festival state. */
export function getSeasonNow(at: Date = clockNow()): SeasonDto {
  const dateKey = kstDateKey(at);
  const year = Number(dateKey.slice(0, 4));
  const terms = termsAroundYear(year);
  const nowMs = at.getTime();

  let current = terms[0];
  let next = terms[terms.length - 1];
  for (let i = 0; i < terms.length; i++) {
    if (terms[i].ms <= nowMs) {
      current = terms[i];
    } else {
      next = terms[i];
      break;
    }
  }

  const nextDayNoon = Date.parse(`${next.dateKey}T12:00:00+09:00`);
  const curDayNoon = Date.parse(`${dateKey}T12:00:00+09:00`);
  const daysLeft = Math.max(0, Math.round((nextDayNoon - curDayNoon) / 86_400_000));
  const { holiday, festivalId } = resolveHoliday(dateKey, current.key, current.dateKey);

  return {
    date: dateKey,
    season: current.season,
    solarTerm: {
      key: current.key,
      name: current.name,
      startsAt: current.startsAt,
    },
    nextSolarTerm: {
      key: next.key,
      name: next.name,
      startsAt: next.startsAt,
      daysLeft,
    },
    holiday,
    festivalId,
  };
}
