import {
  BLOCK_COMPLETED,
  evaluateReward as evaluateStudyReward,
} from "@respec/domain-study-schedule";
import type { DomainEvent } from "@respec/feature-contract";
import { prisma, runSqliteTx } from "@/lib/db";
import { computeLevelFromXp, getUserPet } from "@/lib/pets";
import {
  ApiError,
  handleRouteError,
  jsonOk,
  parsePositiveInt,
  readJsonBody,
  requireUserByNickname,
} from "@/lib/users";

function parseStudyLogReason(reason: string): {
  blockId: string;
  durationMin: number;
  warmup: boolean;
  favoriteSubject: boolean;
} | null {
  if (!reason.startsWith("study_block:")) return null;
  const parts = reason.split(":");
  if (parts.length < 5) return null;
  const blockId = parts[1];
  const durationMin = Number(parts[2]);
  if (!blockId || !Number.isFinite(durationMin)) return null;
  return {
    blockId,
    durationMin,
    warmup: parts[3] === "1",
    favoriteSubject: parts[4] === "1",
  };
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
      select: { id: true, xp: true, category: true },
    });
    if (!pet) {
      throw new ApiError(404, "pet_not_found");
    }

    const durationMin = Number(body.durationMin);
    if (!Number.isFinite(durationMin) || durationMin < 1 || durationMin > 600) {
      throw new ApiError(400, "invalid_duration_min");
    }

    const rawBlockId =
      typeof body.blockId === "string" && body.blockId.trim().length > 0
        ? body.blockId.trim().replace(/:/g, "_").slice(0, 64)
        : `blk_${Date.now()}`;
    const proof = body.proof === true;
    const warmup = body.warmup === true;
    const favoriteSubject = body.favoriteSubject === true;
    const now = new Date();

    const priorLogs = await prisma.pointLog.findMany({
      where: {
        userId: user.id,
        reason: { startsWith: "study_block:" },
      },
      orderBy: { createdAt: "asc" },
      select: { reason: true, createdAt: true },
    });

    const history: DomainEvent[] = [];
    for (const row of priorLogs) {
      const parsed = parseStudyLogReason(row.reason);
      if (!parsed) continue;
      history.push({
        type: BLOCK_COMPLETED,
        userId: user.id,
        at: row.createdAt,
        payload: {
          blockId: parsed.blockId,
          durationMin: parsed.durationMin,
          warmup: parsed.warmup,
          favoriteSubject: parsed.favoriteSubject,
        },
      });
    }

    const currentEvent: DomainEvent = {
      type: BLOCK_COMPLETED,
      userId: user.id,
      at: now,
      payload: {
        blockId: rawBlockId,
        durationMin,
        proof,
        warmup,
        favoriteSubject,
      },
    };

    const grant = evaluateStudyReward(currentEvent, history);
    if (!grant) {
      return jsonOk({
        granted: false,
        reason: "ineligible_or_capped_or_duplicate",
        rewardPoints: 0,
        rewardXp: 0,
        pet: await getUserPet(user.id, petId),
      });
    }

    const logReason = `study_block:${rawBlockId}:${Math.round(durationMin)}:${warmup ? 1 : 0}:${favoriteSubject ? 1 : 0}`;
    await runSqliteTx(async (tx) => {
      await tx.user.update({
        where: { id: user.id },
        data: { points: { increment: grant.points } },
      });
      const freshPet = await tx.pet.findUnique({
        where: { id: petId },
        select: { xp: true },
      });
      const nextXp = (freshPet?.xp ?? pet.xp) + grant.xp;
      await tx.pet.update({
        where: { id: petId },
        data: { xp: nextXp, level: computeLevelFromXp(nextXp) },
      });
      await tx.pointLog.create({
        data: {
          userId: user.id,
          delta: grant.points,
          reason: logReason,
        },
      });
    });

    return jsonOk({
      granted: true,
      rewardPoints: grant.points,
      rewardXp: grant.xp,
      reason: grant.reason,
      dedupeKey: grant.dedupeKey,
      pet: await getUserPet(user.id, petId),
    });
  } catch (err) {
    return handleRouteError(err);
  }
}
