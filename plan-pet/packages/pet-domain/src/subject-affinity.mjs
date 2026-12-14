import { PLAN_TUNING } from "./tuning.mjs";
import { PERSONALITY_PRESETS } from "./mode-profiler.mjs";

const WINDOW_LABEL = {
  morning: "오전 집중 선호",
  afternoon: "오후 집중 선호",
  evening: "저녁 집중 선호",
  night: "밤 집중 선호",
};

export function computeAffinityDelta({
  extended = false,
  completionRate = 0,
  askedQuestion = false,
  positiveReflection = false,
} = {}) {
  let delta = 0;
  const parts = [];
  if (extended) {
    delta += PLAN_TUNING.AFFINITY_EXTEND;
    parts.push("extend");
  }
  const rate = completionRate === true ? 1 : Number(completionRate);
  if (rate >= PLAN_TUNING.COMPLETION_RATE_FOR_AFFINITY) {
    delta += PLAN_TUNING.AFFINITY_COMPLETION;
    parts.push("completion");
  }
  if (askedQuestion) {
    delta += PLAN_TUNING.AFFINITY_QUESTION;
    parts.push("question");
  }
  if (positiveReflection) {
    delta += PLAN_TUNING.AFFINITY_REFLECTION;
    parts.push("reflection");
  }
  return { delta, parts };
}

function shareOf(blocks, subject) {
  const total = blocks.reduce((sum, block) => sum + block.plannedMin, 0);
  if (!total) return 0;
  const mine = blocks.filter((block) => block.subject === subject).reduce((sum, block) => sum + block.plannedMin, 0);
  return mine / total;
}

function fits(slot, minutes, from = slot.startMin) {
  return from + minutes <= slot.endMin;
}

function reasonLine({ preferredWindow, academyEndMin, startMin, extra }) {
  const bits = [];
  if (preferredWindow && WINDOW_LABEL[preferredWindow]) bits.push(WINDOW_LABEL[preferredWindow]);
  if (academyEndMin != null && startMin >= Number(academyEndMin) + PLAN_TUNING.TRAVEL_BUFFER_MIN) {
    bits.push(`학원 끝난 ${PLAN_TUNING.TRAVEL_BUFFER_MIN}분 뒤`);
  }
  if (extra) bits.push(extra);
  return bits.join(", ") || extra || "지금 비어 있는 시간에 맞춰 짧게 잡았어.";
}

function block(partial) {
  return {
    subject: partial.subject,
    plannedMin: partial.plannedMin,
    blockType: partial.blockType,
    startMin: partial.startMin,
    endMin: partial.startMin + partial.plannedMin,
    reasonText: partial.reasonText,
  };
}

function findSlot(slots, minutes) {
  return slots.find((slot) => slot.endMin - slot.startMin >= minutes) ?? null;
}

