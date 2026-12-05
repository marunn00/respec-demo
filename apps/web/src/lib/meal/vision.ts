/**
 * 식단 사진 인식 (로컬 비전 모델).
 *
 * 순서:
 *   1) Spark — LLM_API_KEY 와 MEAL_VISION_SPARK_MODEL 이 둘 다 있을 때만 (이미지 입력이 되는 모델이어야 함)
 *   2) Ollama — MEAL_VISION_MODEL (기본: OLLAMA_MODEL → gemma4:e4b, 이미지 입력 지원)
 *   3) 둘 다 실패하면 추측하지 않고 빈 초안을 돌려준다 → 사용자가 직접 검색해 추가.
 *
 * 공용 LLM 클라이언트(lib/llm/client.ts)는 건드리지 않고, 파서·시크릿 마스킹·Spark 세마포어만 재사용한다.
 * 숫자(칼로리·영양)는 여기서도 절대 받지 않는다. 모델은 음식 코드와 분량만 고르고, 계산은 서버가 한다.
 */
import { getSparkSemaphore, parseLlmJsonContent, redactSecrets } from "../llm/client";
import { RecognizeOut, cleanUnmatched, recognizeSchema, slotFromText, toDraftItems, type MealDraft } from "./ai";
import { catalogWith, findFood, type FoodItem } from "./foods";

export type VisionSource = "spark-vision" | "ollama-vision" | "none";

/** 사진 인식이 안 된 이유 (화면에 그대로 안내) */
export type VisionError = "ollama_unreachable" | "model_missing" | "no_vision" | "timeout" | "bad_output";

export function classifyVisionError(err: unknown): VisionError {
  const msg = err instanceof Error ? `${err.name} ${err.message}` : String(err);
  if (/abort/i.test(msg)) return "timeout";
  if (/fetch failed|ECONNREFUSED|ENOTFOUND|EHOSTUNREACH|connect/i.test(msg)) return "ollama_unreachable";
  if (/http_404|not found|pull/i.test(msg)) return "model_missing";
  if (/vision|image|multimodal|does not support/i.test(msg)) return "no_vision";
  return "bad_output";
}

export interface VisionCheck {
  ok: boolean;
  ollamaUrl: string;
  model: string;
  reachable: boolean;
  version: string | null;
  installed: boolean;
  vision: boolean | null;
  error: VisionError | null;
}

/** Ollama 연결·모델 설치·이미지 지원 여부를 점검한다 (사진은 보내지 않음). */
export async function checkVision(): Promise<VisionCheck> {
  const ollamaUrl = (process.env.OLLAMA_URL ?? DEFAULT_OLLAMA_URL).replace(/\/+$/, "");
  const model = process.env.MEAL_VISION_MODEL ?? process.env.OLLAMA_MODEL ?? DEFAULT_VISION_MODEL;
  const out: VisionCheck = { ok: false, ollamaUrl, model, reachable: false, version: null, installed: false, vision: null, error: null };
  const get = async (path: string, body?: unknown) => {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 4000);
    try {
      const res = await fetch(`${ollamaUrl}${path}`, {
        method: body ? "POST" : "GET",
        headers: body ? { "Content-Type": "application/json" } : undefined,
        body: body ? JSON.stringify(body) : undefined,
        signal: ctl.signal,
      });
      return { status: res.status, json: (await res.json().catch(() => null)) as Record<string, unknown> | null };
    } finally {
      clearTimeout(t);
    }
  };
  try {
    const v = await get("/api/version");
    out.reachable = v.status === 200;
    out.version = typeof v.json?.version === "string" ? v.json.version : null;
  } catch {
    out.error = "ollama_unreachable";
    return out;
  }
  try {
    const show = await get("/api/show", { model });
    out.installed = show.status === 200;
    if (!out.installed) {
      out.error = "model_missing";
      return out;
    }
    const caps = show.json?.capabilities;
    out.vision = Array.isArray(caps) ? caps.includes("vision") : null;
    if (out.vision === false) {
      out.error = "no_vision";
      return out;
    }
  } catch {
    out.error = "ollama_unreachable";
    return out;
  }
  out.ok = true;
  return out;
}

