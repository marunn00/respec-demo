import { describe, expect, it } from "vitest";
import type { DomainEvent } from "@respec/feature-contract";
import { evaluateReward } from "../src/rewardPolicy";

let n = 0;
const ev = (type: string, payload: Record<string, unknown> = {}, at = "2025-01-10T03:00:00Z"): DomainEvent => ({
  type,
  userId: 1,
  at: new Date(at),
  payload: { dedupeKey: `k${n++}`, ...payload },
});

const LONG = "강아지가 왜 밤마다 발을 핥는지 궁금해요";

describe("health question", () => {
  it("grants +10P/+20XP, no routine fields", () => {
    const g = evaluateReward(ev("health_question", { text: "밥을 안 먹어요" }), []);
    expect(g).toMatchObject({ points: 10, xp: 20 });
    expect(Object.keys(g!).sort()).toEqual(["dedupeKey", "points", "reason", "xp"]);
  });
  it("caps at 2 per day, resets next day", () => {
    const h = [ev("health_question", { text: "a 설사" }), ev("health_question", { text: "b 설사" })];
    expect(evaluateReward(ev("health_question", { text: "c 설사" }), h)).toBeNull();
    expect(evaluateReward(ev("health_question", { text: "c" }, "2025-01-11T03:00:00Z"), h)).not.toBeNull();
  });
});

describe("curiosity question", () => {
  it("grants +10P", () => {
    expect(evaluateReward(ev("curiosity_question", { text: LONG }), [])?.points).toBe(10);
  });
  it("rejects short question (<15 chars)", () => {
    expect(evaluateReward(ev("curiosity_question", { text: "왜 짖어요?" }), [])).toBeNull();
  });
  it("rejects greeting", () => {
    expect(evaluateReward(ev("curiosity_question", { text: "안녕하세요 안녕하세요 반가워요 하이!" }), [])).toBeNull();
  });
  it("allows greeting prefix on a real question", () => {
    expect(evaluateReward(ev("curiosity_question", { text: `안녕! ${LONG}` }), [])).not.toBeNull();
  });
  it("rejects normalized duplicate same day", () => {
    const h = [ev("curiosity_question", { text: LONG })];
    expect(evaluateReward(ev("curiosity_question", { text: ` ${LONG}?? ` }), h)).toBeNull();
  });
  it("caps at 2 per day", () => {
    const h = [
      ev("curiosity_question", { text: LONG }),
      ev("curiosity_question", { text: "고양이가 밤에 우는 이유가 뭘까요 정말" }),
    ];
    expect(evaluateReward(ev("curiosity_question", { text: "산책 중 줄을 당기는 이유가 궁금합니다" }), h)).toBeNull();
  });
  it("ineligible history events do not consume the cap", () => {
    const h = [ev("curiosity_question", { text: "짧아" }), ev("curiosity_question", { text: "짧아2" })];
    expect(evaluateReward(ev("curiosity_question", { text: LONG }), h)).not.toBeNull();
  });
});

describe("diary / daily care", () => {
  it("grants 15P", () => {
    expect(evaluateReward(ev("diary", { reflection: "좋았다" }), [])?.points).toBe(15);
  });
  it("+50% with photo", () => {
    expect(evaluateReward(ev("daily_care", { hasPhoto: true }), [])?.points).toBe(22);
  });
  it("+50% with >=20 char reflection", () => {
    expect(evaluateReward(ev("diary", { reflection: "가".repeat(20) }), [])?.points).toBe(22);
    expect(evaluateReward(ev("diary", { reflection: "가".repeat(19) }), [])?.points).toBe(15);
  });
  it("caps at 3 per day across diary and daily_care", () => {
    const h = [ev("diary"), ev("daily_care"), ev("diary")];
    expect(evaluateReward(ev("daily_care"), h)).toBeNull();
  });
});

describe("blocks and dedupe", () => {
  it("emergency flag grants nothing", () => {
    expect(evaluateReward(ev("health_question", { emergencyBlocked: true }), [])).toBeNull();
  });
  it("emergency text grants nothing even without flag", () => {
    expect(evaluateReward(ev("health_question", { text: "초콜릿을 먹었어요" }), [])).toBeNull();
  });
  it("same dedupeKey is not granted twice", () => {
    const first = ev("diary", { dedupeKey: "same" });
    expect(evaluateReward(first, [])).not.toBeNull();
    expect(evaluateReward(ev("diary", { dedupeKey: "same" }), [first])).toBeNull();
  });
  it("unknown event grants nothing", () => {
    expect(evaluateReward(ev("other"), [])).toBeNull();
  });
  it("never returns negative values", () => {
    const g = evaluateReward(ev("health_question", { text: "설사" }), [])!;
    expect(g.points).toBeGreaterThanOrEqual(0);
    expect(g.xp).toBeGreaterThanOrEqual(0);
  });
});
