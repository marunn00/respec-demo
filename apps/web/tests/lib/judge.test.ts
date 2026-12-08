import { describe, it, expect } from "vitest";
import { extractMemoryFact, judgeCompletion, resolveKoreanDate } from "@/lib/llm/judge";
import { applyRuleJudgment } from "@/lib/llm/agent";

const TODOS = [
  { id: 11, title: "수학 20분" },
  { id: 12, title: "영어 단어 30개" },
];

// 2026-12-05 (Sat) 10:00 KST
const NOW = new Date("2026-12-05T01:00:00Z");

describe("judgeCompletion", () => {
  it("matches the second todo by keyword", () => {
    expect(judgeCompletion("영어 단어 다 외웠다", TODOS)).toEqual({ taskId: 12, confidence: "rule" });
  });

  it("negation means none", () => {
    expect(judgeCompletion("수학 하기 싫다", TODOS)).toEqual({ taskId: null, confidence: "none" });
    expect(judgeCompletion("영어 단어 안 했어", TODOS).taskId).toBeNull();
  });

  it("in-progress means none", () => {
    expect(judgeCompletion("영어 30개 외우는 중이야", TODOS)).toEqual({ taskId: null, confidence: "none" });
  });

  it("picks the completed clause only", () => {
    expect(judgeCompletion("방금 수학 끝! 영어는 내일", TODOS)).toEqual({ taskId: 11, confidence: "rule" });
  });

  it("tolerates spacing differences", () => {
    const todos = [
      { id: 1, title: "정처기 기출 1회분" },
      { id: 2, title: "오답 노트 정리" },
    ];
    expect(judgeCompletion("오답노트 정리 마쳤어", todos).taskId).toBe(2);
  });

  it("generic completion: single todo is rule, several is ambiguous", () => {
    expect(judgeCompletion("할 일 다 했어", [{ id: 5, title: "산책 20분" }])).toEqual({ taskId: 5, confidence: "rule" });
    expect(judgeCompletion("할 일 다 했어", TODOS)).toEqual({ taskId: null, confidence: "ambiguous" });
  });

  it("chit-chat is none", () => {
    expect(judgeCompletion("안녕! 오늘 날씨 좋다", TODOS)).toEqual({ taskId: null, confidence: "none" });
    expect(judgeCompletion("뭐든", [])).toEqual({ taskId: null, confidence: "none" });
  });
});

describe("extractMemoryFact", () => {
  it("resolves 다음주 금요일 exam date", () => {
    const fact = extractMemoryFact("다음주 금요일이 중간고사야", NOW);
    expect(fact).not.toBeNull();
    expect(fact!.key).toBe("exam");
    expect(fact!.content).toContain("2026-12-11");
    expect(fact!.content).toContain("중간고사");
    expect(fact!.importance).toBe(3);
  });

  it("resolves 12월 9일 기말", () => {
    const fact = extractMemoryFact("12월 9일에 기말고사 있어", NOW);
    expect(fact?.key).toBe("exam");
    expect(fact?.content).toContain("2026-12-09");
  });

  it("sleep time 매일 밤 11시", () => {
    const fact = extractMemoryFact("나 매일 밤 11시에 자", NOW);
    expect(fact?.key).toBe("sleep_time");
    expect(fact?.content).toContain("23:00");
  });

  it("wake time", () => {
    expect(extractMemoryFact("나 보통 아침 7시에 일어나", NOW)?.key).toBe("wake_time");
  });

  it("food note", () => {
    expect(extractMemoryFact("나 땅콩 알레르기 있어", NOW)?.key).toBe("food_note");
  });

  it("no fact in chit-chat or exam without date", () => {
    expect(extractMemoryFact("오늘 좀 피곤하네", NOW)).toBeNull();
    expect(extractMemoryFact("시험 싫다", NOW)).toBeNull();
  });

  it("resolveKoreanDate handles 내일/이번주/plain weekday", () => {
    expect(resolveKoreanDate("내일", NOW)).toBe("2026-12-06");
    expect(resolveKoreanDate("이번주 금요일", NOW)).toBe("2026-12-04");
    expect(resolveKoreanDate("월요일에", NOW)).toBe("2026-12-07");
    expect(resolveKoreanDate("1월 3일", NOW)).toBe("2027-01-03");
  });
});

describe("applyRuleJudgment (agent dialogue path)", () => {
  const base = {
    intent: "complete_task" as const,
    taskIndex: 1,
    title: null,
    reflectionText: null,
    adjustmentInstruction: null,
    readingKind: null,
    readingTopic: null,
    memoryNote: null,
    reply: "수학 완료했구나!",
  };

  it("rule completion overrides the LLM's wrong index", () => {
    const out = applyRuleJudgment(base, TODOS, judgeCompletion("영어 단어 다 외웠다", TODOS), null);
    expect(out.intent).toBe("complete_task");
    expect(out.taskIndex).toBe(2);
  });

  it("rule none vetoes an LLM completion claim and its reply", () => {
    const out = applyRuleJudgment(base, TODOS, judgeCompletion("수학 하기 싫다", TODOS), null);
    expect(out.intent).toBe("chat");
    expect(out.taskIndex).toBeNull();
    expect(out.reply).not.toContain("완료");
  });

  it("rule memory wins over LLM memory", () => {
    const fact = extractMemoryFact("다음주 금요일이 중간고사야", NOW);
    const out = applyRuleJudgment(
      { ...base, intent: "chat", taskIndex: null, memoryNote: { key: "x", content: "y", importance: 1 } },
      TODOS,
      judgeCompletion("다음주 금요일이 중간고사야", TODOS),
      fact
    );
    expect(out.memoryNote?.key).toBe("exam");
  });
});
