import type { MealDraftDto } from "@/lib/apiClient";
import type { ChatActionDto, ChatRoomHomeDto, ChatSuggestionDto, ChatSurfaceDto } from "@/lib/contracts";
import type { PetSummary } from "@/lib/pets";
import type { SurfaceDataMap } from "./surfaceModel";
import { simulateWireAction } from "./surfaceFixtures";

export interface ChatActionRequest {
  nickname: string;
  /** Present for message card/chip actions; omitted for room board/tool actions. */
  messageId?: number;
  /** Required for card/tool actions; omitted for suggestion chips under plain replies (`surface: null`). */
  surfaceId?: string;
  action: ChatActionDto;
  data?: SurfaceDataMap;
}

export interface ChatActionResponse {
  ok: boolean;
  messageId?: number | null;
  reply?: string;
  replyParts?: string[];
  factBadge?: string | null;
  mealDraft?: MealDraftDto | null;
  surface?: ChatSurfaceDto | null;
  /** Original surface returned in resolved state so UI updates it in place (be1 wire format). */
  sourceSurface?: ChatSurfaceDto | null;
  /** Original surfaceId echoed on home/tool actions (be1 v4.3 wire format). */
  sourceSurfaceId?: string | null;
  /** Resolution receipt returned when `sourceSurface` is null (e.g. plain-reply chip or home tool actions). */
  sourceResolved?: { label: string; at: string } | null;
  /** Latest board + tools returned after a room board/tool action (replace board & tools in place). */
  home?: ChatRoomHomeDto | null;
  suggestions?: ChatSuggestionDto[];
  /** Optional local action triggered after server ack (e.g. open_sheet). */
  clientAction?: ChatActionDto | null;
  pet?: PetSummary;
  error?: string;
}

/**
 * Dispatches an A2UI surface, room board/tool, or plain-reply chip action to `POST /api/pets/[id]/chat/action`.
 * Falls back to V4-WIRE fixtures only when `previewMode` / `useWireFallback` is active or HTTP 404 before be1 merges.
 */
export async function sendChatAction(
  petId: number,
  req: ChatActionRequest,
  opts?: {
    previewMode?: boolean;
    useWireFallback?: boolean;
    sourceSurface?: ChatSurfaceDto | null;
    fetchImpl?: typeof fetch;
  }
): Promise<ChatActionResponse> {
  if (opts?.previewMode || opts?.useWireFallback) {
    await new Promise((r) => setTimeout(r, 150));
    return simulateWireAction(req, opts.sourceSurface);
  }

  const fetchImpl = opts?.fetchImpl ?? fetch;
  const surfaceId = typeof req.surfaceId === "string" ? req.surfaceId.trim() : "";
  const body: Record<string, unknown> = {
    nickname: req.nickname,
    action: req.action,
  };
  if (typeof req.messageId === "number" && req.messageId > 0) {
    body.messageId = req.messageId;
  }
  if (surfaceId) body.surfaceId = surfaceId;
  if (req.data) body.data = req.data;

  const res = await fetchImpl(`/api/pets/${petId}/chat/action`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    cache: "no-store",
    body: JSON.stringify(body),
  });

  if (res.status === 404) {
    // V4-WIRE: backend /chat/action endpoint not mounted yet on this branch
    return simulateWireAction(req, opts?.sourceSurface);
  }

  const data = (await res.json().catch(() => ({}))) as ChatActionResponse;
  if (!res.ok || data.ok === false) {
    throw new Error(data.error ?? `chat_action_failed_${res.status}`);
  }
  return data;
}
