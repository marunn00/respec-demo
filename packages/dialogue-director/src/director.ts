import { AMBIENT_SCRIPTS } from "./scripts";
import type {
  AmbientScript,
  AmbientTurnResult,
  CompletedDomainActivity,
  DialogueContext,
  DisambiguationPrompt,
  PersonalitySubtype,
  Season,
  ShownDialogueRecord,
  TimeBand,
} from "./types";

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export function resolveSeason(date: Date): Season {
  const m = date.getMonth() + 1;
  if (m >= 3 && m <= 5) return "spring";
  if (m >= 6 && m <= 8) return "summer";
  if (m >= 9 && m <= 11) return "autumn";
  return "winter";
}

export function resolveTimeBand(date: Date): TimeBand {
  const h = date.getHours();
  if (h >= 6 && h < 11) return "morning";
  if (h >= 11 && h < 17) return "day";
  if (h >= 17 && h < 21) return "evening";
  return "night";
}

export function resolveSubtype(ctx: DialogueContext): PersonalitySubtype {
  if (ctx.recentMood === "tired" || (ctx.daysSinceLastVisit ?? 0) >= 3) {
    return "gentle_observer";
  }
  if (ctx.examDday !== undefined && ctx.examDday !== null && ctx.examDday <= 14) {
    return "gentle_observer";
  }
  return "playful_pacer";
}

function interpolate(text: string, ctx: DialogueContext): string {
  const petName =
    ctx.petRealName?.trim() ||
    (ctx.petSpecies === "dog" ? "강아지" : ctx.petSpecies === "cat" ? "고양이" : "우리 아이");
  const subject = ctx.favoriteSubject?.trim() || "수학";
  return text
    .replaceAll("{nickname}", ctx.nickname)
    .replaceAll("{petRealName}", petName)
    .replaceAll("{favoriteSubject}", subject);
}

function isOnCooldown(
  script: AmbientScript,
  history: readonly ShownDialogueRecord[],
  now: Date
): boolean {
  const cutoff = now.getTime() - script.cooldownDays * MS_PER_DAY;
  return history.some(
    (h) => h.scriptId === script.scriptId && h.shownAt.getTime() >= cutoff
  );
}

function scoreScript(
  script: AmbientScript,
  ctx: DialogueContext,
  season: Season,
  timeBand: TimeBand,
  subtype: PersonalitySubtype,
  preferredDomain?: "pet" | "study"
): number {
  let score = 0;
  if (preferredDomain && script.domain === preferredDomain) score += 25;
  if (script.species === ctx.petSpecies && ctx.petSpecies !== "none") score += 20;
  if (script.seasons.includes(season)) score += 15;
  if (script.timeBands.includes(timeBand)) score += 10;
  if (script.subtype === subtype) score += 8;
  if (ctx.examDday !== undefined && ctx.examDday !== null && ctx.examDday <= 14 && script.scriptId === "study_exam_cram_calm") {
    score += 35;
  }
  if (ctx.recentMood === "tired" && script.scriptId === "study_rest_burnout_care") {
    score += 30;
  }
  return score;
}

/**
 * Selects a proactive Animal-Crossing-style greeting, lifestyle info tidbit,
 * and clickable choice chips. Enforces 7-day cooldown and hides unverified
 * medical scripts by default (`allowUnverifiedMedical = false`).
 */
export function selectAmbientOpening(
  ctx: DialogueContext,
  history: readonly ShownDialogueRecord[] = [],
  options?: { preferredDomain?: "pet" | "study" }
): AmbientTurnResult {
  const season = resolveSeason(ctx.now);
  const timeBand = resolveTimeBand(ctx.now);
  const subtype = resolveSubtype(ctx);
  const allowDraftMedical = ctx.allowUnverifiedMedical === true;

  const eligibleBase = AMBIENT_SCRIPTS.filter((s) => {
    if (!allowDraftMedical && s.reviewStatus === "draft_medical") return false;
    if (s.domain === "pet" && ctx.petSpecies === "none") return false;
    if (s.species !== "any" && s.species !== ctx.petSpecies) return false;
    if (!s.seasons.includes("any") && !s.seasons.includes(season)) return false;
    if (!s.timeBands.includes("any") && !s.timeBands.includes(timeBand)) return false;
    return true;
  });

  const nonCooldown = eligibleBase.filter((s) => !isOnCooldown(s, history, ctx.now));
  const pool =
    nonCooldown.length > 0
      ? nonCooldown
      : eligibleBase.length > 0
        ? eligibleBase
        : AMBIENT_SCRIPTS.filter(
            (s) => s.domain === "study" && (allowDraftMedical || s.reviewStatus !== "draft_medical")
          );

  const ranked = [...pool].sort(
    (a, b) =>
      scoreScript(b, ctx, season, timeBand, subtype, options?.preferredDomain) -
      scoreScript(a, ctx, season, timeBand, subtype, options?.preferredDomain)
  );
  const picked = ranked[0];

  return {
    scriptId: picked.scriptId,
    domain: picked.domain,
    subtype: picked.subtype,
    reviewStatus: picked.reviewStatus,
    openingText: interpolate(picked.openingTemplate, ctx),
    promptLead: interpolate(picked.promptLead, ctx),
    chips: picked.chips.map((c) => ({
      ...c,
      label: interpolate(c.label, ctx),
    })),
    recommendedMode: picked.domain === "pet" ? "pet_care" : "study_focus",
  };
}

