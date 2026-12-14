import { PLAN_TUNING } from "./tuning.mjs";

export function inspectPhotoMagic(input) {
  let bytes = input;
  if (typeof input === "string") {
    const cleaned = input.replace(/^data:[^,]*,/, "").trim();
    bytes = Buffer.from(cleaned, "base64");
  } else if (input instanceof Uint8Array) {
    bytes = Buffer.from(input);
  }
  if (!Buffer.isBuffer(bytes) || bytes.length < 3) return { ok: false, kind: null };
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return { ok: true, kind: "jpeg" };
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return { ok: true, kind: "png" };
  }
  if (bytes.length >= 12 && bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP") {
    return { ok: true, kind: "webp" };
  }
  return { ok: false, kind: null };
}

export function activeStudyMinutes({ elapsedMin = 0, awayMin = 0 } = {}) {
  const away = Number(awayMin) || 0;
  const deducted = away > PLAN_TUNING.AWAY_DEDUCTION_MIN ? away : 0;
  return Math.max(0, Math.floor(Number(elapsedMin) || 0) - deducted);
}

export function verifyTier1({ activeMin = 0, teachBack = "", photo = null } = {}) {
  const photoInfo = photo ? inspectPhotoMagic(photo) : { ok: false, kind: null };
  const teach = typeof teachBack === "string" && teachBack.trim().length >= 4;
  const ok = activeMin >= PLAN_TUNING.TIMER_MIN_VALID_MIN && (teach || photoInfo.ok);
  return {
    ok,
    tier: ok ? 1 : null,
    meta: { teach, photoKind: photoInfo.ok ? photoInfo.kind : null },
  };
}

export function verifyShortcutDwell({ startIso, endIso, minMinutes = PLAN_TUNING.SHORTCUT_MIN_DWELL_MIN } = {}) {
  const start = Date.parse(startIso);
  const end = Date.parse(endIso);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return { ok: false, dwellMin: 0 };
  const dwellMin = Math.floor((end - start) / 60_000);
  return { ok: dwellMin >= minMinutes, dwellMin };
}

function annotMap(snapshot) {
  if (!snapshot) return {};
  if (snapshot.annots && typeof snapshot.annots === "object") return snapshot.annots;
  if (typeof snapshot.annotsHashJson === "string") {
    try {
      return JSON.parse(snapshot.annotsHashJson);
    } catch {
      return {};
    }
  }
  return {};
}

export function comparePdfSnapshots(prev, next) {
  const before = annotMap(prev);
  const after = annotMap(next);
  const prevPages = Number(prev?.pageCount ?? 0);
  const nextPages = Number(next?.pageCount ?? 0);
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  const pagesChanged = [];
  for (const key of [...keys].sort((a, b) => Number(a) - Number(b))) {
    if (before[key] !== after[key]) pagesChanged.push(Number(key));
  }
  const changed = prevPages !== nextPages || pagesChanged.length > 0;
  return {
    changed,
    pageCountDelta: nextPages - prevPages,
    pagesChanged,
    fileName: next?.fileName ?? prev?.fileName ?? null,
  };
}

export function acceptLocalVerification(probe) {
  if (!probe?.available) return { ok: false, reason: "unavailable" };
  if (probe.source === "activitywatch" && Number(probe.activeMin) >= PLAN_TUNING.TIMER_MIN_VALID_MIN) {
    return { ok: true, tier: 4, meta: { source: "activitywatch", activeMin: Number(probe.activeMin) } };
  }
  if (probe.source === "anki" && Number(probe.reviewsToday) >= 1) {
    return { ok: true, tier: 4, meta: { source: "anki", reviewsToday: Number(probe.reviewsToday) } };
  }
  return { ok: false, reason: "insufficient" };
}

export function evaluateStudyReward({
  actualMin = 0,
  verified = false,
  cumulativeDays = 0,
  bridgeComboEligible = false,
  blocksCompletedToday = 0,
  minutesSinceLastBlock = null,
  maxBlocksPerDay = PLAN_TUNING.REWARD_DAILY_CAP,
} = {}) {
  if (!(Number(actualMin) >= PLAN_TUNING.TIMER_MIN_VALID_MIN)) {
    return { accepted: false, points: 0, reason: "too_short" };
  }
  if (Number(blocksCompletedToday) >= Number(maxBlocksPerDay)) {
    return { accepted: false, points: 0, reason: "daily_cap" };
  }
  if (minutesSinceLastBlock !== null && minutesSinceLastBlock !== undefined && Number(minutesSinceLastBlock) < PLAN_TUNING.REWARD_COOLDOWN_MIN) {
    return { accepted: false, points: 0, reason: "cooldown" };
  }
  let base = 5;
  if (actualMin >= 90) base = 30;
  else if (actualMin >= 60) base = 26;
  else if (actualMin >= 30) base = 18;
  else if (actualMin >= 15) base = 10;
  const startBonus = actualMin >= 15 ? 5 : 0;
  let multiplier = 1;
  if (cumulativeDays >= 14) multiplier = 1.5;
  else if (cumulativeDays >= 7) multiplier = 1.35;
  else if (cumulativeDays >= 3) multiplier = 1.2;
  const verifiedMult = verified ? 1.5 : 1;
  let points = Math.round((base + startBonus) * multiplier * verifiedMult);
  const bridge = bridgeComboEligible ? 15 : 0;
  points += bridge;
  return { accepted: true, points, base, startBonus, multiplier, verifiedMult, bridge, reason: "granted" };
}

export function resolveForm(cumulativeDays = 0, score = 0) {
  if (cumulativeDays >= 50 && score >= 200) return { form: 3, label: "Form III" };
  if (cumulativeDays >= 12 && score >= 40) return { form: 2, label: "Form II" };
  return { form: 1, label: "Form I" };
}

export function resolveArchetype({ deepWorkRatio = 0, crammerStarts = 0, personality = "steady" } = {}) {
  if (deepWorkRatio >= 0.5) return "깊은 몰입 탐구자";
  if (personality === "crammer" && crammerStarts >= 3) return "불꽃 마감 전략가";
  return "단단한 리듬 설계자";
}
