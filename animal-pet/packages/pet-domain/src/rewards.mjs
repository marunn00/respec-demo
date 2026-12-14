import { createHash } from "node:crypto";
import { ANIMAL_TUNING } from "./tuning.mjs";

const SIGS = [
  { mime: "image/jpeg", bytes: [0xff, 0xd8, 0xff] },
  { mime: "image/png", bytes: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] },
  { mime: "image/gif", bytes: [0x47, 0x49, 0x46, 0x38] },
];

export function inspectPhoto(input) {
  if (input == null || input === "") return { provided: false, valid: false, mime: null, hash: null };
  let buf = null;
  if (Buffer.isBuffer(input)) buf = input;
  else if (input instanceof Uint8Array) buf = Buffer.from(input);
  else if (typeof input === "string") {
    const trimmed = input.trim();
    const dataUrl = trimmed.match(/^data:image\/[a-zA-Z0-9.+-]+;base64,([a-zA-Z0-9+/=\s]+)$/);
    const b64 = (dataUrl ? dataUrl[1] : trimmed).replace(/\s+/g, "");
    if (!/^[A-Za-z0-9+/=]+$/.test(b64)) return { provided: true, valid: false, mime: null, hash: null };
    buf = Buffer.from(b64, "base64");
  } else {
    return { provided: true, valid: false, mime: null, hash: null };
  }
  if (!buf || buf.length < 8) return { provided: true, valid: false, mime: null, hash: null };
  let mime = null;
  for (const sig of SIGS) {
    if (sig.bytes.every((byte, index) => buf[index] === byte)) {
      mime = sig.mime;
      break;
    }
  }
  if (!mime && buf.length >= 12 && buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP") {
    mime = "image/webp";
  }
  const hash = createHash("sha256").update(buf).digest("hex");
  return { provided: true, valid: Boolean(mime), mime, hash };
}

export function routineInsertAllowed(source) {
  return source === "user_accept";
}

export function computeCareReward({ todayCount = 0, reflection = "", photo = null, seenHashes = [] } = {}, tuning = ANIMAL_TUNING) {
  if (photo?.provided && !photo.valid) {
    return { ok: false, granted: false, code: "INVALID_PHOTO", points: 0, xp: 0, reason: "사진 형식을 확인하지 못했어요." };
  }
  if (photo?.valid && seenHashes.includes(photo.hash)) {
    return {
      ok: false,
      granted: false,
      code: "DUPLICATE_PHOTO",
      points: 0,
      xp: 0,
      reason: "이미 올린 사진이에요. 다른 순간을 남겨 주세요.",
    };
  }
  if (todayCount >= tuning.CARE_DAILY_CAP) {
    return {
      ok: true,
      granted: false,
      code: "DAILY_CAP",
      points: 0,
      xp: 0,
      reason: `오늘 돌봄 보상 ${tuning.CARE_DAILY_CAP}/${tuning.CARE_DAILY_CAP}을 이미 받았어요. 내일 다시 열려요.`,
    };
  }
  const reflectionOk = String(reflection ?? "").trim().length >= tuning.REFLECTION_MIN_CHARS;
  const bonus = Boolean(photo?.valid) || reflectionOk;
  return {
    ok: true,
    granted: true,
    code: "CARE",
    points: bonus ? tuning.CARE_BONUS_POINTS : tuning.CARE_BASE_POINTS,
    xp: tuning.CARE_BASE_XP,
    bonus,
    photoHash: photo?.valid ? photo.hash : null,
    reason: bonus ? "사진이나 한 줄 회고가 더해졌어요." : "오늘 돌봄을 남겼어요.",
  };
}

export function computeObservationReward({ emergency = false, todayCount = 0, detailed = false } = {}, tuning = ANIMAL_TUNING) {
  if (emergency) {
    return { granted: false, points: 0, xp: 0, routine: false, reason: "응급 안내에는 보상을 붙이지 않아요." };
  }
  if (todayCount >= tuning.OBSERVATION_DAILY_CAP) {
    return {
      granted: false,
      points: 0,
      xp: 0,
      routine: false,
      reason: `오늘 관찰 보상 ${tuning.OBSERVATION_DAILY_CAP}/${tuning.OBSERVATION_DAILY_CAP}을 이미 받았어요.`,
    };
  }
  const bonus = detailed ? tuning.OBSERVATION_DETAIL_BONUS : 0;
  return {
    granted: true,
    points: tuning.OBSERVATION_POINTS + bonus,
    xp: tuning.OBSERVATION_XP,
    routine: false,
    reason: "관찰을 기록했어요. 매일 할 숙제로는 넣지 않아요.",
  };
}

