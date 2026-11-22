import type {
  GoalCategory,
  GoalStatus,
  PetSpecies,
  Task,
  TaskDifficulty,
  TaskStatus,
  GoalSummary,
  PlanDraft,
  InterviewQuestion,
  InterviewSafetyAlert,
  StarterItem,
  RoomData,
} from "./contractTypes";
import { splitBubbleText } from "@/components/bubble/bubbleUtils";

export interface CompleteTaskResult {
  ok: boolean;
  points: number;
  reward: number;
  alreadyCompleted: boolean;
  streak: number;
}

export interface ChatResult {
  ok: boolean;
  reply: string;
  replyParts: string[];
  points: number;
  quests?: unknown[];
  tasks?: Task[];
  intent?: string;
  action?: { type: "open_goal_create" | "open_plan" | "open_tasks" } | string | null;
}

export interface InterviewResult {
  ok: boolean;
  next: InterviewQuestion | null;
  done: boolean;
  safety?: InterviewSafetyAlert;
}

export interface PlanResult {
  ok: boolean;
  plan: PlanDraft;
  source: "llm" | "template";
}

export interface ConfirmPlanResult {
  ok: boolean;
  bonusPoints?: number;
  bonusPaid?: number;
  goal?: unknown;
  tasks?: Task[];
  starterItems?: StarterItem[];
}

export interface GameClient {
  enter(
    nickname: string,
    birthYear?: number
  ): Promise<{
    ok: boolean;
    user: { nickname: string; points: number; birthYear?: number | null; activeGoalId?: number | null };
    activeGoalId: number | null;
    goals: GoalSummary[];
  }>;
  listGoals(nickname: string): Promise<{ ok: boolean; goals: GoalSummary[] }>;
  getGoal(
    id: number,
    nickname: string
  ): Promise<{
    ok: boolean;
    goal: {
      id: number;
      title: string;
      category: GoalCategory;
      petSpecies: PetSpecies;
      petName: string;
      status: GoalStatus;
      planJson?: unknown;
    };
    plan?: PlanDraft;
    tasks?: Task[];
  }>;
  createGoal(input: {
    nickname: string;
    category: GoalCategory;
    petSpecies: PetSpecies;
    petName: string;
    title?: string;
  }): Promise<{ ok: boolean; goal: GoalSummary }>;
  deleteGoal(nickname: string, goalId: number): Promise<{ ok: boolean }>;
  setActiveGoal(nickname: string, goalId: number): Promise<{ ok: boolean }>;
  interview(goalId: number, nickname: string, key?: string, answer?: string): Promise<InterviewResult>;
  getPlan(goalId: number, nickname: string): Promise<PlanResult>;
  adjustPlan(goalId: number, nickname: string, instruction: string): Promise<PlanResult>;
  confirmPlan(goalId: number, nickname: string, plan?: PlanDraft): Promise<ConfirmPlanResult>;
  getTasks(
    nickname: string,
    goalId?: number,
    date?: string
  ): Promise<{ ok: boolean; tasks: Task[]; summary: { done: number; total: number } }>;
  completeTask(nickname: string, taskId: number): Promise<CompleteTaskResult>;
  addTask(input: {
    nickname: string;
    goalId?: number;
    title: string;
    difficulty: TaskDifficulty;
    dueDate?: string;
  }): Promise<{ ok: boolean; task: Task }>;
  updateTask(input: {
    nickname: string;
    taskId: number;
    title?: string;
    difficulty?: TaskDifficulty;
    status?: TaskStatus;
  }): Promise<{ ok: boolean; task: Task }>;
  getRoom(nickname: string): Promise<RoomData>;
  chat(nickname: string, message: string, goalId?: number): Promise<ChatResult>;
}

export class HttpGameClient implements GameClient {
  private baseUrl: string;

  constructor(baseUrl: string = "") {
    this.baseUrl = baseUrl;
  }

