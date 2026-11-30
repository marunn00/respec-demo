import { prisma, runSqliteTx } from "./db";
import { publishUserEvent } from "./events";
import {
  computeLevelFromXp,
  PET_WITH_ROOM_INCLUDE,
  serializePet,
  type PetSummary,
} from "./pets";
import {
  computeCompatibility,
  computeDailyFortune,
  computeFourPillars,
  ELEMENT_LABELS_KO,
  TEN_GOD_GROUPS,
  type CalendarType,
  type CompatibilityResult,
  type DailyFortuneSummary,
  type FullSajuProfile,
  type SajuProfile,
  type SajuReadingReport,
  type SajuReportSection,
  type TenGodGroup,
} from "./saju";
import { ApiError, requireUserByNickname } from "./users";

export const DAILY_LIFE_REWARD_LIMIT = 2;
export const LIFE_REWARD_POINTS = 15;
export const LIFE_REWARD_XP = 30;

export type LifeReadingKind = "saju" | "compat" | "love";

const VALID_READING_KINDS: readonly LifeReadingKind[] = [
  "saju",
  "compat",
  "love",
];

const PUBLIC_DEMO_FRIEND_NICKNAMES = new Set(["jisu", "minsu"]);

export interface LifeReadingSummary {
  id: number;
  petId: number;
  kind: LifeReadingKind;
  targetName: string | null;
  targetBirthDate: string | null;
  targetBirthHour: number | null;
  topic: string | null;
  sajuData: {
    saju: SajuProfile;
    targetSaju?: SajuProfile | null;
    compatibility?: CompatibilityResult | null;
    dailyFortune?: DailyFortuneSummary | null;
    report?: SajuReadingReport | null;
  };
  summaryText: string;
  rewarded: boolean;
  createdAt: string;
}

export interface LifeReadingOutcome {
  reading: LifeReadingSummary;
  saju: FullSajuProfile;
  targetSaju: FullSajuProfile | null;
  compatibility: CompatibilityResult | null;
  dailyFortune: DailyFortuneSummary | null;
  report: SajuReadingReport;
  rewarded: boolean;
  rewardPoints: number;
  rewardXp: number;
  dailyRewardsUsed: number;
  dailyRewardLimit: number;
  points: number;
  xp: number;
  pet: PetSummary;
}

function getLocalDayBounds(now = new Date()): {
  startOfToday: Date;
  startOfTomorrow: Date;
} {
  const startOfToday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate()
  );
  const startOfTomorrow = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + 1
  );
  return { startOfToday, startOfTomorrow };
}

