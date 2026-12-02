import type { IslandStateSummary } from "./islandServer";
import type { IslandTierSpec } from "./island";
import type {
  ApplyEvolutionResult,
  EvolutionEligibility,
  EvolutionLogSummary,
} from "./evolution";
import type {
  FriendDetailResult,
  FriendSummary,
  GuestbookEntrySummary,
} from "./friends";
import type {
  BuyCatalogResult,
  InventoryItemSummary,
  RoomMutationAction,
} from "./inventory";
import type {
  LifeReadingKind,
  LifeReadingOutcome,
  LifeReadingSummary,
} from "./life";
import type {
  ChatMessageSummary,
  GoalPlanSummary,
  PetDialogueResult,
  PetMemorySummary,
} from "./llm/agent";
import type { GoalPlanDraft } from "./llm/templates";
import type { PetRoomSummary, PetSummary } from "./pets";
import type { CompatibilityResult, SajuProfile } from "./saju";
import type { CalendarType } from "./sajuMeta";
import type { TaskSummary } from "./tasks";
import type {
  CatalogItem,
  CompanionProfile,
  DialogueChip,
  PetCategory,
  PetTrack,
  ScheduleProfile,
  SpeciesId,
  TimePeriod,
  WearableSlot,
} from "./types";
import type { TodaySummary, UserSummary } from "./users";

export interface RespecDesktopBridge {
  popOutPet(nickname: string, petId: number): Promise<void> | void;
  recallPet(): Promise<void> | void;
  getServerUrl?(): Promise<string>;
  setServerUrl?(url: string): Promise<void>;
}

declare global {
  interface Window {
    respecDesktop?: RespecDesktopBridge;
  }
}

export class ApiClientError extends Error {
  status: number;
  code: string;
  safetyBlocked?: boolean;
  safetyKind?: string;
  safetyMessage?: string;

  constructor(
    status: number,
    code: string,
    opts?: {
      safetyBlocked?: boolean;
      safetyKind?: string;
      safetyMessage?: string;
    }
  ) {
    super(code);
    this.name = "ApiClientError";
    this.status = status;
    this.code = code;
    this.safetyBlocked = opts?.safetyBlocked;
    this.safetyKind = opts?.safetyKind;
    this.safetyMessage = opts?.safetyMessage;
  }
}

