import type {
  GameClient,
  CompleteTaskResult,
  ChatResult,
  InterviewResult,
  PlanResult,
  ConfirmPlanResult,
} from "./gameClient";
import type {
  GoalSummary,
  GoalCategory,
  PetSpecies,
  Task,
  TaskDifficulty,
  TaskStatus,
  PlanDraft,
  RoomData,
} from "./contractTypes";

export class MockGameClient implements GameClient {
  private user: {
    nickname: string;
    points: number;
    birthYear: number;
    activeGoalId: number | null;
  } = {
    nickname: "demo",
    points: 1250,
    birthYear: 2000,
    activeGoalId: 1,
  };

  private streak = 7;

  private goals: GoalSummary[] = [
    {
      id: 1,
      title: "정보처리기사 4주 완성",
      category: "study",
      petSpecies: "cat",
      petName: "모디",
      status: "active",
      progress: { done: 2, total: 3 },
    },
    {
      id: 2,
      title: "10km 마라톤 완주",
      category: "diet",
      petSpecies: "dog",
      petName: "루비",
      status: "active",
      progress: { done: 1, total: 2 },
    },
  ];

  private tasks: Task[] = [
    {
      id: 101,
      goalId: 1,
      title: "기출 2023년 1회 1과목 풀기",
      phase: 2,
      dueDate: "2026-11-22",
      difficulty: 3,
      points: 30,
      status: "done",
      completedAt: "2026-11-22T09:30:00Z",
    },
    {
      id: 102,
      goalId: 1,
      title: "데이터베이스 정규화 개념 복습",
      phase: 2,
      dueDate: "2026-11-22",
      difficulty: 2,
      points: 20,
      status: "done",
      completedAt: "2026-11-22T10:15:00Z",
    },
    {
      id: 103,
      goalId: 1,
      title: "컴퓨터구조 3강 핵심 요약 노트",
      phase: 2,
      dueDate: "2026-11-22",
      difficulty: 2,
      points: 20,
      status: "todo",
      completedAt: null,
    },
    {
      id: 201,
      goalId: 2,
      title: "저녁 3km 가벼운 조깅",
      phase: 1,
      dueDate: "2026-11-22",
      difficulty: 1,
      points: 10,
      status: "todo",
      completedAt: null,
    },
    {
      id: 202,
      goalId: 2,
      title: "스트레칭 15분 및 수분 보충",
      phase: 1,
      dueDate: "2026-11-22",
      difficulty: 1,
      points: 10,
      status: "done",
      completedAt: "2026-11-22T08:00:00Z",
    },
  ];

  private planGoal1: PlanDraft = {
    summary: "하루 1시간 반 기준 4주 완성 로드맵. 2주차까지 단원별 기출 500제를 끝내고 모의고사로 합격권 진입.",
    phases: [
      {
        index: 1,
        title: "1주차: 필기 전 과목 핵심 이론 다지기",
        weeks: 1,
        tasks: [
          { title: "소프트웨어 설계 핵심 정리", difficulty: 2 },
          { title: "데이터베이스 이론 요약", difficulty: 2 },
        ],
      },
      {
        index: 2,
        title: "2주차 (현재 단계): 단원별 기출문제 500제",
        weeks: 1,
        tasks: [
          { title: "기출 2023년 1회 1과목 풀기", difficulty: 3 },
          { title: "데이터베이스 정규화 개념 복습", difficulty: 2 },
          { title: "컴퓨터구조 3강 핵심 요약 노트", difficulty: 2 },
        ],
      },
      {
        index: 3,
        title: "3주차: 최신 3개년 오답 집중 분석",
        weeks: 1,
        tasks: [
          { title: "2022-2023 오답 노트 작성", difficulty: 2 },
          { title: "프로그래밍 언어 활용 코드 문제 풀기", difficulty: 3 },
        ],
      },
      {
        index: 4,
        title: "4주차: 실전 CBT 모의고사 3회 & 합격",
        weeks: 1,
        tasks: [
          { title: "CBT 모의고사 1회", difficulty: 3 },
          { title: "최종 취약 파트 총정리", difficulty: 2 },
        ],
      },
    ],
  };