export interface MealPhotoInput {
  buffer: Buffer;
  mime: "image/png" | "image/jpeg" | "image/webp";
  /** 사진과 같이 적은 한 줄 (선택). 분량·끼니 힌트로만 쓴다. */
  hint?: string;
}

export interface VisionConfig {
  sparkBaseUrl?: string;
  sparkApiKey?: string;
  sparkVisionModel?: string;
  ollamaUrl?: string;
  ollamaVisionModel?: string;
  timeoutMs?: number;
}

const DEFAULT_SPARK_BASE_URL = "https://spark-b451.tail93f700.ts.net/v1";
const DEFAULT_OLLAMA_URL = "http://localhost:11434";
const DEFAULT_VISION_MODEL = "gemma4:e4b";
const DEFAULT_VISION_TIMEOUT_MS = 45_000;

function visionSystemPrompt(all: readonly FoodItem[]): string {
  const list = all.map((f) => `${f.code} ${f.name} (1회 ${f.servingG}g)`).join("\n");
  return `너는 식단 기록 앱의 '사진 음식 인식' 모듈이다. 사진에 보이는 음식을 아래 목록에서 고른다.
규칙:
- 아래 목록의 code만 쓸 수 있다. 목록에 없는 음식은 unmatched에 한국어 이름만 적어라.
- 음식이 아닌 사진이거나 잘 안 보이면 items를 비워라. 추측해서 채우지 마라.
- 칼로리·영양 숫자는 절대 출력하지 마라. 숫자는 서버가 계산한다.
- portion은 1회 제공량 기준 0.5, 1, 1.5, 2 중 하나. 그릇·양을 보고 고른다.
- 조금이라도 헷갈리면 sure를 false로.
- 사용자 메모에 아침·점심·저녁·간식이 있으면 slot에, 없으면 null.
- 사람의 몸이나 외모에 대해서는 아무 말도 하지 마라.
목록:
${list}`;
}

function userText(hint?: string): string {
  const h = hint?.trim();
  return h ? `이 사진 속 음식을 골라 줘. 사용자 메모: ${h.slice(0, 200)}` : "이 사진 속 음식을 골라 줘.";
}

function validateDraft(raw: unknown, extra: readonly FoodItem[], hint?: string): Omit<MealDraft, "source"> {
  const v = RecognizeOut.parse(raw);
  const seen = new Set<string>();
  const known = v.items
    .filter((i) => findFood(i.code, extra))
    .filter((i) => (seen.has(i.code) ? false : (seen.add(i.code), true)))
    // 사진 인식은 항상 '확인 필요'로 넘긴다 — 사용자가 분량을 한 번 더 확인하게.
    .map((i) => ({ code: i.code, portion: i.portion, sure: false }));
  if (known.length !== v.items.length && known.length === 0) throw new Error("vision_unknown_codes");
  const items = toDraftItems(known, extra);
  return { slot: v.slot ?? (hint ? slotFromText(hint) : null), items, unmatched: cleanUnmatched(v.unmatched, items) };
}

async function postJson(url: string, body: unknown, headers: Record<string, string>, timeoutMs: number) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (!res.ok) {
      const t = await res.text().catch(() => "");
      throw new Error(`http_${res.status}: ${t.slice(0, 200)}`);
    }
    return (await res.json()) as unknown;
  } finally {
    clearTimeout(timer);
  }
}

/** OpenAI 호환 Spark에 이미지 파트를 붙여 보낸다. */
export async function requestSparkVision(
  input: MealPhotoInput,
  all: readonly FoodItem[],
  cfg: Required<Pick<VisionConfig, "sparkBaseUrl" | "sparkApiKey" | "sparkVisionModel">> & { timeoutMs: number }
): Promise<unknown> {
  const dataUrl = `data:${input.mime};base64,${input.buffer.toString("base64")}`;
  const payload = (await postJson(
    `${cfg.sparkBaseUrl.replace(/\/+$/, "")}/chat/completions`,
    {
      model: cfg.sparkVisionModel,
      messages: [
        { role: "system", content: visionSystemPrompt(all) },
        {
          role: "user",
          content: [
            { type: "image_url", image_url: { url: dataUrl } },
            { type: "text", text: userText(input.hint) },
          ],
        },
      ],
      temperature: 0.1,
      max_tokens: 600,
      chat_template_kwargs: { enable_thinking: false },
      response_format: {
        type: "json_schema",
        json_schema: { name: "meal_photo", strict: true, schema: recognizeSchema(all.map((f) => f.code)) },
      },
    },
    { Authorization: `Bearer ${cfg.sparkApiKey}` },
    cfg.timeoutMs
  )) as { choices?: { message?: { content?: unknown } }[] };
  return parseLlmJsonContent(payload.choices?.[0]?.message?.content);
}

