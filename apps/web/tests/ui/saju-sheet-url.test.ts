import { describe, expect, it } from "vitest";
import { parseSheetQuery, SAJU_TABS, withSheetQuery } from "@/components/shell/sheetUrl";

describe("사주 sheet ⇄ URL", () => {
  it("round-trips every tab with and without a pet", () => {
    for (const tab of SAJU_TABS) {
      const withPet = withSheetQuery("/records", { kind: "saju", petId: 7, tab });
      expect(withPet).toBe(`/records?saju=${tab}&pet=7`);
      expect(parseSheetQuery(withPet.slice(withPet.indexOf("?")))).toEqual({ kind: "saju", petId: 7, tab });
      const noPet = withSheetQuery("/home", { kind: "saju", petId: null, tab });
      expect(parseSheetQuery(noPet.slice(noPet.indexOf("?")))).toEqual({ kind: "saju", petId: null, tab });
    }
  });

  it("unknown tab falls back to today; switching tabs or closing strips the old query", () => {
    expect(parseSheetQuery("?saju=nope")).toEqual({ kind: "saju", petId: null, tab: "today" });
    const open = withSheetQuery("/records?date=2026-12-05", { kind: "saju", petId: 3, tab: "today" });
    expect(withSheetQuery(open, { kind: "saju", petId: 3, tab: "daewoon" })).toBe("/records?date=2026-12-05&saju=daewoon&pet=3");
    expect(withSheetQuery(open, null)).toBe("/records?date=2026-12-05");
    expect(withSheetQuery(open, { kind: "chat", petId: 3 })).toBe("/records?date=2026-12-05&chat=3");
  });
});