  private async request<T>(endpoint: string, options?: RequestInit): Promise<T> {
    const url = `${this.baseUrl}${endpoint}`;
    const res = await fetch(url, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        ...(options?.headers || {}),
      },
    });

    let data: (Record<string, unknown> & { ok?: boolean; error?: string }) | null = null;
    try {
      data = (await res.json()) as Record<string, unknown> & { ok?: boolean; error?: string };
    } catch {
      throw new Error(`Invalid JSON response from ${endpoint} (status ${res.status})`);
    }

    if (!res.ok || (data && data.ok === false)) {
      const errMsg = data?.error || `HTTP ${res.status} error from ${endpoint}`;
      throw new Error(errMsg);
    }

    return data as T;
  }

  async enter(
    nickname: string,
    birthYear?: number
  ): Promise<{
    ok: boolean;
    user: { nickname: string; points: number; birthYear?: number | null; activeGoalId?: number | null };
    activeGoalId: number | null;
    goals: GoalSummary[];
  }> {
    return this.request("/api/users/enter", {
      method: "POST",
      body: JSON.stringify({ nickname, birthYear }),
    });
  }

  async listGoals(nickname: string): Promise<{ ok: boolean; goals: GoalSummary[] }> {
    return this.request(`/api/goals?nickname=${encodeURIComponent(nickname)}`, {
      method: "GET",
    });
  }

  async getGoal(
    id: number,
    nickname: string
  ): Promise<{
    ok: boolean;
    goal: {
      id: number;
      title: string;
      category: GoalCategory;
      petSpecies: PetSpecies;
      petName: string;
      status: GoalStatus;
      planJson?: unknown;
    };
    plan?: PlanDraft;
    tasks?: Task[];
  }> {
    return this.request(`/api/goals/${id}?nickname=${encodeURIComponent(nickname)}`, {
      method: "GET",
    });
  }

  async createGoal(input: {
    nickname: string;
    category: GoalCategory;
    petSpecies: PetSpecies;
    petName: string;
    title?: string;
  }): Promise<{ ok: boolean; goal: GoalSummary }> {
    return this.request("/api/goals", {
      method: "POST",
      body: JSON.stringify(input),
    });
  }

  async deleteGoal(nickname: string, goalId: number): Promise<{ ok: boolean }> {
    return this.request("/api/goals/delete", {
      method: "POST",
      body: JSON.stringify({ nickname, goalId }),
    });
  }

  async setActiveGoal(nickname: string, goalId: number): Promise<{ ok: boolean }> {
    return this.request("/api/goals/active", {
      method: "POST",
      body: JSON.stringify({ nickname, goalId }),
    });
  }

  async interview(
    goalId: number,
    nickname: string,
    key?: string,
    answer?: string
  ): Promise<InterviewResult> {
    return this.request(`/api/goals/${goalId}/interview`, {
      method: "POST",
      body: JSON.stringify({ nickname, key, answer }),
    });
  }

  async getPlan(goalId: number, nickname: string): Promise<PlanResult> {
    return this.request(`/api/goals/${goalId}/plan`, {
      method: "POST",
      body: JSON.stringify({ nickname }),
    });
  }

  async adjustPlan(goalId: number, nickname: string, instruction: string): Promise<PlanResult> {
    return this.request(`/api/goals/${goalId}/plan/adjust`, {
      method: "POST",
      body: JSON.stringify({ nickname, instruction }),
    });
  }

  async confirmPlan(
    goalId: number,
    nickname: string,
    plan?: PlanDraft
  ): Promise<ConfirmPlanResult> {
    const data = await this.request<{
      ok: boolean;
      goal?: { tasks?: Task[] };
      bonusPaid?: boolean | number;
      starterItems?: StarterItem[];
    }>(`/api/goals/${goalId}/confirm`, {
      method: "POST",
      body: JSON.stringify({ nickname, plan }),
    });

    const bonusNumber = typeof data.bonusPaid === "number" ? data.bonusPaid : (data.bonusPaid ? 50 : 0);

    return {
      ok: data.ok,
      bonusPoints: bonusNumber,
      bonusPaid: bonusNumber,
      goal: data.goal,
      tasks: data.goal?.tasks || [],
      starterItems: data.starterItems,
    };
  }

  async getTasks(
    nickname: string,
    goalId?: number,
    date?: string
  ): Promise<{ ok: boolean; tasks: Task[]; summary: { done: number; total: number } }> {
    let url = `/api/tasks?nickname=${encodeURIComponent(nickname)}`;
    if (goalId !== undefined) url += `&goalId=${goalId}`;
    if (date) url += `&date=${encodeURIComponent(date)}`;
    return this.request(url, { method: "GET" });
  }

  async completeTask(nickname: string, taskId: number): Promise<CompleteTaskResult> {
    return this.request("/api/tasks/complete", {
      method: "POST",
      body: JSON.stringify({ nickname, taskId }),
    });
  }

  async addTask(input: {
    nickname: string;
    goalId?: number;
    title: string;
    difficulty: TaskDifficulty;
    dueDate?: string;
  }): Promise<{ ok: boolean; task: Task }> {
    return this.request("/api/tasks/add", {
      method: "POST",
      body: JSON.stringify(input),
    });
  }

  async updateTask(input: {
    nickname: string;
    taskId: number;
    title?: string;
    difficulty?: TaskDifficulty;
    status?: TaskStatus;
  }): Promise<{ ok: boolean; task: Task }> {
    return this.request("/api/tasks/update", {
      method: "POST",
      body: JSON.stringify(input),
    });
  }

  async getRoom(nickname: string): Promise<RoomData> {
    return this.request(`/api/room/${encodeURIComponent(nickname)}`, {
      method: "GET",
    });
  }

  async chat(nickname: string, message: string, goalId?: number): Promise<ChatResult> {
    const data = await this.request<{
      ok: boolean;
      reply: string;
      replyParts?: string[];
      points: number;
      quests?: unknown[];
      tasks?: Task[];
      intent?: string;
      action?: { type: "open_goal_create" | "open_plan" | "open_tasks" } | string | null;
    }>("/api/pet/chat", {
      method: "POST",
      body: JSON.stringify({ nickname, message, goalId }),
    });

    let parts = data.replyParts;
    if (!parts || !Array.isArray(parts) || parts.length === 0) {
      parts = splitBubbleText(data.reply || "", 2);
    }

    return {
      ok: data.ok,
      reply: data.reply,
      replyParts: parts,
      points: data.points,
      quests: data.quests,
      tasks: data.tasks,
      intent: data.intent,
      action: data.action ?? null,
    };
  }
}

export const httpGameClient = new HttpGameClient();
export * from "./mockGameClient";