const ERROR_MESSAGES_KO: Record<string, string> = {
  invalid_nickname: "닉네임은 1~20자 이내로 입력해 주세요.",
  birthyear_required: "처음 방문하셨다면 출생연도를 입력해 주세요.",
  invalid_birthyear: "유효한 출생연도(1900~현재)를 입력해 주세요.",
  under_age: "만 14세 미만은 안전 및 보호자 동의 정책상 이용할 수 없어요.",
  invalid_birthdate: "생년월일 형식이 올바르지 않습니다. (예: 1998-05-14)",
  invalid_birthhour: "태어난 시각은 0~23시 사이의 숫자여야 해요.",
  invalid_birthminute: "태어난 분은 0~59 사이의 숫자여야 해요.",
  invalid_calendar_type: "양력/음력 선택 값이 올바르지 않습니다.",
  invalid_lunar_date: "입력한 음력 날짜가 해당 연월에 존재하지 않습니다.",
  invalid_lunar_leap_month: "선택한 연·월에는 윤달이 없습니다. 윤달 체크를 확인해 주세요.",
  user_not_found: "사용자 정보를 찾을 수 없어요. 다시 입장해 주세요.",
  pet_not_found: "선택한 펫 정보를 찾을 수 없어요.",
  pet_limit_reached: "현재 섬의 주민 정원이 가득 찼어요. 보상으로 섬을 확장하면 더 많은 주민을 초대할 수 있어요!",
  island_max_level: "이미 가장 넓은 동화 섬(Lv.4)까지 모두 확장했어요!",
  resident_cap_reached: "현재 섬의 주민 정원이 가득 찼어요. 보상으로 섬을 넓혀 보세요!",
  resident_already_invited: "이미 우리 섬에 살고 있는 주민이에요!",
  resident_not_found: "초대할 주민 정보를 찾을 수 없어요.",
  invalid_pet_name: "펫 이름은 1~30자로 입력해 주세요.",
  invalid_category: "올바른 트랙/카테고리를 선택해 주세요.",
  invalid_species: "올바른 펫 종족을 선택해 주세요.",
  insufficient_points: "보유 포인트가 부족해요. 목표를 달성해 포인트를 모아 보세요!",
  item_not_owned: "보유하지 않은 아이템이에요.",
  item_in_use: "다른 방이나 펫이 사용 중인 아이템이에요.",
  tile_occupied: "이미 다른 가구가 놓인 타일이에요.",
  not_eligible_for_evolution: "아직 다음 단계로 진화할 조건이 충족되지 않았어요.",
  empty_message: "보낼 메시지를 입력해 주세요.",
  safety_crisis_blocked:
    "지금 많이 힘든 시간을 보내고 계신가요? 24시간 자살예방 상담전화 109, 정신건강 위기상담전화 1577-0199, 청소년상담 1388에서 도움을 받으실 수 있어요.",
  safety_eating_disorder_blocked:
    "건강하고 안전한 생활 습관을 돕고자 합니다. 섭식이나 식이와 관련하여 어려움이 있으시다면 정신건강 위기상담전화 1577-0199, 청소년상담 1388, 또는 109에서 도움을 받으실 수 있습니다.",
  diet_minor_blocked:
    "청소년(만 14~17세)은 체중 감량 목표 대신 균형 잡힌 건강 습관 목표만 설정할 수 있어요.",
  diet_extreme_blocked:
    "극단적 절식·초저열량 다이어트 목표는 안전을 위해 설정할 수 없어요.",
  friend_not_found: "해당 닉네임의 친구를 찾을 수 없어요.",
  cannot_add_self: "자기 자신은 친구로 추가할 수 없어요.",
  birthdate_required_for_saju: "사주/궁합 풀이를 위해 생년월일을 먼저 등록해 주세요.",
  network_error: "서버와 연결할 수 없어요. 네트워크 상태를 확인해 주세요.",
};

export function formatApiError(err: unknown): string {
  if (err instanceof ApiClientError) {
    return (
      ERROR_MESSAGES_KO[err.code] ??
      err.safetyMessage ??
      `요청 처리 중 오류가 발생했어요 (${err.code}).`
    );
  }
  if (err instanceof Error && err.message) {
    return ERROR_MESSAGES_KO[err.message] ?? err.message;
  }
  return ERROR_MESSAGES_KO.network_error;
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, {
      cache: "no-store",
      ...init,
    });
  } catch {
    throw new ApiClientError(0, "network_error");
  }

  let data: Record<string, unknown> | null = null;
  try {
    data = (await response.json()) as Record<string, unknown>;
  } catch {
    throw new ApiClientError(response.status, "invalid_response");
  }

  if (!response.ok || !data || data.ok === false) {
    const code =
      data && typeof data.error === "string" ? data.error : `http_${response.status}`;
    throw new ApiClientError(response.status, code, {
      safetyBlocked: data?.safetyBlocked === true,
      safetyKind:
        typeof data?.safetyKind === "string" ? data.safetyKind : undefined,
      safetyMessage:
        typeof data?.message === "string" ? data.message : undefined,
    });
  }

  return data as T;
}

export interface EnterUserInput {
  nickname: string;
  birthYear?: number;
  birthDate?: string | null;
  birthHour?: number | null;
  birthMinute?: number | null;
  birthCalendar?: CalendarType;
  birthIsLeapMonth?: boolean;
}

export async function enterUser(input: EnterUserInput) {
  return requestJson<{ ok: true; user: UserSummary; pets: PetSummary[] }>(
    "/api/users/enter",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    }
  );
}

export async function getUserMe(nickname: string) {
  return requestJson<{
    ok: true;
    user: UserSummary;
    pets: PetSummary[];
    todaySummary: TodaySummary;
  }>(`/api/users/me?nickname=${encodeURIComponent(nickname)}`);
}

export async function listPets(nickname: string) {
  return requestJson<{ ok: true; pets: PetSummary[] }>(
    `/api/pets?nickname=${encodeURIComponent(nickname)}`
  );
}

