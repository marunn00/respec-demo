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
  PetCategory,
  PetTrack,
  SpeciesId,
  TimePeriod,
  WearableSlot,
} from "./types";
import type { TodaySummary, UserSummary } from "./users";
import type {
  ExerciseCalendarCell,
  ExerciseCompleteResult,
  ExerciseDayDto,
  ExerciseHomeDto,
  ExerciseProfileDto,
} from "./exercise/service";
import type { WeekStat } from "./exercise/rules";
import type {
  DevClockDto,
  InboxThreadDto,
  PetDiaryEntryDto,
  PetLifeStateDto,
  UserLocationDto,
  WeatherForecastDto,
  WeatherNowDto,
} from "./contracts";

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
  invalid_village_name: "마을 이름은 8자 안의 한글·영문·숫자로 지어 주세요.",
  under_age: "만 14세 미만은 안전 및 보호자 동의 정책상 이용할 수 없어요.",
  invalid_birthdate: "생년월일 형식이 올바르지 않습니다. (예: 1998-05-14)",
  invalid_birthhour: "태어난 시각은 0~23시 사이의 숫자여야 해요.",
  invalid_birthminute: "태어난 분은 0~59 사이의 숫자여야 해요.",
  invalid_calendar_type: "양력/음력 선택 값이 올바르지 않습니다.",
  invalid_lunar_date: "입력한 음력 날짜가 해당 연월에 존재하지 않습니다.",
  invalid_lunar_leap_month: "선택한 연·월에는 윤달이 없습니다. 윤달 체크를 확인해 주세요.",
  user_not_found: "사용자 정보를 찾을 수 없어요. 다시 입장해 주세요.",
  pet_not_found: "선택한 펫 정보를 찾을 수 없어요.",
  pet_limit_reached: "활성 펫은 최대 8마리까지 키울 수 있어요.",
  invalid_pet_name: "펫 이름은 1~30자로 입력해 주세요.",
  invalid_category: "올바른 트랙/카테고리를 선택해 주세요.",
  unknown_city: "목록에 있는 도시를 골라 주세요.",
  location_out_of_range: "지금은 국내 위치만 쓸 수 있어요.",
  invalid_outing_time: "외출 시각을 다시 골라 주세요.",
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
  minor_mode: "만 19세 미만은 감량·증량 모드 대신 균형 모드를 쓸 수 있어요.",
  minor_weight: "체중 기록은 만 19세부터 쓸 수 있어요.",
  invalid_meal_profile: "키·활동량을 다시 확인해 주세요.",
  meal_profile_required: "먼저 식단 설정을 마쳐 주세요.",
  invalid_custom_food: "음식 이름과 숫자를 다시 확인해 주세요.",
  custom_food_needs_numbers: "칼로리나 탄수화물·단백질·지방 중 하나는 입력해 주세요.",
  custom_food_exists: "이미 기본 목록에 있는 음식이에요. 검색해서 추가해 주세요.",
  custom_food_limit: "직접 등록한 음식이 너무 많아요. 안 쓰는 음식을 지워 주세요.",
  unknown_food: "목록에 없는 음식이에요. 다시 골라 주세요.",
  invalid_water_ml: "물은 50~2000mL 사이로 기록할 수 있어요.",
  invalid_weight: "체중은 30~250kg 사이로 입력해 주세요.",
  weekly_check_not_ready: "점검에 필요한 기록이 아직 부족해요.",
  weekly_check_changed: "기록이 바뀌어 제안이 달라졌어요. 다시 확인해 주세요.",
  not_meal_pet: "식단 펫에서만 쓸 수 있는 기능이에요.",
  not_exercise_pet: "운동 펫에서만 쓸 수 있는 기능이에요.",
  exercise_setup_required: "먼저 같이 할 운동을 정해 주세요.",
  invalid_exercise_setup: "운동 설정을 다시 골라 주세요.",
  invalid_sport_name: "운동 이름을 적어 주세요.",
  suggestion_not_found: "이미 답한 제안이에요.",
  invalid_photo: "사진을 다시 골라 주세요.",
  poll_not_found: "투표를 찾을 수 없어요. 링크를 다시 확인해 주세요.",
  poll_closed: "이미 마감된 투표예요.",
  poll_full: "응답 인원이 가득 찼어요.",
  name_reserved: "이미 쓰고 있는 이름이에요. 다른 이름으로 적어 주세요.",
  responder_locked: "이 이름으로는 이미 응답이 있어요. 처음 응답한 기기에서만 고칠 수 있어요.",
  already_confirmed: "이미 회의 시간이 정해졌어요.",
  invalid_start: "고를 수 없는 시간이에요.",
  snooze_limit: "오늘은 더 미룰 수 없어요.",
  start_after_due: "마감이 지난 일은 시작 시간을 정할 수 없어요.",
  task_not_open: "이미 끝났거나 닫힌 할 일이에요.",
  draft_not_pending: "이미 처리된 후보예요.",
  draft_not_found: "후보를 찾을 수 없어요.",
  feed_exists: "이미 연결된 캘린더 주소예요.",
  feed_sync_failed: "캘린더를 불러오지 못했어요. 주소를 확인해 주세요.",
  invalid_feed_url: "올바른 캘린더 주소가 아니에요.",
  file_too_large: "파일이 너무 커요.",
  invalid_purpose: "메일 목적을 다시 골라 주세요.",
  contact_not_found: "연락 상대를 찾을 수 없어요.",
  invalid_class_block: "수업 시간을 다시 확인해 주세요. 요일, 시작·종료 시각(같은 날), 과목명이 필요해요.",
  invalid_class_source: "시간표 출처가 올바르지 않아요.",
  too_many_class_blocks: "수업을 너무 많이 등록했어요. 안 쓰는 수업을 지워 주세요.",
  class_block_not_found: "이미 지워진 수업이에요.",
  unsupported_timetable_file: "시간표는 .ics, .txt, .csv 파일이나 이미지로 올려 주세요.",
  empty_upload: "빈 파일이에요.",
  file_required: "파일을 골라 주세요.",
  calendar_not_found: "구독 주소가 바뀌었거나 없어요. 새 주소를 받아 주세요.",
  invalid_text: "붙여 넣은 내용을 다시 확인해 주세요.",
  invalid_study_profile: "공부 리듬 설정을 다시 확인해 주세요. 시험일은 YYYY-MM-DD 형식으로 최대 10개예요.",
  invalid_duration: "집중 시간은 15~180분 사이여야 해요.",
  focus_daily_cap: "오늘 집중 보상은 모두 받았어요. 내일 또 만나요.",
  focus_duplicate: "방금 같은 일로 집중 보상을 받았어요. 10분 뒤에 다시 눌러 주세요.",
  focus_covered_by_study_timer: "이 시간은 공부 펫 타이머로 이미 셌어요. 같은 시간은 한 번만 세요.",
  not_study_pet: "공부 펫에서만 쓸 수 있어요.",
  study_setup_required: "먼저 공부 펫 설정을 마쳐 주세요.",
  study_profile_exists: "이미 공부 계획이 있어요.",
  study_no_units: "공부할 단원이 하나는 있어야 해요.",
  study_task_not_today: "지난 날의 분량이에요. 오늘 분량으로 이어 가자.",
  study_task_closed: "오늘 분량은 이미 정리됐어요.",
  study_task_later: "오늘은 여기까지 하고 내일 이어서 하자.",
  study_teacher_done: "이 마일스톤의 선생님 모드는 이미 끝났어요.",
  study_teacher_not_asked: "먼저 질문을 받아 주세요.",
  invalid_study_input: "입력 값을 다시 확인해 주세요.",
  confirm_required: "삭제하려면 확인이 필요해요.",
  reading_log_required: "독서 기록에서 읽은 쪽을 알려 주세요.",
  reading_book_changed: "읽은 곳이 바뀌었어요. 서재를 다시 열어 확인해 주세요.",
  invalid_reading_log: "읽은 쪽 번호와 내용을 확인해 주세요.",
  quiz_exists: "이 사진으로 만든 퀴즈가 이미 있어요.",
  not_book_pet: "독서 펫에서만 쓸 수 있는 기능이에요.",
  invalid_book: "책 제목과 쪽수를 다시 확인해 주세요.",
  invalid_book_target: "목표일은 오늘이나 그 뒤로 골라 주세요.",
  book_required: "먼저 읽을 책을 등록해 주세요.",
  page_required: "어디까지 읽었는지 쪽 번호를 적어 주세요.",
  page_over_total: "책의 전체 쪽수보다 큰 쪽이에요.",
  page_not_advanced: "지난 기록보다 뒤쪽까지 읽었을 때 인증할 수 있어요.",
  photo_required: "페이지 사진을 골라 주세요.",
  duplicate_photo: "이미 인증에 쓴 사진이에요. 새로 찍어 주세요.",
  duplicate_summary: "전에 쓴 요약과 같아요. 오늘 읽은 내용으로 다시 적어 주세요.",
  not_book_page: "책 페이지가 아닌 것 같아요. 읽은 쪽을 찍어 주세요.",
  quiz_text_short: "문장을 조금 더 길게 적어 주세요.",
  quiz_already_answered: "이 퀴즈는 이미 풀었어요.",
  book_not_finished: "다 읽은 책만 책장에 꽂을 수 있어요.",
  invalid_reminder: "알림 시간을 다시 골라 주세요.",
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
  gender?: "female" | "male" | null;
  /** "○○" of "○○ 마을"; null resets to 별숲 */
  villageName?: string | null;
}

