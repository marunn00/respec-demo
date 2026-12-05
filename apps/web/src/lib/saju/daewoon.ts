/**
 * 대운 (10년 운).
 * - 방향: 양년간 남자·음년간 여자 = 순행, 양년간 여자·음년간 남자 = 역행 (양남음녀 순행).
 * - 대운수: 순행이면 다음 절(節) 입절까지, 역행이면 직전 절 입절까지 걸린 시간(일)을 3으로 나눔
 *   (3일 = 1년, 1일 = 4개월, 2시간 = 10일). 표시용 대운수는 반올림(나머지 1일 버림·2일 올림과 같음),
 *   0이면 1로 둔다. 정밀 시작일은 소수까지 써서 날짜로 환산한다.
 * - 절입 시각: @fullstackfamily/manseryeok getJeolAround (KASI 기반 분 단위 표).
 * - 나이: 만 나이(2023 만 나이 통일법) 기준 startAge = 대운수. 전통 세는 나이 표기는 +1.
 * Sources: research doc §2 (wiki.onul.works 대운, manseryeok README, 명리 카페 대운수 정리).
 */
import { getJeolAround } from "@fullstackfamily/manseryeok";
import type { FullSajuProfile, TenGodName, TwelveStageName, FiveElement } from "@/lib/saju";
import {
  chartPositions,
  pillarFromIndex,
  pillarIndexOf,
  readGanzhi,
  stemIdx,
} from "./core";
import { incomingRelations, type RelationHit } from "./relations";

export type Gender = "M" | "F";

export interface DaewoonPillar {
  index: number;
  pillar: string;
  hanja: string;
  startAge: number;
  endAge: number;
  startYear: number;
  endYear: number;
  stemTenGod: TenGodName;
  branchTenGod: TenGodName;
  twelveStage: TwelveStageName;
  stemElement: FiveElement;
  branchElement: FiveElement;
  relations: RelationHit[];
  isCurrent: boolean;
}

export interface DaewoonResult {
  gender: Gender;
  direction: "forward" | "backward";
  /** 절입까지 일수 (소수) */
  daysToJeol: number;
  /** 표시용 대운수 (정수, 1..10) */
  daewoonsu: number;
  /** 정밀 대운 시작 (년·개월) */
  preciseStart: { years: number; months: number };
  jeol: { name: string; at: string };
  hourAssumed: boolean;
  pillars: DaewoonPillar[];
  currentIndex: number | null;
}

function toMinutes(y: number, m: number, d: number, h: number, mi: number): number {
  return Date.UTC(y, m - 1, d, h, mi) / 60000;
}

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

export function computeDaewoon(
  profile: FullSajuProfile,
  gender: Gender,
  options: { now?: Date; count?: number } = {}
): DaewoonResult {
  if (gender !== "M" && gender !== "F") {
    throw new Error("invalid_gender");
  }
  const count = options.count ?? 10;
  const [sy, sm, sd] = profile.solarDate.split("-").map(Number);
  const hourAssumed = profile.birthHour === null;
  const hour = profile.birthHour ?? 12;
  const minute = profile.birthMinute ?? 0;

  const yearStem = stemIdx(profile.yearPillar[0] ?? "갑");
  const yangYear = yearStem % 2 === 0;
  const forward = (yangYear && gender === "M") || (!yangYear && gender === "F");

  const around = getJeolAround(sy, sm, sd, hour, minute, { clock: "korea-legal" });
  const target = forward ? around.next : around.prev;
  const birthMin = toMinutes(sy, sm, sd, hour, minute);
  const jeolMin = toMinutes(target.year, target.month, target.day, target.hour, target.minute);
  const daysToJeol = Math.abs(jeolMin - birthMin) / 1440;

  const exactYears = daysToJeol / 3;
  const daewoonsu = Math.min(10, Math.max(1, Math.round(exactYears)));
  const wholeYears = Math.floor(exactYears);
  const months = Math.round((exactYears - wholeYears) * 12);
  const preciseStart =
    months === 12 ? { years: wholeYears + 1, months: 0 } : { years: wholeYears, months };

  const dayStem = stemIdx(profile.dayMaster);
  const positions = chartPositions(profile);
  const monthIdx = pillarIndexOf(profile.monthPillar);
  const now = options.now ?? new Date();
  const nowYear = now.getFullYear();

  const pillars: DaewoonPillar[] = [];
  let currentIndex: number | null = null;
  for (let i = 0; i < count; i++) {
    const n = monthIdx + (forward ? i + 1 : -(i + 1));
    const p = pillarFromIndex(n);
    const g = readGanzhi(dayStem, p.stem, p.branch);
    const startAge = daewoonsu + i * 10;
    const startYear = sy + startAge;
    const isCurrent = nowYear >= startYear && nowYear < startYear + 10;
    if (isCurrent) currentIndex = i;
    pillars.push({
      index: i,
      pillar: p.ko,
      hanja: p.hanja,
      startAge,
      endAge: startAge + 9,
      startYear,
      endYear: startYear + 9,
      stemTenGod: g.stemTenGod,
      branchTenGod: g.branchTenGod,
      twelveStage: g.twelveStage,
      stemElement: g.stemElement,
      branchElement: g.branchElement,
      relations: incomingRelations(positions, p.stem, p.branch),
      isCurrent,
    });
  }

  return {
    gender,
    direction: forward ? "forward" : "backward",
    daysToJeol: Math.round(daysToJeol * 100) / 100,
    daewoonsu,
    preciseStart,
    jeol: {
      name: target.name,
      at: `${target.year}-${pad(target.month)}-${pad(target.day)} ${pad(target.hour)}:${pad(target.minute)}`,
    },
    hourAssumed,
    pillars,
    currentIndex,
  };
}
