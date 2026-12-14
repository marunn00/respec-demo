import { FORBIDDEN_LLM_FIELDS, WorkframeError, hasForbiddenFields } from "../../../../packages/pet-workframe/src/index.mjs";

export const PUBLIC_LLM_FIELDS = ["conceptLine", "hintStep", "askBack", "text", "reply", "chips", "reasonText"];

export function assertPublicLlmOutput(payload) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new WorkframeError(422, "LLM_OUTPUT_INVALID", "모델 출력은 객체여야 한다.");
  }
  if (hasForbiddenFields(payload)) {
    throw new WorkframeError(422, "LLM_FORBIDDEN_FIELD", "보상, 완료, 정답 필드는 모델이 낼 수 없다.");
  }
  return payload;
}

export { FORBIDDEN_LLM_FIELDS };
