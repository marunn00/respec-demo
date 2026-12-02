import { prisma } from "./db";
import { STARTER_ROOM_BY_CATEGORY } from "./catalog";
import { publishUserEvent } from "./events";
import {
  getIslandTierSpec,
  ISLAND_EXPANSION_ITEM_TYPE,
  resolveIslandLevelFromOwnedIds,
} from "./island";
import { checkRisk, fixedSafetyMessage, validateDietSafety } from "./safety";
import { ApiError } from "./users";
import type {
  CompanionPetSpecies,
  CompanionProfile,
  FormStage,
  GoalCategory,
  LifeCategory,
  PetCategory,
  PetGenome,
  PetTrack,
  PetWearables,
  Rarity,
  ScheduleProfile,
  SpeciesId,
} from "./types";

export const MAX_ACTIVE_PETS = 8;

const GOAL_CATEGORIES: readonly GoalCategory[] = [
  "study",
  "schedule",
  "cert",
  "diet",
  "travel",
  "bucket",
  "custom",
];
const LIFE_CATEGORIES: readonly LifeCategory[] = [
  "companion",
  "saju",
  "compat",
  "love",
  "custom_life",
];
const SPECIES_IDS: readonly SpeciesId[] = [
  "fox",
  "cat",
  "owl",
  "dragon",
  "shiba",
  "spirit",
  "lumi",
];

export const COMPANION_MEMORY_KEYS = {
  petSpecies: "companion_pet_species",
  petName: "companion_pet_name",
  favoriteSubject: "companion_favorite_subject",
} as const;

export const SCHEDULE_MEMORY_KEYS = {
  timetableSummary: "schedule_timetable",
  focusSubjects: "schedule_focus_subjects",
  fileName: "schedule_file_name",
  filePath: "schedule_file_path",
  studyType: "schedule_study_type",
  examDates: "schedule_exam_dates",
  isVacation: "schedule_is_vacation",
  pdfSnapshot: "schedule_pdf_snapshot",
} as const;

function parseCompanionProfile(raw: unknown): CompanionProfile {
  const src = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>;
  const petSpecies: CompanionPetSpecies =
    src.petSpecies === "dog" || src.petSpecies === "cat" ? src.petSpecies : "none";
  const clean = (v: unknown, max: number) =>
    typeof v === "string" && v.trim().length > 0 ? v.trim().slice(0, max) : undefined;
  return {
    petSpecies,
    petName: clean(src.petName, 20),
    favoriteSubject: clean(src.favoriteSubject, 20),
  };
}

function parseScheduleProfile(raw: unknown): ScheduleProfile | undefined {
  if (typeof raw !== "object" || raw === null) return undefined;
  const src = raw as Record<string, unknown>;
  const clean = (v: unknown, max: number) =>
    typeof v === "string" && v.trim().length > 0 ? v.trim().slice(0, max) : undefined;
  const timetableSummary = clean(src.timetableSummary, 1500);
  const focusSubjects = clean(src.focusSubjects, 80);
  const fileName = clean(src.fileName, 120);
  const rawFilePath = clean(src.filePath, 240);
  const filePath =
    rawFilePath && rawFilePath.startsWith("/uploads/timetables/")
      ? rawFilePath
      : undefined;
  if (!timetableSummary && !focusSubjects && !fileName && !filePath) return undefined;
  return { timetableSummary, focusSubjects, fileName, filePath };
}

export function computeLevelFromXp(xp: number): number {
  return Math.floor(Math.max(0, xp) / 50) + 1;
}

export interface PlacedFurnitureItem {
  id: number;
  itemId: string;
  x: number;
  y: number;
  rotation: number;
}

export interface PetRoomSummary {
  id: number;
  themeId: string;
  furniture: PlacedFurnitureItem[];
}

export interface PetSummary {
  id: number;
  userId: number;
  track: PetTrack;
  category: PetCategory;
  name: string;
  species: SpeciesId;
  formStage: FormStage;
  rarity: Rarity;
  archetype: string;
  genome: PetGenome;
  wearables: PetWearables;
  xp: number;
  level: number;
  streak: number;
  mood: string;
  isOnDesktop: boolean;
  lastProactiveAt: string | null;
  room: PetRoomSummary | null;
  createdAt: string;
  updatedAt: string;
}

function parseGenomeJson(
  raw: string,
  fallbackSpecies: SpeciesId,
  fallbackStage: FormStage,
  fallbackRarity: Rarity,
  fallbackArchetype: string
): PetGenome {
  try {
    return JSON.parse(raw) as PetGenome;
  } catch {
    return {
      species: fallbackSpecies,
      formStage: fallbackStage,
      paletteId: "default",
      rarity: fallbackRarity,
      traits: {
        headGear: "none",
        tailBack: "tail_1",
        auraWing: "none",
        eyes: "default",
        effect: "none",
      },
      archetype: fallbackArchetype,
    };
  }
}