function formatLocalDate(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function parseOptionalBirthHour(raw: unknown): number | null | undefined {
  if (raw === undefined) return undefined;
  if (raw === null) return null;
  if (typeof raw === "string" && raw.trim() === "") return null;
  if (typeof raw !== "number" && typeof raw !== "string") {
    throw new ApiError(400, "invalid_birthhour");
  }
  const parsed =
    typeof raw === "number"
      ? raw
      : /^\d+$/.test(raw.trim())
        ? Number(raw.trim())
        : NaN;
  if (!Number.isInteger(parsed) || parsed < 0 || parsed > 23) {
    throw new ApiError(400, "invalid_birthhour");
  }
  return parsed;
}

function parseOptionalBirthMinute(raw: unknown): number | null | undefined {
  if (raw === undefined) return undefined;
  if (raw === null) return null;
  if (typeof raw === "string" && raw.trim() === "") return null;
  if (typeof raw !== "number" && typeof raw !== "string") {
    throw new ApiError(400, "invalid_birthminute");
  }
  const parsed =
    typeof raw === "number"
      ? raw
      : /^\d+$/.test(raw.trim())
        ? Number(raw.trim())
        : NaN;
  if (!Number.isInteger(parsed) || parsed < 0 || parsed > 59) {
    throw new ApiError(400, "invalid_birthminute");
  }
  return parsed;
}

function parseOptionalCalendar(raw: unknown): CalendarType | undefined {
  if (raw === undefined || raw === null || raw === "") return undefined;
  if (raw !== "solar" && raw !== "lunar") {
    throw new ApiError(400, "invalid_calendar_type");
  }
  return raw;
}

function parseOptionalBoolean(raw: unknown): boolean | undefined {
  if (raw === undefined || raw === null || raw === "") return undefined;
  if (typeof raw !== "boolean") {
    throw new ApiError(400, "invalid_calendar_type");
  }
  return raw;
}

function parseOptionalTrimmedText(
  raw: unknown,
  maxLength: number,
  errorCode: string
): string | null {
  if (raw === undefined || raw === null) return null;
  if (typeof raw !== "string") {
    throw new ApiError(400, errorCode);
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0) return null;
  if (trimmed.length > maxLength) {
    throw new ApiError(400, errorCode);
  }
  return trimmed;
}

function resolveUserBirthDate(
  user: { birthYear: number; birthDate: string | null },
  overrideBirthDate?: unknown
): string {
  if (
    overrideBirthDate !== undefined &&
    overrideBirthDate !== null &&
    overrideBirthDate !== ""
  ) {
    if (typeof overrideBirthDate !== "string") {
      throw new ApiError(400, "invalid_birthdate");
    }
    return overrideBirthDate;
  }
  return user.birthDate ?? `${user.birthYear}-01-01`;
}

function buildLifeReadingReport(params: {
  kind: LifeReadingKind;
  saju: FullSajuProfile;
  targetSaju: FullSajuProfile | null;
  compatibility: CompatibilityResult | null;
  dailyFortune: DailyFortuneSummary | null;
  targetName: string | null;
  topic: string | null;
}): SajuReadingReport {
  const { kind, saju, targetSaju, compatibility, dailyFortune, targetName, topic } =
    params;
  const domKo = ELEMENT_LABELS_KO[saju.dominant];
  const yongKo = ELEMENT_LABELS_KO[saju.yongshin];
  const heeKo = ELEMENT_LABELS_KO[saju.heeshin];
  const missingLabels = saju.missingElements.map((el) => ELEMENT_LABELS_KO[el]);
  const topGroup: TenGodGroup = [...TEN_GOD_GROUPS].sort(
    (a, b) => saju.tenGodGroups[b] - saju.tenGodGroups[a]
  )[0];
  const groupCountDesc = TEN_GOD_GROUPS.map(
    (g) => `${g} ${saju.tenGodGroups[g]}`
  ).join(" · ");

  const interactionSummary =
    saju.interactions.length > 0
      ? saju.interactions
          .map((it) => `${it.label}(${it.positions.join("·")}): ${it.meaning}`)
          .join(" / ")
      : "천간·지지에 강한 충돌이 적어 기본 생활 리듬을 안정적으로 쌓아가기 좋은 원국입니다.";

  if (kind === "saju") {
    const sections: SajuReportSection[] = [
      {
        title: "원국 기질 · 일간 강약",
        badge: `${saju.dayMaster}${saju.dayMasterProfile.hanja} · ${saju.strength.band}`,
        body: `${saju.dayMasterProfile.title} 성향(${saju.dayMasterProfile.keywords.join("·")})을 지녔어요. ${saju.dayMasterProfile.description} ${saju.strength.summary}`,
      },
      {
        title: "오행 · 십성 균형 & 용신",
        badge: `용신 ${yongKo} · 희신 ${heeKo}`,
        body: `오행에서는 ${domKo} 기운이 가장 강하며${missingLabels.length > 0 ? `, 원국에 비어 있는 오행은 ${missingLabels.join("·")}(0)` : " 5개 오행이 고르게 자리 잡고"}입니다. 십성 분포(${groupCountDesc})에서는 '${topGroup}' 축이 도드라지며, 명리 억부 균형상 핵심 용신은 ${yongKo}, 보조 희신은 ${heeKo}입니다.`,
      },
      {
        title: "원국 합·충 작용",
        badge:
          saju.interactions.length > 0
            ? `${saju.interactions.length}개 작용`
            : "안정 균형",
        body: interactionSummary,
      },
    ];

    if (dailyFortune) {
      sections.push({
        title: `오늘의 일진 (${dailyFortune.dayPillar} · ${dailyFortune.date})`,
        badge: dailyFortune.theme,
        body: dailyFortune.advice,
      });
    }

    return {
      headline: `${topic ? `[${topic}] ` : ""}${saju.dayPillar} 일주 · ${saju.strength.band} · 용신 ${yongKo}`,
      sections,
    };
  }

  if (kind === "love") {
    const dayBranchTenGod = saju.pillars.day.branch.tenGod;
    const score = compatibility?.score ?? 72;
    const label = targetName ? `${targetName}님과의 ` : "";
    const synergyText =
      compatibility && compatibility.synergyElements.length > 0
        ? compatibility.synergyElements.map((e) => ELEMENT_LABELS_KO[e]).join("·")
        : domKo;

    const sections: SajuReportSection[] = [
      {
        title: "일지(배우자궁) · 관계 성향",
        badge: `${saju.pillars.day.branch.char}${saju.pillars.day.branch.hanja} · ${dayBranchTenGod}`,
        body: `배우자궁 자리인 일지에 ${dayBranchTenGod}(${ELEMENT_LABELS_KO[saju.pillars.day.branch.element]}) 기운이 놓여 있어 다정하고 섬세한 교감과 진정성 있는 대화를 중시합니다.`,
      },
    ];

    if (targetSaju && compatibility) {
      sections.push({
        title: `${label}인연 공명 포인트`,
        badge: `${score}점 · ${synergyText}`,
        body:
          compatibility.details && compatibility.details.length > 0
            ? compatibility.details.join(" ")
            : `${synergyText} 기운이 서로의 일상 리듬을 부드럽게 맞춰 줍니다.`,
      });
    } else if (dailyFortune) {
      sections.push({
        title: `오늘의 인연 리듬 (${dailyFortune.dayPillar})`,
        badge: `${score}점 · ${dailyFortune.theme}`,
        body: dailyFortune.advice,
      });
    }

    sections.push({
      title: "균형 · 매력 조언",
      badge: `용신 ${yongKo}`,
      body: `${domKo} 기운이 주는 솔직한 매력을 살리되, 용신인 ${yongKo}처럼 여유와 배려의 템포를 함께 챙기면 관계가 한층 편안해집니다.`,
    });

    return {
      headline: `${topic ? `[${topic}] ` : ""}${label}연애·인연 리듬 ${score}점`,
      sections,
    };
  }

  // kind === "compat"
  const score = compatibility?.score ?? 72;
  const label = targetName ? `${targetName}님` : "상대방";
  const synergyText =
    compatibility && compatibility.synergyElements.length > 0
      ? compatibility.synergyElements.map((e) => ELEMENT_LABELS_KO[e]).join("·")
      : domKo;
  const cautionText =
    compatibility && compatibility.cautionElements.length > 0
      ? compatibility.cautionElements.map((e) => ELEMENT_LABELS_KO[e]).join("·")
      : null;

  const targetPillarsLine = targetSaju
    ? `${targetSaju.yearPillar}·${targetSaju.monthPillar}·${targetSaju.dayPillar}${targetSaju.hourPillar ? `·${targetSaju.hourPillar}` : ""}`
    : "";
  const myPillarsLine = `${saju.yearPillar}·${saju.monthPillar}·${saju.dayPillar}${saju.hourPillar ? `·${saju.hourPillar}` : ""}`;

  const sections: SajuReportSection[] = [
    {
      title: "두 사주 원국 비교",
      badge: `${saju.dayPillar} × ${targetSaju?.dayPillar ?? "-"}`,
      body: `내 원국(${myPillarsLine}, ${saju.strength.band})과 ${label} 원국(${targetPillarsLine}, ${targetSaju?.strength.band ?? "균형"})의 일간 및 오행 구조를 함께 대조했습니다.`,
    },
    {
      title: "명리 궁합 분석",
      badge: `${score}점`,
      body:
        compatibility?.details && compatibility.details.length > 0
          ? compatibility.details.join(" ")
          : `${synergyText} 오행이 서로의 균형을 보완해 줍니다.`,
    },
    {
      title: "시너지 · 호흡 맞추기",
      badge: `시너지 ${synergyText}`,
      body: cautionText
        ? `${synergyText} 영역에서 협업과 정서적 시너지가 크며, 함께 ${cautionText} 기운이 과해지지 않도록 역할과 휴식을 나누면 오래 편안합니다.`
        : `${synergyText} 기운이 서로의 빈틈을 자연스럽게 메워주어 일상과 목표 모두에서 좋은 호흡을 기대할 수 있습니다.`,
    },
  ];

  return {
    headline: `${topic ? `[${topic}] ` : ""}${label}과의 사주 궁합 ${score}점`,
    sections,
  };
}

function buildSummaryText(params: {
  kind: LifeReadingKind;
  saju: FullSajuProfile;
  compatibility: CompatibilityResult | null;
  dailyFortune: DailyFortuneSummary | null;
  targetName: string | null;
  topic: string | null;
}): string {
  const domKo = ELEMENT_LABELS_KO[params.saju.dominant];
  const yongKo = ELEMENT_LABELS_KO[params.saju.yongshin];
  const missingLabels = params.saju.missingElements.map((el) => ELEMENT_LABELS_KO[el]);
  const topicPrefix = params.topic ? `[${params.topic}] ` : "";

  if (params.kind === "saju") {
    const missingText =
      missingLabels.length > 0
        ? `결여된 ${missingLabels.join("·")}(0)과 `
        : "";
    const todaySnippet = params.dailyFortune
      ? ` 오늘(${params.dailyFortune.dayPillar}일)은 ${params.dailyFortune.theme} 흐름이 두드러집니다.`
      : "";
    return `${topicPrefix}${params.saju.dayPillar} 일주(${params.saju.strength.band})는 ${domKo} 기운이 중심이며, ${missingText}용신 ${yongKo} 기운을 채우면 집중과 균형이 살아납니다.${todaySnippet}`;
  }

  const score = params.compatibility?.score ?? 70;
  const label = params.targetName ? `${params.targetName}님과의 ` : "";
  const synergyText =
    params.compatibility && params.compatibility.synergyElements.length > 0
      ? params.compatibility.synergyElements
          .map((e) => ELEMENT_LABELS_KO[e])
          .join("·")
      : domKo;

  if (params.kind === "compat") {
    return `${topicPrefix}${label}궁합 점수는 ${score}점입니다. ${synergyText} 오행이 서로의 리듬을 부드럽게 이어줍니다.`;
  }

  return `${topicPrefix}${label}연애·인연 리듬 점수는 ${score}점입니다. ${domKo}의 매력을 살리면서 ${yongKo}의 여유를 더해보세요.`;
}

function serializeLifeReading(row: {
  id: number;
  petId: number;
  kind: string;
  targetName: string | null;
  targetBirthDate: string | null;
  targetBirthHour: number | null;
  topic: string | null;
  sajuJson: string;
  summaryText: string;
  rewarded: boolean;
  createdAt: Date;
}): LifeReadingSummary {
  let sajuData: LifeReadingSummary["sajuData"];
  try {
    const parsed = JSON.parse(row.sajuJson) as Partial<
      LifeReadingSummary["sajuData"]
    > &
      Partial<SajuProfile>;
    if (parsed.saju) {
      sajuData = {
        saju: parsed.saju,
        targetSaju: parsed.targetSaju ?? null,
        compatibility: parsed.compatibility ?? null,
        dailyFortune: parsed.dailyFortune ?? null,
        report: parsed.report ?? null,
      };
    } else {
      sajuData = {
        saju: parsed as SajuProfile,
        targetSaju: null,
        compatibility: null,
        dailyFortune: null,
        report: null,
      };
    }
  } catch {
    sajuData = {
      saju: computeFourPillars("2000-01-01", null),
      targetSaju: null,
      compatibility: null,
      dailyFortune: null,
      report: null,
    };
  }

  return {
    id: row.id,
    petId: row.petId,
    kind: row.kind as LifeReadingKind,
    targetName: row.targetName,
    targetBirthDate: row.targetBirthDate,
    targetBirthHour: row.targetBirthHour,
    topic: row.topic,
    sajuData,
    summaryText: row.summaryText,
    rewarded: row.rewarded,
    createdAt: row.createdAt.toISOString(),
  };
}

async function persistLifeReadingWithCap(params: {
  userId: number;
  petId: number;
  kind: LifeReadingKind;
  targetName: string | null;
  targetBirthDate: string | null;
  targetBirthHour: number | null;
  topic: string | null;
  saju: FullSajuProfile;
  targetSaju: FullSajuProfile | null;
  compatibility: CompatibilityResult | null;
  dailyFortune: DailyFortuneSummary | null;
  report: SajuReadingReport;
  summaryText: string;
  userBirthPatch?: {
    birthDate: string;
    birthHour: number | null;
    birthMinute: number | null;
    birthCalendar: CalendarType;
    birthIsLeapMonth: boolean;
  } | null;
}): Promise<LifeReadingOutcome> {
  const { startOfToday, startOfTomorrow } = getLocalDayBounds();

  const txResult = await runSqliteTx(async (tx) => {
    const pet = await tx.pet.findFirst({
      where: { id: params.petId, userId: params.userId },
      include: {
        user: { select: { nickname: true, points: true } },
        ...PET_WITH_ROOM_INCLUDE,
      },
    });
    if (!pet) {
      throw new ApiError(404, "pet_not_found");
    }
    if (pet.track !== "life") {
      throw new ApiError(400, "invalid_pet_track");
    }

    if (params.userBirthPatch) {
      await tx.user.update({
        where: { id: params.userId },
        data: params.userBirthPatch,
      });
    }

    const reasonPrefix = `life:${params.petId}:`;
    const todayRewardCount = await tx.pointLog.count({
      where: {
        userId: params.userId,
        reason: { startsWith: reasonPrefix },
        createdAt: { gte: startOfToday, lt: startOfTomorrow },
      },
    });

    const rewarded = todayRewardCount < DAILY_LIFE_REWARD_LIMIT;
    const rewardPoints = rewarded ? LIFE_REWARD_POINTS : 0;
    const rewardXp = rewarded ? LIFE_REWARD_XP : 0;

    let nextPoints = pet.user.points;
    let currentPet = pet;

    if (rewarded) {
      await tx.pointLog.create({
        data: {
          userId: params.userId,
          delta: LIFE_REWARD_POINTS,
          reason: `${reasonPrefix}${params.kind}`,
        },
      });

      const updatedUser = await tx.user.update({
        where: { id: params.userId },
        data: { points: { increment: LIFE_REWARD_POINTS } },
        select: { points: true },
      });
      nextPoints = updatedUser.points;

      const nextXp = pet.xp + LIFE_REWARD_XP;
      const updatedPet = await tx.pet.update({
        where: { id: params.petId },
        data: {
          xp: nextXp,
          level: computeLevelFromXp(nextXp),
          mood: "serene",
        },
        include: {
          user: { select: { nickname: true, points: true } },
          ...PET_WITH_ROOM_INCLUDE,
        },
      });
      currentPet = updatedPet;
    }

    const createdReading = await tx.lifeReading.create({
      data: {
        petId: params.petId,
        kind: params.kind,
        targetName: params.targetName,
        targetBirthDate: params.targetBirthDate,
        targetBirthHour: params.targetBirthHour,
        topic: params.topic,
        sajuJson: JSON.stringify({
          saju: params.saju,
          targetSaju: params.targetSaju,
          compatibility: params.compatibility,
          dailyFortune: params.dailyFortune,
          report: params.report,
        }),
        summaryText: params.summaryText,
        rewarded,
      },
    });

    return {
      nickname: pet.user.nickname,
      dailyRewardsUsed: rewarded ? todayRewardCount + 1 : todayRewardCount,
      outcome: {
        reading: serializeLifeReading(createdReading),
        saju: params.saju,
        targetSaju: params.targetSaju,
        compatibility: params.compatibility,
        dailyFortune: params.dailyFortune,
        report: params.report,
        rewarded,
        rewardPoints,
        rewardXp,
        dailyRewardsUsed: rewarded ? todayRewardCount + 1 : todayRewardCount,
        dailyRewardLimit: DAILY_LIFE_REWARD_LIMIT,
        points: nextPoints,
        xp: currentPet.xp,
        pet: serializePet(currentPet),
      } satisfies LifeReadingOutcome,
    };
  });

  if (txResult.outcome.rewarded) {
    publishUserEvent({
      type: "pet_updated",
      nickname: txResult.nickname,
      petId: params.petId,
      payload: {
        action: "life_reading",
        kind: params.kind,
        rewardPoints: txResult.outcome.rewardPoints,
        rewardXp: txResult.outcome.rewardXp,
      },
      ts: new Date().toISOString(),
    });
  }

  return txResult.outcome;
}

/** Generates and persists a deterministic Saju/Compat/Love reading with a 2/day reward cap per pet. */
export async function createLifeReading(
  userId: number,
  petId: number,
  input: {
    kind: unknown;
    birthDate?: unknown;
    birthHour?: unknown;
    birthMinute?: unknown;
    birthCalendar?: unknown;
    birthIsLeapMonth?: unknown;
    saveBirthProfile?: unknown;
    targetName?: unknown;
    targetBirthDate?: unknown;
    targetBirthHour?: unknown;
    targetBirthMinute?: unknown;
    targetBirthCalendar?: unknown;
    targetBirthIsLeapMonth?: unknown;
    topic?: unknown;
  }
): Promise<LifeReadingOutcome> {
  if (
    typeof input.kind !== "string" ||
    !(VALID_READING_KINDS as readonly string[]).includes(input.kind)
  ) {
    throw new ApiError(400, "invalid_reading_kind");
  }
  const kind = input.kind as LifeReadingKind;

  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) {
    throw new ApiError(404, "user_not_found");
  }

  const myBirthDate = resolveUserBirthDate(user, input.birthDate);
  const parsedHour = parseOptionalBirthHour(input.birthHour);
  const myBirthHour = parsedHour !== undefined ? parsedHour : user.birthHour;
  const parsedMinute = parseOptionalBirthMinute(input.birthMinute);
  const myBirthMinute =
    myBirthHour === null
      ? null
      : parsedMinute !== undefined
        ? parsedMinute
        : parsedHour !== undefined && parsedHour !== user.birthHour
          ? 0
          : (user.birthMinute ?? 0);

  const parsedCalendar = parseOptionalCalendar(input.birthCalendar);
  const myCalendar: CalendarType =
    parsedCalendar ?? (user.birthCalendar === "lunar" ? "lunar" : "solar");
  const parsedIsLeap = parseOptionalBoolean(input.birthIsLeapMonth);
  const myIsLeapMonth =
    myCalendar === "lunar"
      ? (parsedIsLeap ??
          (parsedCalendar === "lunar" && parsedCalendar !== user.birthCalendar
            ? false
            : user.birthIsLeapMonth))
      : false;

  const saju = computeFourPillars(myBirthDate, myBirthHour, {
    birthMinute: myBirthMinute,
    calendarType: myCalendar,
    isLeapMonth: myIsLeapMonth,
  });

  const targetName = parseOptionalTrimmedText(
    input.targetName,
    40,
    "invalid_target_name"
  );
  const topic = parseOptionalTrimmedText(input.topic, 80, "invalid_topic");
  const targetBirthHour = parseOptionalBirthHour(input.targetBirthHour) ?? null;
  const parsedTargetMinute = parseOptionalBirthMinute(input.targetBirthMinute);
  const targetBirthMinute =
    targetBirthHour === null ? null : (parsedTargetMinute ?? 0);
  const targetCalendar = parseOptionalCalendar(input.targetBirthCalendar) ?? "solar";
  const targetIsLeap =
    targetCalendar === "lunar"
      ? (parseOptionalBoolean(input.targetBirthIsLeapMonth) ?? false)
      : false;

  let targetBirthDate: string | null = null;
  if (
    input.targetBirthDate !== undefined &&
    input.targetBirthDate !== null &&
    input.targetBirthDate !== ""
  ) {
    if (typeof input.targetBirthDate !== "string") {
      throw new ApiError(400, "invalid_birthdate");
    }
    targetBirthDate = input.targetBirthDate.trim();
  }

  let targetSaju: FullSajuProfile | null = null;
  let compatibility: CompatibilityResult | null = null;
  const dailyFortune =
    kind === "compat" ? null : computeDailyFortune(saju, formatLocalDate());

  if (kind === "compat") {
    if (!targetBirthDate) {
      throw new ApiError(400, "target_birthdate_required");
    }
    targetSaju = computeFourPillars(targetBirthDate, targetBirthHour, {
      birthMinute: targetBirthMinute,
      calendarType: targetCalendar,
      isLeapMonth: targetIsLeap,
    });
    compatibility = computeCompatibility(saju, targetSaju);
  } else if (kind === "love") {
    if (targetBirthDate) {
      targetSaju = computeFourPillars(targetBirthDate, targetBirthHour, {
        birthMinute: targetBirthMinute,
        calendarType: targetCalendar,
        isLeapMonth: targetIsLeap,
      });
      compatibility = computeCompatibility(saju, targetSaju);
    } else {
      const todayEnergy = computeFourPillars(formatLocalDate(), null);
      compatibility = computeCompatibility(saju, todayEnergy);
    }
  }

  const report = buildLifeReadingReport({
    kind,
    saju,
    targetSaju,
    compatibility,
    dailyFortune,
    targetName,
    topic,
  });

  const summaryText = buildSummaryText({
    kind,
    saju,
    compatibility,
    dailyFortune,
    targetName,
    topic,
  });

  const hasBirthOverrides =
    input.birthDate !== undefined ||
    input.birthHour !== undefined ||
    input.birthMinute !== undefined ||
    input.birthCalendar !== undefined ||
    input.birthIsLeapMonth !== undefined;

  const userBirthPatch =
    input.saveBirthProfile === true && hasBirthOverrides
      ? {
          birthDate: saju.birthDate,
          birthHour: myBirthHour,
          birthMinute: myBirthMinute,
          birthCalendar: myCalendar,
          birthIsLeapMonth: myIsLeapMonth,
        }
      : null;

  return persistLifeReadingWithCap({
    userId,
    petId,
    kind,
    targetName,
    targetBirthDate,
    targetBirthHour,
    topic,
    saju,
    targetSaju,
    compatibility,
    dailyFortune,
    report,
    summaryText,
    userBirthPatch,
  });
}

