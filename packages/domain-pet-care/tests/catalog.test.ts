import { describe, expect, it } from "vitest";
import { pack } from "../src/index";
import { getDefaultRoutines, getWalkGuidance, WALK_GUIDANCE_TABLE } from "../src/speciesRules";
import { TRAINING_CARDS, trainingCardToRoutineProposal } from "../src/trainingCatalog";
import { RAG_CARDS, retrieveRagSnippets } from "../src/rag";
import { buildSystemPromptAddons } from "../src/prompts";
import { evaluateWalkSafety } from "../src/walkSafety";
import { buildVetVisitSummary } from "../src/vetSummary";
import { buildDefaultPreventiveSchedule, buildPetCareIcs } from "../src/calendarExport";

describe("speciesRules", () => {
  it("dog and cat default routines differ", () => {
    expect(getDefaultRoutines("dog").map((r) => r.title)).toEqual(["산책 알람", "식사 챙기기", "대변 상태 확인"]);
    expect(getDefaultRoutines("cat").map((r) => r.title)).toEqual(["화장실 치우기", "물그릇 확인", "짧은 사냥 놀이"]);
  });
  it("walk table covers every size x age locked to non-medical lifestyle reference", () => {
    expect(WALK_GUIDANCE_TABLE).toHaveLength(9);
    for (const r of WALK_GUIDANCE_TABLE) {
      expect(r.isMedicalAdvice).toBe(false);
      expect(r.needsVetReview).toBe(false);
      expect(r.source).toContain("수의학적 기준 아님");
      expect(r.minMinutesPerDay).toBeLessThanOrEqual(r.maxMinutesPerDay);
    }
    expect(getWalkGuidance("large", "adult").size).toBe("large");
  });
});

describe("trainingCatalog", () => {
  it("has ten complete cards with diagnostic follow-up questions", () => {
    expect(TRAINING_CARDS).toHaveLength(10);
    for (const c of TRAINING_CARDS) {
      expect(c.cause).not.toBe("");
      expect(c.miniTraining.length).toBeGreaterThan(0);
      expect(c.followUpQuestions.length).toBeGreaterThanOrEqual(2);
      expect(trainingCardToRoutineProposal(c)).toEqual(c.routine);
    }
  });
  it("proposal is a copy and reachable via the pack", () => {
    const p = pack.suggestRoutineAction!("training_card", { cardId: "leash-pulling" })!;
    expect(p.title).toBe("느슨한 줄 걷기 연습");
    p.title = "x";
    expect(TRAINING_CARDS.find((c) => c.id === "leash-pulling")!.routine.title).not.toBe("x");
    expect(pack.suggestRoutineAction!("training_card", { cardId: "nope" })).toBeNull();
    expect(pack.suggestRoutineAction!("default_routine", { species: "cat", routineId: "cat-litter" })?.title).toBe("화장실 치우기");
  });
});

describe("walkSafety", () => {
  it("flags asphalt burn and recommends indoor play in heatwave", () => {
    const r = evaluateWalkSafety({ temperatureC: 33, uvIndex: 9 }, { species: "dog" });
    expect(r.asphaltBurnRisk).toBe(true);
    expect(r.level).toBe("indoor_recommended");
    expect(r.indoorAlternative?.title).toContain("노즈워크");
  });
  it("marks mild weather safe for dogs", () => {
    const r = evaluateWalkSafety({ temperatureC: 19, precipitationMm: 0, pm25: 12 }, { species: "dog" });
    expect(r.level).toBe("safe");
    expect(r.asphaltBurnRisk).toBe(false);
    expect(r.coldRisk).toBe(false);
  });
  it("always keeps cats indoor", () => {
    const r = evaluateWalkSafety({ temperatureC: 20 }, { species: "cat" });
    expect(r.level).toBe("indoor_recommended");
  });
});

describe("vetSummary", () => {
  it("aggregates only user health observations with non-diagnostic disclaimer", () => {
    const summary = buildVetVisitSummary(
      [
        { at: "2026-12-01T09:00:00Z", role: "user", text: "아침부터 밥을 안 먹어요" },
        { at: "2026-12-01T09:01:00Z", role: "assistant", text: "초콜릿 섭취는 위험해요" },
        { at: "2026-12-01T15:00:00Z", role: "user", text: "묽은 변을 봤어요" },
      ],
      { petName: "보리", species: "dog" }
    );
    expect(summary.totalEntries).toBe(2);
    expect(summary.hasEmergencyFlag).toBe(false);
    expect(summary.categoryCounts.appetite).toBe(1);
    expect(summary.categoryCounts.stool_urine).toBe(1);
    expect(summary.disclaimer).toContain("진단이 아니며");
    expect(summary.markdownText).toContain("보리");
  });
});

describe("calendarExport", () => {
  it("builds valid RFC 5545 ICS for preventive care", () => {
    const items = buildDefaultPreventiveSchedule("dog", "콩이", "2026-12-02");
    const ics = buildPetCareIcs(items);
    expect(ics).toContain("BEGIN:VCALENDAR");
    expect(ics).toContain("RRULE:FREQ=MONTHLY;BYMONTHDAY=2");
    expect(ics).toContain("SUMMARY:[콩이] 심장사상충·구충 체크");
    expect(ics).toContain("END:VCALENDAR");
  });
});

describe("rag", () => {
  it("every card is locked to non-medical observation/referral metadata", () => {
    for (const c of RAG_CARDS) {
      expect(c.source).not.toBe("");
      expect(c.checkedBy).toBe("non-vet-policy-locked");
      expect(c.isMedicalAdvice).toBe(false);
      expect(c.needsVetReview).toBe(false);
    }
  });
  it("retrieves by keyword and honors topK", () => {
    expect(retrieveRagSnippets("초콜릿 먹어도 되나요", 3)[0].id).toBe("toxic-foods");
    expect(retrieveRagSnippets("고양이 화장실 모래", 1)).toHaveLength(1);
    expect(retrieveRagSnippets("전혀 무관한 말", 3)).toEqual([]);
  });
});

describe("prompts and pack", () => {
  it("addons carry tone and no-claim rules", () => {
    const s = buildSystemPromptAddons({ userId: 1, petId: 1, nickname: "콩이", petSpecies: "dog", now: new Date(0) });
    expect(s).toContain("콩이");
    expect(s).toContain("이모지는 쓰지 않는다");
    expect(s).toContain("진단하지 않는다");
    expect(s).toContain("저장되었다고 절대 말하지 않는다");
  });
  it("pack id and safety hook", () => {
    expect(pack.id).toBe("domain-pet-care");
    expect(pack.preSafetyCheck!("계속 토해요")?.kind).toBe("emergency");
  });
});
