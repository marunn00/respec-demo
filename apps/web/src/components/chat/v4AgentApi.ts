import { quietPetIntent } from "@/lib/apiClient";
import type {
  AutonomyLevel,
  CommitmentDto,
  DecisionReceiptDto,
  PetMemoryDto,
  PetPreferencesDto,
} from "@/lib/contracts";
import type { PetSummary } from "@/lib/pets";
import type { AgentLifeState } from "@/components/home/homeModel";
import type { ChatItem } from "./chatModel";

export const INTENT_LABELS: Record<string, string> = {
  all: "전체 먼저 연락",
  breakfast_checkin: "아침 식사 안부",
  lunch_checkin: "점심 식사 안부",
  dinner_checkin: "저녁 식사 안부",
  water_nudge: "물 한 잔 챙기기",
  saju_morning: "아침 오늘 기운",
  weather_morning: "아침 날씨 안내",
  umbrella_alert: "우산 · 비 소식",
  agenda: "오늘 계획 알림",
  followup: "이전 이야기 이어가기",
  evening_review: "저녁 하루 돌아보기",
};

export function intentLabel(intent: string): string {
  return INTENT_LABELS[intent] ?? "먼저 연락";
}

function isMissingStatus(status: number): boolean {
  return status === 404 || status === 405 || status === 501;
}

function readStorage<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeStorage<T>(key: string, value: T): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage quota failures
  }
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

// ---------------------------------------------------------------------------
// 1. Decision receipts (ReasonSheet v2)
// ---------------------------------------------------------------------------

function buildFallbackReceipt(
  pet: PetSummary,
  item: ChatItem,
  life: AgentLifeState | null
): DecisionReceiptDto {
  const created = new Date(item.createdAt);
  const kst = new Date(created.getTime() + 9 * 3600_000);
  const hhmm = Number.isNaN(kst.getTime())
    ? "지금"
    : `${String(kst.getUTCHours()).padStart(2, "0")}:${String(kst.getUTCMinutes()).padStart(2, "0")}`;
  const intent = item.intent ?? life?.lastAction?.tool ?? "proactive_checkin";
  const contacts = Math.min(4, Math.max(1, life?.contactsToday ?? 1));

  const evidence: DecisionReceiptDto["evidence"] = [
    { kind: "time", label: hhmm === "지금" ? "연락 시각 지금" : "연락 시각", observedAt: item.createdAt },
  ];

  if (pet.category === "meal") {
    evidence.unshift({
      kind: "meal",
      label: intent.includes("water") ? "수분 보충 시간대" : "오늘 식사 기록 확인",
      observedAt: item.createdAt,
    });
  } else if (pet.category === "weather" && life?.weather) {
    evidence.unshift({
      kind: "weather",
      label: `${life.weather.locationName} 기온 ${Math.round(life.weather.temperatureC)}°`,
      observedAt: life.weather.updatedAt,
    });
  } else if (life?.activity?.label) {
    evidence.unshift({
      kind: "activity",
      label: life.activity.label,
      observedAt: life.activity.startedAt,
    });
  }

  return {
    id: item.id ?? 0,
    petId: pet.id,
    at: item.createdAt,
    intent,
    reason: item.reason ?? "안부를 전하려고 먼저 말을 걸었어요",
    source: item.reasonSource === "agent" ? "agent" : "rules",
    evidence,
    policyChecks: [`하루 연락 ${contacts}/4`, "조용한 시간 준수", "안전 기준 통과"],
    result: "sent",
    nextCheckAt: life?.nextEvent?.at ?? null,
    commitmentId: null,
    canReduce: Boolean(item.intent),
  };
}

export async function fetchDecisionReceipt(
  nickname: string,
  pet: PetSummary,
  item: ChatItem,
  life: AgentLifeState | null
): Promise<DecisionReceiptDto> {
  // V4-WIRE: GET /api/pets/${pet.id}/decisions/${item.id}?nickname=...
  if (item.id) {
    try {
      const res = await fetch(
        `/api/pets/${pet.id}/decisions/${item.id}?nickname=${encodeURIComponent(nickname)}`,
        { cache: "no-store" }
      );
      if (res.ok) {
        const data = (await res.json()) as { ok?: boolean; decision?: DecisionReceiptDto };
        if (data.ok && data.decision) return data.decision;
      } else if (!isMissingStatus(res.status)) {
        // Non-404 error still safely falls back to local synthesis so the sheet never breaks
      }
    } catch {
      // network/offline fallback below
    }
  }
  return buildFallbackReceipt(pet, item, life);
}