export async function createPet(
  nickname: string,
  input: {
    track: PetTrack;
    category: PetCategory;
    name: string;
    species: SpeciesId;
    goalTitle?: string;
    companion?: CompanionProfile;
    schedule?: ScheduleProfile;
  }
) {
  return requestJson<{ ok: true; pet: PetSummary }>("/api/pets", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ nickname, ...input }),
  });
}

export async function getPet(nickname: string, petId: number) {
  return requestJson<{ ok: true; pet: PetSummary }>(
    `/api/pets/${petId}?nickname=${encodeURIComponent(nickname)}`
  );
}

export async function deletePet(nickname: string, petId: number) {
  return requestJson<{ ok: true; deletedPetId: number }>(
    `/api/pets/${petId}?nickname=${encodeURIComponent(nickname)}`,
    { method: "DELETE" }
  );
}

export async function togglePetDesktop(
  nickname: string,
  petId: number,
  isOnDesktop: boolean
) {
  return requestJson<{ ok: true; pet: PetSummary }>(
    `/api/pets/${petId}/desktop`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nickname, isOnDesktop }),
    }
  );
}

export async function getPetRoom(nickname: string, petId: number) {
  return requestJson<{ ok: true; room: PetRoomSummary | null; pet: PetSummary }>(
    `/api/pets/${petId}/room?nickname=${encodeURIComponent(nickname)}`
  );
}

export async function mutatePetRoom(
  nickname: string,
  petId: number,
  action: RoomMutationAction
) {
  return requestJson<{
    ok: true;
    room: PetRoomSummary;
    pet: PetSummary;
  }>(`/api/pets/${petId}/room`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ nickname, action }),
  });
}

export async function updatePetWearable(
  nickname: string,
  petId: number,
  input: { slot: WearableSlot; itemId: string | null; moveFromPetId?: number }
) {
  return requestJson<{ ok: true; pet: PetSummary }>(
    `/api/pets/${petId}/wearables`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nickname, ...input }),
    }
  );
}

export async function getPetChat(nickname: string, petId: number) {
  return requestJson<{ ok: true; messages: ChatMessageSummary[] }>(
    `/api/pets/${petId}/chat?nickname=${encodeURIComponent(nickname)}`
  );
}

export async function sendPetChat(
  nickname: string,
  petId: number,
  message: string,
  opts?: { intentHint?: string; photo?: File | null; verifyCare?: boolean } | string
) {
  const normalized =
    typeof opts === "string" ? { intentHint: opts } : opts ?? {};
  if (normalized.photo) {
    const formData = new FormData();
    formData.set("nickname", nickname);
    formData.set("message", message);
    if (normalized.intentHint) {
      formData.set("intentHint", normalized.intentHint);
    }
    if (normalized.verifyCare) {
      formData.set("verifyCare", "true");
    }
    formData.set("photo", normalized.photo);
    return requestJson<PetDialogueResult>(`/api/pets/${petId}/chat`, {
      method: "POST",
      body: formData,
    });
  }
  return requestJson<PetDialogueResult>(`/api/pets/${petId}/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      nickname,
      message,
      intentHint: normalized.intentHint,
    }),
  });
}

export interface ProactiveResult {
  ok: true;
  skipped: boolean;
  period: TimePeriod;
  reply: string | null;
  replyParts: string[];
  message: ChatMessageSummary | null;
  source: string;
  pet: PetSummary;
  ambient?: {
    scriptId: string;
    chips: DialogueChip[];
    recommendedMode: string;
  };
}

export async function triggerProactiveGreeting(
  nickname: string,
  petId: number,
  opts?: { period?: TimePeriod; force?: boolean }
) {
  return requestJson<ProactiveResult>(`/api/pets/${petId}/proactive`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      nickname,
      period: opts?.period,
      force: opts?.force ?? false,
    }),
  });
}

export async function getPetTasks(nickname: string, petId: number) {
  return requestJson<{ ok: true; tasks: TaskSummary[] }>(
    `/api/pets/${petId}/tasks?nickname=${encodeURIComponent(nickname)}`
  );
}

export async function createPetTask(
  nickname: string,
  petId: number,
  input: {
    title: string;
    difficulty?: number;
    dueDate?: string | null;
    phase?: number;
  }
) {
  return requestJson<{ ok: true; task: TaskSummary }>(
    `/api/pets/${petId}/tasks`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nickname, ...input }),
    }
  );
}

export async function updateTask(
  nickname: string,
  taskId: number,
  input: { title?: string; difficulty?: number; status?: string }
) {
  return requestJson<{ ok: true; task: TaskSummary }>(`/api/tasks/${taskId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ nickname, ...input }),
  });
}