export const PET_WITH_ROOM_INCLUDE = {
  room: {
    include: {
      furniture: { orderBy: { id: "asc" as const } },
    },
  },
} as const;

export function parseWearablesJson(raw: string): PetWearables {
  try {
    const parsed = JSON.parse(raw) as Partial<PetWearables>;
    return {
      head: parsed.head ?? null,
      face: parsed.face ?? null,
      back: parsed.back ?? null,
    };
  } catch {
    return { head: null, face: null, back: null };
  }
}

export function serializePet(pet: {
  id: number;
  userId: number;
  track: string;
  category: string;
  name: string;
  species: string;
  formStage: number;
  rarity: string;
  archetype: string;
  genomeJson: string;
  wearablesJson: string;
  xp: number;
  level: number;
  streak: number;
  mood: string;
  isOnDesktop: boolean;
  lastProactiveAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  room?: {
    id: number;
    themeId: string;
    furniture: {
      id: number;
      itemId: string;
      x: number;
      y: number;
      rotation: number;
    }[];
  } | null;
}): PetSummary {
  const species = pet.species as SpeciesId;
  const formStage = (pet.formStage === 2 || pet.formStage === 3 ? pet.formStage : 1) as FormStage;
  const rarity = pet.rarity as Rarity;

  return {
    id: pet.id,
    userId: pet.userId,
    track: pet.track as PetTrack,
    category: pet.category as PetCategory,
    name: pet.name,
    species,
    formStage,
    rarity,
    archetype: pet.archetype,
    genome: parseGenomeJson(
      pet.genomeJson,
      species,
      formStage,
      rarity,
      pet.archetype
    ),
    wearables: parseWearablesJson(pet.wearablesJson),
    xp: pet.xp,
    level: pet.level,
    streak: pet.streak,
    mood: pet.mood,
    isOnDesktop: pet.isOnDesktop,
    lastProactiveAt: pet.lastProactiveAt ? pet.lastProactiveAt.toISOString() : null,
    room: pet.room
      ? {
          id: pet.room.id,
          themeId: pet.room.themeId,
          furniture: pet.room.furniture.map((f) => ({
            id: f.id,
            itemId: f.itemId,
            x: f.x,
            y: f.y,
            rotation: f.rotation,
          })),
        }
      : null,
    createdAt: pet.createdAt.toISOString(),
    updatedAt: pet.updatedAt.toISOString(),
  };
}

export async function listUserPets(userId: number): Promise<PetSummary[]> {
  const pets = await prisma.pet.findMany({
    where: { userId },
    include: {
      room: {
        include: {
          furniture: { orderBy: { id: "asc" } },
        },
      },
    },
    orderBy: { id: "asc" },
  });
  return pets.map(serializePet);
}

export async function getUserPet(
  userId: number,
  petId: number
): Promise<PetSummary> {
  const pet = await prisma.pet.findFirst({
    where: { id: petId, userId },
    include: {
      room: {
        include: {
          furniture: { orderBy: { id: "asc" } },
        },
      },
    },
  });
  if (!pet) {
    throw new ApiError(404, "pet_not_found");
  }
  return serializePet(pet);
}

function validatePetInput(input: {
  track: unknown;
  category: unknown;
  name: unknown;
  species: unknown;
  goalTitle?: unknown;
  companion?: unknown;
  schedule?: unknown;
}): {
  track: PetTrack;
  category: PetCategory;
  name: string;
  species: SpeciesId;
  goalTitle?: string;
  rawGoalTitle?: string;
  companion?: CompanionProfile;
  schedule?: ScheduleProfile;
} {
  if (input.track !== "goal" && input.track !== "life") {
    throw new ApiError(400, "invalid_track");
  }
  const track = input.track as PetTrack;

  if (typeof input.category !== "string") {
    throw new ApiError(400, "invalid_category");
  }
  const validCategories: readonly string[] =
    track === "goal" ? GOAL_CATEGORIES : LIFE_CATEGORIES;
  if (!validCategories.includes(input.category)) {
    throw new ApiError(400, "invalid_category");
  }
  const category = input.category as PetCategory;

  if (typeof input.name !== "string") {
    throw new ApiError(400, "invalid_pet_name");
  }
  const name = input.name.trim();
  if (name.length < 1 || name.length > 30) {
    throw new ApiError(400, "invalid_pet_name");
  }

  if (
    typeof input.species !== "string" ||
    !(SPECIES_IDS as readonly string[]).includes(input.species)
  ) {
    throw new ApiError(400, "invalid_species");
  }
  const isCompanion = category === "companion";
  const isSchedule = category === "schedule";
  const species: SpeciesId = input.species as SpeciesId;

  const rawGoalTitle =
    typeof input.goalTitle === "string" && input.goalTitle.trim().length > 0
      ? input.goalTitle.trim()
      : undefined;
  const goalTitle = rawGoalTitle ? rawGoalTitle.slice(0, 120) : undefined;

  return {
    track,
    category,
    name,
    species,
    goalTitle,
    rawGoalTitle,
    companion: isCompanion ? parseCompanionProfile(input.companion) : undefined,
    schedule: isSchedule ? parseScheduleProfile(input.schedule) : undefined,
  };
}