  async enter(nickname: string, birthYear?: number) {
    this.user.nickname = nickname.trim();
    if (birthYear) this.user.birthYear = birthYear;
    return {
      ok: true,
      user: { ...this.user },
      activeGoalId: this.user.activeGoalId,
      goals: [...this.goals],
    };
  }

  async listGoals(_nickname: string) {
    return {
      ok: true,
      goals: [...this.goals],
    };
  }

  async getGoal(id: number, _nickname: string) {
    const goal = this.goals.find((g) => g.id === id);
    if (!goal) {
      throw new Error("Goal not found");
    }
    return {
      ok: true,
      goal: { ...goal },
      plan: id === 1 ? this.planGoal1 : undefined,
      tasks: this.tasks.filter((t) => t.goalId === id),
    };
  }

  async createGoal(input: {
    nickname: string;
    category: GoalCategory;
    petSpecies: PetSpecies;
    petName: string;
    title?: string;
  }) {
    const newId = this.goals.length + 1;
    const newGoal: GoalSummary = {
      id: newId,
      title: input.title || `${input.petName}의 ${input.category} 목표`,
      category: input.category,
      petSpecies: input.petSpecies,
      petName: input.petName,
      status: "interview",
      progress: { done: 0, total: 0 },
    };
    this.goals.push(newGoal);
    return { ok: true, goal: newGoal };
  }

  async deleteGoal(_nickname: string, goalId: number) {
    this.goals = this.goals.filter((g) => g.id !== goalId);
    if (this.user.activeGoalId === goalId) {
      this.user.activeGoalId = this.goals[0]?.id || null;
    }
    return { ok: true };
  }

  async setActiveGoal(_nickname: string, goalId: number) {
    this.user.activeGoalId = goalId;
    return { ok: true };
  }

  async interview(_goalId: number, _nickname: string, key?: string, _answer?: string): Promise<InterviewResult> {
    if (!key) {
      return {
        ok: true,
        done: false,
        next: {
          key: "daily_time",
          question: "평일에 하루 몇 시간 정도 공부에 쓸 수 있어? 네 패턴에 딱 맞는 계획을 짜줄게!",
          options: [
            { label: "A. 가볍게 하루 30분 ~ 1시간", tag: "여유" },
            { label: "B. 매일 1~2시간 꾸준히", tag: "추천" },
            { label: "C. 하루 3시간 이상 집중 몰입!", tag: "스파르타" },
          ],
        },
      };
    }
    return {
      ok: true,
      done: true,
      next: null,
    };
  }

  async getPlan(_goalId: number, _nickname: string): Promise<PlanResult> {
    return {
      ok: true,
      plan: this.planGoal1,
      source: "template",
    };
  }

  async adjustPlan(_goalId: number, _nickname: string, _instruction: string): Promise<PlanResult> {
    return {
      ok: true,
      plan: this.planGoal1,
      source: "template",
    };
  }

  async confirmPlan(goalId: number, _nickname: string, _plan?: PlanDraft): Promise<ConfirmPlanResult> {
    const goal = this.goals.find((g) => g.id === goalId);
    if (goal) goal.status = "active";
    this.user.points += 50;
    return {
      ok: true,
      bonusPoints: 50,
      tasks: this.tasks.filter((t) => t.goalId === goalId),
    };
  }

  async getTasks(_nickname: string, goalId?: number, _date?: string) {
    const targetGoalId = goalId ?? this.user.activeGoalId;
    const filtered = targetGoalId ? this.tasks.filter((t) => t.goalId === targetGoalId) : this.tasks;
    const done = filtered.filter((t) => t.status === "done").length;
    return {
      ok: true,
      tasks: filtered,
      summary: { done, total: filtered.length },
    };
  }

  async completeTask(_nickname: string, taskId: number): Promise<CompleteTaskResult> {
    const task = this.tasks.find((t) => t.id === taskId);
    if (!task) {
      throw new Error("Task not found");
    }
    if (task.status === "done") {
      return {
        ok: true,
        points: this.user.points,
        reward: 0,
        alreadyCompleted: true,
        streak: this.streak,
      };
    }
    task.status = "done";
    task.completedAt = new Date().toISOString();
    this.user.points += task.points;

    // Update goal progress
    const goal = this.goals.find((g) => g.id === task.goalId);
    if (goal) {
      goal.progress.done += 1;
    }

    return {
      ok: true,
      points: this.user.points,
      reward: task.points,
      alreadyCompleted: false,
      streak: this.streak,
    };
  }

