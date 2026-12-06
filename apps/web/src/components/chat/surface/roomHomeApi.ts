import type { WeatherBundle } from "@/lib/apiClient";
import type { ChatRoomHomeDto } from "@/lib/contracts";
import type { PetSummary } from "@/lib/pets";
import { buildPreviewRoomHome, searchWireFoods } from "./surfaceFixtures";
import { surfaceFromServer } from "./surfaceModel";

export interface FoodSearchItem {
  code: string;
  name: string;
  servingLabel: string;
}

export interface ChatRoomHomeResult {
  home: ChatRoomHomeDto;
  source: "live" | "wire_fixture";
}

export function normalizeRoomHome(raw: unknown): ChatRoomHomeDto | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const board = surfaceFromServer(obj.board);
  if (!board) return null;
  const rawTools = Array.isArray(obj.tools) ? obj.tools : [];
  const tools = rawTools
    .filter((t): t is Record<string, unknown> => Boolean(t && typeof t === "object"))
    .map((t) => ({
      id: typeof t.id === "string" ? t.id : "",
      label: typeof t.label === "string" ? t.label : "",
      icon: typeof t.icon === "string" ? t.icon : "sparkle",
      surface: t.surface ? surfaceFromServer(t.surface) : null,
      ...(t.action && typeof t.action === "object"
        ? { action: t.action as ChatRoomHomeDto["tools"][number]["action"] }
        : {}),
    }))
    .filter((t) => Boolean(t.id && t.label));

  return { board, tools };
}

/**
 * Fetches GET /api/pets/[id]/chat/home?nickname= for the pinned "오늘" board + tool tray.
 * Falls back to realistic contract fixtures only in `previewMode` or HTTP 404 before be1 lands.
 */
export async function fetchChatRoomHome(
  nickname: string,
  petId: number,
  opts?: {
    previewMode?: boolean;
    pet?: PetSummary | null;
    minor?: boolean;
    weather?: WeatherBundle | null;
    now?: Date;
    fetchImpl?: typeof fetch;
  }
): Promise<ChatRoomHomeResult> {
  if (opts?.previewMode) {
    return {
      home: buildPreviewRoomHome({
        category: opts.pet?.category ?? "saju",
        minor: opts.minor ?? true,
        weather: opts.weather ?? null,
        now: opts.now,
      }),
      source: "wire_fixture",
    };
  }

  const fetchImpl = opts?.fetchImpl ?? fetch;
  const res = await fetchImpl(
    `/api/pets/${petId}/chat/home?nickname=${encodeURIComponent(nickname)}`,
    { cache: "no-store" }
  );

  if (res.status === 404) {
    // V4-WIRE: backend /chat/home route not mounted yet on this branch
    return {
      home: buildPreviewRoomHome({
        category: opts?.pet?.category ?? "saju",
        minor: opts?.minor ?? true,
        weather: opts?.weather ?? null,
        now: opts?.now,
      }),
      source: "wire_fixture",
    };
  }

  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    home?: unknown;
    error?: string;
  };
  if (!res.ok || data.ok === false) {
    throw new Error(data.error ?? `chat_home_failed_${res.status}`);
  }
  const home = normalizeRoomHome(data.home);
  if (!home) {
    throw new Error("invalid_chat_home_payload");
  }
  return { home, source: "live" };
}

function normalizeFoodItems(rawItems: unknown): FoodSearchItem[] {
  if (!Array.isArray(rawItems)) return [];
  const out: FoodSearchItem[] = [];
  for (const row of rawItems) {
    if (!row || typeof row !== "object") continue;
    const item = row as Record<string, unknown>;
    const code = typeof item.code === "string" ? item.code.trim() : "";
    const name = typeof item.name === "string" ? item.name.trim() : "";
    const servingLabel =
      typeof item.servingLabel === "string" && item.servingLabel.trim()
        ? item.servingLabel.trim()
        : typeof item.servingG === "number"
          ? `1인분 ${item.servingG}g`
          : "1인분";
    if (code && name) out.push({ code, name, servingLabel });
  }
  return out;
}

/**
 * Searches foods via GET /api/foods/search?nickname=&q=.
 * Falls back cleanly to existing GET /api/pets/[id]/meal/foods (or wire fixture in preview) on 404.
 */
export async function searchFoodsApi(
  nickname: string,
  petId: number | undefined,
  query: string,
  opts?: { previewMode?: boolean; fetchImpl?: typeof fetch; signal?: AbortSignal }
): Promise<FoodSearchItem[]> {
  if (opts?.previewMode) {
    return searchWireFoods(query);
  }

  const fetchImpl = opts?.fetchImpl ?? fetch;
  const res = await fetchImpl(
    `/api/foods/search?nickname=${encodeURIComponent(nickname)}&q=${encodeURIComponent(query)}`,
    { cache: "no-store", signal: opts?.signal }
  );

  if (res.status === 404 && typeof petId === "number" && petId > 0) {
    const legacy = await fetchImpl(
      `/api/pets/${petId}/meal/foods?nickname=${encodeURIComponent(nickname)}&q=${encodeURIComponent(query)}`,
      { cache: "no-store", signal: opts?.signal }
    );
    if (legacy.ok) {
      const legacyJson = (await legacy.json().catch(() => ({}))) as { foods?: unknown };
      return normalizeFoodItems(legacyJson.foods);
    }
    return searchWireFoods(query);
  }

  if (res.status === 404) {
    return searchWireFoods(query);
  }

  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    items?: unknown;
    error?: string;
  };
  if (!res.ok || data.ok === false) {
    throw new Error(data.error ?? `food_search_failed_${res.status}`);
  }
  return normalizeFoodItems(data.items);
}