function validateAdoptionGoalSafety(
  birthYear: number,
  goalText: string
): void {
  const risk = checkRisk(goalText);
  if (risk.risk) {
    const msg = fixedSafetyMessage(risk.kind);
    throw new ApiError(
      400,
      risk.kind === "eating_disorder"
        ? "safety_eating_disorder_blocked"
        : "safety_crisis_blocked",
      {
        safetyBlocked: true,
        safetyKind: risk.kind,
        message: msg,
      }
    );
  }

  const dietCheck = validateDietSafety(birthYear, goalText);
  if (!dietCheck.allowed) {
    const code =
      dietCheck.safetyKind === "minor_diet"
        ? "diet_minor_blocked"
        : "diet_extreme_blocked";
    throw new ApiError(400, code, {
      safetyBlocked: true,
      safetyKind: dietCheck.safetyKind ?? "extreme_diet",
      message: dietCheck.reason ?? "",
      reason: dietCheck.reason ?? "",
      redirectedGoal: dietCheck.redirectedGoal,
    });
  }
}

export async function createPet(
  userId: number,
  rawInput: {
    track: PetTrack;
    category: PetCategory;
    name: string;
    species: SpeciesId;
    goalTitle?: string;
    companion?: unknown;
    schedule?: unknown;
  }
): Promise<PetSummary> {
  const input = validatePetInput(rawInput);
  const starter = STARTER_ROOM_BY_CATEGORY[input.category];
  const archetype =
    input.category === "companion"
      ? "반려동물 돌봄 동반자"
      : input.category === "schedule"
        ? "시간표 맞춤 코치"
        : input.track === "life"
          ? "운명의 길잡이"
          : "균형 잡힌 동반자";
  const defaultGenome: PetGenome = {
    species: input.species,
    formStage: 1,
    paletteId: "default",
    rarity: "common",
    traits: {
      headGear: "none",
      tailBack: "tail_1",
      auraWing: "none",
      eyes: "default",
      effect: "none",
    },
    archetype,
  };
  const defaultWearables: PetWearables = {
    head: null,
    face: null,
    back: null,
  };

  const { pet, nickname } = await prisma.$transaction(async (tx) => {
    const [activeCount, expRows] = await Promise.all([
      tx.pet.count({ where: { userId } }),
      tx.inventoryItem.findMany({
        where: { userId, type: ISLAND_EXPANSION_ITEM_TYPE, quantity: { gte: 1 } },
        select: { itemId: true },
      }),
    ]);
    const islandCap = Math.max(
      MAX_ACTIVE_PETS,
      getIslandTierSpec(resolveIslandLevelFromOwnedIds(expRows.map((r) => r.itemId))).residentCap
    );
    if (activeCount >= islandCap) {
      throw new ApiError(400, "pet_limit_reached");
    }

    const user = await tx.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new ApiError(404, "user_not_found");
    }

    if (input.track === "goal" && input.rawGoalTitle) {
      validateAdoptionGoalSafety(user.birthYear, input.rawGoalTitle);
    }

    const created = await tx.pet.create({
      data: {
        userId,
        track: input.track,
        category: input.category,
        name: input.name,
        species: input.species,
        formStage: 1,
        rarity: "common",
        archetype,
        genomeJson: JSON.stringify(defaultGenome),
        wearablesJson: JSON.stringify(defaultWearables),
        xp: 0,
        level: computeLevelFromXp(0),
        streak: 0,
        mood: "calm",
        room: {
          create: {
            themeId: starter.themeId,
            furniture: {
              create: starter.furniture.map((item) => ({
                itemId: item.itemId,
                x: item.x,
                y: item.y,
                rotation: item.rotation,
              })),
            },
          },
        },
      },
      include: {
        room: {
          include: {
            furniture: { orderBy: { id: "asc" } },
          },
        },
      },
    });

    if (input.companion) {
      const entries: Array<[string, string | undefined]> = [
        [COMPANION_MEMORY_KEYS.petSpecies, input.companion.petSpecies],
        [COMPANION_MEMORY_KEYS.petName, input.companion.petName],
        [COMPANION_MEMORY_KEYS.favoriteSubject, input.companion.favoriteSubject],
      ];
      for (const [key, content] of entries) {
        if (!content) continue;
        await tx.petMemory.create({
          data: { petId: created.id, key, content, importance: 3 },
        });
      }
    }

    if (input.schedule) {
      const entries: Array<[string, string | undefined]> = [
        [SCHEDULE_MEMORY_KEYS.timetableSummary, input.schedule.timetableSummary],
        [SCHEDULE_MEMORY_KEYS.focusSubjects, input.schedule.focusSubjects],
        [SCHEDULE_MEMORY_KEYS.fileName, input.schedule.fileName],
        [SCHEDULE_MEMORY_KEYS.filePath, input.schedule.filePath],
      ];
      for (const [key, content] of entries) {
        if (!content) continue;
        await tx.petMemory.create({
          data: { petId: created.id, key, content, importance: 3 },
        });
      }
    }

    if (input.track === "goal" && input.goalTitle) {
      await tx.goalPlan.create({
        data: {
          petId: created.id,
          goalTitle: input.goalTitle,
          status: "active",
        },
      });
    }

    // Keep Task 3's hybrid (owned - used) inventory accounting consistent with starter props
    await tx.inventoryItem.upsert({
      where: {
        userId_itemId: { userId, itemId: starter.themeId },
      },
      create: {
        userId,
        itemId: starter.themeId,
        type: "room_theme",
        quantity: 1,
      },
      update: {},
    });

    for (const item of starter.furniture) {
      await tx.inventoryItem.upsert({
        where: {
          userId_itemId: { userId, itemId: item.itemId },
        },
        create: {
          userId,
          itemId: item.itemId,
          type: "furniture",
          quantity: 1,
        },
        update: {
          quantity: { increment: 1 },
        },
      });
    }

    if (user.activePetId === null) {
      await tx.user.update({
        where: { id: userId },
        data: { activePetId: created.id },
      });
    }

    return { pet: serializePet(created), nickname: user.nickname };
  });

  publishUserEvent({
    type: "pet_updated",
    nickname,
    petId: pet.id,
    payload: { action: "created" },
    ts: new Date().toISOString(),
  });

  return pet;
}