/** PATCH /api/users/me (gender for 사주 대운). */
export async function updateMe(nickname: string, patch: { gender: "female" | "male" | null }) {
  return requestJson<{ ok: true; user: UserSummary }>("/api/users/me", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ nickname, ...patch }),
  });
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
  message: string
) {
  return requestJson<PetDialogueResult>(`/api/pets/${petId}/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ nickname, message }),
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
  return requestJson<{ ok: true; chatMessage?: ChatMessageSummary | null } & LifeReadingOutcome>(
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

/* ───────── 식단 펫 (category = "meal") ───────── */

export type MealSlotKey = "breakfast" | "lunch" | "dinner" | "snack";

export interface MealProfileDto {
  sex: "F" | "M";
  heightCm: number;
  weightKg: number | null;
  activity: 1 | 2 | 3 | 4;
  mode: "balance" | "maintain" | "lose" | "gain";
  showKcal: boolean;
  allergies: string;
  adjustKcal: number;
  cupMl: number;
}

export interface MealItemDto {
  id: number;
  code: string;
  name: string;
  portion: number;
  grams: number;
  kcal: number | null;
  carbG: number;
  proteinG: number;
  fatG: number;
  sugarG: number;
  sodiumMg: number;
  sure: boolean;
}

export interface MealLogDto {
  id: number;
  date: string;
  slot: MealSlotKey;
  mode: string;
  note: string;
  hasPhoto: boolean;
  createdAt: string;
  items: MealItemDto[];
}

export interface FoodNutritionDto {
  code: string;
  name: string;
  portion: number;
  grams: number;
  kcal: number;
  carbG: number;
  proteinG: number;
  fatG: number;
  sugarG: number;
  sodiumMg: number;
}

export interface MealFoodDto {
  code: string;
  name: string;
  servingG: number;
  role: string;
  custom: boolean;
  per1: FoodNutritionDto;
}

export interface CustomFoodFormDto {
  name: string;
  servingG?: number;
  kcal?: number | null;
  carbG?: number;
  proteinG?: number;
  fatG?: number;
  sugarG?: number;
  sodiumMg?: number;
  isDrink?: boolean;
}

export type TasteKey =
  | "sweet" | "spicy" | "salty" | "savory" | "light" | "hearty" | "warm"
  | "cold" | "crispy" | "noodle" | "rice" | "meat" | "soup" | "fresh";

export interface RadarAxisDto {
  key: "carb" | "protein" | "fat" | "sugar" | "sodium" | "water";
  label: string;
  value: number;
  unit: "g" | "mg" | "mL";
  ref: number;
  kind: "range" | "limit" | "goal";
  pct: number;
  band: [number, number] | null;
}

export type VisionErrorKey = "ollama_unreachable" | "model_missing" | "no_vision" | "timeout" | "bad_output";

export interface VisionCheckDto {
  ok: boolean;
  ollamaUrl: string;
  model: string;
  reachable: boolean;
  version: string | null;
  installed: boolean;
  vision: boolean | null;
  error: VisionErrorKey | null;
}

/** 사진 인식 점검 (Ollama 연결·모델·이미지 지원) */
export function checkMealVision(nickname: string, petId: number) {
  return requestJson<{ ok: true; check: VisionCheckDto }>(`/api/pets/${petId}/meal/vision-check?nickname=${encodeURIComponent(nickname)}`);
}

export interface MealDraftDto {
  slot: MealSlotKey | null;
  items: { code: string; name: string; portion: number; sure: boolean; per1?: FoodNutritionDto; custom?: boolean }[];
  unmatched: string[];
  source: string;
  visionSource?: "spark-vision" | "ollama-vision" | "none";
  visionError?: VisionErrorKey | null;
}

export type MealTodayDto =
  | { needsSetup: true; minor: boolean; date: string }
  | {
      needsSetup: false;
      minor: boolean;
      date: string;
      profile: MealProfileDto;
      targets: {
        eer: number | null;
        min: number | null;
        max: number | null;
        floor: number | null;
        adjust: number;
        waterGoalMl: number;
        minor: boolean;
        macros: { carbPct: [number, number]; proteinPct: [number, number]; fatPct: [number, number] };
      };
      totals: { kcal: number | null; carbG: number; proteinG: number; fatG: number; sugarG: number; sodiumMg: number; count: number };
      status: "none" | "under" | "in" | "over";
      logs: MealLogDto[];
      water: { ml: number; plainMl: number; drinkMl: number; goalMl: number; logs: { id: number; ml: number; source: string; foodCode: string | null; createdAt: string }[] };
      tasks: { id: number; title: string; status: string }[];
      week: { date: string; status: "none" | "under" | "in" | "over"; waterDone: boolean }[];
      concern: boolean;
      radar: RadarAxisDto[];
    };

const q = (nickname: string) => `nickname=${encodeURIComponent(nickname)}`;
const jsonPost = (body: unknown, method = "POST"): RequestInit => ({
  method,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

export function getMealToday(nickname: string, petId: number) {
  return requestJson<{ ok: true; today: MealTodayDto }>(`/api/pets/${petId}/meal?${q(nickname)}`);
}

export function saveMealProfile(nickname: string, petId: number, profile: Partial<MealProfileDto>) {
  return requestJson<{ ok: true; profile: MealProfileDto; today: MealTodayDto }>(
    `/api/pets/${petId}/meal`,
    jsonPost({ nickname, profile }, "PUT")
  );
}

export function recognizeMeal(nickname: string, petId: number, text: string, photo?: File | null) {
  type Res = { ok: true; draft?: MealDraftDto; fromPhoto?: boolean; safetyBlocked?: boolean; safetyKind?: "crisis" | "eating_disorder"; message?: string };
  if (photo) {
    const form = new FormData();
    form.append("nickname", nickname);
    if (text) form.append("text", text);
    form.append("photo", photo);
    return requestJson<Res>(`/api/pets/${petId}/meal/recognize`, { method: "POST", body: form });
  }
  return requestJson<Res>(`/api/pets/${petId}/meal/recognize`, jsonPost({ nickname, text }));
}

export interface SaveMealResultDto {
  log: MealLogDto;
  reward: { rewardPoints: number; rewardXp: number; bonusApplied: boolean } | null;
  waterAddedMl: number;
  waterReward: { rewardPoints: number; rewardXp: number } | null;
}

export async function saveMealLog(
  nickname: string,
  petId: number,
  meal: { slot: MealSlotKey; items: { code: string; portion: number; sure?: boolean }[]; note?: string; mode?: string },
  photo?: File | null
) {
  if (photo) {
    const form = new FormData();
    form.set("payload", JSON.stringify({ nickname, meal }));
    form.set("photo", photo);
    return requestJson<{ ok: true; result: SaveMealResultDto; chatMessage?: ChatMessageSummary | null }>(`/api/pets/${petId}/meal/logs`, { method: "POST", body: form });
  }
  return requestJson<{ ok: true; result: SaveMealResultDto; chatMessage?: ChatMessageSummary | null }>(`/api/pets/${petId}/meal/logs`, jsonPost({ nickname, meal }));
}

export function deleteMealLog(nickname: string, petId: number, logId: number) {
  return requestJson<{ ok: true }>(`/api/pets/${petId}/meal/logs/${logId}?${q(nickname)}`, { method: "DELETE" });
}

export function searchMealFoods(nickname: string, petId: number, query: string) {
  return requestJson<{ ok: true; foods: MealFoodDto[] }>(
    `/api/pets/${petId}/meal/foods?${q(nickname)}&q=${encodeURIComponent(query)}`
  );
}

/** 못 찾은 음식 직접 등록 (서버에 저장, 다음부터 인식 후보에 들어감). */
export function addMealFood(nickname: string, petId: number, food: CustomFoodFormDto) {
  return requestJson<{ ok: true; food: MealFoodDto }>(`/api/pets/${petId}/meal/foods`, jsonPost({ nickname, food }));
}

export function deleteMealFood(nickname: string, petId: number, code: string) {
  return requestJson<{ ok: true }>(`/api/pets/${petId}/meal/foods?${q(nickname)}&code=${encodeURIComponent(code)}`, { method: "DELETE" });
}

export function addMealWater(nickname: string, petId: number, ml?: number) {
  return requestJson<{ logId: number; totalMl: number; reward: { rewardPoints: number } | null }>(
    `/api/pets/${petId}/meal/water`,
    jsonPost({ nickname, ml })
  );
}

export function removeMealWater(nickname: string, petId: number, logId: number) {
  return requestJson<{ ok: true }>(`/api/pets/${petId}/meal/water?${q(nickname)}&logId=${logId}`, { method: "DELETE" });
}

export interface WeightSummaryDto {
  series: { date: string; kg: number | null; trend: number | null }[];
  check:
    | { ready: false; weighIns: number; foodDays: number; need: { weighIns: number; foodDays: number } }
    | {
        ready: true;
        weighIns: number;
        foodDays: number;
        slopeKgPerWeek: number;
        avgIntake: number;
        estimatedTdee: number;
        currentAdjust: number;
        nextAdjust: number;
        now: { min: number; max: number; floor: number };
        preview: { min: number; max: number };
        reason: string | null;
      }
    | null;
}

export function getMealWeight(nickname: string, petId: number) {
  return requestJson<{ ok: true } & WeightSummaryDto>(`/api/pets/${petId}/meal/weight?${q(nickname)}`);
}

export function addMealWeight(nickname: string, petId: number, kg: number) {
  return requestJson<{ ok: true } & WeightSummaryDto>(`/api/pets/${petId}/meal/weight`, jsonPost({ nickname, kg }));
}

export function applyMealWeeklyAdjust(nickname: string, petId: number, adjustKcal: number) {
  return requestJson<{ ok: true; adjustKcal: number }>(`/api/pets/${petId}/meal/weight`, jsonPost({ nickname, adjustKcal }, "PUT"));
}

export function getMealWeekly(nickname: string, petId: number) {
  return requestJson<{
    ok: true;
    weekly: {
      days: { date: string; count: number; waterMl: number }[];
      loggedDays: number;
      finding: { id: string; finding: string; goal: string };
      message: string;
      source: string;
    };
  }>(`/api/pets/${petId}/meal/weekly?${q(nickname)}`);
}

export function suggestMeal(nickname: string, petId: number, context: "store" | "restaurant" | "home" | "any") {
  return requestJson<{
    ok: true;
    suggestion: {
      context: string;
      source: string;
      mode: "balance" | "maintain" | "lose" | "gain";
      nutritionLed: boolean;
      tastes: TasteKey[];
      picks: { codes: string[]; names: string[]; tastes: TasteKey[]; angle: "taste" | "nutrition"; reason: string }[];
    };
  }>(`/api/pets/${petId}/meal/suggest`, jsonPost({ nickname, context }));
}

// ---------------------------------------------------------------------------
// v3 living-pets endpoints (W4). Until those routes exist on the server, each
// function degrades on 404 so the new app shell keeps working on older servers.
// ---------------------------------------------------------------------------

function isMissingRoute(err: unknown): boolean {
  return (
    err instanceof ApiClientError &&
    (err.status === 404 || err.status === 405 || (err.code === "invalid_response" && err.status >= 400))
  );
}

/** Life state of a pet, or null when the server has no life engine yet (caller builds a fallback). */
export async function getLifeState(nickname: string, petId: number): Promise<PetLifeStateDto | null> {
  try {
    const res = await requestJson<{ ok: true; state: PetLifeStateDto }>(
      `/api/pets/${petId}/life-state?${q(nickname)}`
    );
    return res.state ?? null;
  } catch (err) {
    if (isMissingRoute(err)) return null;
    throw err;
  }
}

/** Inbox threads, or null when /api/inbox is not available (caller builds threads from chat history). */
export async function getInbox(
  nickname: string
): Promise<{ threads: InboxThreadDto[]; unreadTotal: number } | null> {
  try {
    const res = await requestJson<{ ok: true; threads: InboxThreadDto[]; unreadTotal: number }>(
      `/api/inbox?${q(nickname)}`
    );
    return { threads: res.threads ?? [], unreadTotal: res.unreadTotal ?? 0 };
  } catch (err) {
    if (isMissingRoute(err)) return null;
    throw err;
  }
}

/** Marks a pet thread read. Returns false when the server has no inbox route (a local read marker is used). */
export async function markInboxRead(nickname: string, petId: number): Promise<boolean> {
  try {
    await requestJson<{ ok: true }>(`/api/inbox/read`, jsonPost({ nickname, petId }));
    return true;
  } catch (err) {
    if (isMissingRoute(err)) return false;
    throw err;
  }
}

export async function getPushPublicKey(): Promise<string | null> {
  try {
    const res = await requestJson<{ ok: true; publicKey: string | null }>(`/api/push/public-key`);
    return res.publicKey ?? null;
  } catch (err) {
    if (isMissingRoute(err)) return null;
    throw err;
  }
}

export async function subscribePush(nickname: string, subscription: PushSubscriptionJSON): Promise<boolean> {
  try {
    await requestJson<{ ok: true }>(`/api/push/subscribe`, jsonPost({ nickname, subscription }));
    return true;
  } catch (err) {
    if (isMissingRoute(err)) return false;
    throw err;
  }
}

/** Server dev clock. Returns `enabled: false` with the real time when DEV_CLOCK is off or the route is missing. */
export async function getDevClock(): Promise<DevClockDto> {
  try {
    const res = await requestJson<{ ok: true } & DevClockDto>(`/api/dev/clock`);
    return { at: res.at, overridden: res.overridden, enabled: res.enabled };
  } catch {
    return { at: new Date().toISOString(), overridden: false, enabled: false };
  }
}

export async function setDevClock(at: string | null, nickname?: string): Promise<DevClockDto> {
  const res = await requestJson<{ ok: true } & DevClockDto>(`/api/dev/clock`, jsonPost({ at, nickname }));
  return { at: res.at, overridden: res.overridden, enabled: res.enabled };
}

/** "이런 연락 줄이기": the policy layer skips this intent for `days`. Returns false when the route is missing. */
export async function quietPetIntent(nickname: string, petId: number, intent: string, days: 1 | 3 | 7): Promise<boolean> {
  try {
    await requestJson<{ ok: true }>(`/api/pets/${petId}/quiet`, jsonPost({ nickname, intent, days }));
    return true;
  } catch (err) {
    if (isMissingRoute(err)) return false;
    throw err;
  }
}

/** Pet diary (newest first from the server, but callers sort anyway). null when the route is missing. */
export async function getPetDiary(nickname: string, petId: number, limit = 20): Promise<PetDiaryEntryDto[] | null> {
  try {
    const res = await requestJson<{ ok: true; entries: PetDiaryEntryDto[] }>(
      `/api/pets/${petId}/diary?${q(nickname)}&limit=${limit}`
    );
    return res.entries ?? [];
  } catch (err) {
    if (isMissingRoute(err)) return null;
    throw err;
  }
}

// ---------------------------------------------------------------------------
// Weather (W4). Each call degrades to null/false when the routes are not there yet.
// ---------------------------------------------------------------------------

export interface WeatherBundle {
  now: WeatherNowDto | null;
  forecast: WeatherForecastDto | null;
  location: UserLocationDto | null;
}

export async function getWeather(nickname: string): Promise<WeatherBundle | null> {
  try {
    const res = await requestJson<{ ok: true } & Partial<WeatherBundle>>(`/api/weather?${q(nickname)}`);
    return { now: res.now ?? null, forecast: res.forecast ?? null, location: res.location ?? null };
  } catch (err) {
    if (isMissingRoute(err)) return null;
    throw err;
  }
}

export interface WeatherCityDto {
  name: string;
  lat: number;
  lon: number;
}

export async function getWeatherCities(): Promise<WeatherCityDto[] | null> {
  try {
    const res = await requestJson<{ ok: true; cities: WeatherCityDto[] }>(`/api/weather/cities`);
    return res.cities ?? [];
  } catch (err) {
    if (isMissingRoute(err)) return null;
    throw err;
  }
}

/** PUT /api/users/me/location { nickname, city } | { nickname, lat, lon } (+ outingTime). false when missing. */
export async function saveUserLocation(
  nickname: string,
  input: { city?: string; lat?: number; lon?: number; outingTime?: string | null }
): Promise<UserLocationDto | false> {
  try {
    const res = await requestJson<{ ok: true; location?: UserLocationDto }>(
      `/api/users/me/location`,
      jsonPost({ nickname, ...input }, "PUT")
    );
    return res.location ?? { name: input.city ?? "현재 위치", lat: input.lat ?? 0, lon: input.lon ?? 0, source: input.city ? "city" : "device", outingTime: input.outingTime ?? null };
  } catch (err) {
    if (isMissingRoute(err)) return false;
    throw err;
  }
}

/* ---------- v5: deadlines, ingestion, contacts, meetings (docs/CONTRACT-v5.md) ---------- */

export type ContactRole = "professor" | "ta" | "teammate" | "other";
export type ContactDto = { id: number; name: string; role: ContactRole; clues: string[]; linkedUserId: number | null };
export type FeedDto = { id: number; petId: number; url: string; label: string | null; lastSyncAt: string | null; lastError: string | null };
export type SyncResult = {
  created: number;
  updated: number;
  unchanged: number;
  contactsCreated: number;
  changes: { taskId: number; title: string; kind: "new" | "moved"; dueAt: string }[];
};
export type DraftDto = {
  id: number;
  petId: number;
  source: "kakao" | "mail";
  title: string;
  dueAt: string | null;
  quote: string;
  contactName: string | null;
  contactId: number | null;
  status: "pending" | "accepted" | "dismissed";
  taskId: number | null;
};
export type DeadlineDto = {
  taskId: number;
  petId: number;
  title: string;
  dueAt: string;
  startAt: string | null;
  contact: { id: number; name: string; role: string } | null;
  sourceKind: string | null;
  hoursLeft: number;
};
export type BriefDto = {
  date: string;
  lines: string[];
  deadlines: DeadlineDto[];
  meetings: { id: number; title: string; start: string }[];
};
export type PollDto = {
  id: number;
  title: string;
  token: string;
  shareUrl: string;
  durationMin: number;
  status: "open" | "confirmed";
  confirmedStart: string | null;
  responders: string[];
};
export type CandidateDto = { start: string; free: string[]; busy: string[]; line: string };
export type PublicPollDto = {
  title: string;
  slots: string[];
  durationMin: number;
  responders: string[];
  appUsers: number;
  status: "open" | "confirmed";
};

export function getDeadlines(nickname: string, days = 7) {
  return requestJson<{ deadlines: DeadlineDto[] }>(`/api/deadlines?${q(nickname)}&days=${days}`);
}
export function getStartSlots(nickname: string, taskId: number) {
  return requestJson<{ slots: string[] }>(`/api/tasks/${taskId}/start-slots?${q(nickname)}`);
}
export function setTaskStartAt(nickname: string, taskId: number, startAt: string | null) {
  return requestJson<{ task: unknown }>(`/api/tasks/${taskId}/start-at`, jsonPost({ nickname, startAt }));
}
export function snoozeTask(nickname: string, taskId: number) {
  return requestJson<{ task: unknown; remainingToday: number }>(`/api/tasks/${taskId}/snooze`, jsonPost({ nickname }));
}
export function getBrief(nickname: string) {
  return requestJson<{ brief: BriefDto }>(`/api/brief?${q(nickname)}`);
}

export function listContacts(nickname: string) {
  return requestJson<{ contacts: ContactDto[] }>(`/api/contacts?${q(nickname)}`);
}
export function createContact(nickname: string, input: { name: string; role: ContactRole; clues?: string[] }) {
  return requestJson<{ contact: ContactDto }>("/api/contacts", jsonPost({ nickname, ...input }));
}
export function updateContact(nickname: string, id: number, patch: { name?: string; role?: ContactRole; clues?: string[] }) {
  return requestJson<{ contact: ContactDto }>(`/api/contacts/${id}`, jsonPost({ nickname, ...patch }, "PATCH"));
}
export function deleteContact(nickname: string, id: number) {
  return requestJson<{ ok: true }>(`/api/contacts/${id}`, jsonPost({ nickname }, "DELETE"));
}
export function createMailDraft(nickname: string, contactId: number, input: { taskId?: number; purpose: "extension" | "question" | "absence" | "submission" }) {
  return requestJson<{ subject: string; body: string; mailto: string }>(
    `/api/contacts/${contactId}/mail-draft`,
    jsonPost({ nickname, ...input })
  );
}

export function listFeeds(nickname: string) {
  return requestJson<{ feeds: FeedDto[] }>(`/api/ingest/feeds?${q(nickname)}`);
}
export function addFeed(nickname: string, input: { petId: number; url: string; label?: string }) {
  return requestJson<{ feed: FeedDto; sync: SyncResult }>("/api/ingest/feeds", jsonPost({ nickname, ...input }));
}
export function syncFeed(nickname: string, feedId: number) {
  return requestJson<{ sync: SyncResult }>(`/api/ingest/feeds/${feedId}/sync`, jsonPost({ nickname }));
}
function uploadForm(nickname: string, petId: number, file: File): RequestInit {
  const form = new FormData();
  form.set("nickname", nickname);
  form.set("petId", String(petId));
  form.set("file", file);
  return { method: "POST", body: form };
}
export function uploadIcs(nickname: string, petId: number, file: File) {
  return requestJson<{ sync: SyncResult }>("/api/ingest/ics", uploadForm(nickname, petId, file));
}
export function uploadKakao(nickname: string, petId: number, file: File) {
  return requestJson<{ drafts: DraftDto[] }>("/api/ingest/kakao", uploadForm(nickname, petId, file));
}
export interface ClassBlockInput {
  weekday: number;
  startMin: number;
  endMin: number;
  subject: string;
  location?: string | null;
}
export interface ClassBlockDto extends ClassBlockInput {
  id: number;
  location: string | null;
  source: string;
}
export type TimetableSource = "ics" | "text" | "image";
export interface TimetableParseResult {
  source: TimetableSource;
  blocks: (ClassBlockInput & { location: string | null })[];
  rejected: string[];
  needsManualEntry: boolean;
}
export function listClassBlocks(nickname: string) {
  return requestJson<{ blocks: ClassBlockDto[] }>(`/api/timetable?${q(nickname)}`);
}
export function parseTimetableFile(nickname: string, file: File) {
  const form = new FormData();
  form.set("nickname", nickname);
  form.set("file", file);
  return requestJson<TimetableParseResult>("/api/timetable/parse", { method: "POST", body: form });
}
export function saveClassBlocks(nickname: string, blocks: ClassBlockInput[], source: TimetableSource | "manual") {
  return requestJson<{ blocks: ClassBlockDto[] }>("/api/timetable", jsonPost({ nickname, blocks, source }, "PUT"));
}
export function addClassBlock(nickname: string, block: ClassBlockInput) {
  return requestJson<{ block: ClassBlockDto }>("/api/timetable/blocks", jsonPost({ nickname, ...block }));
}
export function deleteClassBlock(nickname: string, id: number) {
  return requestJson<{ ok: true }>(`/api/timetable/blocks/${id}`, jsonPost({ nickname }, "DELETE"));
}
export function getCalendarExport(nickname: string) {
  return requestJson<{ url: string | null }>(`/api/calendar/export?${q(nickname)}`);
}
export function rotateCalendarExport(nickname: string) {
  return requestJson<{ url: string }>("/api/calendar/export", jsonPost({ nickname }));
}
export function ingestMail(nickname: string, input: { petId: number; text: string; from?: string }) {
  return requestJson<{ drafts: DraftDto[] }>("/api/ingest/mail", jsonPost({ nickname, ...input }));
}
export type ConnectorStatusDto = import("./connectors/hub").ConnectorStatus;
export type CaptureResultDto = import("./connectors/hub").CaptureResult;
export type StudyProfileDto = import("./study/profile").StudyProfile;
export type StudyProfileViewDto = {
  profile: StudyProfileDto | null;
  mode: import("./study/profile").StudyMode;
  recommendedMinutes: number;
};
export type FocusRewardDto = import("./study/session").FocusReward;

export function getConnectorStatus(nickname: string) {
  return requestJson<{ status: ConnectorStatusDto }>(`/api/connectors/status?${q(nickname)}`);
}
export function captureText(nickname: string, petId: number, text: string) {
  return requestJson<{ capture: CaptureResultDto }>("/api/connectors/capture", jsonPost({ nickname, petId, text }));
}
export function getStudyProfile(nickname: string, petId: number) {
  return requestJson<StudyProfileViewDto>(`/api/study/profile?${q(nickname)}&petId=${petId}`);
}
export function saveStudyProfile(nickname: string, petId: number, profile: StudyProfileDto) {
  return requestJson<StudyProfileViewDto>("/api/study/profile", jsonPost({ nickname, petId, profile }, "PUT"));
}
export function startFocusSession(nickname: string, taskId: number, durationMin: number) {
  return requestJson<{ reward: FocusRewardDto }>("/api/study/session", jsonPost({ nickname, taskId, durationMin }));
}

export function listDrafts(nickname: string) {
  return requestJson<{ drafts: DraftDto[] }>(`/api/ingest/drafts?${q(nickname)}&status=pending`);
}
export function acceptDraft(nickname: string, id: number, edit: { title?: string; dueAt?: string; contactId?: number }) {
  return requestJson<{ draft: DraftDto; task: unknown }>(`/api/ingest/drafts/${id}/accept`, jsonPost({ nickname, ...edit }));
}
export function dismissDraft(nickname: string, id: number) {
  return requestJson<{ draft: DraftDto }>(`/api/ingest/drafts/${id}/dismiss`, jsonPost({ nickname }));
}

export function createMeeting(
  nickname: string,
  input: { title: string; taskId?: number; durationMin?: number; days?: number; participants: string[] }
) {
  return requestJson<{ poll: PollDto }>("/api/meetings", jsonPost({ nickname, ...input }));
}
export function getMeeting(nickname: string, id: number) {
  return requestJson<{ poll: PollDto; candidates: CandidateDto[] }>(`/api/meetings/${id}?${q(nickname)}`);
}
export function confirmMeeting(nickname: string, id: number, start: string) {
  return requestJson<{ poll: PollDto; ics: string }>(`/api/meetings/${id}/confirm`, jsonPost({ nickname, start }));
}
export function getPublicPoll(token: string) {
  return requestJson<PublicPollDto>(`/api/meet/${encodeURIComponent(token)}`);
}
export function submitPublicPoll(token: string, name: string, freeSlots: string[], editSecret?: string) {
  return requestJson<{ ok: true; editSecret: string }>(
    `/api/meet/${encodeURIComponent(token)}`,
    jsonPost({ name, freeSlots, editSecret })
  );
}
export async function getMeetingIcs(nickname: string, id: number): Promise<string> {
  let response: Response;
  try {
    response = await fetch(`/api/meetings/${id}/ics?${q(nickname)}`, { cache: "no-store" });
  } catch {
    throw new ApiClientError(0, "network_error");
  }
  if (!response.ok) {
    let code = `http_${response.status}`;
    try {
      const data = (await response.json()) as { error?: unknown };
      if (typeof data.error === "string") code = data.error;
    } catch {
      // keep the status code
    }
    throw new ApiClientError(response.status, code);
  }
  return response.text();
}


/* ───────── 운동 펫 (Ported from eunji's exercise-pet prototype, branch eunji, docs/prototypes/exercise-pet) ───────── */

export type { ExerciseCalendarCell, ExerciseCompleteResult, ExerciseDayDto, ExerciseHomeDto, ExerciseProfileDto };
type ExerciseActionRes<R> = { ok: true; result: R; line: string; today: ExerciseHomeDto };

export function getExerciseToday(nickname: string, petId: number) {
  return requestJson<{ ok: true; today: ExerciseHomeDto }>(`/api/pets/${petId}/exercise?${q(nickname)}`);
}
export function judgeExerciseSport(nickname: string, petId: number, text: string) {
  return requestJson<{ ok: true; isExercise?: boolean; name?: string; message?: string | null; safetyBlocked?: boolean; safetyLevel?: "emergency" | "crisis" | "eating" }>(
    `/api/pets/${petId}/exercise/sport`,
    jsonPost({ nickname, text })
  );
}
export function setupExercise(
  nickname: string,
  petId: number,
  setup: { sport: "gym" | "run" | "home" | "custom"; sportName?: string; answer: "none" | "some" | "often"; level?: number; weekly?: number }
) {
  return requestJson<ExerciseActionRes<{ profile: ExerciseProfileDto }>>(`/api/pets/${petId}/exercise/setup`, jsonPost({ nickname, setup }));
}
export function completeExerciseSelf(nickname: string, petId: number, kind?: "main" | "planB") {
  return requestJson<ExerciseActionRes<ExerciseCompleteResult>>(`/api/pets/${petId}/exercise/complete`, jsonPost({ nickname, kind }));
}
export function verifyExercisePhotoApi(nickname: string, petId: number, photo: File, kind?: "main" | "planB") {
  const form = new FormData();
  form.append("nickname", nickname);
  form.append("photo", photo);
  if (kind) form.append("kind", kind);
  return requestJson<{ ok: true; photoFail?: boolean; result?: ExerciseCompleteResult; line: string; today: ExerciseHomeDto }>(
    `/api/pets/${petId}/exercise/verify`,
    { method: "POST", body: form }
  );
}
export function setExerciseModeApi(nickname: string, petId: number, mode: "planB" | "main", next = false) {
  return requestJson<ExerciseActionRes<{ day: ExerciseDayDto; line: string }>>(`/api/pets/${petId}/exercise/mode`, jsonPost({ nickname, mode, next }));
}
export function markExerciseSickApi(nickname: string, petId: number, ongoing = false) {
  return requestJson<ExerciseActionRes<{ afterDone: boolean; again: boolean; line: string }>>(`/api/pets/${petId}/exercise/sick`, jsonPost({ nickname, ongoing }));
}
export function resumeExerciseApi(nickname: string, petId: number) {
  return requestJson<ExerciseActionRes<{ line: string }>>(`/api/pets/${petId}/exercise/resume`, jsonPost({ nickname }));
}
export function saveExerciseReflectionApi(nickname: string, petId: number, note: string | null) {
  return requestJson<ExerciseActionRes<{ day: ExerciseDayDto; line: string }>>(`/api/pets/${petId}/exercise/reflection`, jsonPost({ nickname, note }));
}
export function respondExerciseSuggestionApi(nickname: string, petId: number, id: number, yes: boolean) {
  return requestJson<ExerciseActionRes<{ profile: ExerciseProfileDto; line: string }>>(`/api/pets/${petId}/exercise/suggestion`, jsonPost({ nickname, id, yes }));
}
export function adjustExercisePlanApi(nickname: string, petId: number, action: "easier" | "harder" | "weekly", weekly?: number) {
  return requestJson<ExerciseActionRes<{ changed: boolean; profile: ExerciseProfileDto; line: string }>>(`/api/pets/${petId}/exercise/plan`, jsonPost({ nickname, action, weekly }));
}
export function getExerciseCalendarApi(nickname: string, petId: number, weeks = 2) {
  return requestJson<{ ok: true; calendar: { cells: (ExerciseCalendarCell & { note: string | null })[]; weeks: WeekStat[]; streakWeeks: number; weekly: number } }>(
    `/api/pets/${petId}/exercise/calendar?${q(nickname)}&weeks=${weeks}`
  );
}

/* ───────── 공부 펫 (port of LeesuY008(이수용)'s study-pet MVP, branch LEESUYONG) ───────── */

export type StudyStateDto = import("./study/service").StudyStateDto;
export type StudyReadyStateDto = Extract<StudyStateDto, { needsSetup: false }>;
export type StudySetupProfileDto = import("./study/ai").StudySetupProfile;
export type StudyUnitDraftDto = import("./study/ai").UnitDraft;
export type StudySourceDto = import("./study/ai").JudgeSource | "cached";
export interface StudyEvaluationDto {
  recognized: boolean;
  need: "time" | "content" | "reflection" | null;
  awarded: string[];
}
export interface StudyTeachResultDto {
  duplicate: boolean;
  verdict: "recognized" | "retry" | "later";
  reply?: string;
  emotion?: string;
  reviewConcepts?: string[];
  source?: StudySourceDto;
  accepted?: boolean;
  evaluation: StudyEvaluationDto;
}
export interface StudyTeacherJudgeDto {
  verdict: "correct" | "partial" | "wrong" | "unsure";
  missing: string;
  correction: string;
  reply: string;
  unitTitle: string;
  source: StudySourceDto;
}

const studyUrl = (petId: number, path = "") => `/api/pets/${petId}/study${path}`;

export function getStudyState(nickname: string, petId: number) {
  return requestJson<{ ok: true; state: StudyStateDto }>(`${studyUrl(petId)}?nickname=${encodeURIComponent(nickname)}`);
}
export function studyGoalCandidates(nickname: string, petId: number, subject: string, purpose: string) {
  return requestJson<{ candidates: { title: string; kind: string; levels: string[] }[]; source: StudySourceDto }>(
    studyUrl(petId, "/setup/goal-candidates"),
    jsonPost({ nickname, subject, purpose })
  );
}
export function studyDiagnostic(nickname: string, petId: number, subject: string, gradeStage: string) {
  return requestJson<{
    questions: { difficulty: string; question: string; choices: string[]; answerIndex: number }[] | null;
    source: StudySourceDto;
  }>(studyUrl(petId, "/setup/diagnostic"), jsonPost({ nickname, subject, gradeStage }));
}
export function studyCurriculum(nickname: string, petId: number, profile: StudySetupProfileDto) {
  return requestJson<{
    units: StudyUnitDraftDto[];
    feasibility: { ok: boolean; neededDailyMinutes: number; totalMinutes: number; suggestion: string | null };
    source: StudySourceDto;
  }>(studyUrl(petId, "/setup/curriculum"), jsonPost({ nickname, profile }));
}
export function studySetup(nickname: string, petId: number, profile: StudySetupProfileDto, units: StudyUnitDraftDto[], idempotencyKey: string) {
  return requestJson<{ duplicate: boolean; state: StudyStateDto }>(studyUrl(petId), jsonPost({ nickname, profile, units, idempotencyKey }));
}
export function studySeenStage(nickname: string, petId: number) {
  return requestJson<{ stage: number }>(studyUrl(petId, "/seen-stage"), jsonPost({ nickname }));
}
export function studyTenMinute(nickname: string, petId: number, taskId: number) {
  return requestJson<{ state: StudyStateDto }>(studyUrl(petId, `/tasks/${taskId}/ten-minute`), jsonPost({ nickname }));
}
export function studyTimerStart(nickname: string, petId: number, taskId: number, minutes: number) {
  return requestJson<{ sessionId: number; startedAt: string; plannedMinutes: number }>(studyUrl(petId, "/timer"), jsonPost({ nickname, taskId, minutes }));
}
export function studyTimerFinish(nickname: string, petId: number, sessionId: number, awaySegments: number[], idempotencyKey: string) {
  return requestJson<{ valid: boolean; effectiveSeconds: number; evaluation: StudyEvaluationDto }>(
    studyUrl(petId, `/timer/${sessionId}/finish`),
    jsonPost({ nickname, awaySegments, idempotencyKey })
  );
}
export function studyTeach(nickname: string, petId: number, taskId: number, text: string, idempotencyKey: string) {
  return requestJson<StudyTeachResultDto>(studyUrl(petId, "/teach"), jsonPost({ nickname, taskId, text, idempotencyKey }));
}
export function studyReflection(nickname: string, petId: number, taskId: number, text: string, idempotencyKey: string) {
  return requestJson<{ accepted: boolean; evaluation: StudyEvaluationDto }>(studyUrl(petId, "/reflection"), jsonPost({ nickname, taskId, text, idempotencyKey }));
}
export function studyTeacherStart(nickname: string, petId: number, sessionId: number) {
  return requestJson<{ question: string; unitTitle: string | null; source: StudySourceDto }>(studyUrl(petId, `/teacher/${sessionId}/start`), jsonPost({ nickname }));
}
export function studyTeacherAnswer(nickname: string, petId: number, sessionId: number, text: string) {
  return requestJson<StudyTeacherJudgeDto>(studyUrl(petId, `/teacher/${sessionId}/answer`), jsonPost({ nickname, text }));
}
export function studyTeacherObjection(nickname: string, petId: number, sessionId: number) {
  return requestJson<{ verdict: "unsure" }>(studyUrl(petId, `/teacher/${sessionId}/objection`), jsonPost({ nickname }));
}
export function studyResolveReview(nickname: string, petId: number, reviewId: number) {
  return requestJson<{ state: StudyStateDto }>(studyUrl(petId, `/review/${reviewId}/resolve`), jsonPost({ nickname }));
}
export function deleteStudyData(nickname: string, petId: number) {
  return requestJson<{ deleted: true }>(studyUrl(petId), jsonPost({ nickname, confirmed: true }, "DELETE"));
}

/* ───────── 독서 펫 (category = "book") ───────── */

export type { ReadingTodayDto, ReadingLogDto, ReadingLogResult } from "./reading/service";
import type { ReadingTodayDto, ReadingLogDto, ReadingLogResult } from "./reading/service";

export function getReadingToday(nickname: string, petId: number) {
  return requestJson<{ ok: true; today: ReadingTodayDto }>(`/api/pets/${petId}/reading?${q(nickname)}`);
}

export function saveReadingBook(
  nickname: string,
  petId: number,
  book: { title: string; totalPages: number; currentPage?: number; targetDate: string; reminderTime?: string }
) {
  return requestJson<{ ok: true; today: ReadingTodayDto }>(`/api/pets/${petId}/reading`, jsonPost({ nickname, book }, "PUT"));
}

export function saveReadingReminder(nickname: string, petId: number, reminder: { on: boolean; time: string }) {
  return requestJson<{ ok: true; today: ReadingTodayDto }>(`/api/pets/${petId}/reading`, jsonPost({ nickname, reminder }, "PATCH"));
}

export function postReadingLog(
  nickname: string,
  petId: number,
  log: { method: "summary" | "photo" | "manual"; toPage?: number | null; summary?: string; quote?: string; pageText?: string },
  photo?: File | null
) {
  type Res = { ok: true; result: ReadingLogResult };
  if (photo) {
    const form = new FormData();
    form.set("payload", JSON.stringify({ nickname, log }));
    form.set("photo", photo);
    return requestJson<Res>(`/api/pets/${petId}/reading/logs`, { method: "POST", body: form });
  }
  return requestJson<Res>(`/api/pets/${petId}/reading/logs`, jsonPost({ nickname, log }));
}

export function answerReadingQuiz(nickname: string, petId: number, logId: number, answerIndex: number) {
  return requestJson<{ ok: true; answer: { correct: boolean; answer: string; source: string; bonus: number; reply: string } }>(
    `/api/pets/${petId}/reading/quiz`,
    jsonPost({ nickname, logId, answerIndex })
  );
}

export function addReadingQuizText(nickname: string, petId: number, logId: number, text: string) {
  return requestJson<{ ok: true; log: ReadingLogDto }>(`/api/pets/${petId}/reading/quiz`, jsonPost({ nickname, logId, text }));
}

export function shelveReadingBook(nickname: string, petId: number, bookId: number) {
  return requestJson<{ ok: true; today: ReadingTodayDto; reply: string }>(`/api/pets/${petId}/reading/shelf`, jsonPost({ nickname, bookId }));
}