export async function deleteTask(nickname: string, taskId: number) {
  return requestJson<{ ok: true; deletedTaskId: number }>(
    `/api/tasks/${taskId}?nickname=${encodeURIComponent(nickname)}`,
    { method: "DELETE" }
  );
}

export async function completeTask(
  nickname: string,
  taskId: number,
  proof?: { reflectionText?: string; proofImage?: File | null }
) {
  if (proof?.proofImage) {
    const formData = new FormData();
    formData.set("nickname", nickname);
    if (proof.reflectionText) {
      formData.set("reflectionText", proof.reflectionText);
    }
    formData.set("proofImage", proof.proofImage);
    return requestJson<{
      ok: true;
      alreadyCompleted: boolean;
      task: TaskSummary;
      pet: PetSummary;
      points: number;
      rewardPoints: number;
      rewardXp: number;
      evolvedEligible?: boolean;
    }>(`/api/tasks/${taskId}/complete`, {
      method: "POST",
      body: formData,
    });
  }

  return requestJson<{
    ok: true;
    alreadyCompleted: boolean;
    task: TaskSummary;
    pet: PetSummary;
    points: number;
    rewardPoints: number;
    rewardXp: number;
    evolvedEligible?: boolean;
  }>(`/api/tasks/${taskId}/complete`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      nickname,
      reflectionText: proof?.reflectionText,
    }),
  });
}

export async function getPetPlan(nickname: string, petId: number) {
  return requestJson<{
    ok: true;
    plan: GoalPlanSummary | null;
    tasks: TaskSummary[];
  }>(`/api/pets/${petId}/plan?nickname=${encodeURIComponent(nickname)}`);
}

export interface GoalPlanMutationResult {
  ok: true;
  safetyBlocked?: boolean;
  safetyKind?: "crisis" | "eating_disorder" | "minor_diet";
  reason?: string;
  message?: string;
  redirectedGoal?: string;
  plan: GoalPlanSummary | null;
  draft: GoalPlanDraft | null;
  source: string;
}

export async function createGoalPlan(
  nickname: string,
  petId: number,
  input: { goalTitle?: string; answers?: Record<string, unknown> }
) {
  return requestJson<GoalPlanMutationResult>(`/api/pets/${petId}/plan`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ nickname, ...input }),
  });
}

export async function adjustGoalPlan(
  nickname: string,
  petId: number,
  instruction: string,
  planId?: number
) {
  return requestJson<GoalPlanMutationResult>(`/api/pets/${petId}/plan/adjust`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ nickname, instruction, planId }),
  });
}

export async function confirmGoalPlan(
  nickname: string,
  petId: number,
  input: { plan?: GoalPlanDraft; planId?: number }
) {
  return requestJson<{
    ok: true;
    safetyBlocked?: boolean;
    safetyKind?: "crisis" | "eating_disorder" | "minor_diet";
    reason?: string;
    message?: string;
    plan: GoalPlanSummary | null;
    tasks: TaskSummary[];
    pet?: PetSummary;
  }>(`/api/pets/${petId}/plan/confirm`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ nickname, ...input }),
  });
}

export async function getLifeReadings(nickname: string, petId: number) {
  return requestJson<{
    ok: true;
    readings: LifeReadingSummary[];
    dailyRewardsUsed: number;
    dailyRewardLimit: number;
  }>(`/api/pets/${petId}/life/reading?nickname=${encodeURIComponent(nickname)}`);
}