/**
 * Cross-Domain Rhythm Bridge: connects completed pet care to a gentle study
 * warmup, or connects completed deep study to a refreshing pet care break.
 */
export function buildCrossDomainBridge(
  completed: CompletedDomainActivity,
  ctx: DialogueContext
): AmbientTurnResult | null {
  const subject = ctx.favoriteSubject?.trim() || "수학";
  const petName =
    ctx.petRealName?.trim() || (ctx.petSpecies === "cat" ? "고양이" : "강아지");

  if (completed.kind === "pet_walk" || completed.kind === "cat_play") {
    const activityLabel = completed.kind === "pet_walk" ? "산책" : "사냥놀이";
    return {
      scriptId: `bridge_${completed.kind}_to_study`,
      domain: "study",
      subtype: "playful_pacer",
      reviewStatus: "general_safe",
      openingText: `${petName}랑 ${completed.minutes}분 ${activityLabel} 다녀와서 기분 전환 제대로 됐겠다! 머리 맑아진 지금, 딱 15분만 ${subject} 워밍업 같이 해볼래?`,
      promptLead: "이어서 해볼 걸 골라봐!",
      chips: [
        { label: `응, 15분 ${subject} 워밍업 시작!`, intentId: "tmr_timer", actionType: "start_study_block", payload: { minutes: 15, subject } },
        { label: `방금 ${activityLabel} 사진 일기부터 남길래`, intentId: "diary_record", actionType: "rag_card" },
        { label: "조금 쉬었다가 할게", intentId: "per_rest_day", actionType: "adjust_study_load", payload: { mode: "rest" } },
      ],
      recommendedMode: "study_focus",
    };
  }

  if (completed.kind === "study_session" && ctx.petSpecies !== "none" && completed.minutes >= 25) {
    const breakAction =
      ctx.petSpecies === "dog"
        ? "5분 노즈워크·쓰다듬기"
        : "5분 낚싯대 사냥놀이";
    return {
      scriptId: "bridge_study_to_pet",
      domain: "pet",
      subtype: "gentle_observer",
      reviewStatus: "general_safe",
      openingText: `${completed.subject ?? subject} ${completed.minutes}분 집중 정말 잘했어! 눈 좀 쉬게 해주면서 ${petName}랑 ${breakAction} 하고 올까?`,
      promptLead: "잠깐의 휴식 방향을 골라봐!",
      chips: [
        { label: `${petName}랑 ${breakAction} 하고 오기`, intentId: "care_play_sleep", actionType: "rag_card" },
        { label: "방금 공부한 거 루미에게 1줄 설명하기", intentId: "con_selfcheck", actionType: "focus_input" },
        { label: "조금 더 몰입할래 (+20분)", intentId: "tnd_too_light", actionType: "start_study_block", payload: { minutes: 20 } },
      ],
      recommendedMode: "pet_care",
    };
  }

  return null;
}

const KNOWN_CONFUSION_PAIRS: Record<string, DisambiguationPrompt> = {
  "sch_conflict|tnd_too_heavy": {
    question: "내가 정확히 도와줄 수 있게 둘 중 어느 쪽인지 골라줄래?",
    options: [
      { label: "오늘 공부 분량을 가볍게 줄이고 싶어", intentId: "tnd_too_heavy" },
      { label: "시험·학원 겹치는 시간표를 재배치하고 싶어", intentId: "sch_conflict" },
    ],
  },
  "food_water_weight|hlt_appetite_energy": {
    question: "평소 관리 팁이 궁금한 거야, 아니면 평소와 다른 증상을 기록하려는 거야?",
    options: [
      { label: "평소와 달라서 건강 관찰 노트에 기록할래", intentId: "hlt_appetite_energy" },
      { label: "평소 음수량·체중 관리 팁을 보고 싶어", intentId: "food_water_weight" },
    ],
  },
  "con_misconception|diary_curiosity": {
    question: "반려동물 호기심 질문이야, 아니면 교과 개념 확인이야?",
    options: [
      { label: "과학·교과 개념이 맞는지 확인하고 싶어", intentId: "con_misconception" },
      { label: "강아지·고양이 행동 호기심이 궁금해", intentId: "diary_curiosity" },
    ],
  },
  "tmr_proof|tmr_reward_check": {
    question: "공부 인증 방법이 궁금한 거야, 아니면 포인트·보상 기준이 궁금한 거야?",
    options: [
      { label: "사진·iPad 공부 인증 방법 확인", intentId: "tmr_proof" },
      { label: "포인트·경험치 지급 기준 확인", intentId: "tmr_reward_check" },
    ],
  },
};

/**
 * Returns a 2-button clarifying prompt when a free-text classifier encounters
 * one of the 4 empirically measured confusion pairs from eval results.
 */
export function buildDisambiguationChips(
  intentA: string,
  intentB: string
): DisambiguationPrompt | null {
  const key = [intentA, intentB].sort().join("|");
  return KNOWN_CONFUSION_PAIRS[key] ?? null;
}
