/**
 * Ported from eunji's exercise-pet prototype (branch eunji, docs/prototypes/exercise-pet).
 *
 * AI 3. 사진 인증: 로컬 Ollama 비전(gemma4:e4b)만 쓴다 (meal/vision.ts와 같은 길).
 * 원본은 이 함수 안에서만 쓰고 저장하지 않는다. 남는 건 인증 종류와 화면에 보인 수치뿐.
 * 실패하면 kind="unknown" → 화면은 "사진이 잘 안 보여!" → [다시 올리기] [그래도 했어].
 */
import { parseLlmJsonContent, redactSecrets } from "../llm/client";
import { classifyVisionError, type VisionError } from "../meal/vision";

export type ProofKind = "gym" | "record" | "trace" | "unknown";
export const PROOF_KINDS: readonly ProofKind[] = ["gym", "record", "trace", "unknown"];

export interface ExerciseVisionResult {
  kind: ProofKind;
  km: number | null;
  minutes: number | null;
  source: "ollama-vision" | "none";
  error: VisionError | null;
  latencyMs: number;
}

const DEFAULT_OLLAMA_URL = "http://localhost:11434";
const DEFAULT_VISION_MODEL = "gemma4:e4b";
const DEFAULT_TIMEOUT_MS = 45_000;

const SYSTEM = `운동 인증 사진을 분류한다. 하나만 골라라.
- gym: 헬스장, 운동 기구, 운동하는 모습
- record: 러닝·걷기·운동 앱의 기록 화면 캡처, 스마트워치 기록
- trace: 운동한 흔적 (운동화, 요가 매트, 산책로, 땀에 젖은 옷 등)
- unknown: 운동과 관련 없거나 알아볼 수 없음
기록 화면이면 화면에 보이는 거리(km)와 시간(분)을 그대로 옮기고, 안 보이면 null. 지어내지 마라.
사람의 몸이나 외모에 대해서는 아무것도 적지 마라. JSON만.`;

const SCHEMA = {
  type: "object",
  properties: {
    kind: { type: "string", enum: [...PROOF_KINDS] },
    km: { type: ["number", "null"] },
    minutes: { type: ["number", "null"] },
  },
  required: ["kind", "km", "minutes"],
  additionalProperties: false,
};

/** 모델 출력 검증: 종류는 enum, 수치는 범위 안의 양수만 (그 밖은 null — 지어낸 숫자를 남기지 않음). */
export function validateVision(raw: unknown): { kind: ProofKind; km: number | null; minutes: number | null } {
  const v = raw as { kind?: unknown; km?: unknown; minutes?: unknown };
  if (!PROOF_KINDS.includes(v?.kind as ProofKind)) throw new Error("kind 값");
  const n = (x: unknown, max: number) => (typeof x === "number" && x > 0 && x <= max ? Math.round(x * 100) / 100 : null);
  const kind = v.kind as ProofKind;
  // 기록 화면이 아닌데 숫자가 나오면 사진에서 읽은 게 아니다 → 버린다.
  return { kind, km: kind === "record" ? n(v.km, 100) : null, minutes: kind === "record" ? n(v.minutes, 600) : null };
}

export async function verifyExercisePhoto(
  input: { buffer: Buffer; sportName: string },
  cfg: { ollamaUrl?: string; model?: string; timeoutMs?: number } = {}
): Promise<ExerciseVisionResult> {
  const started = Date.now();
  const ollamaUrl = (cfg.ollamaUrl ?? process.env.OLLAMA_URL ?? DEFAULT_OLLAMA_URL).replace(/\/+$/, "");
  const model = cfg.model ?? process.env.EXERCISE_VISION_MODEL ?? process.env.MEAL_VISION_MODEL ?? process.env.OLLAMA_MODEL ?? DEFAULT_VISION_MODEL;
  const timeoutMs = cfg.timeoutMs ?? (Number(process.env.EXERCISE_VISION_TIMEOUT_MS) || DEFAULT_TIMEOUT_MS);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let image: string | null = input.buffer.toString("base64");
  try {
    const res = await fetch(`${ollamaUrl}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        messages: [
          { role: "system", content: SYSTEM },
          { role: "user", content: `유저의 종목: ${input.sportName.slice(0, 12)}. 이 사진을 분류해 줘.`, images: [image] },
        ],
        stream: false,
        think: false, // 프로토타입의 reasoning_effort:"none"과 같은 뜻
        format: SCHEMA,
        options: { temperature: 0 },
      }),
      signal: controller.signal,
    });
    image = null; // 확인 직후 파기
    if (!res.ok) throw new Error(`http_${res.status}: ${(await res.text().catch(() => "")).slice(0, 200)}`);
    const payload = (await res.json()) as { message?: { content?: unknown } };
    const v = validateVision(parseLlmJsonContent(payload.message?.content));
    return { ...v, source: "ollama-vision", error: null, latencyMs: Date.now() - started };
  } catch (err) {
    console.warn("[ExerciseVision] failed:", redactSecrets(err instanceof Error ? err.message : String(err)));
    return { kind: "unknown", km: null, minutes: null, source: "none", error: classifyVisionError(err), latencyMs: Date.now() - started };
  } finally {
    image = null;
    clearTimeout(timer);
  }
}
