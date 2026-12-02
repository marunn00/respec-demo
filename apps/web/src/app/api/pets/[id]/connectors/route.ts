import {
  buildVetVisitSummary,
  evaluateWalkSafety,
} from "@respec/domain-pet-care";
import {
  getKoreanHolidayName,
  isKoreanHoliday,
  selectMode,
  seoulDate,
} from "@respec/domain-study-schedule";
import {
  DEFAULT_SEOUL_COORDS,
  buildEmergencyVetMapUrl,
  fetchOpenMeteoWalkWeather,
  probeActivityWatch,
  probeAnkiConnect,
  queryNearbyPetPlaces,
  readMacCalendarUpcoming,
} from "@respec/open-connectors";
import { prisma } from "@/lib/db";
import { COMPANION_MEMORY_KEYS, SCHEDULE_MEMORY_KEYS } from "@/lib/pets";
import {
  ApiError,
  handleRouteError,
  jsonOk,
  parsePositiveInt,
  requireUserByNickname,
} from "@/lib/users";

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
      include: {
        memories: { select: { key: true, content: true } },
        chatMessages: {
          where: { role: "user" },
          orderBy: { createdAt: "desc" },
          take: 40,
          select: { content: true, createdAt: true, role: true },
        },
      },
    });
    if (!pet) throw new ApiError(404, "pet_not_found");

    const offline = url.searchParams.get("offline") === "1";
    const includeNearby = url.searchParams.get("nearby") === "1";
    const includeMacCalendar = url.searchParams.get("macCalendar") === "1";
    const lat = Number(url.searchParams.get("lat")) || DEFAULT_SEOUL_COORDS.latitude;
    const lon = Number(url.searchParams.get("lon")) || DEFAULT_SEOUL_COORDS.longitude;

    const getMem = (key: string) => pet.memories.find((m) => m.key === key)?.content;
    const rawSpecies = getMem(COMPANION_MEMORY_KEYS.petSpecies);
    const species: "dog" | "cat" | "none" =
      rawSpecies === "dog" || rawSpecies === "cat" ? rawSpecies : "none";
    const petRealName = getMem(COMPANION_MEMORY_KEYS.petName) ?? pet.name;

    const examDates = (getMem(SCHEDULE_MEMORY_KEYS.examDates) ?? "")
      .split(/[\s,]+/)
      .map((s) => s.trim())
      .filter((s) => /^\d{4}-\d{2}-\d{2}$/.test(s));
    const isVacation = getMem(SCHEDULE_MEMORY_KEYS.isVacation) === "true";
    const today = seoulDate(new Date());
    const holidayName = getKoreanHolidayName(today);
    const studyMode = selectMode({
      today,
      examDates,
      isVacation,
      isHolidayOrRecovery: isKoreanHoliday(today),
    });

    const [weatherRes, awStatus, ankiStatus, nearbyVets, macCalendar] =
      await Promise.all([
        offline
          ? Promise.resolve({
              available: false,
              source: "fallback" as const,
              latitude: lat,
              longitude: lon,
              weather: { temperatureC: 18, apparentTempC: 18, precipitationMm: 0, windSpeedKmh: 5, uvIndex: 2 },
            })
          : fetchOpenMeteoWalkWeather({ latitude: lat, longitude: lon, timeoutMs: 2000 }),
        offline
          ? Promise.resolve({ available: false, endpoint: "http://127.0.0.1:5600", error: "offline_mode" })
          : probeActivityWatch({ timeoutMs: 800 }),
        offline
          ? Promise.resolve({ available: false, endpoint: "http://127.0.0.1:8765", error: "offline_mode" })
          : probeAnkiConnect({ timeoutMs: 800 }),
        includeNearby && !offline
          ? queryNearbyPetPlaces({ latitude: lat, longitude: lon, kind: "veterinary", timeoutMs: 2500 })
          : Promise.resolve(null),
        includeMacCalendar
          ? readMacCalendarUpcoming({ timeoutMs: 2000 })
          : Promise.resolve(null),
      ]);

    const walkSafety = evaluateWalkSafety(weatherRes.weather, {
      species: species === "none" ? "dog" : species,
    });

    const vetSummary = buildVetVisitSummary(
      pet.chatMessages.map((m) => ({
        at: m.createdAt,
        role: "user",
        text: m.content,
      })),
      { petName: petRealName, species }
    );

    return jsonOk({
      petId,
      category: pet.category,
      today,
      holidayName,
      studyMode,
      calendarExportUrl: `/api/pets/${petId}/calendar.ics?nickname=${encodeURIComponent(user.nickname)}`,
      petCare: {
        species,
        weather: weatherRes,
        walkSafety,
        emergencyVetMapUrl: buildEmergencyVetMapUrl(lat, lon),
        nearbyVets,
        vetSummary,
      },
      studyLocalProbes: {
        activityWatch: awStatus,
        ankiConnect: ankiStatus,
        macCalendar,
      },
    });
  } catch (err) {
    return handleRouteError(err);
  }
}
