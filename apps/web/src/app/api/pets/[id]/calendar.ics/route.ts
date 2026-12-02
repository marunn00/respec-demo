import {
  buildDefaultPreventiveSchedule,
  buildPetCareIcs,
  type PetCalendarItem,
} from "@respec/domain-pet-care";
import {
  buildStudyScheduleIcs,
  seoulDate,
  type StudyCalendarEvent,
} from "@respec/domain-study-schedule";
import { prisma } from "@/lib/db";
import { COMPANION_MEMORY_KEYS } from "@/lib/pets";
import {
  ApiError,
  handleRouteError,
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
        tasks: {
          where: { status: "todo" },
          orderBy: { id: "asc" },
          take: 25,
        },
      },
    });
    if (!pet) throw new ApiError(404, "pet_not_found");

    const today = seoulDate(new Date());
    let icsBody: string;

    if (pet.category === "companion") {
      const rawSpecies = pet.memories.find(
        (m) => m.key === COMPANION_MEMORY_KEYS.petSpecies
      )?.content;
      const species: "dog" | "cat" | "none" =
        rawSpecies === "dog" || rawSpecies === "cat" ? rawSpecies : "dog";
      const realName =
        pet.memories.find((m) => m.key === COMPANION_MEMORY_KEYS.petName)
          ?.content ?? pet.name;

      const items: PetCalendarItem[] = [
        ...buildDefaultPreventiveSchedule(species, realName, today),
        ...pet.tasks.map((t, idx) => ({
          uid: `pet-task-${t.id}`,
          summary: `[${realName} 루틴] ${t.title}`,
          startDate: t.dueDate ? seoulDate(t.dueDate) : today,
          startTime: `${String(Math.min(21, 9 + idx)).padStart(2, "0")}:00`,
          durationMin: 20,
        })),
      ];
      icsBody = buildPetCareIcs(items, {
        calendarName: `re:spec ${realName} 케어 캘린더`,
      });
    } else {
      const events: StudyCalendarEvent[] = pet.tasks.map((t, idx) => {
        const startMin = Math.min(21 * 60, 16 * 60 + idx * 45);
        return {
          uid: `study-task-${t.id}`,
          summary: `[${pet.name}] ${t.title}`,
          description: `난이도 ${t.difficulty} · re:spec 학습 루틴`,
          date: t.dueDate ? seoulDate(t.dueDate) : today,
          startMin,
          endMin: startMin + 35,
        };
      });
      icsBody = buildStudyScheduleIcs(events, {
        calendarName: `re:spec ${pet.name} 학습 일정`,
      });
    }

    return new Response(icsBody, {
      status: 200,
      headers: {
        "Content-Type": "text/calendar; charset=utf-8",
        "Content-Disposition": `attachment; filename="respec-pet-${petId}.ics"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return handleRouteError(err);
  }
}