export function buildDailyPlan({
  dateStr,
  mode,
  personality,
  freeSlots = [],
  affinities = [],
  favoriteSubject = "수학",
  weakSubject = "영어",
  daysUntilExam = null,
  isComeback = false,
  preferredWindow = "evening",
  academyEndMin = null,
} = {}) {
  const preset = PERSONALITY_PRESETS[personality] ?? PERSONALITY_PRESETS.steady;
  const slots = [...freeSlots].sort((a, b) => a.startMin - b.startMin);
  const affinity = affinities.find((row) => row.subject === favoriteSubject);
  const deepReady = Number(affinity?.score ?? 0) >= PLAN_TUNING.AFFINITY_DEEP_THRESHOLD;
  const examGuard = daysUntilExam !== null && daysUntilExam >= 0 && daysUntilExam <= PLAN_TUNING.EXAM_D14_DAYS;

  if (!slots.length) {
    return { dateStr, blocks: [], favoriteShare: 0, guardrailApplied: examGuard, deepReady };
  }

  if (isComeback) {
    const halved = Math.max(PLAN_TUNING.COMEBACK_MIN_MINUTES, Math.round(preset.blockMin / 2));
    const slot = findSlot(slots, halved) ?? slots[0];
    const minutes = Math.min(halved, slot.endMin - slot.startMin);
    const safe = Math.max(PLAN_TUNING.COMEBACK_MIN_MINUTES, minutes);
    const placed = block({
      subject: favoriteSubject,
      plannedMin: Math.min(safe, slot.endMin - slot.startMin),
      blockType: "comeback",
      startMin: slot.startMin,
      reasonText: reasonLine({
        preferredWindow,
        academyEndMin,
        startMin: slot.startMin,
        extra: "이틀을 쉬었어도 기록은 그대로야. 오늘은 절반만 다시 시작하자.",
      }),
    });
    if (placed.plannedMin < PLAN_TUNING.COMEBACK_MIN_MINUTES) placed.plannedMin = Math.min(PLAN_TUNING.COMEBACK_MIN_MINUTES, slot.endMin - slot.startMin);
    placed.endMin = placed.startMin + placed.plannedMin;
    return { dateStr, blocks: [placed], favoriteShare: 1, guardrailApplied: false, deepReady };
  }

  if (mode === "academy_heavy") {
    const micros = slots.filter((slot) => slot.endMin - slot.startMin >= 15).slice(0, 2);
    const blocks = micros.map((slot, index) =>
      block({
        subject: index === 0 ? weakSubject : favoriteSubject,
        plannedMin: 15,
        blockType: "review",
        startMin: slot.startMin,
        reasonText: reasonLine({
          preferredWindow,
          academyEndMin,
          startMin: slot.startMin,
          extra: index === 0 ? "학원 전 15분 예습만 가볍게 잡았어." : "학원 후 15분 복습만 남겼어.",
        }),
      }),
    );
    return { dateStr, blocks, favoriteShare: shareOf(blocks, favoriteSubject), guardrailApplied: false, deepReady };
  }

  if (mode === "holiday_recovery") {
    const minutes = Math.max(10, Math.round(preset.blockMin * PLAN_TUNING.HOLIDAY_LOAD_RATIO));
    const slot = findSlot(slots, minutes) ?? slots[0];
    const planned = Math.min(minutes, slot.endMin - slot.startMin);
    const blocks = [
      block({
        subject: favoriteSubject,
        plannedMin: planned,
        blockType: "review",
        startMin: slot.startMin,
        reasonText: reasonLine({
          preferredWindow,
          academyEndMin,
          startMin: slot.startMin,
          extra: "쉬는 날이라 분량을 평소보다 줄여 두었어.",
        }),
      }),
    ];
    return { dateStr, blocks, favoriteShare: shareOf(blocks, favoriteSubject), guardrailApplied: false, deepReady };
  }

  if (examGuard) {
    const warmup = PLAN_TUNING.WARMUP_MIN;
    const review = 20;
    const weakTotal = warmup + review;
    let favoriteMin = Math.floor((PLAN_TUNING.EXAM_FAVORITE_CAP / (1 - PLAN_TUNING.EXAM_FAVORITE_CAP)) * weakTotal);
    favoriteMin = Math.max(15, Math.min(25, favoriteMin));
    const slot = findSlot(slots, warmup + favoriteMin + review) ?? findSlot(slots, warmup + favoriteMin) ?? slots[0];
    const blocks = [];
    let cursor = slot.startMin;
    const room = slot.endMin - slot.startMin;
    if (room >= warmup) {
      blocks.push(block({
        subject: weakSubject,
        plannedMin: warmup,
        blockType: "warmup",
        startMin: cursor,
        reasonText: reasonLine({ preferredWindow, academyEndMin, startMin: cursor, extra: `${weakSubject} 15분을 먼저 붙였어.` }),
      }));
      cursor += warmup;
    }
    const favRoom = Math.min(favoriteMin, slot.endMin - cursor);
    if (favRoom >= 15) {
      blocks.push(block({
        subject: favoriteSubject,
        plannedMin: favRoom,
        blockType: "standard",
        startMin: cursor,
        reasonText: reasonLine({
          preferredWindow,
          academyEndMin,
          startMin: cursor,
          extra: "시험 2주 안이라 선호 과목은 전체의 45% 안으로 묶었어.",
        }),
      }));
      cursor += favRoom;
    }
    const reviewRoom = Math.min(review, slot.endMin - cursor);
    if (reviewRoom >= 15) {
      blocks.push(block({
        subject: weakSubject,
        plannedMin: reviewRoom,
        blockType: "review",
        startMin: cursor,
        reasonText: reasonLine({ preferredWindow, academyEndMin, startMin: cursor, extra: `${weakSubject} 분산 복습 자리를 남겨 뒀어.` }),
      }));
    }
    return {
      dateStr,
      blocks,
      favoriteShare: shareOf(blocks, favoriteSubject),
      guardrailApplied: true,
      deepReady,
    };
  }

  if (deepReady && personality !== "recovery") {
    const desired = personality === "crammer" ? 60 : Math.min(PLAN_TUNING.DEEP_WORK_MAX, Math.max(PLAN_TUNING.DEEP_WORK_MIN, preset.blockMax || 60));
    const slot = slots.find((item) => item.endMin - item.startMin >= PLAN_TUNING.WARMUP_MIN + desired)
      ?? slots.find((item) => item.endMin - item.startMin >= PLAN_TUNING.WARMUP_MIN + PLAN_TUNING.DEEP_WORK_MIN);
    if (slot) {
      const deepMin = Math.min(desired, slot.endMin - slot.startMin - PLAN_TUNING.WARMUP_MIN);
      const reason = reasonLine({
        preferredWindow,
        academyEndMin,
        startMin: slot.startMin,
        extra: `${favoriteSubject} 몰입을 ${deepMin}분으로 넓히고, 시작 전 15분은 ${weakSubject} 워밍업이야.`,
      });
      const blocks = [
        block({
          subject: weakSubject,
          plannedMin: PLAN_TUNING.WARMUP_MIN,
          blockType: "warmup",
          startMin: slot.startMin,
          reasonText: reason,
        }),
        block({
          subject: favoriteSubject,
          plannedMin: deepMin,
          blockType: "deep_work",
          startMin: slot.startMin + PLAN_TUNING.WARMUP_MIN,
          reasonText: reason,
        }),
      ];
      return { dateStr, blocks, favoriteShare: shareOf(blocks, favoriteSubject), guardrailApplied: false, deepReady };
    }
  }

  const target = personality === "crammer" ? 15 : personality === "recovery" ? 15 : personality === "deep_focus" ? 60 : preset.blockMin;
  const cap = Math.min(preset.dailyCards, PLAN_TUNING.PLAN_BLOCK_CAP);
  let budget = Infinity;
  if (personality === "steady") {
    const focusMin = slots.filter((slot) => slot.kind === "focus").reduce((sum, slot) => sum + (slot.endMin - slot.startMin), 0);
    budget = Math.max(target, Math.floor(focusMin * (1 - PLAN_TUNING.STEADY_BUFFER_RATIO)));
  }
  const blocks = [];
  let spent = 0;
  for (const slot of slots) {
    if (blocks.length >= cap) break;
    if (spent + target > budget) break;
    if (slot.endMin - slot.startMin < target) continue;
    blocks.push(block({
      subject: blocks.length % 2 === 0 ? favoriteSubject : weakSubject,
      plannedMin: target,
      blockType: target >= 60 ? "deep_work" : "standard",
      startMin: slot.startMin,
      reasonText: reasonLine({
        preferredWindow,
        academyEndMin,
        startMin: slot.startMin,
        extra: "비어 있는 시간에 오늘 분량만 올렸어.",
      }),
    }));
    spent += target;
  }
  return { dateStr, blocks, favoriteShare: shareOf(blocks, favoriteSubject), guardrailApplied: false, deepReady };
}
