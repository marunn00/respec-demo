"use client";

import { useEffect, useState } from "react";
import { mutatePetRoom } from "@/lib/apiClient";
import type {
  DecorDraftDto,
  DecorDraftItem,
  DecorInventoryItemDto,
  DecorInventoryResponseDto,
  DecorItemErrorDto,
  DecorSaveResultDto,
  DecorScope,
  ShopBuyStudioResultDto,
  ShopCatalogResponseDto,
  VillageEngineApi,
  WearablesPutResultDto,
} from "@/lib/contracts";
import type { PetSummary } from "@/lib/pets";
import type { PetWearables } from "@/lib/types";
import { renderItemThumbnail } from "@/scene/village/itemThumbnailer";

export class DecorSaveError extends Error {
  status: number;
  code: string;
  itemErrors: DecorItemErrorDto[];
  themeError?: string;
  skinError?: string;

  constructor(
    status: number,
    code: string,
    message: string,
    details?: {
      itemErrors?: DecorItemErrorDto[];
      themeError?: string;
      skinError?: string;
    }
  ) {
    super(message);
    this.name = "DecorSaveError";
    this.status = status;
    this.code = code;
    this.itemErrors = details?.itemErrors ?? [];
    this.themeError = details?.themeError;
    this.skinError = details?.skinError;
  }
}

async function parseErrorResponse(res: Response): Promise<DecorSaveError> {
  let raw: Record<string, unknown> = {};
  try {
    raw = (await res.json()) as Record<string, unknown>;
  } catch {
    return new DecorSaveError(res.status, `http_${res.status}`, "저장에 실패했어요. 다시 시도해 주세요.");
  }
  const code = typeof raw.error === "string" && raw.error ? raw.error : `http_${res.status}`;
  const msg = typeof raw.message === "string" && raw.message ? raw.message : "배치를 저장하지 못했어요.";
  const itemErrors = Array.isArray(raw.itemErrors) ? (raw.itemErrors as DecorItemErrorDto[]) : [];
  const themeError = typeof raw.themeError === "string" ? raw.themeError : undefined;
  const skinError = typeof raw.skinError === "string" ? raw.skinError : undefined;
  return new DecorSaveError(res.status, code, msg, { itemErrors, themeError, skinError });
}

export async function fetchDecorDraft(
  nickname: string,
  petId: number,
  scope: DecorScope,
  signal?: AbortSignal
): Promise<{ draft: DecorDraftDto; pet: PetSummary }> {
  const qs = new URLSearchParams({ nickname, scope });
  const res = await fetch(`/api/pets/${petId}/decor?${qs.toString()}`, {
    cache: "no-store",
    signal,
  });
  if (!res.ok) throw await parseErrorResponse(res);
  const data = (await res.json()) as { ok: true; draft: DecorDraftDto; pet: PetSummary };
  return { draft: data.draft, pet: data.pet };
}

export async function saveDecorDraftApi(
  petId: number,
  payload: {
    nickname: string;
    scope: DecorScope;
    themeId?: string | null;
    skinId?: string | null;
    items: DecorDraftItem[];
  }
): Promise<DecorSaveResultDto> {
  let res: Response;
  try {
    res = await fetch(`/api/pets/${petId}/decor`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      cache: "no-store",
      body: JSON.stringify(payload),
    });
  } catch {
    throw new DecorSaveError(0, "network_error", "연결이 불안정해 저장하지 못했어요.");
  }
  if (!res.ok) throw await parseErrorResponse(res);
  const data = (await res.json()) as { ok: true } & DecorSaveResultDto;
  return { draft: data.draft, keyMap: data.keyMap, pet: data.pet };
}

export async function fetchDecorInventory(
  nickname: string,
  scope: "all" | DecorScope | "wearable" = "all",
  signal?: AbortSignal
): Promise<DecorInventoryItemDto[]> {
  const qs = new URLSearchParams({ nickname });
  if (scope !== "all") qs.set("scope", scope);
  const res = await fetch(`/api/decor/inventory?${qs.toString()}`, {
    cache: "no-store",
    signal,
  });
  if (!res.ok) throw await parseErrorResponse(res);
  const data = (await res.json()) as { ok: true } & DecorInventoryResponseDto;
  return data.items;
}