export async function deleteUserPet(
  userId: number,
  petId: number
): Promise<void> {
  const { nickname } = await prisma.$transaction(async (tx) => {
    const existing = await tx.pet.findFirst({
      where: { id: petId, userId },
      select: { id: true },
    });
    if (!existing) {
      throw new ApiError(404, "pet_not_found");
    }

    await tx.pet.delete({ where: { id: petId } });

    const user = await tx.user.findUnique({
      where: { id: userId },
      select: { nickname: true, activePetId: true },
    });
    if (!user) {
      throw new ApiError(404, "user_not_found");
    }

    if (user.activePetId === petId) {
      const nextPet = await tx.pet.findFirst({
        where: { userId },
        orderBy: { id: "asc" },
        select: { id: true },
      });
      await tx.user.update({
        where: { id: userId },
        data: { activePetId: nextPet?.id ?? null },
      });
    }

    return { nickname: user.nickname };
  });

  publishUserEvent({
    type: "pet_updated",
    nickname,
    petId,
    payload: { action: "deleted" },
    ts: new Date().toISOString(),
  });
}

export async function togglePetDesktop(
  userId: number,
  petId: number,
  isOnDesktop: boolean
): Promise<PetSummary> {
  if (typeof isOnDesktop !== "boolean") {
    throw new ApiError(400, "invalid_is_on_desktop");
  }

  const { pet, nickname } = await prisma.$transaction(async (tx) => {
    const existing = await tx.pet.findFirst({
      where: { id: petId, userId },
      select: { id: true },
    });
    if (!existing) {
      throw new ApiError(404, "pet_not_found");
    }

    if (isOnDesktop) {
      await tx.pet.updateMany({
        where: { userId, id: { not: petId }, isOnDesktop: true },
        data: { isOnDesktop: false },
      });
    }

    const updated = await tx.pet.update({
      where: { id: petId },
      data: { isOnDesktop },
      include: {
        room: {
          include: {
            furniture: { orderBy: { id: "asc" } },
          },
        },
      },
    });

    const user = await tx.user.findUnique({
      where: { id: userId },
      select: { nickname: true },
    });

    return {
      pet: serializePet(updated),
      nickname: user?.nickname ?? "",
    };
  });

  if (nickname) {
    publishUserEvent({
      type: "desktop_toggled",
      nickname,
      petId: pet.id,
      payload: { isOnDesktop },
      ts: new Date().toISOString(),
    });
  }

  return pet;
}
