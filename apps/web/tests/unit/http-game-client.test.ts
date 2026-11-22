import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { HttpGameClient } from "@/lib/gameClient";
import {
  interviewReducer,
  initialInterviewState,
  type InterviewState,
} from "@/components/sheets/interviewState";

describe("HttpGameClient", () => {
  let originalFetch: typeof global.fetch;

  beforeEach(() => {
    originalFetch = global.fetch;
  });

  afterEach(() => {
    global.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("enter maps successful API response", async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        ok: true,
        user: { nickname: "testuser", points: 100, birthYear: 2000, activeGoalId: null },
        activeGoalId: null,
        goals: [],
      }),
    });

    const client = new HttpGameClient();
    const result = await client.enter("testuser", 2000);
    expect(result.ok).toBe(true);
    expect(result.user.nickname).toBe("testuser");
    expect(global.fetch).toHaveBeenCalledWith("/api/users/enter", expect.objectContaining({
      method: "POST",
      body: JSON.stringify({ nickname: "testuser", birthYear: 2000 }),
    }));
  });

  it("fails without fallback when enter encounters 403 under_age", async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 403,
      json: async () => ({ ok: false, error: "under_age" }),
    });

    const client = new HttpGameClient();
    await expect(client.enter("child", 2020)).rejects.toThrow("under_age");
  });

  it("chat splits sentences into replyParts when server omits replyParts", async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        ok: true,
        reply: "안녕! 오늘 공부 준비됐어? 첫 번째 과제를 시작해보자. 힘내자!",
        points: 50,
      }),
    });

    const client = new HttpGameClient();
    const res = await client.chat("demo", "안녕");
    expect(res.ok).toBe(true);
    expect(res.replyParts).toBeDefined();
    expect(res.replyParts.length).toBeGreaterThanOrEqual(2);
    // At most 2 sentences per part
    expect(res.replyParts[0]).toBe("안녕! 오늘 공부 준비됐어?");
    expect(res.replyParts[1]).toBe("첫 번째 과제를 시작해보자. 힘내자!");
  });

  it("completeTask maps reward, alreadyCompleted, and streak", async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        ok: true,
        points: 150,
        reward: 20,
        alreadyCompleted: false,
        streak: 3,
      }),
    });

    const client = new HttpGameClient();
    const res = await client.completeTask("demo", 101);
    expect(res.ok).toBe(true);
    expect(res.reward).toBe(20);
    expect(res.alreadyCompleted).toBe(false);
    expect(res.streak).toBe(3);
  });

  it("server error never invents fake data or falls back to mock", async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 500,
      json: async () => ({ ok: false, error: "internal_error" }),
    });

    const client = new HttpGameClient();
    await expect(client.getRoom("demo")).rejects.toThrow("internal_error");
    await expect(client.getPlan(1, "demo")).rejects.toThrow("internal_error");
  });
});

describe("Interview Flow Reducer", () => {
  it("transitions from select_category to select_pet", () => {
    const s1 = initialInterviewState;
    expect(s1.step).toBe("select_category");

    const s2 = interviewReducer(s1, {
      type: "SELECT_CATEGORY",
      category: "study",
    });
    expect(s2.step).toBe("select_pet");
    expect(s2.category).toBe("study");
  });

  it("transitions to interviewing when pet species and name are set", () => {
    const s1: InterviewState = {
      ...initialInterviewState,
      step: "select_pet",
      category: "study",
    };

    const s2 = interviewReducer(s1, {
      type: "SET_PET",
      species: "cat",
      petName: "모디",
      goalId: 10,
    });
    expect(s2.step).toBe("interviewing");
    expect(s2.species).toBe("cat");
    expect(s2.petName).toBe("모디");
    expect(s2.goalId).toBe(10);
  });

  it("handles abandon and resume existing draft", () => {
    const s1 = initialInterviewState;
    const s2 = interviewReducer(s1, {
      type: "RESUME_DRAFT",
      draft: {
        id: 5,
        title: "자격증 취득",
        category: "cert",
        petSpecies: "owl",
        petName: "부엉이",
        status: "interview",
        progress: { done: 0, total: 0 },
      },
    });

    expect(s2.step).toBe("interviewing");
    expect(s2.goalId).toBe(5);
    expect(s2.category).toBe("cert");
    expect(s2.species).toBe("owl");
    expect(s2.petName).toBe("부엉이");
  });

  it("transitions to draft_limit_reached when error indicates draft limit", () => {
    const s1 = initialInterviewState;
    const s2 = interviewReducer(s1, {
      type: "SET_ERROR",
      error: "draft_limit_reached",
    });

    expect(s2.step).toBe("draft_limit");
    expect(s2.error).toBe("draft_limit_reached");
  });
});
