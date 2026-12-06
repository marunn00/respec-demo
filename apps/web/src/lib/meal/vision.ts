/** Local Ollama vision only; failure returns a manual-entry draft without guessing nutrition. */
import { parseLlmJsonContent, redactSecrets } from "../llm/client";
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
  const ollamaUrl = config.ollamaUrl ?? process.env.OLLAMA_URL ?? DEFAULT_OLLAMA_URL;
  const ollamaVisionModel =
    config.ollamaVisionModel ?? process.env.MEAL_VISION_MODEL ?? process.env.OLLAMA_MODEL ?? DEFAULT_VISION_MODEL;

  let lastError: VisionError = "ollama_unreachable";
  try {
    const raw = await requestOllamaVision(input, all, { ollamaUrl, ollamaVisionModel, timeoutMs });
    const d = validateDraft(raw, extra, input.hint);
    return { ...d, source: "ollama", visionSource: "ollama-vision", visionError: null, latencyMs: Date.now() - started };
  } catch (err) {
    lastError = classifyVisionError(err);
    console.warn("[MealVision] Ollama vision failed:", redactSecrets(err instanceof Error ? err.message : String(err), [config.sparkApiKey, process.env.LLM_API_KEY]));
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
