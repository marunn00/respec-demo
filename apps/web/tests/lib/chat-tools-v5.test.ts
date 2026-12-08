import { expect, it } from "vitest";
import { themeIcon } from "@/lib/chat/surfaces/tools";
import { outingSurface } from "@/lib/chat/surfaces";
import { kstInstant } from "@/lib/life/clock";

it.each([["배움·마음 충전", "book"], ["정리·신뢰감 집중", "notes"], ["표현력·아이디어 실행", "message"], ["성과", "trophy"], ["관계", "heart"], ["휴식", "moon"], ["실행", "zap"], ["주도권", "star"]])("theme %s uses the existing %s pixel icon", (theme, icon) => {
  expect(themeIcon(theme)).toBe(icon);
});
it("the older weather-card follow-up also has just a TimeField and one primary action", () => {
  const s = outingSurface("outing", null, kstInstant("2026-12-06", "12:00"));
  expect(s.components.filter(c => c.type !== "Card").map(c => c.type)).toEqual(["TimeField", "Button"]);
  expect(s.components.find(c => c.type === "Button")).toMatchObject({ label: "시간 저장", variant: "primary" });
  expect(s.data?.outing_time).toBeNull();
});
