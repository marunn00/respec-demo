import { describe, expect, it } from "vitest";
import { isWeatherQuestion } from "@/lib/weather/petCopy";

describe("weather pet routes real questions to data", () => {
  it.each(["오늘의 날시 알려줘", "내일은 어때?", "주말은?", "지금 쌀쌀해?", "하늘 어때"])("%s → weather", (m) => {
    expect(isWeatherQuestion(m)).toBe(true);
  });
  it.each(["오늘 너무 피곤했어", "고마워", "점심 먹었어"])("%s → normal chat", (m) => {
    expect(isWeatherQuestion(m)).toBe(false);
  });
});
