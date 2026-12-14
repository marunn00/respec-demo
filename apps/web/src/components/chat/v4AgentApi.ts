import type {
  CommitmentDto,
  DecisionReceiptDto,
  PetMemoryDto,
  PetPreferencesDto,
} from "@/lib/contracts";
import type { PetSummary } from "@/lib/pets";
import type { AgentLifeState } from "@/components/home/homeModel";
import type { ChatItem } from "./chatModel";

export const INTENT_LABELS: Record<string, string> = {
  all: "펫 소식 전체",
  water_nudge: "물 한 잔 이야기",
  meal_lunch_nudge: "점심 기록",
  exercise_evening_nudge: "저녁 운동 안부",
  reading_reminder: "독서 알림",
  saju_morning_reading: "오늘의 기운",
  saju_evening_review: "하루 돌아보기",
  agenda: "함께한 약속",
  followup: "나중에 안부 묻기",
  breakfast_checkin: "아침 식사 안부",
  lunch_checkin: "점심 식사 안부",
  dinner_checkin: "저녁 식사 안부",
  saju_morning: "아침 오늘 기운",
  weather_morning: "아침 날씨 안내",
  umbrella_alert: "우산과 비 소식",
  rain_soon: "비 소식 알림",
  evening_review: "저녁 하루 돌아보기",
};

export function intentLabel(intent: string): string {
  return INTENT_LABELS[intent] ?? "먼저 연락";
}

export function emitPrefsChanged(petId?: number): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("respec:prefs-changed", { detail: { petId } }));
  }
}

export function emitCommitmentsChanged(petId: number): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("respec:commitments-changed", { detail: { petId } }));
  }
}

async function parseJsonOrThrow<T>(res: Response, fallbackCode: string): Promise<T> {
  const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string } & T;
  if (!res.ok || data.ok === false) {
    throw new Error(data.error ?? fallbackCode);
  }
  return data;
}

export interface ChatPhotoResultDto {
  ok: true;
  reply: string;
  replyParts: string[];
  draftsCreated: number;
  visionUsed: boolean;
  suggestions?: unknown;
  surface?: unknown;
  messageId?: number;
}

export async function uploadChatPhoto(
  nickname: string,
  petId: number,
  file: File,
  caption?: string
): Promise<ChatPhotoResultDto> {
  const form = new FormData();
  form.append("nickname", nickname);
  form.append("file", file);
  if (caption?.trim()) form.append("caption", caption.trim());
  const res = await fetch(`/api/pets/${petId}/chat/photo`, { method: "POST", body: form });
  return parseJsonOrThrow<ChatPhotoResultDto>(res, "chat_photo_failed");
}

// ---------------------------------------------------------------------------
// 1. Decision receipts (ReasonSheet v2)
// ---------------------------------------------------------------------------

export async function fetchDecisionReceipt(
  nickname: string,
  pet: PetSummary,
  item: ChatItem,
  _life?: AgentLifeState | null
): Promise<DecisionReceiptDto | null> {
  if (!item.id) return null;
  const res = await fetch(
    `/api/pets/${pet.id}/decisions/${item.id}?nickname=${encodeURIComponent(nickname)}`,
    { cache: "no-store" }
  );
  if (res.status === 404) return null;
  const data = await parseJsonOrThrow<{ decision?: DecisionReceiptDto }>(
    res,
    "decision_fetch_failed"
  );
  return data.decision ?? null;
}

// ---------------------------------------------------------------------------
// 2. Per-pet preferences, quiet hours & muted intents
// ---------------------------------------------------------------------------

export const DEFAULT_PREFS: PetPreferencesDto = {
  autonomyLevel: "balanced",
  quietStartHour: 23,
  quietEndHour: 7,
  mutedIntents: [],
};

export async function fetchPetPreferences(
  nickname: string,
  petId: number
): Promise<PetPreferencesDto> {
  const res = await fetch(
    `/api/pets/${petId}/preferences?nickname=${encodeURIComponent(nickname)}`,
    { cache: "no-store" }
  );
  const data = await parseJsonOrThrow<{ preferences?: PetPreferencesDto }>(
    res,
    "preferences_fetch_failed"
  );
  return data.preferences ?? { ...DEFAULT_PREFS, mutedIntents: [] };
}

