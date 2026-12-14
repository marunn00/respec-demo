/**
 * 2025~2028 한국 법정공휴일.
 * 설·추석의 토요일 겹침은 대체공휴일 대상이 아니고, 일요일 겹침만 대상이다.
 * 삼일절·광복절·개천절·한글날·어린이날·부처님오신날·성탄절은 토·일 겹침이 대상이다.
 * 신정·현충일은 대체 대상이 아니다.
 * 노동절은 2026-05-01부터, 제헌절은 2026-07-17부터 공휴일로 넣었다.
 * 음력 날짜는 공개 월력(2025년 실제 달력, 2026~2028 공개 휴일표)의 양력 환산이다.
 */

const WEEKEND_OR_OVERLAP = new Set([
  "삼일절",
  "광복절",
  "개천절",
  "한글날",
  "어린이날",
  "부처님오신날",
  "성탄절",
  "노동절",
  "제헌절",
]);

const SUNDAY_CLUSTER = new Set(["설날", "설날 연휴", "추석", "추석 연휴"]);

const LUNAR = {
  2025: { seollal: "2025-01-29", chuseok: "2025-10-06", buddha: "2025-05-05" },
  2026: { seollal: "2026-02-17", chuseok: "2026-09-25", buddha: "2026-05-24" },
  2027: { seollal: "2027-02-07", chuseok: "2027-09-15", buddha: "2027-05-13" },
  2028: { seollal: "2028-01-26", chuseok: "2028-10-03", buddha: "2028-05-05" },
};

const EXTRA = {
  "2025-01-27": "임시공휴일",
  "2025-06-03": "대통령선거일",
  "2026-06-03": "전국동시지방선거일",
};

function pad(n) {
  return String(n).padStart(2, "0");
}

function toDateStr(y, m, d) {
  return `${y}-${pad(m)}-${pad(d)}`;
}

export function weekdayOf(dateStr) {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function addDays(dateStr, days) {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return toDateStr(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

function addName(map, dateStr, name) {
  if (!dateStr || !name) return;
  const list = map.get(dateStr) ?? [];
  if (!list.includes(name)) list.push(name);
  map.set(dateStr, list);
}

function buildBase() {
  const map = new Map();
  for (const year of [2025, 2026, 2027, 2028]) {
    addName(map, `${year}-01-01`, "신정");
    addName(map, `${year}-03-01`, "삼일절");
    addName(map, `${year}-05-05`, "어린이날");
    addName(map, `${year}-06-06`, "현충일");
    addName(map, `${year}-08-15`, "광복절");
    addName(map, `${year}-10-03`, "개천절");
    addName(map, `${year}-10-09`, "한글날");
    addName(map, `${year}-12-25`, "성탄절");
    if (`${year}-05-01` >= "2026-05-01") addName(map, `${year}-05-01`, "노동절");
    if (`${year}-07-17` >= "2026-07-17") addName(map, `${year}-07-17`, "제헌절");

    const lunar = LUNAR[year];
    addName(map, addDays(lunar.seollal, -1), "설날 연휴");
    addName(map, lunar.seollal, "설날");
    addName(map, addDays(lunar.seollal, 1), "설날 연휴");
    addName(map, addDays(lunar.chuseok, -1), "추석 연휴");
    addName(map, lunar.chuseok, "추석");
    addName(map, addDays(lunar.chuseok, 1), "추석 연휴");
    addName(map, lunar.buddha, "부처님오신날");
  }
  for (const [dateStr, name] of Object.entries(EXTRA)) addName(map, dateStr, name);
  return map;
}

function triggersFor(dateStr, names) {
  const dow = weekdayOf(dateStr);
  const weekend = dow === 0 || dow === 6;
  if (weekend) {
    const hits = [];
    for (const name of names) {
      if (WEEKEND_OR_OVERLAP.has(name)) hits.push(name);
      else if (SUNDAY_CLUSTER.has(name) && dow === 0) hits.push(name);
    }
    return hits;
  }
  if (names.length >= 2 && names.some((name) => WEEKEND_OR_OVERLAP.has(name))) {
    return [names.join("·")];
  }
  return [];
}

function buildTable() {
  const map = buildBase();
  const triggers = [];
  const dates = [...map.keys()].sort();
  for (const dateStr of dates) {
    for (const label of triggersFor(dateStr, map.get(dateStr))) {
      triggers.push({ dateStr, label });
    }
  }
  for (const trigger of triggers) {
    let cursor = addDays(trigger.dateStr, 1);
    for (let hop = 0; hop < 14; hop += 1) {
      const dow = weekdayOf(cursor);
      if (dow !== 0 && !map.has(cursor)) {
        addName(map, cursor, `${trigger.label} 대체공휴일`);
        break;
      }
      cursor = addDays(cursor, 1);
    }
  }
  const frozen = new Map();
  for (const [dateStr, names] of map) frozen.set(dateStr, names.join("·"));
  return frozen;
}

const TABLE = buildTable();

export function isKoreanHoliday(dateStr) {
  const name = TABLE.get(String(dateStr ?? "").slice(0, 10)) ?? null;
  return { isHoliday: Boolean(name), name };
}

export function listKoreanHolidays(year) {
  const prefix = `${year}-`;
  return [...TABLE.entries()]
    .filter(([dateStr]) => dateStr.startsWith(prefix))
    .map(([dateStr, name]) => ({ dateStr, name }))
    .sort((a, b) => (a.dateStr < b.dateStr ? -1 : 1));
}
