import {
  ONBOARDING_QUESTIONS_KO,
  STUDY_TYPE_META_KO,
  getKoreanHolidayName,
  isKoreanHoliday,
  profileFromAnswers,
  scaledLoadMin,
  selectMode,
  seoulDate,
  type Choice,
  type StudyType,
} from "@respec/domain-study-schedule";
import { prisma } from "@/lib/db";
import { SCHEDULE_MEMORY_KEYS } from "@/lib/pets";
import {
  ApiError,
  handleRouteError,
  jsonOk,
  parsePositiveInt,
  readJsonBody,
  requireUserByNickname,
} from "@/lib/users";

function isChoice(v: unknown): v is Choice {
  return v === "a" || v === "b" || v === "c";
}

function isStudyType(v: unknown): v is StudyType {
  return v === "cram" || v === "planner" || v === "deep-focus-by-subject";
}

async function loadStudyProfileState(petId: number) {
  const memories = await prisma.petMemory.findMany({
    where: {
      petId,
      key: {
        in: [
          SCHEDULE_MEMORY_KEYS.studyType,
          SCHEDULE_MEMORY_KEYS.examDates,
          SCHEDULE_MEMORY_KEYS.isVacation,
        ],
      },
    },
    select: { key: true, content: true },
  });
  const get = (key: string) => memories.find((m) => m.key === key)?.content;
  const rawType = get(SCHEDULE_MEMORY_KEYS.studyType);
  const studyType: StudyType | null = isStudyType(rawType) ? rawType : null;
  const examDates = (get(SCHEDULE_MEMORY_KEYS.examDates) ?? "")
    .split(/[\s,]+/)
    .map((s) => s.trim())
    .filter((s) => /^\d{4}-\d{2}-\d{2}$/.test(s));
  const isVacation = get(SCHEDULE_MEMORY_KEYS.isVacation) === "true";

  const today = seoulDate(new Date());
  const holidayName = getKoreanHolidayName(today);
  const mode = selectMode({
    today,
    examDates,
    isVacation,
    isHolidayOrRecovery: isKoreanHoliday(today),
  });
  const meta = studyType ? STUDY_TYPE_META_KO[studyType] : null;
  const recommendedBlockMin = Math.max(
    15,
    scaledLoadMin(meta?.defaultBlockMin ?? 40, mode)
  );

  return {
    today,
    holidayName,
    studyType,
    studyTypeMeta: meta,
    examDates,
    isVacation,
    mode,
    recommendedBlockMin,
    questions: ONBOARDING_QUESTIONS_KO,
  };
}

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const petId = parsePositiveInt(id, "invalid_pet_id");
    const url = new URL(request.url);
    const user = await requireUserByNickname(
      url.searchParams.get("nickname") ?? ""
    );
    const pet = await prisma.pet.findFirst({
      where: { id: petId, userId: user.id },
      select: { id: true },
    });
    if (!pet) throw new ApiError(404, "pet_not_found");

    return jsonOk(await loadStudyProfileState(petId));
  } catch (err) {
    return handleRouteError(err);
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const petId = parsePositiveInt(id, "invalid_pet_id");
    const body = await readJsonBody(request);
    const user = await requireUserByNickname(body.nickname);
    const pet = await prisma.pet.findFirst({
      where: { id: petId, userId: user.id },
      select: { id: true },
    });
    if (!pet) throw new ApiError(404, "pet_not_found");

    let resolvedType: StudyType | undefined;
    if (Array.isArray(body.answers)) {
      if (body.answers.length !== 4 || !body.answers.every(isChoice)) {
        throw new ApiError(400, "invalid_onboarding_answers");
      }
      resolvedType = profileFromAnswers(
        body.answers as [Choice, Choice, Choice, Choice]
      );
    } else if (body.studyType !== undefined) {
      if (!isStudyType(body.studyType)) {
        throw new ApiError(400, "invalid_study_type");
      }
      resolvedType = body.studyType;
    }

    const upserts: Array<{ key: string; content: string }> = [];
    if (resolvedType) {
      upserts.push({ key: SCHEDULE_MEMORY_KEYS.studyType, content: resolvedType });
    }
    if (Array.isArray(body.examDates)) {
      const cleanDates = body.examDates
        .filter((d): d is string => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d.trim()))
        .map((d) => d.trim())
        .slice(0, 10);
      upserts.push({
        key: SCHEDULE_MEMORY_KEYS.examDates,
        content: cleanDates.join(","),
      });
    }
    if (typeof body.isVacation === "boolean") {
      upserts.push({
        key: SCHEDULE_MEMORY_KEYS.isVacation,
        content: body.isVacation ? "true" : "false",
      });
    }

    for (const row of upserts) {
      await prisma.petMemory.upsert({
        where: { petId_key: { petId, key: row.key } },
        create: { petId, key: row.key, content: row.content, importance: 4 },
        update: { content: row.content, importance: 4 },
      });
    }

    return jsonOk(await loadStudyProfileState(petId));
  } catch (err) {
    return handleRouteError(err);
  }
}
