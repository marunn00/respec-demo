import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { unmatchedFoodNote } from "@/components/meal/mealModel";

const SRC_ROOT = path.resolve(__dirname, "../../src/components");

function readComponent(relPath: string): string {
  return fs.readFileSync(path.join(SRC_ROOT, relPath), "utf-8");
}

describe("fe1c Wave 2 QA fixes", () => {
  it("registers clash in SheetsHost Active, applyUrl, and close sync", () => {
    const src = readComponent("shell/SheetsHost.tsx");
    expect(src).toMatch(/type Active\s*=[\s\S]*"clash"/);
    expect(src).toContain("openClash: openGameClash");
    expect(src).toMatch(/if\s*\(s\.kind === "clash"\)[\s\S]*openGameClash\(\)/);
    expect(src).toMatch(/if\s*\(nextKind === "clash"\)[\s\S]*setActive\("clash"\)/);
    expect(src).toMatch(
      /activeRef\.current === "collection"\s*\|\|\s*activeRef\.current === "gift"\s*\|\|\s*activeRef\.current === "clash"/
    );
  });

  it("enforces single-line HonestAgendaList status tags and bottom clearance", () => {
    const css = readComponent("chat/agentUi.module.css");
    const tsx = readComponent("chat/HonestAgendaList.tsx");
    expect(css).toContain("grid-template-columns: 20px 44px minmax(0, 1fr) auto;");
    expect(css).toMatch(/\.agendaStatusTag\s*\{[\s\S]*white-space:\s*nowrap/);
    expect(css).toMatch(/\.todaySheetBody\s*\{[\s\S]*padding-bottom:/);
    expect(tsx).toContain("styles.todaySheetBody");
  });

  it("decouples GrowthSheet progression fetch from slow evolution fetch", () => {
    const tsx = readComponent("growth/GrowthSheet.tsx");
    const css = readComponent("growth/growthSheet.module.css");
    expect(tsx).not.toMatch(/Promise\.all\(\[\s*fetchPetProgression/);
    expect(tsx).toContain("fetchPetProgression(nickname, currentPet)");
    expect(tsx).toContain("getPetEvolution(nickname, resolvedPetId)");
    expect(css).toContain(".meterGroup");
    expect(css).toContain(".meterFoot");
  });

  it("uses Korean josa particle selection in unmatchedFoodNote", () => {
    expect(unmatchedFoodNote(["김밥"])).toBe(
      '"김밥"은 아직 목록에 없어요. 직접 입력으로 알려 주시면 다음부터 알아볼게요.'
    );
    expect(unmatchedFoodNote(["마라탕", "꿔바로우"])).toBe(
      '"마라탕, 꿔바로우"는 아직 목록에 없어요. 직접 입력으로 알려 주시면 다음부터 알아볼게요.'
    );
  });

  it("has zero raw Korean josa placeholders in touched components", () => {
    const rawPlaceholder = /\((이|가|을|를|은|는|와|과|으|으로|로|아|야)\)|을\(를\)|은\(는\)|이\(가\)|\(으\)로/;
    for (const rel of [
      "room/ShopSheet.tsx",
      "room/DecorEditor.tsx",
      "meal/MealSheet.tsx",
      "meal/mealModel.ts",
      "panels/MealPanel.tsx",
      "panels/EvolutionPanel.tsx",
      "panels/ShopPanel.tsx",
      "growth/GrowthSheet.tsx",
      "me/AgentPreferencesSection.tsx",
      "me/NotificationSettings.tsx",
    ]) {
      const content = readComponent(rel);
      expect(content, `${rel} still contains raw josa placeholder`).not.toMatch(rawPlaceholder);
      expect(content, `${rel} should import josa`).toContain('from "@/components/shell/josa"');
    }
  });
});
