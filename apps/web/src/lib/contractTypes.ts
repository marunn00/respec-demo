import type { PlacedRoomItem, InventoryRoomItem, GuestbookEntry } from "@/components/types";

export type GoalCategory = "diet" | "study" | "cert" | "custom";
export type GoalStatus = "interview" | "planning" | "active" | "done" | "archived";
export type PetSpecies = "cat" | "dog" | "owl" | "rabbit";
export type PetState = "idle" | "talk" | "walk" | "rest" | "celebrate";

export type TaskStatus = "todo" | "done" | "skipped";
export type TaskDifficulty = 1 | 2 | 3;

export interface Task {
  id: number;
  goalId: number;
  title: string;
  phase: number;
  dueDate: string;
  difficulty: TaskDifficulty;
  points: number;
  status: TaskStatus;
  completedAt?: string | null;
}

export interface GoalSummary {
  id: number;
  title: string;
  category: GoalCategory;
  petSpecies: PetSpecies;
  petName: string;
  status: GoalStatus;
  progress: {
    done: number;
    total: number;
  };
}

export interface PlanTask {
  title: string;
  difficulty: TaskDifficulty;
  weekday?: string;
}

export interface PlanPhase {
  index: number;
  title: string;
  weeks: number;
  tasks: PlanTask[];
}

export interface PlanDraft {
  summary: string;
  phases: PlanPhase[];
}

export interface InterviewOption {
  label: string;
  tag?: string;
}

export interface InterviewSafetyAlert {
  kind: "crisis" | "eating_disorder" | string;
  message: string;
}

export interface StarterItem {
  id: number;
  itemCode: string;
  x: number;
  y: number;
}

export interface InterviewQuestion {
  key: string;
  question: string;
  options: InterviewOption[] | null;
}

export interface ChatMessage {
  id: number;
  goalId: number;
  role: "user" | "pet";
  content: string;
  createdAt: string;
}

export interface PointLog {
  id: number;
  userId: number;
  delta: number;
  reason: string;
  taskId?: number | null;
  createdAt: string;
}

export interface RoomPet {
  goalId: number;
  petSpecies: PetSpecies;
  petName: string;
  status: GoalStatus;
  zone: {
    x: number;
    y: number;
  };
}

export interface UserSummary {
  nickname: string;
  points: number;
  birthYear?: number | null;
  activeGoalId?: number | null;
}

export interface RoomData {
  ok: boolean;
  user: UserSummary;
  pets: RoomPet[];
  activeGoalId: number | null;
  streak: number;
  todaySummary: {
    done: number;
    total: number;
  };
  placed: PlacedRoomItem[];
  inventory: InventoryRoomItem[];
  guestbook: GuestbookEntry[];
}
