import type {
  CatalogFootprint,
  ShopCategoryKey,
} from "../catalog";
import type {
  DecorDraftDto,
  DecorDraftItem,
  DecorRotation,
  DecorScope,
} from "../contracts";
import type { PetSummary } from "../pets";
import type { CatalogItemType, WearableSlot } from "../types";

export type {
  DecorDraftDto,
  DecorDraftItem,
  DecorRotation,
  DecorScope,
};

export type { CatalogFootprint as DecorFootprint, ShopCategoryKey };

export type DecorItemErrorCode =
  | "invalid_key"
  | "invalid_item"
  | "wrong_scope"
  | "invalid_rotation"
  | "out_of_bounds"
  | "tile_occupied"
  | "item_not_owned"
  | "insufficient_quantity";

export interface DecorItemErrorDto {
  key: string;
  index: number;
  itemId: string;
  code: DecorItemErrorCode;
  message: string;
  conflictsWithKey?: string;
}

export interface DecorSaveResultDto {
  draft: DecorDraftDto;
  /** Maps submitted draft item keys (e.g. "new:1") to persisted stable row keys (e.g. "42"). */
  keyMap: Record<string, string>;
  pet: PetSummary;
}

export type DecorUsageScope = "room" | "yard" | "wearable";

export interface DecorInventoryUsageDto {
  petId: number;
  petName: string;
  scope: DecorUsageScope;
  placementId?: number;
  x?: number;
  y?: number;
  slot?: WearableSlot;
}

export interface DecorInventoryItemDto {
  itemId: string;
  name: string;
  type: CatalogItemType;
  kind: ShopCategoryKey;
  zone: "room" | "yard" | "wearable";
  category: string;
  description: string;
  slot?: WearableSlot;
  footprint: CatalogFootprint;
  emitsLight?: boolean;
  paletteHex?: string;
  price: number;
  currency: "points" | "clovers";
  ownedQty: number;
  usedQty: number;
  remainingQty: number;
  availableQty: number;
  usedIn: DecorInventoryUsageDto[];
}

export interface DecorInventoryResponseDto {
  scope: "all" | DecorScope | "wearable";
  items: DecorInventoryItemDto[];
}

export interface WearablesPutInputDto {
  head: string | null;
  face: string | null;
  back: string | null;
  swap?: boolean;
  moveFromPetId?: number;
}

export interface WearablesMovedNoticeDto {
  slot: WearableSlot;
  itemId: string;
  fromPetId: number;
  fromPetName: string;
}

export interface WearablesPutResultDto {
  pet: PetSummary;
  wearables: {
    head: string | null;
    face: string | null;
    back: string | null;
  };
  movedFrom: WearablesMovedNoticeDto[];
}

export interface ShopItemDetailDto {
  id: string;
  name: string;
  type: CatalogItemType;
  kind: ShopCategoryKey;
  slot?: WearableSlot;
  zone: "room" | "yard" | "wearable";
  footprint: CatalogFootprint;
  category: string;
  description: string;
  emitsLight?: boolean;
  paletteHex?: string;
  price: number;
  salePrice?: number;
  currency: "points" | "clovers";
  ownedCount: number;
  usedCount: number;
  remainingCount: number;
}

export interface ShopCategoryGroupDto {
  key: ShopCategoryKey;
  label: string;
  items: ShopItemDetailDto[];
}

export interface ShopDailyDealDetailDto {
  itemId: string;
  currency: "points" | "clovers";
  originalPrice: number;
  salePrice: number;
  discountPct: number;
}

export interface ShopCatalogResponseDto {
  items: ShopItemDetailDto[];
  categories: ShopCategoryGroupDto[];
  dailyDeals: ShopDailyDealDetailDto[];
  wallet?: {
    points: number;
    clovers: number;
  };
  points?: number;
  clovers?: number;
  inventory?: DecorInventoryItemDto[];
}

export interface ShopBuyStudioResultDto {
  item: ShopItemDetailDto;
  inventoryItem: {
    itemId: string;
    type: CatalogItemType;
    quantity: number;
  };
  inventoryRow: DecorInventoryItemDto;
  readyScope: "room" | "yard" | "pet";
  wallet: {
    points: number;
    clovers: number;
  };
  points: number;
  clovers: number;
  currency: "points" | "clovers";
  paidPrice: number;
}
