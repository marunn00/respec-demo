import {
  AMBIENT_SCRIPTS,
  selectAmbientOpening,
  type DialogueChip,
  type DialogueContext,
} from "@respec/dialogue-director";
import { prisma } from "./db";
import { COMPANION_MEMORY_KEYS } from "./pets";
import type { CompanionPetSpecies, TimePeriod } from "./types";

const PERIOD_HOUR: Record<TimePeriod, number> = {
  morning: 8,
  day: 14,
  sunset: 18,
  night: 22,
};

const HISTORY_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;

export interface CompanionOpening {
  scriptId: string;
  promptLead: string;
  text: string;
  chips: DialogueChip[];
  recommendedMode: "pet_care" | "health_watch" | "training" | "study_focus";
}

export async function pickCompanionOpening(
  petId: number,
  nickname: string,
  opts?: { period?: TimePeriod; domain?: "pet" | "study" }
): Promise<CompanionOpening> {
  const now = new Date();
  if (opts?.period) now.setHours(PERIOD_HOUR[opts.period], 0, 0, 0);

  const [memories, shown] = await Promise.all([
    prisma.petMemory.findMany({
      where: {
        petId,
        key: {
          in: [
            ...Object.values(COMPANION_MEMORY_KEYS),
            "schedule_focus_subjects",
          ],
        },
      },
      select: { key: true, content: true },
    }),
    prisma.ambientShown.findMany({
      where: { petId, shownAt: { gte: new Date(now.getTime() - HISTORY_WINDOW_MS) } },
      orderBy: { shownAt: "desc" },
      select: { scriptId: true, shownAt: true },
    }),
  ]);

  const mem = (key: string) => memories.find((m) => m.key === key)?.content;
  const rawSpecies = mem(COMPANION_MEMORY_KEYS.petSpecies);
  const petSpecies: CompanionPetSpecies =
    opts?.domain === "study"
      ? "none"
      : rawSpecies === "dog" || rawSpecies === "cat"
        ? rawSpecies
        : "none";

  const lastDomain = AMBIENT_SCRIPTS.find((s) => s.scriptId === shown[0]?.scriptId)?.domain;
  const preferredDomain =
    opts?.domain ??
    (petSpecies === "none" ? "study" : lastDomain === "pet" ? "study" : "pet");

  const ctx: DialogueContext = {
    nickname,
    petSpecies,
    petRealName: opts?.domain === "study" ? undefined : mem(COMPANION_MEMORY_KEYS.petName),
    favoriteSubject:
      mem("schedule_focus_subjects") ?? mem(COMPANION_MEMORY_KEYS.favoriteSubject),
    now,
  };

  const turn = selectAmbientOpening(ctx, shown, { preferredDomain });
  return {
    scriptId: turn.scriptId,
    promptLead: turn.promptLead,
    text: `${turn.openingText} ${turn.promptLead}`,
    chips: [...turn.chips],
    recommendedMode: turn.recommendedMode,
  };
}
