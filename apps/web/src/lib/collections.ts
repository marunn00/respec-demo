import type { Prisma } from "@prisma/client";
import type { CollectionDto, CollectionEntryDto, CollectionKind, Season } from "./contracts";
import { prisma } from "./db";
import { publishUserEvent } from "./events";
import { now as clockNow } from "./life/clock";

export interface CollectionCatalogItem {
  kind: CollectionKind;
  itemKey: string;
  name: string;
  rarity: 1 | 2 | 3;
  hint: string;
  seasonal: Season | null;
}

export const COLLECTION_CATALOG: readonly CollectionCatalogItem[] = [
  // Creature (낚시 · 해변 · 텃밭)
  { kind: "creature", itemKey: "crucian_carp", name: "은빛 붕어", rarity: 1, hint: "부두에서 낚시를 하면 만날 수 있어요", seasonal: null },
  { kind: "creature", itemKey: "star_crab", name: "별집게", rarity: 1, hint: "남쪽 모래 해변이나 산책길에 나타나요", seasonal: null },
  { kind: "creature", itemKey: "firefly_lantern", name: "호롱 반딧불이", rarity: 2, hint: "여름 밤 꽃밭이나 숲에서 빛나요", seasonal: "summer" },
  { kind: "creature", itemKey: "golden_koi", name: "금빛 비단잉어", rarity: 3, hint: "운이 좋은 날 부두 낚시에서 드물게 올라와요", seasonal: null },
  { kind: "creature", itemKey: "snow_finch", name: "눈방울새", rarity: 2, hint: "겨울 산책길에서 종종 마주쳐요", seasonal: "winter" },

  // Constellation (별보기 · 사주)
  { kind: "constellation", itemKey: "star_dipper", name: "북두칠성 조각", rarity: 1, hint: "저녁 관측대에서 망원경으로 별을 보면 모아요", seasonal: null },
  { kind: "constellation", itemKey: "star_chunbun", name: "춘분 별자리", rarity: 2, hint: "봄 밤 하늘 관측대에서 찾을 수 있어요", seasonal: "spring" },
  { kind: "constellation", itemKey: "star_vega", name: "직녀별 편지", rarity: 2, hint: "여름 밤 별을 오래 바라보면 도착해요", seasonal: "summer" },
  { kind: "constellation", itemKey: "star_orion", name: "겨울 사냥꾼 자리", rarity: 2, hint: "겨울 밤 맑은 하늘에서 반짝여요", seasonal: "winter" },
  { kind: "constellation", itemKey: "star_aurora", name: "별숲 오로라 리본", rarity: 3, hint: "밤 관측 중 아주 드물게 만나는 하늘빛이에요", seasonal: null },

  // Seasonal (24절기 · 명절)
  { kind: "seasonal", itemKey: "season_plum", name: "입춘 매화 가지", rarity: 2, hint: "봄 절기에 섬을 거닐다 발견해요", seasonal: "spring" },
  { kind: "seasonal", itemKey: "season_lotus", name: "소만 연잎 우산", rarity: 2, hint: "비 오는 여름날 텃밭 주변에 생겨요", seasonal: "summer" },
  { kind: "seasonal", itemKey: "season_maple", name: "추분 단풍 책갈피", rarity: 2, hint: "가을 절기에 산책하면 주워 와요", seasonal: "autumn" },
  { kind: "seasonal", itemKey: "season_patjuk", name: "동지 팥죽 그릇", rarity: 2, hint: "겨울 절기에 부엌이나 광장에 놓여요", seasonal: "winter" },
  { kind: "seasonal", itemKey: "season_lantern", name: "추석 보름달 등불", rarity: 3, hint: "가을 보름달 아래서만 만날 수 있어요", seasonal: "autumn" },

  // Food (텃밭 · 요리 · 식단)
  { kind: "food", itemKey: "herb_basil", name: "향긋한 바질 잎", rarity: 1, hint: "텃밭을 가꾸거나 물 주기를 하면 자라요", seasonal: null },
  { kind: "food", itemKey: "sweet_tomato", name: "방울토마토 바구니", rarity: 1, hint: "식단 펫이 텃밭에서 직접 수확해 와요", seasonal: "summer" },
  { kind: "food", itemKey: "persimmon_dry", name: "가을 곶감 꼬치", rarity: 2, hint: "가을에 텃밭이나 산책을 하다 얻어요", seasonal: "autumn" },
  { kind: "food", itemKey: "citrus_yuja", name: "따뜻한 유자청", rarity: 2, hint: "겨울에 펫이 챙겨 주는 향긋한 선물이예요", seasonal: "winter" },

  // Keepsake (산책 · 우정 · 생활 기념품)
  { kind: "keepsake", itemKey: "shell_chime", name: "조개껍질 풍경", rarity: 1, hint: "해변 산책 중 펫이 주워 오는 작은 기념품이에요", seasonal: null },
  { kind: "keepsake", itemKey: "pressed_clover", name: "네잎 압화 책갈피", rarity: 2, hint: "꽃밭에서 산책하거나 멍때릴 때 가끔 찾아요", seasonal: "spring" },
  { kind: "keepsake", itemKey: "weather_prism", name: "무지개 물방울 프리즘", rarity: 2, hint: "날씨 펫과 함께 하늘을 살피면 생겨요", seasonal: null },
  { kind: "keepsake", itemKey: "starwood_pinecone", name: "별숲 황금 솔방울", rarity: 3, hint: "섬을 오래 산책한 펫이 소중히 들고 와요", seasonal: null },

  // Saju cards (사주 60갑자 / 오행 카드)
  { kind: "saju_card", itemKey: "element_wood", name: "청목(木) 시작의 부적", rarity: 1, hint: "사주 펫과 오늘의 기운을 확인하면 모아요", seasonal: null },
  { kind: "saju_card", itemKey: "element_fire", name: "적화(火) 온기의 부적", rarity: 1, hint: "사주 펫과 대화하거나 기운을 보면 모아요", seasonal: null },
  { kind: "saju_card", itemKey: "element_earth", name: "황토(土) 중심의 부적", rarity: 1, hint: "일상 기록을 꾸준히 남기면 모아요", seasonal: null },
  { kind: "saju_card", itemKey: "element_metal", name: "백금(金) 결단의 부적", rarity: 2, hint: "할 일이나 루틴을 매듭지으면 얻어요", seasonal: null },
  { kind: "saju_card", itemKey: "element_water", name: "현수(水) 지혜의 부적", rarity: 2, hint: "밤에 사주 펫과 하루를 돌아보면 모아요", seasonal: null },
  { kind: "saju_card", itemKey: "memory_ipchun_star", name: "기억 카드 · 첫 별의 약속", rarity: 3, hint: "별숲 한판에서 별을 모으면 주간 1회 발견해요", seasonal: null },
  { kind: "saju_card", itemKey: "memory_rainy_tea", name: "기억 카드 · 빗소리 다실", rarity: 3, hint: "별숲 한판에서 맑은 호흡을 맞추면 발견해요", seasonal: null },
  { kind: "saju_card", itemKey: "memory_autumn_lantern", name: "기억 카드 · 별빛 초롱", rarity: 3, hint: "별숲 한판 도전을 이어가면 드물게 열려요", seasonal: null },
  { kind: "saju_card", itemKey: "memory_full_moon", name: "기억 카드 · 보름달 소원", rarity: 3, hint: "별숲 한판에서 빛나는 시너지를 내면 만날 수 있어요", seasonal: null },
];