export async function createLifeReading(
  nickname: string,
  petId: number,
  input: {
    kind: LifeReadingKind;
    birthDate?: string;
    birthHour?: number | null;
    birthMinute?: number | null;
    birthCalendar?: CalendarType;
    birthIsLeapMonth?: boolean;
    saveBirthProfile?: boolean;
    targetName?: string;
    targetBirthDate?: string;
    targetBirthHour?: number | null;
    targetBirthMinute?: number | null;
    targetBirthCalendar?: CalendarType;
    targetBirthIsLeapMonth?: boolean;
    topic?: string;
  }
) {
  return requestJson<{ ok: true } & LifeReadingOutcome>(
    `/api/pets/${petId}/life/reading`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nickname, ...input }),
    }
  );
}

export async function getPetEvolution(nickname: string, petId: number) {
  return requestJson<{
    ok: true;
    pet: PetSummary;
    eligibility: EvolutionEligibility;
    evolutionHistory: EvolutionLogSummary[];
  }>(`/api/pets/${petId}/evolve?nickname=${encodeURIComponent(nickname)}`);
}

export async function evolvePet(nickname: string, petId: number) {
  return requestJson<{ ok: true } & ApplyEvolutionResult>(
    `/api/pets/${petId}/evolve`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nickname }),
    }
  );
}

export async function getPetMemories(nickname: string, petId: number) {
  return requestJson<{ ok: true; memories: PetMemorySummary[] }>(
    `/api/pets/${petId}/memories?nickname=${encodeURIComponent(nickname)}`
  );
}

export async function getPetChatMessages(nickname: string, petId: number) {
  return requestJson<{ ok: true; messages: ChatMessageSummary[] }>(
    `/api/pets/${petId}/chat?nickname=${encodeURIComponent(nickname)}`
  );
}

export async function getShop(
  nickname?: string,
  opts?: { type?: string; category?: string }
) {
  const params = new URLSearchParams();
  if (nickname) params.set("nickname", nickname);
  if (opts?.type) params.set("type", opts.type);
  if (opts?.category) params.set("category", opts.category);
  const qs = params.toString();
  return requestJson<{
    ok: true;
    items: CatalogItem[];
    points?: number;
    inventory?: InventoryItemSummary[];
  }>(`/api/shop${qs ? `?${qs}` : ""}`);
}

export async function buyShopItem(nickname: string, itemId: string) {
  return requestJson<{ ok: true } & BuyCatalogResult>("/api/shop/buy", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ nickname, itemId }),
  });
}

export async function getInventory(nickname: string) {
  return requestJson<{
    ok: true;
    points: number;
    items: InventoryItemSummary[];
  }>(`/api/inventory?nickname=${encodeURIComponent(nickname)}`);
}

export async function listFriends(nickname: string) {
  return requestJson<{ ok: true; friends: FriendSummary[] }>(
    `/api/friends?nickname=${encodeURIComponent(nickname)}`
  );
}

export async function addFriend(nickname: string, friendNickname: string) {
  return requestJson<{ ok: true; friend: FriendSummary }>("/api/friends", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ nickname, friendNickname }),
  });
}

export async function getFriendDetail(
  friendNickname: string,
  viewerNickname?: string
) {
  const qs = viewerNickname
    ? `?nickname=${encodeURIComponent(viewerNickname)}`
    : "";
  return requestJson<{ ok: true } & FriendDetailResult>(
    `/api/friends/${encodeURIComponent(friendNickname)}${qs}`
  );
}