  async addTask(input: {
    nickname: string;
    goalId?: number;
    title: string;
    difficulty: TaskDifficulty;
    dueDate?: string;
  }) {
    const targetGoalId = input.goalId ?? this.user.activeGoalId ?? 1;
    const points = input.difficulty === 1 ? 10 : input.difficulty === 2 ? 20 : 30;
    const newTask: Task = {
      id: Date.now(),
      goalId: targetGoalId,
      title: input.title,
      phase: 2,
      dueDate: input.dueDate || new Date().toISOString().split("T")[0],
      difficulty: input.difficulty,
      points,
      status: "todo",
      completedAt: null,
    };
    this.tasks.push(newTask);
    const goal = this.goals.find((g) => g.id === targetGoalId);
    if (goal) goal.progress.total += 1;

    return { ok: true, task: newTask };
  }

  async updateTask(input: {
    nickname: string;
    taskId: number;
    title?: string;
    difficulty?: TaskDifficulty;
    status?: TaskStatus;
  }) {
    const task = this.tasks.find((t) => t.id === input.taskId);
    if (!task) throw new Error("Task not found");
    if (input.title) task.title = input.title;
    if (input.difficulty) {
      task.difficulty = input.difficulty;
      task.points = input.difficulty === 1 ? 10 : input.difficulty === 2 ? 20 : 30;
    }
    if (input.status) task.status = input.status;
    return { ok: true, task };
  }

  async getRoom(_nickname: string): Promise<RoomData> {
    const activeTasks = this.tasks.filter((t) => t.goalId === this.user.activeGoalId);
    const doneCount = activeTasks.filter((t) => t.status === "done").length;

    return {
      ok: true,
      user: { ...this.user },
      pets: [
        {
          goalId: 1,
          petSpecies: "cat",
          petName: "모디",
          status: "active",
          zone: { x: 3, y: 1 },
        },
        {
          goalId: 2,
          petSpecies: "dog",
          petName: "루비",
          status: "active",
          zone: { x: 2, y: 5 },
        },
      ],
      activeGoalId: this.user.activeGoalId,
      streak: this.streak,
      todaySummary: {
        done: doneCount,
        total: activeTasks.length,
      },
      placed: [
        { id: 1, itemCode: "item_lamp", x: 0, y: 0, isPlaced: true },
        { id: 2, itemCode: "item_desk", x: 1, y: 0, isPlaced: true },
        { id: 3, itemCode: "item_bed", x: 6, y: 0, isPlaced: true },
        { id: 4, itemCode: "item_rug", x: 4, y: 4, isPlaced: true },
        { id: 5, itemCode: "item_cat", x: 5, y: 4, isPlaced: true },
        { id: 6, itemCode: "item_plant", x: 6, y: 6, isPlaced: true },
      ],
      inventory: [],
      guestbook: [
        { id: 1, authorName: "지수", message: "방 깔끔하고 예쁘다! 시험 대박나길!", createdAt: "2026-11-22T09:00:00Z" },
        { id: 2, authorName: "현우", message: "모디랑 열공 중이네. 화이팅!", createdAt: "2026-11-21T18:30:00Z" },
      ],
    };
  }

  async chat(_nickname: string, message: string, goalId?: number): Promise<ChatResult> {
    const targetGoalId = goalId ?? this.user.activeGoalId ?? 1;
    const petName = targetGoalId === 1 ? "모디" : "루비";

    return {
      ok: true,
      reply: `${petName}: "${message}" 라고 했구나! 오늘도 함께 목표를 향해 한 걸음 나아가자.`,
      replyParts: [
        `${petName}: "${message}" 라고 했구나!`,
        "오늘도 함께 목표를 향해 한 걸음 나아가자.",
      ],
      points: this.user.points,
      tasks: this.tasks.filter((t) => t.goalId === targetGoalId),
      intent: "chat",
    };
  }
}

export const mockGameClient = new MockGameClient();