const CATALOG_BY_KEY = new Map<string, CollectionCatalogItem>(
  COLLECTION_CATALOG.map((c) => [`${c.kind}:${c.itemKey}`, c])
);

export function findCollectionCatalogItem(
  kind: string,
  itemKey: string
): CollectionCatalogItem | undefined {
  return CATALOG_BY_KEY.get(`${kind}:${itemKey}`);
}

export function findCollectionCatalogByKey(itemKey: string): CollectionCatalogItem | undefined {
  return COLLECTION_CATALOG.find((c) => c.itemKey === itemKey);
}

/**
 * Unlocks or increments a user's collection entry inside a transaction.
 * Duplicate discoveries still increment `count` and grant +1 bonus clover.
 */
export async function unlockCollectionEntryTx(
  tx: Prisma.TransactionClient,
  input: {
    userId: number;
    petId: number | null;
    kind: CollectionKind;
    itemKey: string;
    note?: string | null;
    at?: Date;
  }
): Promise<{
  isNew: boolean;
  entry: CollectionEntryDto;
  bonusClovers: number;
  nickname: string;
}> {
  const at = input.at ?? clockNow();
  const cat = findCollectionCatalogItem(input.kind, input.itemKey);
  const rarity = cat?.rarity ?? 1;
  const name = cat?.name ?? input.itemKey;

  const existing = await tx.collectionEntry.findUnique({
    where: {
      userId_kind_itemKey: {
        userId: input.userId,
        kind: input.kind,
        itemKey: input.itemKey,
      },
    },
  });

  const user = await tx.user.findUniqueOrThrow({
    where: { id: input.userId },
    select: { nickname: true },
  });

  let row;
  let isNew = false;
  let bonusClovers = 0;

  if (existing) {
    row = await tx.collectionEntry.update({
      where: { id: existing.id },
      data: {
        count: { increment: 1 },
        ...(input.note ? { note: input.note } : {}),
      },
    });
    bonusClovers = 1;
    await tx.user.update({
      where: { id: input.userId },
      data: { clovers: { increment: bonusClovers } },
    });
    await tx.pointLog.create({
      data: {
        userId: input.userId,
        petId: input.petId,
        currency: "clovers",
        source: "collectible",
        delta: bonusClovers,
        reason: `도감 중복 보상: ${name}`,
        createdAt: at,
      },
    });
  } else {
    isNew = true;
    row = await tx.collectionEntry.create({
      data: {
        userId: input.userId,
        petId: input.petId,
        kind: input.kind,
        itemKey: input.itemKey,
        rarity,
        count: 1,
        note: input.note ?? null,
        discoveredAt: at,
      },
    });
  }

  return {
    isNew,
    bonusClovers,
    nickname: user.nickname,
    entry: {
      kind: row.kind as CollectionKind,
      itemKey: row.itemKey,
      name,
      rarity: (row.rarity === 2 || row.rarity === 3 ? row.rarity : 1) as 1 | 2 | 3,
      count: row.count,
      discoveredAt: row.discoveredAt.toISOString(),
      note: row.note,
      petId: row.petId,
    },
  };
}