export async function computeFriendCompat(
  nickname: string,
  friendNickname: string,
  petId?: number
) {
  return requestJson<{
    ok: true;
    friend: {
      id: number;
      nickname: string;
      birthDate: string;
      birthHour: number | null;
    };
    mySaju: SajuProfile;
    friendSaju: SajuProfile;
    compatibility: CompatibilityResult;
    reading: LifeReadingSummary | null;
    rewarded: boolean;
  }>(`/api/friends/${encodeURIComponent(friendNickname)}/compat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ nickname, petId }),
  });
}

export async function listGuestbook(friendNickname: string) {
  return requestJson<{ ok: true; entries: GuestbookEntrySummary[] }>(
    `/api/friends/${encodeURIComponent(friendNickname)}/guestbook`
  );
}

export async function postGuestbook(
  friendNickname: string,
  input: { authorNickname: string; content: string; petId?: number }
) {
  return requestJson<{ ok: true; entry: GuestbookEntrySummary }>(
    `/api/friends/${encodeURIComponent(friendNickname)}/guestbook`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    }
  );
}

export interface ParsedScheduleFileResult {
  ok: true;
  fileName: string;
  filePath: string | null;
  kind: "image" | "text" | "ics";
  extractedText: string;
  ocrStatus: "parsed" | "vision" | "manual";
}

export interface PetScheduleSnapshotResult {
  timetableSummary: string;
  focusSubjects: string;
  fileName: string | null;
  filePath: string | null;
}

export async function parseScheduleFile(nickname: string, file: File) {
  const formData = new FormData();
  formData.set("nickname", nickname);
  formData.set("file", file);
  return requestJson<ParsedScheduleFileResult>("/api/schedule/parse-file", {
    method: "POST",
    body: formData,
  });
}

export async function getPetSchedule(nickname: string, petId: number) {
  return requestJson<{ ok: true; schedule: PetScheduleSnapshotResult }>(
    `/api/pets/${petId}/schedule?nickname=${encodeURIComponent(nickname)}`
  );
}

export async function savePetSchedule(
  nickname: string,
  petId: number,
  input: {
    file?: File | null;
    timetableSummary?: string;
    focusSubjects?: string;
    fileName?: string | null;
    filePath?: string | null;
  }
): Promise<{
  ok: true;
  schedule: PetScheduleSnapshotResult;
  parsedFile?: Omit<ParsedScheduleFileResult, "ok"> | null;
}> {
  if (input.file) {
    const formData = new FormData();
    formData.set("nickname", nickname);
    formData.set("file", input.file);
    if (input.timetableSummary !== undefined) {
      formData.set("timetableSummary", input.timetableSummary);
    }
    if (input.focusSubjects !== undefined) {
      formData.set("focusSubjects", input.focusSubjects);
    }
    return requestJson<{
      ok: true;
      schedule: PetScheduleSnapshotResult;
      parsedFile: Omit<ParsedScheduleFileResult, "ok"> | null;
    }>(`/api/pets/${petId}/schedule`, {
      method: "POST",
      body: formData,
    });
  }

  return requestJson<{ ok: true; schedule: PetScheduleSnapshotResult }>(
    `/api/pets/${petId}/schedule`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nickname, ...input }),
    }
  );
}

export async function getIslandState(nickname: string) {
  return requestJson<{ ok: true; island: IslandStateSummary }>(
    `/api/island?nickname=${encodeURIComponent(nickname)}`
  );
}

export async function expandIsland(nickname: string) {
  return requestJson<{
    ok: true;
    island: IslandStateSummary;
    unlockedTier: IslandTierSpec;
  }>("/api/island", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ nickname, action: "expand" }),
  });
}

export async function inviteIslandResident(
  nickname: string,
  residentId: string
) {
  return requestJson<{
    ok: true;
    pet: PetSummary;
    island: IslandStateSummary;
  }>("/api/island", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ nickname, action: "invite_resident", residentId }),
  });
}

export interface HealthRuntimeResult {
  ok: true;
  version: string;
  llm?: {
    sparkConfigured: boolean;
    sparkModel: string;
    ollamaHost: string;
    ollamaModel: string;
    ollamaLocation: "external_server" | "local_loopback";
    ollamaAuthConfigured: boolean;
  };
}

export interface PetConnectorsResult {
  ok: true;
  petId: number;
  category: string;
  today: string;
  holidayName: string | null;
  studyMode: "school" | "exam-prep" | "vacation" | "recovery" | "academy-heavy";
  calendarExportUrl: string;
  petCare: {
    species: "dog" | "cat" | "none";
    weather: {
      available: boolean;
      source: "open-meteo" | "fallback";
      latitude: number;
      longitude: number;
      weather: {
        temperatureC: number;
        apparentTempC?: number;
        precipitationMm?: number;
        windSpeedKmh?: number;
        uvIndex?: number;
        pm25?: number;
        observedAt?: string;
      };
      error?: string;
    };
    walkSafety: {
      level: "safe" | "caution" | "indoor_recommended";
      score: number;
      asphaltBurnRisk: boolean;
      coldRisk: boolean;
      reasons: string[];
      guidance: string;
      recommendedDurationMin: number;
      indoorAlternative?: {
        title: string;
        schedule: string;
        difficulty: number;
        durationMin?: number;
      };
    };
    emergencyVetMapUrl: string;
    nearbyVets: {
      available: boolean;
      source: "overpass" | "fallback";
      places: Array<{
        id: string;
        name: string;
        kind: string;
        distanceMeters: number;
        phone?: string;
        address?: string;
        mapUrl: string;
      }>;
      fallbackMapUrl: string;
      error?: string;
    } | null;
    vetSummary: {
      petName: string;
      species: "dog" | "cat" | "none";
      disclaimer: string;
      totalEntries: number;
      hasEmergencyFlag: boolean;
      suggestedVetQuestions: string[];
      markdownText: string;
    };
  };
  studyLocalProbes: {
    activityWatch: {
      available: boolean;
      endpoint: string;
      hostname?: string;
      version?: string;
      error?: string;
    };
    ankiConnect: {
      available: boolean;
      endpoint: string;
      reviewedToday?: number;
      error?: string;
    };
    macCalendar: {
      supported: boolean;
      status: string;
      events: Array<{
        calendar: string;
        title: string;
        start: string;
        end: string;
      }>;
      fallbackGuide?: string;
    } | null;
  };
}

export interface StudyProfileResult {
  ok: true;
  today: string;
  holidayName: string | null;
  studyType: "cram" | "planner" | "deep-focus-by-subject" | null;
  studyTypeMeta: {
    id: string;
    label: string;
    summary: string;
    coachingTip: string;
    defaultBlockMin: number;
  } | null;
  examDates: string[];
  isVacation: boolean;
  mode: "school" | "exam-prep" | "vacation" | "recovery" | "academy-heavy";
  recommendedBlockMin: number;
  questions: Array<{
    id: string;
    prompt: string;
    options: Array<{ choice: "a" | "b" | "c"; label: string }>;
  }>;
}

export interface StudySessionResult {
  ok: true;
  granted: boolean;
  reason?: string;
  rewardPoints: number;
  rewardXp: number;
  userPoints?: number;
  pet: PetSummary | null;
}

export interface VerifyPdfResult {
  ok: true;
  baselineCreated: boolean;
  verified: boolean;
  pageCount: number;
  changedPages: number[];
  pageCountChanged?: boolean;
  minutesWindow: number;
  note: string;
}

export async function getHealthStatus() {
  return requestJson<HealthRuntimeResult>("/api/health");
}

export async function getPetConnectors(
  nickname: string,
  petId: number,
  opts?: { nearby?: boolean; macCalendar?: boolean; offline?: boolean }
) {
  const params = new URLSearchParams({ nickname });
  if (opts?.nearby) params.set("nearby", "1");
  if (opts?.macCalendar) params.set("macCalendar", "1");
  if (opts?.offline) params.set("offline", "1");
  return requestJson<PetConnectorsResult>(
    `/api/pets/${petId}/connectors?${params.toString()}`
  );
}

export async function getStudyProfile(nickname: string, petId: number) {
  return requestJson<StudyProfileResult>(
    `/api/pets/${petId}/study-profile?nickname=${encodeURIComponent(nickname)}`
  );
}

export async function saveStudyProfile(
  nickname: string,
  petId: number,
  payload: {
    answers?: ("a" | "b" | "c")[];
    studyType?: "cram" | "planner" | "deep-focus-by-subject";
    examDates?: string[];
    isVacation?: boolean;
  }
) {
  return requestJson<StudyProfileResult>(`/api/pets/${petId}/study-profile`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ nickname, ...payload }),
  });
}

export async function logStudySession(
  nickname: string,
  petId: number,
  payload: {
    blockId?: string;
    durationMin: number;
    proof?: boolean;
    warmup?: boolean;
    favoriteSubject?: boolean;
  }
) {
  return requestJson<StudySessionResult>(`/api/pets/${petId}/study-session`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ nickname, ...payload }),
  });
}

export async function verifyStudyPdf(
  nickname: string,
  petId: number,
  file: File
) {
  const formData = new FormData();
  formData.set("nickname", nickname);
  formData.set("file", file);
  return requestJson<VerifyPdfResult>(`/api/pets/${petId}/verify-pdf`, {
    method: "POST",
    body: formData,
  });
}