export function computeCuriosityReward({ todayCount = 0 } = {}, tuning = ANIMAL_TUNING) {
  if (todayCount >= tuning.CURIOSITY_DAILY_CAP) {
    return {
      granted: false,
      points: 0,
      xp: 0,
      reason: `오늘 호기심 보상 ${tuning.CURIOSITY_DAILY_CAP}/${tuning.CURIOSITY_DAILY_CAP}을 이미 받았어요. 질문은 계속 적을 수 있어요.`,
    };
  }
  return { granted: true, points: tuning.CURIOSITY_POINTS, xp: tuning.CURIOSITY_XP, reason: "궁금한 질문을 남겼어요." };
}

export function computeTrainingAcceptReward({ alreadyAccepted = false } = {}, tuning = ANIMAL_TUNING) {
  if (alreadyAccepted) {
    return { granted: false, points: 0, xp: 0, reason: "이 훈련은 이미 루틴에 있어요." };
  }
  return { granted: true, points: tuning.TRAIN_ACCEPT_POINTS, xp: 0, reason: "원하는 훈련만 루틴에 넣었어요." };
}

export function computeTrainingCompleteReward(
  { difficulty = "easy", elapsedMs = 0, todayCount = 0, bonus = false } = {},
  tuning = ANIMAL_TUNING,
) {
  if (elapsedMs < tuning.TRAIN_MIN_ELAPSED_MS) {
    return { ok: false, granted: false, code: "TOO_SOON", points: 0, xp: 0, reason: "훈련을 시작한 뒤 1분이 지나야 완료로 남길 수 있어요." };
  }
  if (todayCount >= tuning.TRAIN_COMPLETE_DAILY_CAP) {
    return {
      ok: true,
      granted: false,
      code: "DAILY_CAP",
      points: 0,
      xp: 0,
      reason: `오늘 훈련 완료 보상 ${tuning.TRAIN_COMPLETE_DAILY_CAP}/${tuning.TRAIN_COMPLETE_DAILY_CAP}을 이미 받았어요.`,
    };
  }
  const base = tuning.TRAIN_POINTS[difficulty] ?? tuning.TRAIN_POINTS.easy;
  const points = bonus ? Math.round(base * 1.5) : base;
  return { ok: true, granted: true, code: "TRAIN_DONE", points, xp: 0, reason: "수락한 훈련을 마쳤어요." };
}

export function computeMilestones(careDays, grantedKeys = [], tuning = ANIMAL_TUNING) {
  const grants = [];
  for (const [day, points] of Object.entries(tuning.MILESTONE_POINTS)) {
    const refKey = `milestone:${day}`;
    if (Number(careDays) >= Number(day) && !grantedKeys.includes(refKey)) {
      grants.push({ day: Number(day), points, refKey });
    }
  }
  return grants;
}

export function computeGrowth(stats = {}, tuning = ANIMAL_TUNING) {
  const cards = stats.cards ?? 0;
  const trainingsCompleted = stats.trainingsCompleted ?? 0;
  const diaries = stats.diaries ?? 0;
  const observations = stats.observations ?? 0;
  const understanding = cards * 10 + trainingsCompleted * 10 + diaries * 5 + observations * 4;
  const careDays = stats.careDays ?? 0;
  let form = 1;
  if (careDays >= tuning.FORM3_CARE_DAYS && understanding >= tuning.FORM3_UNDERSTANDING && cards >= tuning.FORM3_CARDS) form = 3;
  else if (careDays >= tuning.FORM2_CARE_DAYS && understanding >= tuning.FORM2_UNDERSTANDING) form = 2;
  const formLabel = form === 3 ? "완성형 수호수" : form === 2 ? "익숙한 케어 짝꿍" : "입문 파트너";
  let archetype = "균형 잡힌 동반자";
  if (form >= 2) {
    const observe = stats.observeScore ?? 0;
    const train = stats.trainScore ?? 0;
    const active = stats.activeScore ?? 0;
    if (train > observe && train > active) archetype = "다정한 행동 트레이너";
    else if (active > observe && active > train) archetype = "활기찬 산책 메이트";
    else archetype = "섬세한 관찰 집사";
  }
  const xp = stats.xp ?? 0;
  return {
    understanding,
    form,
    formLabel,
    archetype,
    level: 1 + Math.floor(xp / tuning.XP_PER_LEVEL),
    careDays,
    cards,
  };
}
