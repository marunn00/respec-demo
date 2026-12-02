import {
  classifyHealthQuestion,
  detectRedFlags,
  type HealthCategory,
  type RedFlagId,
} from "./healthTriage";

export interface VetObservationInput {
  at: Date | string;
  text: string;
  role?: "user" | "assistant";
}

export interface VetTimelineEntry {
  at: string;
  category: HealthCategory | "emergency";
  redFlags: RedFlagId[];
  text: string;
}

export interface VetVisitSummary {
  petName: string;
  species: "dog" | "cat" | "none";
  disclaimer: string;
  totalEntries: number;
  hasEmergencyFlag: boolean;
  categoryCounts: Record<HealthCategory | "emergency", number>;
  timeline: VetTimelineEntry[];
  suggestedVetQuestions: string[];
  markdownText: string;
}

const CATEGORY_LABELS: Record<HealthCategory | "emergency", string> = {
  emergency: "응급 의심 신호",
  appetite: "식욕·음수 변화",
  stool_urine: "배변·배뇨 변화",
  lethargy: "기력·활력 저하",
  skin_eye: "피부·눈·귀 이상",
};

const VET_QUESTIONS_BY_CATEGORY: Record<HealthCategory | "emergency", string> = {
  emergency: "응급 증상이 시작된 정확한 시각과 직전 섭취물·환경을 먼저 확인해 주세요.",
  appetite: "최근 사료·간식 섭취량과 하루 음수량 변화가 진료에 의미 있는지 확인해 주세요.",
  stool_urine: "배변 횟수·묽기·색 변화나 배뇨 자세 이상에 대해 검사 필요 여부를 여쭤보세요.",
  lethargy: "평소 대비 수면 증가·활동 저하가 통증이나 발열 때문인지 확인해 주세요.",
  skin_eye: "가려움·눈곱·귀 긁음이 알레르기나 감염 때문인지 확인해 주세요.",
};

/**
 * Compiles non-diagnostic owner observation logs into a structured vet-visit summary.
 * Only inspects user-authored messages so assistant replies never pollute observations.
 */
export function buildVetVisitSummary(
  entries: readonly VetObservationInput[],
  opts?: { petName?: string; species?: "dog" | "cat" | "none"; maxItems?: number }
): VetVisitSummary {
  const petName = opts?.petName?.trim() || "반려동물";
  const species = opts?.species ?? "none";
  const maxItems = opts?.maxItems ?? 20;

  const categoryCounts: Record<HealthCategory | "emergency", number> = {
    emergency: 0,
    appetite: 0,
    stool_urine: 0,
    lethargy: 0,
    skin_eye: 0,
  };

  const timeline: VetTimelineEntry[] = [];

  for (const item of entries) {
    if (item.role && item.role !== "user") continue;
    const text = item.text.trim();
    if (!text) continue;

    const redFlags = detectRedFlags(text);
    const healthCat = classifyHealthQuestion(text);
    if (redFlags.length === 0 && !healthCat) continue;

    const category: HealthCategory | "emergency" =
      redFlags.length > 0 ? "emergency" : healthCat!;
    categoryCounts[category] += 1;

    const iso =
      typeof item.at === "string"
        ? item.at
        : item.at.toISOString();
    timeline.push({
      at: iso,
      category,
      redFlags,
      text: text.slice(0, 240),
    });
  }

  timeline.sort((a, b) => a.at.localeCompare(b.at));
  const trimmed = timeline.slice(-maxItems);

  const activeCategories = (Object.keys(categoryCounts) as Array<HealthCategory | "emergency">)
    .filter((k) => categoryCounts[k] > 0);
  const suggestedVetQuestions = activeCategories.map((k) => VET_QUESTIONS_BY_CATEGORY[k]);

  const disclaimer =
    "본 요약은 수의학적 지식이나 진단이 아니며, 보호자가 입력한 관찰 기록을 동물병원 진료 참고용으로만 정리한 메모입니다.";

  const lines = [
    `# ${petName} 동물병원 문진 참고 메모`,
    `> ${disclaimer}`,
    "",
    `- **구분:** ${species === "dog" ? "강아지" : species === "cat" ? "고양이" : "반려동물"}`,
    `- **관찰 기록 수:** ${trimmed.length}건${categoryCounts.emergency > 0 ? " (응급 의심 신호 포함)" : ""}`,
  ];

  if (trimmed.length > 0) {
    lines.push("", "## 관찰 타임라인");
    for (const row of trimmed) {
      lines.push(`- [${row.at.slice(0, 16).replace("T", " ")}] (${CATEGORY_LABELS[row.category]}) ${row.text}`);
    }
  } else {
    lines.push("", "최근 기록된 건강 관찰 메모가 없습니다.");
  }

  if (suggestedVetQuestions.length > 0) {
    lines.push("", "## 진료 시 함께 확인할 질문");
    for (const q of suggestedVetQuestions) {
      lines.push(`- ${q}`);
    }
  }

  return {
    petName,
    species,
    disclaimer,
    totalEntries: trimmed.length,
    hasEmergencyFlag: categoryCounts.emergency > 0,
    categoryCounts,
    timeline: trimmed,
    suggestedVetQuestions,
    markdownText: lines.join("\n"),
  };
}