export function emitCollectionUnlocked(
  nickname: string,
  entry: CollectionEntryDto,
  isNew: boolean,
  at: Date = clockNow()
): void {
  publishUserEvent({
    type: "collection_unlocked",
    nickname,
    petId: entry.petId ?? undefined,
    payload: {
      kind: entry.kind,
      itemKey: entry.itemKey,
      name: entry.name,
      rarity: entry.rarity,
      isNew,
    },
    ts: at.toISOString(),
  });
}

export async function getUserCollections(userId: number): Promise<CollectionDto> {
  const rows = await prisma.collectionEntry.findMany({
    where: { userId },
    orderBy: [{ discoveredAt: "desc" }, { id: "desc" }],
  });

  const discoveredSet = new Set<string>();
  const entries: CollectionEntryDto[] = rows.map((row) => {
    discoveredSet.add(`${row.kind}:${row.itemKey}`);
    const cat = findCollectionCatalogItem(row.kind, row.itemKey);
    return {
      kind: row.kind as CollectionKind,
      itemKey: row.itemKey,
      name: cat?.name ?? row.itemKey,
      rarity: (row.rarity === 2 || row.rarity === 3 ? row.rarity : 1) as 1 | 2 | 3,
      count: row.count,
      discoveredAt: row.discoveredAt.toISOString(),
      note: row.note,
      petId: row.petId,
    };
  });

  const catalog = COLLECTION_CATALOG.filter(
    (item) => !discoveredSet.has(`${item.kind}:${item.itemKey}`)
  ).map((item) => ({ ...item }));

  return { entries, catalog };
}