export async function savePetWearablesApi(
  petId: number,
  payload: {
    nickname: string;
    wearables: PetWearables;
    swap?: boolean;
    moveFromPetId?: number;
  }
): Promise<WearablesPutResultDto> {
  let res: Response;
  try {
    res = await fetch(`/api/pets/${petId}/wearables`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      cache: "no-store",
      body: JSON.stringify({
        nickname: payload.nickname,
        head: payload.wearables.head ?? null,
        face: payload.wearables.face ?? null,
        back: payload.wearables.back ?? null,
        swap: Boolean(payload.swap),
        ...(payload.moveFromPetId ? { moveFromPetId: payload.moveFromPetId } : {}),
      }),
    });
  } catch {
    throw new DecorSaveError(0, "network_error", "연결이 불안정해 옷차림을 저장하지 못했어요.");
  }
  if (!res.ok) throw await parseErrorResponse(res);
  const data = (await res.json()) as { ok: true } & WearablesPutResultDto;
  return { pet: data.pet, wearables: data.wearables, movedFrom: data.movedFrom };
}

export async function recallItemFromRoom(
  nickname: string,
  targetPetId: number,
  placementId: number | undefined,
  itemId: string,
  fromPetId: number
) {
  return mutatePetRoom(nickname, targetPetId, {
    action: "recall",
    placementId,
    itemId,
    fromPetId,
  });
}

export async function fetchShopCatalog(nickname?: string): Promise<ShopCatalogResponseDto> {
  const qs = nickname ? `?nickname=${encodeURIComponent(nickname)}` : "";
  const res = await fetch(`/api/shop${qs}`, { cache: "no-store" });
  if (!res.ok) throw await parseErrorResponse(res);
  return (await res.json()) as ShopCatalogResponseDto;
}

export async function buyShopCatalogItem(
  nickname: string,
  itemId: string,
  useDailyDeal = false
): Promise<{ ok: true } & ShopBuyStudioResultDto> {
  const res = await fetch("/api/shop/buy", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    cache: "no-store",
    body: JSON.stringify({ nickname, itemId, deal: useDailyDeal }),
  });
  if (!res.ok) throw await parseErrorResponse(res);
  return (await res.json()) as { ok: true } & ShopBuyStudioResultDto;
}

const thumbMemoryCache = new Map<string, string>();

/**
 * Resolves 64px pixel thumbnails via `api.renderItemThumbnail` (with procedural fallback),
 * never caching `null` permanently so cold WebGL initialization recovers automatically.
 */
export function useItemThumbnails(
  api: VillageEngineApi | null,
  itemIds: readonly string[],
  active = true,
  size = 64
): Record<string, string | null> {
  const [thumbs, setThumbs] = useState<Record<string, string | null>>({});
  const idsKey = itemIds.join("|");

  useEffect(() => {
    if (!active || itemIds.length === 0) return;
    let cancelled = false;

    const cachedEntries: Record<string, string | null> = {};
    const missing: string[] = [];
    for (const id of itemIds) {
      const hit = thumbMemoryCache.get(`${id}@${size}`);
      if (hit) cachedEntries[id] = hit;
      else missing.push(id);
    }
    if (Object.keys(cachedEntries).length > 0) {
      setThumbs((prev) => ({ ...prev, ...cachedEntries }));
    }
    if (missing.length === 0) return;

    void (async () => {
      const engineFn = api?.renderItemThumbnail?.bind(api);
      const loaded = await Promise.all(
        missing.map(async (id) => {
          try {
            const url = engineFn
              ? (await engineFn(id, size)) ?? (await renderItemThumbnail(id, size))
              : await renderItemThumbnail(id, size);
            if (url) thumbMemoryCache.set(`${id}@${size}`, url);
            return [id, url] as const;
          } catch {
            return [id, null] as const;
          }
        })
      );
      if (!cancelled) {
        setThumbs((prev) => ({ ...prev, ...Object.fromEntries(loaded) }));
      }
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, active, idsKey, size]);

  return thumbs;
}
