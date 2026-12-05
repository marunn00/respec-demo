import { describe, expect, it } from "vitest";
import { stillFormal, toBanmal } from "@/lib/llm/voice";

describe("pet voice is 반말 (QA P1-3)", () => {
  it.each([
    ["오늘은 표현력이 살아나는 날이에요. 미뤄둔 일을 밀고 나가기 좋습니다.", "오늘은 표현력이 살아나는 날이야. 미뤄둔 일을 밀고 나가기 좋아."],
    ["사용자님의 기분을 체크하고 대화해요", "네 기분을 체크하고 대화해"],
    ["물 한 잔 마셔 보세요~", "물 한 잔 마셔 봐~"],
    ["괜찮아요? 오늘도 수고했어요.", "괜찮아? 오늘도 수고했어."],
    ["이건 정말 중요", "이건 정말 중요"],
    ["좋은 아침이야.", "좋은 아침이야."],
    ["시간을 넉넉히 잡아두면 든든합니다.", "시간을 넉넉히 잡아두면 든든해."],
  ])("%s → %s", (input, expected) => {
    const out = toBanmal(input);
    expect(out).toBe(expected);
    expect(stillFormal(out)).toBe(false);
  });

  it("flags text it cannot fix", () => {
    expect(stillFormal(toBanmal("숙면을 취하실 수 있도록 하시길 바랍니다"))).toBe(true);
  });
});