export async function patchPetPreferences(
  nickname: string,
  petId: number,
  patch: Partial<PetPreferencesDto>
): Promise<PetPreferencesDto> {
  const res = await fetch(`/api/pets/${petId}/preferences`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ nickname, ...patch }),
  });
  const data = await parseJsonOrThrow<{ preferences?: PetPreferencesDto }>(
    res,
    "preferences_update_failed"
  );
  emitPrefsChanged(petId);
  return data.preferences ?? { ...DEFAULT_PREFS, mutedIntents: [] };
}

export async function mutePetIntent(
  nickname: string,
  petId: number,
  intent: string,
  days: 1 | 3 | 7,
  nowDate?: Date
): Promise<{ ok: boolean; until: string }> {
  const baseMs = nowDate ? nowDate.getTime() : Date.now();
  const until = new Date(baseMs + days * 86_400_000).toISOString();
  const cur = await fetchPetPreferences(nickname, petId);
  const nextMuted = [
    ...cur.mutedIntents.filter((m) => m.intent !== intent),
    { intent, label: intentLabel(intent), until },
  ];
  await patchPetPreferences(nickname, petId, { mutedIntents: nextMuted });
  return { ok: true, until };
}

export async function unmutePetIntent(
  nickname: string,
  petId: number,
  intent: string
): Promise<PetPreferencesDto> {
  const cur = await fetchPetPreferences(nickname, petId);
  const nextMuted = cur.mutedIntents.filter((m) => m.intent !== intent);
  return patchPetPreferences(nickname, petId, { mutedIntents: nextMuted });
}

// ---------------------------------------------------------------------------
// 3. Memory notes (PetMemoryDto)
// ---------------------------------------------------------------------------

export async function fetchPetMemories(
  nickname: string,
  petId: number
): Promise<PetMemoryDto[]> {
  const res = await fetch(
    `/api/pets/${petId}/memories?nickname=${encodeURIComponent(nickname)}`,
    { cache: "no-store" }
  );
  const data = await parseJsonOrThrow<{ memories?: PetMemoryDto[] }>(
    res,
    "memories_fetch_failed"
  );
  return data.memories ?? [];
}

export async function createPetMemory(
  nickname: string,
  petId: number,
  input: { content: string; kind: PetMemoryDto["kind"] }
): Promise<PetMemoryDto[]> {
  const res = await fetch(`/api/pets/${petId}/memories`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ nickname, content: input.content.trim(), kind: input.kind }),
  });
  const data = await parseJsonOrThrow<{ memories?: PetMemoryDto[] }>(
    res,
    "memory_create_failed"
  );
  return data.memories ?? [];
}

export async function updatePetMemory(
  nickname: string,
  petId: number,
  memoryId: number,
  input: { content: string }
): Promise<PetMemoryDto[]> {
  const res = await fetch(`/api/pets/${petId}/memories`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ nickname, memoryId, content: input.content.trim() }),
  });
  const data = await parseJsonOrThrow<{ memories?: PetMemoryDto[] }>(
    res,
    "memory_update_failed"
  );
  return data.memories ?? [];
}

export async function deletePetMemory(
  nickname: string,
  petId: number,
  memoryId: number
): Promise<PetMemoryDto[]> {
  const res = await fetch(`/api/pets/${petId}/memories`, {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ nickname, memoryId }),
  });
  const data = await parseJsonOrThrow<{ memories?: PetMemoryDto[] }>(
    res,
    "memory_delete_failed"
  );
  return data.memories ?? [];
}

// ---------------------------------------------------------------------------
// 4. Commitments UI (CommitmentDto)
// ---------------------------------------------------------------------------

export async function fetchPetCommitments(
  nickname: string,
  petId: number
): Promise<CommitmentDto[]> {
  const res = await fetch(
    `/api/pets/${petId}/commitments?nickname=${encodeURIComponent(nickname)}`,
    { cache: "no-store" }
  );
  const data = await parseJsonOrThrow<{ commitments?: CommitmentDto[] }>(
    res,
    "commitments_fetch_failed"
  );
  return data.commitments ?? [];
}

export async function actOnCommitment(
  nickname: string,
  petId: number,
  commitmentId: number,
  action: "accept" | "snooze" | "cancel"
): Promise<CommitmentDto> {
  const res = await fetch(`/api/pets/${petId}/commitments`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ nickname, commitmentId, action }),
  });
  const data = await parseJsonOrThrow<{ commitment?: CommitmentDto }>(
    res,
    "commitment_update_failed"
  );
  if (!data.commitment) {
    throw new Error("commitment_not_found");
  }
  emitCommitmentsChanged(petId);
  return data.commitment;
}