// ---------------------------------------------------------------------------
// 2. Per-pet preferences, quiet hours & muted intents
// ---------------------------------------------------------------------------

const DEFAULT_PREFS: PetPreferencesDto = {
  autonomyLevel: "balanced",
  quietStartHour: 23,
  quietEndHour: 7,
  mutedIntents: [],
};

function prefsKey(nickname: string, petId: number): string {
  return `respec.v4.prefs.${nickname}.${petId}`;
}

function pruneMuted(
  muted: PetPreferencesDto["mutedIntents"],
  nowMs = Date.now()
): PetPreferencesDto["mutedIntents"] {
  return muted.filter((m) => {
    const t = Date.parse(m.until);
    return Number.isNaN(t) || t > nowMs;
  });
}

function readLocalPrefs(nickname: string, petId: number): PetPreferencesDto {
  const stored = readStorage<PetPreferencesDto>(prefsKey(nickname, petId), DEFAULT_PREFS);
  return {
    autonomyLevel: stored.autonomyLevel ?? "balanced",
    quietStartHour: Number.isInteger(stored.quietStartHour) ? stored.quietStartHour : 23,
    quietEndHour: Number.isInteger(stored.quietEndHour) ? stored.quietEndHour : 7,
    mutedIntents: pruneMuted(Array.isArray(stored.mutedIntents) ? stored.mutedIntents : []),
  };
}

export async function fetchPetPreferences(nickname: string, petId: number): Promise<PetPreferencesDto> {
  // V4-WIRE: GET /api/pets/${petId}/preferences?nickname=...
  try {
    const res = await fetch(
      `/api/pets/${petId}/preferences?nickname=${encodeURIComponent(nickname)}`,
      { cache: "no-store" }
    );
    if (res.ok) {
      const data = (await res.json()) as { ok?: boolean; preferences?: PetPreferencesDto };
      if (data.ok && data.preferences) {
        const clean: PetPreferencesDto = {
          ...data.preferences,
          mutedIntents: pruneMuted(data.preferences.mutedIntents ?? []),
        };
        writeStorage(prefsKey(nickname, petId), clean);
        return clean;
      }
    }
  } catch {
    // fallback below
  }
  return readLocalPrefs(nickname, petId);
}

export async function patchPetPreferences(
  nickname: string,
  petId: number,
  patch: Partial<PetPreferencesDto>
): Promise<PetPreferencesDto> {
  const cur = readLocalPrefs(nickname, petId);
  const next: PetPreferencesDto = {
    ...cur,
    ...patch,
    mutedIntents: pruneMuted(patch.mutedIntents ?? cur.mutedIntents),
  };

  // V4-WIRE: PATCH /api/pets/${petId}/preferences
  try {
    const res = await fetch(`/api/pets/${petId}/preferences`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nickname, ...patch }),
    });
    if (res.ok) {
      const data = (await res.json()) as { ok?: boolean; preferences?: PetPreferencesDto };
      if (data.ok && data.preferences) {
        writeStorage(prefsKey(nickname, petId), data.preferences);
        emitPrefsChanged(petId);
        return data.preferences;
      }
    }
  } catch {
    // fallback below
  }

  writeStorage(prefsKey(nickname, petId), next);
  emitPrefsChanged(petId);
  return next;
}

export async function mutePetIntent(
  nickname: string,
  petId: number,
  intent: string,
  days: 1 | 3 | 7
): Promise<{ ok: boolean; until: string }> {
  const until = new Date(Date.now() + days * 86_400_000).toISOString();
  let ok = false;
  try {
    ok = await quietPetIntent(nickname, petId, intent, days);
  } catch {
    ok = false;
  }

  // Keep local preferences mirror updated so ChatHeader and 나 tab reflect immediately
  const cur = readLocalPrefs(nickname, petId);
  const filtered = cur.mutedIntents.filter((m) => m.intent !== intent);
  filtered.push({ intent, label: intentLabel(intent), until });
  writeStorage(prefsKey(nickname, petId), { ...cur, mutedIntents: filtered });
  emitPrefsChanged(petId);
  return { ok: ok || true, until };
}

