import {
  WorkframeError,
  hasForbiddenFields,
  stripGuiltAndFabricatedRewards,
} from "../../../../packages/pet-workframe/src/index.mjs";

const DIAGNOSIS_CLAIM_RE = /(?:확진입니다|병명은\s*[가-힣]+입니다|처방\s*용량은|약을\s*\d+\s*mg\s*먹이세요)/;

export function validatePetOnboarding(body = {}) {
  const species = body.species === "cat" ? "cat" : body.species === "dog" ? "dog" : null;
  if (!species) throw new WorkframeError(400, "INVALID_SPECIES", "반려동물 종류(강아지 또는 고양이)를 골라 주세요.");
  const name = String(body.name ?? "").trim();
  if (name.length < 1 || name.length > 24) {
    throw new WorkframeError(400, "INVALID_NAME", "우리 아이 이름은 1~24자로 적어 주세요.");
  }
  const ageStage = ["baby", "adult", "senior"].includes(body.ageStage) ? body.ageStage : "adult";
  const sizeOrCoat = String(body.sizeOrCoat ?? (species === "dog" ? "small" : "short")).slice(0, 32);
  const avatarStyle = ["dog", "cat", "neutral"].includes(body.avatarStyle) ? body.avatarStyle : species;
  const focusTopics = Array.isArray(body.focusTopics)
    ? body.focusTopics.slice(0, 2).map((x) => String(x).slice(0, 24))
    : [];
  const weightKg = body.weightKg !== undefined && body.weightKg !== null && body.weightKg !== "" ? Number(body.weightKg) : null;
  if (weightKg !== null && (!Number.isFinite(weightKg) || weightKg <= 0 || weightKg > 120)) {
    throw new WorkframeError(400, "INVALID_WEIGHT", "체중은 0보다 크고 120kg 이하로 적어 주세요.");
  }
  const region = body.region ? String(body.region).trim().slice(0, 32) : "서울 강남구";
  return {
    species,
    name,
    ageStage,
    sizeOrCoat,
    weightKg,
    neutered: Boolean(body.neutered),
    activityLevel: ["low", "normal", "high"].includes(body.activityLevel) ? body.activityLevel : "normal",
    region,
    focusTopics,
    avatarStyle,
  };
}

export function validateCareInput(body = {}) {
  const kind = String(body.kind ?? "").trim();
  if (!kind || kind.length > 32) throw new WorkframeError(400, "INVALID_CARE_KIND", "돌봄 항목을 선택해 주세요.");
  const note = typeof body.note === "string" ? body.note.trim().slice(0, 300) : "";
  const photoBase64 = typeof body.photoBase64 === "string" ? body.photoBase64 : null;
  return { kind, note, photoBase64 };
}

export function validateChatInput(body = {}) {
  const text = String(body.text ?? "").trim();
  if (text.length < 1 || text.length > 500) {
    throw new WorkframeError(400, "INVALID_CHAT_TEXT", "메시지는 1~500자로 입력해 주세요.");
  }
  return { text };
}

/**
 * Strict LLM output boundary:
 * Rejects any reward/completion/autoRoutine/ledger field and scrubs guilt/fabricated metrics/diagnosis claims.
 */
export function validateAnimalLlmOutput(parsed, fallbackReply) {
  if (!parsed || typeof parsed !== "object" || hasForbiddenFields(parsed)) {
    throw new Error("FORBIDDEN_OR_INVALID_LLM_OUTPUT");
  }
  const rawReply = typeof parsed.reply === "string" ? parsed.reply.trim().slice(0, 360) : "";
  if (!rawReply || DIAGNOSIS_CLAIM_RE.test(rawReply)) {
    throw new Error("UNSAFE_LLM_REPLY");
  }
  const reply = stripGuiltAndFabricatedRewards(rawReply, fallbackReply);
  const emotion = ["happy", "calm", "curious", "care"].includes(parsed.emotion) ? parsed.emotion : "calm";
  return { reply, emotion };
}