/** Ollama /api/chat 의 images 필드(base64)로 보낸다. 이미지가 텍스트보다 앞에 오도록 한 메시지에 넣는다. */
export async function requestOllamaVision(
  input: MealPhotoInput,
  all: readonly FoodItem[],
  cfg: { ollamaUrl: string; ollamaVisionModel: string; timeoutMs: number }
): Promise<unknown> {
  const payload = (await postJson(
    `${cfg.ollamaUrl.replace(/\/+$/, "")}/api/chat`,
    {
      model: cfg.ollamaVisionModel,
      messages: [
        { role: "system", content: visionSystemPrompt(all) },
        { role: "user", content: userText(input.hint), images: [input.buffer.toString("base64")] },
      ],
      stream: false,
      think: false,
      format: recognizeSchema(all.map((f) => f.code)),
      options: { temperature: 0.1 },
    },
    {},
    cfg.timeoutMs
  )) as { message?: { content?: unknown } };
  return parseLlmJsonContent(payload.message?.content);
}

export async function recognizeMealPhoto(
  input: MealPhotoInput,
  config: VisionConfig = {},
  extra: readonly FoodItem[] = []
): Promise<MealDraft & { visionSource: VisionSource; visionError: VisionError | null; latencyMs: number }> {
  const all = catalogWith(extra);
  const started = Date.now();
  const timeoutMs = config.timeoutMs ?? (Number(process.env.MEAL_VISION_TIMEOUT_MS) || DEFAULT_VISION_TIMEOUT_MS);
  const sparkApiKey = (config.sparkApiKey ?? process.env.LLM_API_KEY ?? "").trim();
  const sparkVisionModel = (config.sparkVisionModel ?? process.env.MEAL_VISION_SPARK_MODEL ?? "").trim();
  const sparkBaseUrl = config.sparkBaseUrl ?? process.env.LLM_BASE_URL ?? DEFAULT_SPARK_BASE_URL;
  const ollamaUrl = config.ollamaUrl ?? process.env.OLLAMA_URL ?? DEFAULT_OLLAMA_URL;
  const ollamaVisionModel =
    config.ollamaVisionModel ?? process.env.MEAL_VISION_MODEL ?? process.env.OLLAMA_MODEL ?? DEFAULT_VISION_MODEL;

  let lastError: VisionError = "ollama_unreachable";
  if (sparkApiKey && sparkVisionModel) {
    const sem = getSparkSemaphore();
    try {
      await sem.acquire(timeoutMs);
      try {
        const raw = await requestSparkVision(input, all, { sparkBaseUrl, sparkApiKey, sparkVisionModel, timeoutMs });
        const d = validateDraft(raw, extra, input.hint);
        return { ...d, source: "spark-qwen", visionSource: "spark-vision", visionError: null, latencyMs: Date.now() - started };
      } finally {
        sem.release();
      }
    } catch (err) {
      console.warn("[MealVision] Spark failed, trying Ollama:", redactSecrets(err instanceof Error ? err.message : String(err), [sparkApiKey]));
    }
  }

  try {
    const raw = await requestOllamaVision(input, all, { ollamaUrl, ollamaVisionModel, timeoutMs });
    const d = validateDraft(raw, extra, input.hint);
    return { ...d, source: "ollama", visionSource: "ollama-vision", visionError: null, latencyMs: Date.now() - started };
  } catch (err) {
    lastError = classifyVisionError(err);
    console.warn("[MealVision] Ollama vision failed:", redactSecrets(err instanceof Error ? err.message : String(err), [sparkApiKey]));
  }

  return {
    slot: input.hint ? slotFromText(input.hint) : null,
    items: [],
    unmatched: [],
    source: "none",
    visionSource: "none",
    visionError: lastError,
    latencyMs: Date.now() - started,
  };
}
