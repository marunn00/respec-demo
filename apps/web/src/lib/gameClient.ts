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
  RoomData,
} from "./contractTypes";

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
}

export interface InterviewResult {
  ok: boolean;
  next: InterviewQuestion | null;
  done: boolean;
}

export interface PlanResult {
  ok: boolean;
  plan: PlanDraft;
  source: "llm" | "template";
}

export interface ConfirmPlanResult {
  ok: boolean;
  bonusPoints: number;
  tasks: Task[];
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

export * from "./mockGameClient";
