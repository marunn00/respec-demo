import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  AGENDA_STATUS_META,
  COMMITMENT_STATUS_META,
  RESULT_STATUS_LABEL,
  resolveAgendaStatus,
} from "@/components/chat/commitmentModel";
import { bondStageTitle, progressPercent, FORM_STAGES } from "@/components/growth/growthModel";
import { cardFromServer } from "@/components/chat/chatModel";
import {
  deletePetMemory,
  fetchDecisionReceipt,
  mutePetIntent,
  unmutePetIntent,
} from "@/components/chat/v4AgentApi";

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

  it("removes all V4-WIRE mocks and upgrades AgendaList & PetQuickActions", () => {
    for (const rel of [
      "../../src/components/chat/v4AgentApi.ts",
      "../../src/components/me/NotificationSettings.tsx",
      "../../src/components/home/RoomView.tsx",
    ]) {
      const src = fs.readFileSync(path.resolve(__dirname, rel), "utf-8");
      expect(src).not.toContain("V4-WIRE");
    }

    const agendaSrc = fs.readFileSync(path.resolve(__dirname, "../../src/components/home/AgendaList.tsx"), "utf-8");
    const quickSrc = fs.readFileSync(path.resolve(__dirname, "../../src/components/home/PetQuickActions.tsx"), "utf-8");
    expect(agendaSrc).toContain("HonestAgendaList");
    expect(quickSrc).toContain("CommitmentCard");
    expect(quickSrc).toContain("fetchPetCommitments");
    expect(quickSrc).toContain("actOnCommitment");
  });

  it("wires v4AgentApi cleanly to BE-1 decision, memory, and preference routes", async () => {
    const origFetch = globalThis.fetch;
    const calls: { url: string; method: string; body?: string }[] = [];
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      calls.push({ url, method, body: typeof init?.body === "string" ? init.body : undefined });

      if (url.includes("/decisions/999")) {
        return new Response(JSON.stringify({ ok: false, error: "decision_not_found" }), { status: 404 });
      }
      if (url.includes("/decisions/12")) {
        return new Response(
          JSON.stringify({
            ok: true,
            decision: {
              id: 1,
              petId: 17,
              at: "2026-12-06T04:30:00.000Z",
              intent: "meal_lunch_nudge",
              reason: "점심 기록 확인",
              source: "rules",
              evidence: [{ kind: "meal", label: "점심 미기록", observedAt: "2026-12-06T04:30:00.000Z" }],
              policyChecks: ["하루 연락 1/4"],
              result: "sent",
              nextCheckAt: null,
              commitmentId: null,
              canReduce: true,
            },
          }),
          { status: 200 }
        );
      }
      if (url.includes("/memories") && method === "DELETE") {
        return new Response(JSON.stringify({ ok: true, memories: [] }), { status: 200 });
      }
      if (url.includes("/preferences") && method === "GET") {
        return new Response(
          JSON.stringify({
            ok: true,
            preferences: {
              autonomyLevel: "balanced",
              quietStartHour: 23,
              quietEndHour: 7,
              mutedIntents: [{ intent: "meal_lunch_nudge", label: "점심 기록", until: "2026-12-09T04:30:00.000Z" }],
            },
          }),
          { status: 200 }
        );
      }
      if (url.includes("/preferences") && method === "PATCH") {
        const parsed = JSON.parse(String(init?.body ?? "{}")) as { mutedIntents?: unknown[] };
        return new Response(
          JSON.stringify({
            ok: true,
            preferences: {
              autonomyLevel: "balanced",
              quietStartHour: 23,
              quietEndHour: 7,
              mutedIntents: parsed.mutedIntents ?? [],
            },
          }),
          { status: 200 }
        );
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }) as typeof fetch;

    try {
      const dummyPet = { id: 17 } as never;
      expect(await fetchDecisionReceipt("demo", dummyPet, { id: 999 } as never)).toBeNull();
      const liveReceipt = await fetchDecisionReceipt("demo", dummyPet, { id: 12 } as never);
      expect(liveReceipt?.intent).toBe("meal_lunch_nudge");

      expect(await deletePetMemory("demo", 17, 55)).toEqual([]);
      const delCall = calls.find((c) => c.method === "DELETE");
      expect(delCall?.url).toBe("/api/pets/17/memories");
      expect(JSON.parse(delCall?.body ?? "{}")).toEqual({ nickname: "demo", memoryId: 55 });

      const muted = await mutePetIntent("demo", 17, "water_nudge", 3, new Date("2026-12-06T04:30:00.000Z"));
      expect(muted.ok).toBe(true);
      const afterUnmute = await unmutePetIntent("demo", 17, "meal_lunch_nudge");
      expect(afterUnmute.mutedIntents).toEqual([]);
    } finally {
      globalThis.fetch = origFetch;
    }
  });
});