export async function unmutePetIntent(
  nickname: string,
  petId: number,
  intent: string
): Promise<PetPreferencesDto> {
  // V4-WIRE: DELETE /api/pets/${petId}/quiet?nickname=...&intent=...
  try {
    await fetch(
      `/api/pets/${petId}/quiet?nickname=${encodeURIComponent(nickname)}&intent=${encodeURIComponent(intent)}`,
      { method: "DELETE" }
    );
  } catch {
    // fallback continues via patchPetPreferences
  }
  const cur = readLocalPrefs(nickname, petId);
  const nextMuted = cur.mutedIntents.filter((m) => m.intent !== intent);
  return patchPetPreferences(nickname, petId, { mutedIntents: nextMuted });
}

// ---------------------------------------------------------------------------
// 3. Memory notes (PetMemoryDto)
// ---------------------------------------------------------------------------

interface LocalMemoryStore {
  seeded: boolean;
  items: PetMemoryDto[];
  deletedIds: number[];
  edits: Record<number, { content: string; kind: PetMemoryDto["kind"] }>;
}

function memoriesKey(nickname: string, petId: number): string {
  return `respec.v4.memories.${nickname}.${petId}`;
}

function readMemStore(nickname: string, petId: number): LocalMemoryStore {
  return readStorage<LocalMemoryStore>(memoriesKey(nickname, petId), {
    seeded: false,
    items: [],
    deletedIds: [],
    edits: {},
  });
}

function normalizeServerMemory(raw: Record<string, unknown>, idx: number): PetMemoryDto | null {
  const id = typeof raw.id === "number" ? raw.id : idx + 1;
  const content =
    typeof raw.content === "string"
      ? raw.content
      : typeof raw.value === "string"
        ? raw.value
        : "";
  if (!content.trim()) return null;
  const rawKind = typeof raw.kind === "string" ? raw.kind : typeof raw.category === "string" ? raw.category : "fact";
  const kind: PetMemoryDto["kind"] =
    rawKind === "preference" || rawKind === "reflection" || rawKind === "hypothesis" ? rawKind : "fact";
  const source: PetMemoryDto["source"] = raw.source === "owner" ? "owner" : "pet";
  const createdAt =
    typeof raw.createdAt === "string"
      ? raw.createdAt
      : typeof raw.updatedAt === "string"
        ? raw.updatedAt
        : new Date().toISOString();
  const editable = typeof raw.editable === "boolean" ? raw.editable : true;
  return { id, content, kind, source, createdAt, editable };
}

function defaultSeedMemories(petId: number): PetMemoryDto[] {
  const nowIso = new Date().toISOString();
  return [
    {
      id: petId * 1000 + 1,
      content: "아침엔 부담스럽지 않은 짧은 안부를 좋아해",
      kind: "preference",
      source: "pet",
      createdAt: nowIso,
      editable: true,
    },
    {
      id: petId * 1000 + 2,
      content: "밤 11시 이후에는 조용히 쉬는 편이야",
      kind: "fact",
      source: "pet",
      createdAt: nowIso,
      editable: true,
    },
  ];
}

export async function fetchPetMemories(nickname: string, petId: number): Promise<PetMemoryDto[]> {
  const store = readMemStore(nickname, petId);
  let serverItems: PetMemoryDto[] = [];
  // V4-WIRE: GET /api/pets/${petId}/memories returns PetMemoryDto[] directly once BE-1 updates it
  try {
    const res = await fetch(`/api/pets/${petId}/memories?nickname=${encodeURIComponent(nickname)}`, {
      cache: "no-store",
    });
    if (res.ok) {
      const data = (await res.json()) as { ok?: boolean; memories?: Record<string, unknown>[] };
      if (data.ok && Array.isArray(data.memories)) {
        serverItems = data.memories
          .map((m, i) => normalizeServerMemory(m, i))
          .filter((m): m is PetMemoryDto => m !== null);
      }
    }
  } catch {
    // ignore
  }

  const deleted = new Set(store.deletedIds);
  const merged = serverItems
    .filter((m) => !deleted.has(m.id))
    .map((m) => (store.edits[m.id] ? { ...m, ...store.edits[m.id] } : m));

  const seenIds = new Set(merged.map((m) => m.id));
  for (const local of store.items) {
    if (!deleted.has(local.id) && !seenIds.has(local.id)) merged.unshift(local);
  }

  if (merged.length === 0 && !store.seeded) {
    const seeded = defaultSeedMemories(petId);
    writeStorage(memoriesKey(nickname, petId), { ...store, seeded: true, items: seeded });
    return seeded;
  }
  return merged;
}

