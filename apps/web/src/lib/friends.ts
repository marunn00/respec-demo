import { prisma, runSqliteTx } from "./db";
import { PET_WITH_ROOM_INCLUDE, serializePet, type PetSummary } from "./pets";
import { ApiError, normalizeNickname, requireUserByNickname } from "./users";

export interface GuestbookEntrySummary {
  id: number;
  targetUserId: number;
  petId: number | null;
  authorNickname: string;
  content: string;
  createdAt: string;
}

export interface FriendSummary {
  id: number;
  nickname: string;
  activePetId: number | null;
  activePet: PetSummary | null;
  petCount: number;
  pets: PetSummary[];
}

export interface FriendDetailResult {
  friend: {
    id: number;
    nickname: string;
    activePetId: number | null;
    pets: PetSummary[];
  };
  activePet: PetSummary | null;
  pets: PetSummary[];
  guestbook: GuestbookEntrySummary[];
  isFriend: boolean;
}

function serializeGuestbookEntry(row: {
  id: number;
  targetUserId: number;
  petId: number | null;
  authorNickname: string;
  content: string;
  createdAt: Date;
}): GuestbookEntrySummary {
  return {
    id: row.id,
    targetUserId: row.targetUserId,
    petId: row.petId,
    authorNickname: row.authorNickname,
    content: row.content,
    createdAt: row.createdAt.toISOString(),
  };
}

function buildFriendSummary(friend: {
  id: number;
  nickname: string;
  activePetId: number | null;
  pets: Parameters<typeof serializePet>[0][];
}): FriendSummary {
  const pets = friend.pets.map(serializePet);
  const activePet =
    pets.find((p) => p.id === friend.activePetId) ?? pets[0] ?? null;

  return {
    id: friend.id,
    nickname: friend.nickname,
    activePetId: friend.activePetId,
    activePet,
    petCount: pets.length,
    pets,
  };
}

/** Lists all friends for a user along with each friend's pets and decorated rooms. */
export async function listFriends(userId: number): Promise<FriendSummary[]> {
  const rows = await prisma.friendship.findMany({
    where: { userId },
    include: {
      friend: {
        include: {
          pets: {
            include: PET_WITH_ROOM_INCLUDE,
            orderBy: { id: "asc" },
          },
        },
      },
    },
    orderBy: { id: "asc" },
  });

  return rows.map((row) => buildFriendSummary(row.friend));
}

/** Creates a mutual friendship between the current user and another user by nickname. */
export async function addFriend(
  userId: number,
  friendNicknameRaw: unknown
): Promise<FriendSummary> {
  const target = await requireUserByNickname(friendNicknameRaw);
  if (target.id === userId) {
    throw new ApiError(400, "cannot_add_self");
  }

  await runSqliteTx(async (tx) => {
    await tx.friendship.upsert({
      where: { userId_friendId: { userId, friendId: target.id } },
      create: { userId, friendId: target.id },
      update: {},
    });
    await tx.friendship.upsert({
      where: { userId_friendId: { userId: target.id, friendId: userId } },
      create: { userId: target.id, friendId: userId },
      update: {},
    });
  });

  const friendUser = await prisma.user.findUniqueOrThrow({
    where: { id: target.id },
    include: {
      pets: {
        include: PET_WITH_ROOM_INCLUDE,
        orderBy: { id: "asc" },
      },
    },
  });

  return buildFriendSummary(friendUser);
}

/** Fetches a friend's decorated pets/rooms and newest-first guestbook entries. */
export async function getFriendRoomDetail(
  friendNicknameRaw: unknown,
  viewerNicknameRaw?: unknown
): Promise<FriendDetailResult> {
  const target = await requireUserByNickname(friendNicknameRaw);

  let isFriend = false;
  if (
    typeof viewerNicknameRaw === "string" &&
    viewerNicknameRaw.trim().length > 0
  ) {
    const viewer = await requireUserByNickname(viewerNicknameRaw);
    const link = await prisma.friendship.findUnique({
      where: {
        userId_friendId: { userId: viewer.id, friendId: target.id },
      },
      select: { id: true },
    });
    isFriend = Boolean(link);
  }

  const [petRows, guestbookRows] = await Promise.all([
    prisma.pet.findMany({
      where: { userId: target.id },
      include: PET_WITH_ROOM_INCLUDE,
      orderBy: { id: "asc" },
    }),
    prisma.guestbookEntry.findMany({
      where: { targetUserId: target.id },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 50,
    }),
  ]);

  const pets = petRows.map(serializePet);
  const activePet =
    pets.find((p) => p.id === target.activePetId) ?? pets[0] ?? null;

  return {
    friend: {
      id: target.id,
      nickname: target.nickname,
      activePetId: target.activePetId,
      pets,
    },
    activePet,
    pets,
    guestbook: guestbookRows.map(serializeGuestbookEntry),
    isFriend,
  };
}

/** Lists guestbook entries for a target user ordered newest-first. */
export async function listGuestbookEntries(
  targetNicknameRaw: unknown
): Promise<GuestbookEntrySummary[]> {
  const target = await requireUserByNickname(targetNicknameRaw);
  const rows = await prisma.guestbookEntry.findMany({
    where: { targetUserId: target.id },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 50,
  });
  return rows.map(serializeGuestbookEntry);
}

/** Creates a validated guestbook entry on a friend's profile/pet room. */
export async function createGuestbookEntry(
  targetNicknameRaw: unknown,
  input: {
    authorNickname: unknown;
    content: unknown;
    petId?: unknown;
  }
): Promise<GuestbookEntrySummary> {
  const target = await requireUserByNickname(targetNicknameRaw);
  const authorNickname = normalizeNickname(input.authorNickname);

  if (typeof input.content !== "string") {
    throw new ApiError(400, "invalid_guestbook_content");
  }
  const content = input.content.trim();
  if (content.length < 1 || content.length > 300) {
    throw new ApiError(400, "invalid_guestbook_content");
  }

  let resolvedPetId: number | null = target.activePetId ?? null;
  if (input.petId !== undefined && input.petId !== null) {
    if (
      typeof input.petId !== "number" ||
      !Number.isSafeInteger(input.petId) ||
      input.petId <= 0
    ) {
      throw new ApiError(400, "invalid_pet_id");
    }
    const pet = await prisma.pet.findFirst({
      where: { id: input.petId, userId: target.id },
      select: { id: true },
    });
    if (!pet) {
      throw new ApiError(404, "pet_not_found");
    }
    resolvedPetId = pet.id;
  }

  const created = await prisma.guestbookEntry.create({
    data: {
      targetUserId: target.id,
      petId: resolvedPetId,
      authorNickname,
      content,
    },
  });

  return serializeGuestbookEntry(created);
}