/** Lists recent LifeReading entries and daily reward usage for a user's pet. */
export async function listLifeReadings(
  userId: number,
  petId: number
): Promise<{
  readings: LifeReadingSummary[];
  dailyRewardsUsed: number;
  dailyRewardLimit: number;
}> {
  const pet = await prisma.pet.findFirst({
    where: { id: petId, userId },
    select: { id: true },
  });
  if (!pet) {
    throw new ApiError(404, "pet_not_found");
  }

  const { startOfToday, startOfTomorrow } = getLocalDayBounds();
  const [rows, dailyRewardsUsed] = await Promise.all([
    prisma.lifeReading.findMany({
      where: { petId },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 30,
    }),
    prisma.pointLog.count({
      where: {
        userId,
        reason: { startsWith: `life:${petId}:` },
        createdAt: { gte: startOfToday, lt: startOfTomorrow },
      },
    }),
  ]);

  return {
    readings: rows.map(serializeLifeReading),
    dailyRewardsUsed,
    dailyRewardLimit: DAILY_LIFE_REWARD_LIMIT,
  };
}

/** Computes Saju compatibility between the requester and a friend, applying the pet's 2/day reward cap. */
export async function computeFriendCompat(
  userId: number,
  friendNicknameRaw: unknown,
  rawPetId?: unknown
): Promise<{
  friend: {
    id: number;
    nickname: string;
    birthDate: string;
    birthHour: number | null;
  };
  mySaju: SajuProfile;
  friendSaju: SajuProfile;
  compatibility: CompatibilityResult;
  reading: LifeReadingSummary | null;
  rewarded: boolean;
  rewardPoints: number;
  rewardXp: number;
  dailyRewardsUsed: number;
  dailyRewardLimit: number;
  points: number;
  xp: number;
  pet: PetSummary | null;
}> {
  const [user, friend] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId } }),
    requireUserByNickname(friendNicknameRaw),
  ]);
  if (!user) {
    throw new ApiError(404, "user_not_found");
  }
  if (friend.id === user.id) {
    throw new ApiError(400, "cannot_compat_self");
  }

  const friendship = await prisma.friendship.findUnique({
    where: { userId_friendId: { userId: user.id, friendId: friend.id } },
    select: { id: true },
  });
  if (!friendship && !PUBLIC_DEMO_FRIEND_NICKNAMES.has(friend.nickname)) {
    throw new ApiError(404, "friend_not_found");
  }

  const myBirthDate = resolveUserBirthDate(user);
  const friendBirthDate = resolveUserBirthDate(friend);
  const mySaju = computeFourPillars(myBirthDate, user.birthHour, {
    birthMinute: user.birthMinute,
    calendarType: user.birthCalendar === "lunar" ? "lunar" : "solar",
    isLeapMonth: user.birthIsLeapMonth,
  });
  const friendSaju = computeFourPillars(friendBirthDate, friend.birthHour, {
    birthMinute: friend.birthMinute,
    calendarType: friend.birthCalendar === "lunar" ? "lunar" : "solar",
    isLeapMonth: friend.birthIsLeapMonth,
  });
  const compatibility = computeCompatibility(mySaju, friendSaju);

  let resolvedPetId: number | null = null;
  if (rawPetId !== undefined && rawPetId !== null) {
    if (
      typeof rawPetId !== "number" ||
      !Number.isSafeInteger(rawPetId) ||
      rawPetId <= 0
    ) {
      throw new ApiError(400, "invalid_pet_id");
    }
    const requestedPet = await prisma.pet.findFirst({
      where: { id: rawPetId, userId: user.id },
      select: { id: true, track: true },
    });
    if (!requestedPet) {
      throw new ApiError(404, "pet_not_found");
    }
    if (requestedPet.track !== "life") {
      throw new ApiError(400, "invalid_pet_track");
    }
    resolvedPetId = requestedPet.id;
  } else if (user.activePetId !== null) {
    const activePet = await prisma.pet.findFirst({
      where: { id: user.activePetId, userId: user.id },
      select: { id: true, track: true },
    });
    if (activePet?.track === "life") {
      resolvedPetId = activePet.id;
    }
  }

  if (resolvedPetId !== null) {
    const report = buildLifeReadingReport({
      kind: "compat",
      saju: mySaju,
      targetSaju: friendSaju,
      compatibility,
      dailyFortune: null,
      targetName: friend.nickname,
      topic: "친구 궁합",
    });
    const summaryText = buildSummaryText({
      kind: "compat",
      saju: mySaju,
      compatibility,
      dailyFortune: null,
      targetName: friend.nickname,
      topic: "친구 궁합",
    });

    const persisted = await persistLifeReadingWithCap({
      userId: user.id,
      petId: resolvedPetId,
      kind: "compat",
      targetName: friend.nickname,
      targetBirthDate: friendBirthDate,
      targetBirthHour: friend.birthHour,
      topic: "친구 궁합",
      saju: mySaju,
      targetSaju: friendSaju,
      compatibility,
      dailyFortune: null,
      report,
      summaryText,
    });

    return {
      friend: {
        id: friend.id,
        nickname: friend.nickname,
        birthDate: friendBirthDate,
        birthHour: friend.birthHour,
      },
      mySaju,
      friendSaju,
      compatibility,
      reading: persisted.reading,
      rewarded: persisted.rewarded,
      rewardPoints: persisted.rewardPoints,
      rewardXp: persisted.rewardXp,
      dailyRewardsUsed: persisted.dailyRewardsUsed,
      dailyRewardLimit: persisted.dailyRewardLimit,
      points: persisted.points,
      xp: persisted.xp,
      pet: persisted.pet,
    };
  }

  return {
    friend: {
      id: friend.id,
      nickname: friend.nickname,
      birthDate: friendBirthDate,
      birthHour: friend.birthHour,
    },
    mySaju,
    friendSaju,
    compatibility,
    reading: null,
    rewarded: false,
    rewardPoints: 0,
    rewardXp: 0,
    dailyRewardsUsed: 0,
    dailyRewardLimit: DAILY_LIFE_REWARD_LIMIT,
    points: user.points,
    xp: 0,
    pet: null,
  };
}
