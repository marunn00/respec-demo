import { isHouseSkinId } from "@/lib/catalog";
import { getFurnitureFootprint } from "@/lib/decor/footprint";
import type { ShopItemDetailDto } from "@/lib/contracts";
import type { CatalogItem } from "@/lib/types";

export interface ItemFootprint {
  w: number;
  h: number;
}

/**
 * Tile footprint resolver backed by the shared `@/lib/decor/footprint` table
 * used identically by RoomWorld and BE-2 server validation.
 */
export function getItemFootprint(itemId: string, rotation = 0): ItemFootprint {
  return getFurnitureFootprint(itemId, rotation);
}

/** Compact tile size badge for drawer cards (e.g. `1×2`). */
export function formatShortTileSize(itemId: string, rotation = 0): string {
  const fp = getFurnitureFootprint(itemId, rotation);
  return `${fp.w}×${fp.h}`;
}

/** Human-readable size label for shop detail and studio cards. */
export function formatItemTileSize(item: CatalogItem | ShopItemDetailDto): string {
  if (item.type === "wearable") {
    const slotLabel = item.slot === "head" ? "머리" : item.slot === "face" ? "얼굴" : "등";
    return `펫 ${slotLabel} 슬롯`;
  }
  if (item.type === "room_theme") {
    return isHouseSkinId(item.id) || item.zone === "yard" ? "집 전체 외관" : "방 전체 벽지·바닥";
  }
  const fp = getFurnitureFootprint(item.id, 0);
  return `${fp.w}×${fp.h} 칸`;
}
