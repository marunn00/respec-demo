import type { ShopCategoryKey, ShopDailyDealDetailDto } from "@/lib/decor/types";
import type { ShopItemDetailDto } from "@/lib/contracts";
import { inferScopeFromItem, type StudioScope } from "@/components/decor/decorStore";

export const SHOP_CATEGORY_TABS: ReadonlyArray<{
  key: ShopCategoryKey;
  label: string;
}> = [
  { key: "room_furniture", label: "방 가구" },
  { key: "yard", label: "마당" },
  { key: "theme", label: "벽지·바닥" },
  { key: "house_skin", label: "집 외관" },
  { key: "wearable", label: "펫 옷" },
];

export function filterShopItems(
  items: readonly ShopItemDetailDto[],
  category: ShopCategoryKey,
  query: string
): ShopItemDetailDto[] {
  const q = query.trim().toLowerCase();
  return items.filter((item) => {
    if (item.kind !== category) return false;
    if (!q) return true;
    return (
      item.name.toLowerCase().includes(q) ||
      item.description.toLowerCase().includes(q) ||
      item.id.toLowerCase().includes(q)
    );
  });
}

export function extractCloverShelf(items: readonly ShopItemDetailDto[]): ShopItemDetailDto[] {
  return items.filter((item) => item.currency === "clovers");
}

export function resolveShopItemPrice(
  item: ShopItemDetailDto,
  dailyDeals: readonly ShopDailyDealDetailDto[]
): {
  currency: "points" | "clovers";
  price: number;
  originalPrice: number;
  isDeal: boolean;
  discountPct: number;
} {
  const deal = dailyDeals.find((d) => d.itemId === item.id);
  if (deal && item.currency === "points") {
    return {
      currency: "points",
      price: deal.salePrice,
      originalPrice: deal.originalPrice,
      isDeal: true,
      discountPct: deal.discountPct,
    };
  }
  if (typeof item.salePrice === "number" && item.salePrice < item.price && item.currency === "points") {
    return {
      currency: "points",
      price: item.salePrice,
      originalPrice: item.price,
      isDeal: true,
      discountPct: Math.round(((item.price - item.salePrice) / item.price) * 100),
    };
  }
  return {
    currency: item.currency,
    price: item.price,
    originalPrice: item.price,
    isDeal: false,
    discountPct: 0,
  };
}

export function isSingleUnlockOwned(item: Pick<ShopItemDetailDto, "type" | "ownedCount">): boolean {
  return item.type === "room_theme" && item.ownedCount > 0;
}

export function ownedBadgeText(item: Pick<ShopItemDetailDto, "type" | "ownedCount">): string | null {
  if (item.ownedCount <= 0) return null;
  if (item.type === "room_theme") return "보유 중";
  return `보유 ${item.ownedCount}개`;
}

export function placeNowLabelForItem(item: Pick<ShopItemDetailDto, "kind" | "id">): string {
  const scope = inferScopeFromItem(item.id, "room");
  if (scope === "pet") return "바로 입혀 보기";
  if (item.kind === "theme" || item.kind === "house_skin") return "바로 적용하기";
  return "바로 놓기";
}

export function studioScopeToShopCategory(scope: StudioScope): ShopCategoryKey {
  if (scope === "yard") return "yard";
  if (scope === "pet") return "wearable";
  return "room_furniture";
}