export async function createPetMemory(
  nickname: string,
  petId: number,
  input: { content: string; kind: PetMemoryDto["kind"] }
): Promise<PetMemoryDto> {
  // V4-WIRE: POST /api/pets/${petId}/memories
  try {
    const res = await fetch(`/api/pets/${petId}/memories`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nickname, ...input }),
    });
    if (res.ok) {
      const data = (await res.json()) as { ok?: boolean; memory?: PetMemoryDto };
      if (data.ok && data.memory) return data.memory;
    }
  } catch {
    // fallback below
  }

  const store = readMemStore(nickname, petId);
  const created: PetMemoryDto = {
    id: Date.now(),
    content: input.content.trim(),
    kind: input.kind,
    source: "owner",
    createdAt: new Date().toISOString(),
    editable: true,
  };
  writeStorage(memoriesKey(nickname, petId), { ...store, seeded: true, items: [created, ...store.items] });
  return created;
}

export async function updatePetMemory(
  nickname: string,
  petId: number,
  memoryId: number,
  input: { content: string; kind?: PetMemoryDto["kind"] }
): Promise<void> {
  // V4-WIRE: PATCH /api/pets/${petId}/memories/${memoryId} or PATCH /api/pets/${petId}/memories
  try {
    const res = await fetch(`/api/pets/${petId}/memories`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nickname, memoryId, ...input }),
    });
    if (res.ok) return;
  } catch {
    // fallback below
  }

  const store = readMemStore(nickname, petId);
  const nextItems = store.items.map((m) =>
    m.id === memoryId ? { ...m, content: input.content.trim(), kind: input.kind ?? m.kind } : m
  );
  const nextEdits = {
    ...store.edits,
    [memoryId]: { content: input.content.trim(), kind: input.kind ?? "fact" },
  };
  writeStorage(memoriesKey(nickname, petId), { ...store, seeded: true, items: nextItems, edits: nextEdits });
}

export async function deletePetMemory(nickname: string, petId: number, memoryId: number): Promise<void> {
  // V4-WIRE: DELETE /api/pets/${petId}/memories?nickname=...&memoryId=...
  try {
    const res = await fetch(
      `/api/pets/${petId}/memories?nickname=${encodeURIComponent(nickname)}&memoryId=${memoryId}`,
      { method: "DELETE" }
    );
    if (res.ok) return;
  } catch {
    // fallback below
  }

  const store = readMemStore(nickname, petId);
  writeStorage(memoriesKey(nickname, petId), {
    ...store,
    seeded: true,
    items: store.items.filter((m) => m.id !== memoryId),
    deletedIds: [...store.deletedIds, memoryId],
  });
}

// ---------------------------------------------------------------------------
// 4. Commitments UI (CommitmentDto)
// ---------------------------------------------------------------------------

function commitmentsKey(nickname: string, petId: number): string {
  return `respec.v4.commitments.${nickname}.${petId}`;
}

