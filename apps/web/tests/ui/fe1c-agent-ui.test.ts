import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  AGENDA_STATUS_META,
  COMMITMENT_STATUS_META,
  RESULT_STATUS_LABEL,
  resolveAgendaStatus,
} from "@/components/chat/commitmentModel";
import { bondStageTitle, progressPercent, FORM_STAGES } from "@/components/growth/growthModel";
import { cardFromServer } from "@/components/chat/chatModel";

describe("fe1c agent transparency, commitments & growth models", () => {
  it("distinguishes expired, skipped, waiting, failed, cancelled from succeeded honestly", () => {
    expect(COMMITMENT_STATUS_META.succeeded.honestDone).toBe(true);
    for (const st of ["proposed", "accepted", "running", "waiting", "skipped", "expired", "failed", "cancelled"] as const) {
      expect(COMMITMENT_STATUS_META[st].honestDone).toBe(false);
      expect(COMMITMENT_STATUS_META[st].label).not.toBe(COMMITMENT_STATUS_META.succeeded.label);
    }
  });

  it("never marks overdue undone agenda items as done", () => {
    const now = new Date("2026-12-06T12:00:00+09:00");
    expect(resolveAgendaStatus({ at: "08:00", done: false }, now)).toBe("missed");
    expect(resolveAgendaStatus({ at: "11:30", done: false }, now)).toBe("waiting");
    expect(resolveAgendaStatus({ at: "14:00", done: false }, now)).toBe("planned");
    expect(resolveAgendaStatus({ at: "08:00", done: false, status: "skipped" }, now)).toBe("skipped");
    expect(resolveAgendaStatus({ at: "08:00", done: true, status: "done" }, now)).toBe("done");
    expect(AGENDA_STATUS_META.missed.honestDone).toBe(false);
    expect(AGENDA_STATUS_META.skipped.honestDone).toBe(false);
    expect(AGENDA_STATUS_META.waiting.honestDone).toBe(false);
  });

  it("maps DecisionReceiptDto result codes to plain Korean", () => {
    for (const k of ["sent", "inbox_only", "deferred", "coalesced", "dropped", "waited"] as const) {
      expect(RESULT_STATUS_LABEL[k]).toBeTruthy();
    }
  });

  it("computes growth stage titles and clamped percentages", () => {
    expect(FORM_STAGES.map((s) => s.title).join(",")).not.toContain("유년기");
    expect(bondStageTitle(1)).toBeTruthy();
    expect(bondStageTitle(10)).toBeTruthy();
    expect(progressPercent(25, 25)).toBe(50);
    expect(progressPercent(0, 0)).toBe(100);
    expect(progressPercent(-5, 50)).toBe(0);
  });

  it("parses commitment cards from server chat messages", () => {
    const att = cardFromServer({
      kind: "commitment",
      commitment: {
        id: 7,
        petId: 2,
        title: "점심 사진 남기기",
        goal: "주 3회",
        windowStart: "2026-12-06T03:00:00.000Z",
        windowEnd: "2026-12-06T09:00:00.000Z",
        status: "proposed",
        progress: { done: 0, target: 3 },
        nextCheckAt: null,
        evidence: null,
        createdAt: "2026-12-06T03:00:00.000Z",
        acceptedAt: null,
      },
    });
    expect(att?.kind).toBe("commitment");
    if (att?.kind === "commitment") {
      expect(att.commitment.title).toBe("점심 사진 남기기");
      expect(att.commitment.status).toBe("proposed");
    }
  });

  it("removes /hub redirects and LegacyPanelSheet mounting from SheetsHost", () => {
    const sheetsHostSrc = fs.readFileSync(
      path.resolve(__dirname, "../../src/components/shell/SheetsHost.tsx"),
      "utf-8"
    );
    expect(sheetsHostSrc).not.toContain("LegacyPanelSheet");
    expect(sheetsHostSrc).toContain("MealSheet");
    expect(sheetsHostSrc).toContain("GrowthSheet");
    expect(sheetsHostSrc).toContain("ShopSheet");

    const shopSheetSrc = fs.readFileSync(
      path.resolve(__dirname, "../../src/components/room/ShopSheet.tsx"),
      "utf-8"
    );
    expect(shopSheetSrc).not.toContain("/hub");
    expect(shopSheetSrc).not.toContain("useRouter");
  });
});
