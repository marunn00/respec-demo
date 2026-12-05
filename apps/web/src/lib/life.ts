import { prisma, runSqliteTx } from "./db";
import { now as clockNow } from "./life/clock";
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
  ELEMENT_ACTION_TIPS,
  ELEMENT_EASY_LABELS,
  ELEMENT_TRAIT_HINTS,
  STRENGTH_EASY_LABELS,
  TEN_GOD_GROUP_EASY,
  TEN_GOD_GROUPS,
  TEN_GOD_LOVE_EASY,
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

function getLocalDayBounds(now = clockNow()): {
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

function formatLocalDate(now = clockNow()): string {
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
  const domEasy = ELEMENT_EASY_LABELS[saju.dominant];
  const domHint = ELEMENT_TRAIT_HINTS[saju.dominant];
  const yongEasy = ELEMENT_EASY_LABELS[saju.yongshin];
  const heeEasy = ELEMENT_EASY_LABELS[saju.heeshin];
  const strengthLabel = STRENGTH_EASY_LABELS[saju.strength.band];
  const missingLabels = saju.missingElements.map(
    (el) => `${ELEMENT_TRAIT_HINTS[el]}(${ELEMENT_EASY_LABELS[el]})`
  );
  const topGroup: TenGodGroup = [...TEN_GOD_GROUPS].sort(
    (a, b) => saju.tenGodGroups[b] - saju.tenGodGroups[a]
  )[0];
  const topGroupInfo = TEN_GOD_GROUP_EASY[topGroup];

  const interactionSummary =
    saju.interactions.length > 0
      ? saju.interactions.map((it) => it.meaning).join(" ")
      : "기운들이 서로 부딪치지 않고 고르게 흘러서, 스스로 세운 루틴을 꾸준히 이어가기 좋은 편이에요.";

  if (kind === "saju") {
    const sections: SajuReportSection[] = [
      {
        title: "타고난 성향 · 에너지 스타일",
        badge: `${saju.dayPillar} · ${strengthLabel}`,
        body: `${saju.dayMasterProfile.title}(${saju.dayMasterProfile.keywords.join("·")}) 성향이에요. ${saju.dayMasterProfile.description} ${saju.strength.summary}`,
      },
      {
        title: "강한 힘 & 채우면 좋은 기운",
        badge: `추천 기운: ${yongEasy} · ${heeEasy}`,
        body: `타고난 기질 중 '${domHint}(${domEasy})' 힘과 '${topGroupInfo.label}(${topGroupInfo.hint})' 감각이 가장 뚜렷해요. ${
          missingLabels.length > 0
            ? `반면 ${missingLabels.join("·")} 쪽 기운이 비어 있어서 바쁠수록 잠깐 숨 고르고 충전하는 시간이 꼭 필요해요.`
            : "5가지 기운이 고르게 자리 잡고 있어 큰 기복 없이 안정적인 편이에요."
        } 나를 가장 잘 살려주는 건 ${yongEasy}(${ELEMENT_TRAIT_HINTS[saju.yongshin]})와 ${heeEasy}(${ELEMENT_TRAIT_HINTS[saju.heeshin]}) 기운이에요. 일상에서는 '${ELEMENT_ACTION_TIPS[saju.yongshin]}' 같은 습관이 큰 도움이 됩니다.`,
      },
      {
        title: "내 안의 시너지 · 변화 포인트",
        badge:
          saju.interactions.length > 0
            ? `특징 ${saju.interactions.length}가지`
            : "안정적인 흐름",
        body: interactionSummary,
      },
    ];

    if (dailyFortune) {
      sections.push({
        title: `오늘의 운세 · 추천 행동 (${dailyFortune.date})`,
        badge: dailyFortune.theme,
        body: dailyFortune.advice,
      });
    }

    return {
      headline: `${topic ? `[${topic}] ` : ""}${saju.dayMasterProfile.title} · ${strengthLabel}`,
      sections,
    };
  }

  if (kind === "love") {
    const dayBranchTenGod = saju.pillars.day.branch.tenGod;
    const score = compatibility?.score ?? 72;
    const label = targetName ? `${targetName}님과의 ` : "";
    const synergyText =
      compatibility && compatibility.synergyElements.length > 0
        ? compatibility.synergyElements.map((e) => ELEMENT_EASY_LABELS[e]).join("·")
        : domEasy;
    const loveStyle =
      dayBranchTenGod === "일간"
        ? "서로의 페이스를 존중하며 편안한 대화를 나눌 때 애정이 깊어져요."
        : TEN_GOD_LOVE_EASY[dayBranchTenGod];

    const sections: SajuReportSection[] = [
      {
        title: "가까운 관계에서의 내 모습",
        badge: `${saju.dayPillar} 일주`,
        body: loveStyle,
      },
    ];

    if (targetSaju && compatibility) {
      sections.push({
        title: `${label}관계 케미 포인트`,
        badge: `${score}점 · ${synergyText}`,
        body:
          compatibility.details && compatibility.details.length > 0
            ? compatibility.details.join(" ")
            : `${synergyText} 기운이 서로의 일상 리듬을 부드럽게 맞춰 줍니다.`,
      });
    } else if (dailyFortune) {
      sections.push({
        title: "오늘의 인연 리듬",
        badge: `${score}점 · ${dailyFortune.theme}`,
        body: dailyFortune.advice,
      });
    }

    sections.push({
      title: "매력이 살아나는 팁",
      badge: `추천 기운: ${yongEasy}`,
      body: `내 강점인 ${domHint}(${domEasy}) 매력을 자연스럽게 보여주되, '${ELEMENT_ACTION_TIPS[saju.yongshin]}'처럼 여유와 다정함을 더하면 관계가 한층 편안해져요.`,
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
      ? compatibility.synergyElements.map((e) => ELEMENT_EASY_LABELS[e]).join("·")
      : domEasy;
  const cautionText =
    compatibility && compatibility.cautionElements.length > 0
      ? compatibility.cautionElements.map((e) => ELEMENT_EASY_LABELS[e]).join("·")
      : null;

  const targetTitle = targetSaju?.dayMasterProfile.title ?? "균형 잡힌 기질";
  const targetStrength = targetSaju
    ? STRENGTH_EASY_LABELS[targetSaju.strength.band]
    : "유연한 밸런스형";

  const sections: SajuReportSection[] = [
    {
      title: "두 사람의 성향 비교",
      badge: `${saju.dayPillar} × ${targetSaju?.dayPillar ?? "-"}`,
      body: `나는 '${saju.dayMasterProfile.title}' (${strengthLabel}) 스타일이고, ${label}은 '${targetTitle}' (${targetStrength}) 스타일로 서로 다른 매력을 지녔어요.`,
    },
    {
      title: "잘 맞는 포인트 · 조율 팁",
      badge: `${score}점`,
      body:
        compatibility?.details && compatibility.details.length > 0
          ? compatibility.details.join(" ")
          : `${synergyText} 기운이 서로의 부족한 부분을 자연스럽게 채워줘요.`,
    },
    {
      title: "함께할 때 시너지 내는 법",
      badge: `시너지 ${synergyText}`,
      body: cautionText
        ? `${synergyText} 영역에서 함께할 때 시너지가 크고, ${cautionText} 기운이 겹쳐 고집이 세질 수 있는 순간엔 역할과 휴식을 나누면 오래 편안해요.`
        : `${synergyText} 기운이 서로의 빈틈을 부드럽게 채워주어 일상 대화부터 함께하는 목표까지 좋은 호흡을 기대할 수 있어요.`,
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
  const domEasy = ELEMENT_EASY_LABELS[params.saju.dominant];
  const domHint = ELEMENT_TRAIT_HINTS[params.saju.dominant];
  const yongEasy = ELEMENT_EASY_LABELS[params.saju.yongshin];
  const yongHint = ELEMENT_TRAIT_HINTS[params.saju.yongshin];
  const missingLabels = params.saju.missingElements.map(
    (el) => `${ELEMENT_TRAIT_HINTS[el]}(${ELEMENT_EASY_LABELS[el]})`
  );
  const topicPrefix = params.topic ? `[${params.topic}] ` : "";

  if (params.kind === "saju") {
    const missingText =
      missingLabels.length > 0
        ? `비어 있는 ${missingLabels.join("·")}을 챙기면서 `
        : "";
    const todaySnippet = params.dailyFortune
      ? ` 오늘은 '${params.dailyFortune.theme}' 흐름이 잘 살아나는 날이에요.`
      : "";
    return `${topicPrefix}${params.saju.dayPillar} 기운을 지닌 '${params.saju.dayMasterProfile.title}' 타입으로, ${domHint}(${domEasy}) 강점이 돋보여요. ${missingText}나를 돕는 ${yongHint}(${yongEasy}) 습관을 더하면 에너지 균형이 살아납니다.${todaySnippet}`;
  }

  const score = params.compatibility?.score ?? 70;
  const label = params.targetName ? `${params.targetName}님과의 ` : "";
  const synergyText =
    params.compatibility && params.compatibility.synergyElements.length > 0
      ? params.compatibility.synergyElements
          .map((e) => ELEMENT_EASY_LABELS[e])
          .join("·")
      : domEasy;

  if (params.kind === "compat") {
    return `${topicPrefix}${label}궁합 점수는 ${score}점이에요. ${synergyText} 기운이 서로의 장점을 살리고 생활 리듬을 부드럽게 이어줍니다.`;
  }

  return `${topicPrefix}${label}연애·인연 리듬 점수는 ${score}점이에요. ${domHint}(${domEasy}) 매력을 살리면서 ${yongHint}(${yongEasy})의 여유를 더해보세요.`;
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
  skipReward?: boolean;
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

    const rewarded = !params.skipReward && todayRewardCount < DAILY_LIFE_REWARD_LIMIT;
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
    /** Pet-initiated (morning card): store the reading but grant no reward. */
    skipReward?: boolean;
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
    skipReward: input.skipReward === true,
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