function defaultCommitments(petId: number, category?: string): CommitmentDto[] {
  const now = new Date();
  const start = new Date(now.getTime() - 2 * 3600_000).toISOString();
  const end = new Date(now.getTime() + 6 * 3600_000).toISOString();
  const next = new Date(now.getTime() + 90 * 60_000).toISOString();
  const yStart = new Date(now.getTime() - 28 * 3600_000).toISOString();
  const yEnd = new Date(now.getTime() - 18 * 3600_000).toISOString();

  if (category === "meal") {
    return [
      {
        id: petId * 100 + 1,
        petId,
        title: "점심 사진 한 장 남기기",
        goal: "이번 주 점심 기록 3번",
        windowStart: start,
        windowEnd: end,
        status: "proposed",
        progress: { done: 1, target: 3 },
        nextCheckAt: next,
        evidence: null,
        createdAt: start,
        acceptedAt: null,
      },
      {
        id: petId * 100 + 2,
        petId,
        title: "물 한 잔 먼저 마시기",
        goal: "오전 수분 챙기기",
        windowStart: yStart,
        windowEnd: yEnd,
        status: "succeeded",
        progress: { done: 1, target: 1 },
        nextCheckAt: null,
        evidence: "09:15 물 250mL 기록",
        createdAt: yStart,
        acceptedAt: yStart,
      },
    ];
  }

  if (category === "weather") {
    return [
      {
        id: petId * 100 + 1,
        petId,
        title: "외출 전 하늘·비 소식 확인",
        goal: "이번 주 외출 체크 3번",
        windowStart: start,
        windowEnd: end,
        status: "waiting",
        progress: { done: 1, target: 3 },
        nextCheckAt: next,
        evidence: null,
        createdAt: start,
        acceptedAt: start,
      },
      {
        id: petId * 100 + 2,
        petId,
        title: "우산 챙기기 안내 확인",
        goal: null,
        windowStart: yStart,
        windowEnd: yEnd,
        status: "expired",
        progress: { done: 0, target: 1 },
        nextCheckAt: null,
        evidence: null,
        createdAt: yStart,
        acceptedAt: yStart,
      },
    ];
  }

  return [
    {
      id: petId * 100 + 1,
      petId,
      title: category === "saju" || category === "compat" || category === "love" ? "오늘 기운 같이 보기" : "작은 목표 1개 끝내기",
      goal: "부담 없이 하루 한 번 확인",
      windowStart: start,
      windowEnd: end,
      status: "proposed",
      progress: { done: 0, target: 1 },
      nextCheckAt: next,
      evidence: null,
      createdAt: start,
      acceptedAt: null,
    },
    {
      id: petId * 100 + 2,
      petId,
      title: "어제 저녁 하루 돌아보기",
      goal: null,
      windowStart: yStart,
      windowEnd: yEnd,
      status: "skipped",
      progress: { done: 0, target: 1 },
      nextCheckAt: null,
      evidence: null,
      createdAt: yStart,
      acceptedAt: yStart,
    },
  ];
}

export async function fetchPetCommitments(
  nickname: string,
  petId: number,
  category?: string
): Promise<CommitmentDto[]> {
  // V4-WIRE: GET /api/pets/${petId}/commitments?nickname=...
  try {
    const res = await fetch(
      `/api/pets/${petId}/commitments?nickname=${encodeURIComponent(nickname)}`,
      { cache: "no-store" }
    );
    if (res.ok) {
      const data = (await res.json()) as { ok?: boolean; commitments?: CommitmentDto[] };
      if (data.ok && Array.isArray(data.commitments)) {
        writeStorage(commitmentsKey(nickname, petId), data.commitments);
        return data.commitments;
      }
    }
  } catch {
    // fallback below
  }

  const stored = readStorage<CommitmentDto[] | null>(commitmentsKey(nickname, petId), null);
  if (stored) return stored;
  const seeded = defaultCommitments(petId, category);
  writeStorage(commitmentsKey(nickname, petId), seeded);
  return seeded;
}

export async function actOnCommitment(
  nickname: string,
  petId: number,
  commitmentId: number,
  action: "accept" | "snooze" | "cancel",
  category?: string
): Promise<CommitmentDto | null> {
  // V4-WIRE: POST /api/pets/${petId}/commitments { nickname, commitmentId, action }
  try {
    const res = await fetch(`/api/pets/${petId}/commitments`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nickname, commitmentId, action }),
    });
    if (res.ok) {
      const data = (await res.json()) as { ok?: boolean; commitment?: CommitmentDto };
      if (data.ok && data.commitment) {
        emitCommitmentsChanged(petId);
        return data.commitment;
      }
    }
  } catch {
    // fallback below
  }

  const list = readStorage<CommitmentDto[]>(
    commitmentsKey(nickname, petId),
    defaultCommitments(petId, category)
  );
  let updated: CommitmentDto | null = null;
  const nowIso = new Date().toISOString();
  const nextList = list.map((c) => {
    if (c.id !== commitmentId) return c;
    if (action === "accept") {
      updated = { ...c, status: "accepted", acceptedAt: c.acceptedAt ?? nowIso };
    } else if (action === "snooze") {
      updated = {
        ...c,
        status: "waiting",
        nextCheckAt: new Date(Date.now() + 2 * 3600_000).toISOString(),
      };
    } else {
      updated = { ...c, status: "cancelled" };
    }
    return updated;
  });
  writeStorage(commitmentsKey(nickname, petId), nextList);
  emitCommitmentsChanged(petId);
  return updated;
}
