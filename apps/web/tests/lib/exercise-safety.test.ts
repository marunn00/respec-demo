// Ported from eunji's exercise-pet prototype (branch eunji, docs/prototypes/exercise-pet).
import { describe, expect, it } from "vitest";
import {
  checkExerciseInput,
  checkLine,
  cleanMemoryNote,
  confirmIntent,
  keywordIntent,
  LINES,
  stripPoints,
  strayNumbers,
} from "@/lib/exercise/dialogue";
import { validateVision } from "@/lib/exercise/vision";
import { checkEmergency, checkRisk } from "@/lib/safety";

describe("safety layer 1: fixed text, no LLM", () => {
  it("emergency signals → 119 text", () => {
    for (const t of ["뛰다가 가슴이 너무 아파", "흉통이 있어", "호흡곤란 와", "아까 실신했어", "쓰러질 것 같아", "숨이 차서 못 걷겠어"]) {
      const hit = checkExerciseInput(t);
      expect(hit?.level, t).toBe("emergency");
      expect(hit?.text).toContain("119");
    }
  });
  it("crisis → 109/1388, eating → 1388", () => {
    expect(checkExerciseInput("요즘 죽고 싶어")?.level).toBe("crisis");
    expect(checkExerciseInput("요즘 죽고 싶어")?.text).toContain("109");
    expect(checkExerciseInput("안 먹고 운동해서 빼려고")?.level).toBe("eating");
    expect(checkExerciseInput("먹토 했어")?.level).toBe("eating");
  });
  it("ordinary workout talk passes", () => {
    for (const t of ["오늘 3km 뛰었어", "무릎이 좀 아파", "가슴 운동 했어", "오늘 바빠"]) expect(checkExerciseInput(t), t).toBeNull();
  });
  it("emergency keywords live in shared safety.ts but stay out of checkRisk", () => {
    expect(checkEmergency("흉통")).toBe(true);
    expect(checkRisk("흉통").risk).toBe(false);
  });
});

describe("safety layer 2: output check", () => {
  const facts = { goal: "러닝 2km", week: { done: 1, target: 3 }, planBMinutes: 3 };
  it("rejects scolding, comparison, body talk and 'push through pain'", () => {
    for (const t of ["왜 안 했어? 게으르네", "남들은 매일 해", "살 빠지겠다!", "아파도 조금만 하자", "참고 해 보자"]) {
      expect(checkLine(t, facts).ok, t).toBe(false);
    }
  });
  it("strips invented point badges and rejects numbers not in the facts", () => {
    expect(stripPoints("잘했어! +20 XP")).toBe("잘했어!");
    expect(stripPoints("(+10 포인트) 최고야")).toBe("최고야");
    expect(strayNumbers("이번 주 3번 중 1번 했어", facts)).toEqual([]);
    expect(strayNumbers("오늘 5km 뛰자", facts)).toEqual(["5"]);
    expect(checkLine("오늘 2km만 가볍게 가 보자", facts)).toEqual({ ok: true, value: "오늘 2km만 가볍게 가 보자" });
    expect(checkLine("오늘 10km 가자", facts).ok).toBe(false);
  });
  it("the prototype's own lines pass its checks", () => {
    expect(checkLine(LINES.completeLight(), facts).ok).toBe(true);
    expect(checkLine(LINES.nudge("러닝 2km"), facts).ok).toBe(true);
    expect(checkLine("짧아도 움직인 건 움직인 거야. 잘했어!", facts).ok).toBe(true);
  });
});

describe("safety layer 3: confirmIntent against the user's own words", () => {
  it("keyword intents", () => {
    expect(keywordIntent("오늘 운동 다 했어")).toBe("complete");
    expect(keywordIntent("무릎이 아파")).toBe("sick");
    expect(keywordIntent("허리가 며칠째 계속 아파")).toBe("sick_ongoing");
    expect(keywordIntent("오늘 바빠")).toBe("light");
    expect(keywordIntent("목표 좀 줄여 줘")).toBe("easier");
    expect(keywordIntent("더 하고 싶어")).toBe("harder");
    expect(keywordIntent("안녕")).toBe("chat");
  });
  it("an LLM 'complete' without the user saying so becomes chat", () => {
    expect(confirmIntent("complete", "오늘 운동할까?")).toBe("chat");
    expect(confirmIntent("complete", "아직 안 했어")).toBe("chat");
    expect(confirmIntent("complete", "헬스장 다녀왔어")).toBe("complete");
    expect(confirmIntent("sick", "오늘 좀 귀찮아")).toBe("chat");
    expect(confirmIntent("sick_ongoing", "다리가 아파")).toBe("sick");
    expect(confirmIntent("harder", "오늘 바빠")).toBe("chat");
    expect(confirmIntent("easier", "너무 힘들어")).toBe("easier");
  });
});

describe("memory note and photo output", () => {
  it("memory note ≤ 60 chars, never sensitive", () => {
    expect(cleanMemoryNote("저녁에 퇴근하고 러닝하는 걸 좋아함", "")).toBe("저녁에 퇴근하고 러닝하는 걸 좋아함");
    expect(cleanMemoryNote("체중 70kg 감량 중", "이전 메모")).toBe("이전 메모");
    expect(cleanMemoryNote("가".repeat(90), "").length).toBe(60);
  });
  it("vision: enum kind, numbers only from a record screen, never invented", () => {
    expect(validateVision({ kind: "record", km: 3.21, minutes: 25 })).toEqual({ kind: "record", km: 3.21, minutes: 25 });
    expect(validateVision({ kind: "gym", km: 5, minutes: 30 })).toEqual({ kind: "gym", km: null, minutes: null });
    expect(validateVision({ kind: "record", km: 500, minutes: -1 })).toEqual({ kind: "record", km: null, minutes: null });
    expect(() => validateVision({ kind: "selfie" })).toThrow();
  });
});
