export type LlmKind = "chat" | "plan" | "reading";
export type LlmSource = "spark-qwen" | "raon" | "ollama" | "template";

export interface ChatTurn {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface LlmCallConfig {
  sparkBaseUrl?: string;
  sparkApiKey?: string;
  sparkModel?: string;
  ollamaUrl?: string;
  ollamaModel?: string;
  timeoutMs?: number;
  ollamaTimeoutMs?: number;
  temperature?: number;
  maxTokens?: number;
  skipSpark?: boolean;
  /** OpenAI-compatible local server (Raon llama-server). Enabled only when set here or via LOCAL_LLM_BASE_URL. */
  localBaseUrl?: string;
  localModel?: string;
  skipLocal?: boolean;
  /** Skip the Ollama text tier (also via LLM_SKIP_OLLAMA=1). */
  skipOllama?: boolean;
  /** Enable reasoning/thinking tokens for local Raon (also via LOCAL_LLM_THINKING=1). */
  enableThinking?: boolean;
}

export interface CallLlmJsonOptions<T> {
  kind: LlmKind;
  system: string;
  messages: ChatTurn[];
  schema: Record<string, unknown>;
  fallback: () => T;
  validate?: (raw: unknown) => T;
  config?: LlmCallConfig;
}

export interface CallLlmJsonResult<T> {
  data: T;
  source: LlmSource;
  latencyMs: number;
}

const DEFAULT_OLLAMA_URL = "http://localhost:11434";
const DEFAULT_OLLAMA_MODEL = "gemma4:e4b";
const DEFAULT_LOCAL_MODEL = "Raon-1-nano";

const DEFAULT_TIMEOUTS_MS: Record<LlmKind, number> = {
  chat: 10_000,
  plan: 25_000,
  reading: 25_000,
};

interface Waiter {
  resolve: () => void;
  reject: (err: Error) => void;
  timer?: ReturnType<typeof setTimeout>;
  settled: boolean;
}

/**
 * In-process cap for local inference jobs.
 */
export class AsyncSemaphore {
  private readonly maxConcurrent: number;
  private active = 0;
  private readonly queue: Waiter[] = [];

  constructor(maxConcurrent: number) {
    this.maxConcurrent = Math.max(1, maxConcurrent);
  }

  acquire(timeoutMs?: number): Promise<void> {
    if (this.active < this.maxConcurrent) {
      this.active += 1;
      return Promise.resolve();
    }

    return new Promise<void>((resolve, reject) => {
      const waiter: Waiter = {
        resolve: () => {
          if (waiter.settled) return;
          waiter.settled = true;
          if (waiter.timer) clearTimeout(waiter.timer);
          this.active += 1;
          resolve();
        },
        reject: (err: Error) => {
          if (waiter.settled) return;
          waiter.settled = true;
          if (waiter.timer) clearTimeout(waiter.timer);
          reject(err);
        },
        settled: false,
      };

      if (typeof timeoutMs === "number" && timeoutMs > 0) {
        waiter.timer = setTimeout(() => {
          const idx = this.queue.indexOf(waiter);
          if (idx !== -1) this.queue.splice(idx, 1);
          waiter.reject(new Error("local_semaphore_timeout"));
        }, timeoutMs);
      }

      this.queue.push(waiter);
    });
  }

  release(): void {
    this.active = Math.max(0, this.active - 1);
    while (this.queue.length > 0 && this.active < this.maxConcurrent) {
      const next = this.queue.shift();
      if (next && !next.settled) {
        next.resolve();
        break;
      }
    }
  }

  get inFlight(): number {
    return this.active;
  }
}

const globalForLlm = globalThis as unknown as {
  __respecLocalSemaphore?: AsyncSemaphore;
};

export function getLocalSemaphore(): AsyncSemaphore {
  if (!globalForLlm.__respecLocalSemaphore) {
    globalForLlm.__respecLocalSemaphore = new AsyncSemaphore(2);
  }
  return globalForLlm.__respecLocalSemaphore;
}

/**
 * Redacts API keys and Bearer/sk- tokens from strings before logging or throwing.
 */
export function redactSecrets(
  input: string,
  knownSecrets: (string | undefined)[] = []
): string {
  if (!input) return "";
  let out = input;

  const candidates = new Set<string>();
  for (const s of [...knownSecrets, process.env.LLM_API_KEY]) {
    if (typeof s === "string" && s.trim().length >= 4) {
      candidates.add(s.trim());
    }
  }

  for (const secret of candidates) {
    out = out.split(secret).join("[REDACTED]");
  }

  out = out.replace(/Bearer\s+[A-Za-z0-9._~+/-]+=*/gi, "Bearer [REDACTED]");
  out = out.replace(/\bsk-[A-Za-z0-9._-]{4,}\b/g, "[REDACTED]");
  return out;
}

function toRedactedError(
  err: unknown,
  knownSecrets: (string | undefined)[]
): Error {
  const raw = err instanceof Error ? err.message : String(err);
  return new Error(redactSecrets(raw, knownSecrets));
}

function readTimeoutMs(kind: LlmKind, override?: number): number {
  if (typeof override === "number" && override > 0) {
    return override;
  }
  const envRaw =
    kind === "chat"
      ? process.env.LLM_CHAT_TIMEOUT_MS
      : process.env.LLM_PLAN_TIMEOUT_MS;
  const parsed = envRaw ? Number(envRaw) : NaN;
  if (Number.isFinite(parsed) && parsed > 0) {
    return parsed;
  }
  return DEFAULT_TIMEOUTS_MS[kind];
}

function extractBalancedJson(text: string): string | null {
  const start = text.indexOf("{");
  if (start === -1) return null;

  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === "\\") {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
    } else if (ch === "{") {
      depth += 1;
    } else if (ch === "}") {
      depth -= 1;
      if (depth === 0) {
        return text.slice(start, i + 1);
      }
    }
  }

  return null;
}

/**
 * Parses JSON output cleanly even if wrapped in <think> tags or markdown code fences.
 */
export function parseLlmJsonContent(content: unknown): unknown {
  let raw = "";
  if (typeof content === "string") {
    raw = content;
  } else if (Array.isArray(content)) {
    raw = content
      .map((part) =>
        typeof part === "object" &&
        part !== null &&
        "text" in part &&
        typeof (part as { text?: unknown }).text === "string"
          ? (part as { text: string }).text
          : ""
      )
      .join("\n");
  }

  const withoutThink = raw.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
  const withoutFence = withoutThink
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  try {
    return JSON.parse(withoutFence);
  } catch {
    const balanced = extractBalancedJson(withoutFence);
    if (!balanced) {
      throw new Error("llm_invalid_json");
    }
    return JSON.parse(balanced);
  }
}

export interface SparkRequestParams {
  baseUrl: string;
  apiKey: string;
  /** Local llama-server needs no auth header; Spark always sends one. */
  omitAuth?: boolean;
  model: string;
  system: string;
  messages: ChatTurn[];
  schema: Record<string, unknown>;
  schemaName?: string;
  timeoutMs: number;
  temperature?: number;
  maxTokens?: number;
  enableThinking?: boolean;
}

/**
 * Calls the OpenAI-compatible DGX Spark endpoint with enable_thinking: false
 * and redacts any API key or token from thrown errors.
 */
export async function requestSparkJson(
  params: SparkRequestParams
): Promise<unknown> {
  const apiKey = params.apiKey.trim();
  if (!apiKey) {
    throw new Error("spark_api_key_missing");
  }

  const endpoint = `${params.baseUrl.replace(/\/+$/, "")}/chat/completions`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), params.timeoutMs);

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: params.omitAuth
        ? { "Content-Type": "application/json" }
        : {
            "Content-Type": "application/json",
            Authorization: `Bearer ${apiKey}`,
          },
      body: JSON.stringify({
        model: params.model,
        messages: [{ role: "system", content: params.system }, ...params.messages],
        temperature: params.temperature ?? 0.25,
        max_tokens: params.maxTokens ?? 900,
        chat_template_kwargs: { enable_thinking: params.enableThinking ?? false },
        response_format: {
          type: "json_schema",
          json_schema: {
            name: params.schemaName ?? "structured_response",
            strict: true,
            schema: params.schema,
          },
        },
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      const errBody = await response.text().catch(() => "");
      throw new Error(
        redactSecrets(
          `spark_http_${response.status}: ${errBody.slice(0, 200)}`,
          [apiKey]
        )
      );
    }

    const payload = (await response.json()) as {
      choices?: { message?: { content?: unknown } }[];
    };
    const content = payload.choices?.[0]?.message?.content;
    return parseLlmJsonContent(content);
  } catch (err) {
    throw toRedactedError(err, [apiKey]);
  } finally {
    clearTimeout(timer);
  }
}

export interface OllamaRequestParams {
  ollamaUrl: string;
  model: string;
  system: string;
  messages: ChatTurn[];
  schema: Record<string, unknown>;
  timeoutMs: number;
  temperature?: number;
}

/**
 * Calls local Ollama /api/chat with think: false and JSON schema format.
 */
export async function requestOllamaJson(
  params: OllamaRequestParams
): Promise<unknown> {
  const endpoint = `${params.ollamaUrl.replace(/\/+$/, "")}/api/chat`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), params.timeoutMs);

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: params.model,
        messages: [{ role: "system", content: params.system }, ...params.messages],
        stream: false,
        think: false,
        format: params.schema,
        options: {
          temperature: params.temperature ?? 0.25,
        },
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      const errBody = await response.text().catch(() => "");
      throw new Error(
        redactSecrets(`ollama_http_${response.status}: ${errBody.slice(0, 200)}`)
      );
    }

    const payload = (await response.json()) as {
      message?: { content?: unknown };
    };
    return parseLlmJsonContent(payload.message?.content);
  } catch (err) {
    throw toRedactedError(err, []);
  } finally {
    clearTimeout(timer);
  }
}

/** Local text generation only. Remote Spark configuration is ignored. */
export async function callLlmJson<T>(opts: CallLlmJsonOptions<T>): Promise<CallLlmJsonResult<T>> {
  const startedAt = Date.now();
  const enableThinking = opts.config?.enableThinking ?? process.env.LOCAL_LLM_THINKING === "1";
  const baseTimeoutMs = readTimeoutMs(opts.kind, opts.config?.timeoutMs);
  const timeoutMs =
    enableThinking && opts.kind === "chat" && !opts.config?.timeoutMs && !process.env.LLM_CHAT_TIMEOUT_MS
      ? Math.max(baseTimeoutMs, 20_000)
      : baseTimeoutMs;
  const localBaseUrl = opts.config?.skipLocal ? "" : (opts.config?.localBaseUrl ?? process.env.LOCAL_LLM_BASE_URL ?? "").trim();
  const skipOllama = opts.config?.skipOllama ?? process.env.LLM_SKIP_OLLAMA === "1";
  const ollamaUrl = opts.config?.ollamaUrl ?? process.env.OLLAMA_URL ?? DEFAULT_OLLAMA_URL;
  const temperature = opts.config?.temperature ?? 0.1;
  const semaphore = getLocalSemaphore();
  let acquired = false;
  // One job has one bounded generation. A failed Raon request goes straight to its template.
  try {
    const endpoint = localBaseUrl || (!skipOllama ? ollamaUrl : "");
    if (endpoint) {
      const host = new URL(endpoint).hostname;
      if (!["localhost", "127.0.0.1", "[::1]"].includes(host)) throw new Error("local_llm_endpoint_required");
      await semaphore.acquire(timeoutMs);
      acquired = true;
      const remaining = Math.max(1, timeoutMs - (Date.now() - startedAt));
      const defaultMaxTokens = enableThinking
        ? opts.kind === "chat" ? 1024 : 1536
        : opts.kind === "chat" ? 256 : 600;
      const raw = localBaseUrl
        ? await requestSparkJson({ baseUrl: localBaseUrl, apiKey: "local", omitAuth: true,
          model: opts.config?.localModel ?? process.env.LOCAL_LLM_MODEL ?? DEFAULT_LOCAL_MODEL,
          system: opts.system, messages: opts.messages, schema: opts.schema, schemaName: `${opts.kind}_response`,
          timeoutMs: remaining, temperature: Math.min(temperature, 0.2),
          maxTokens: opts.config?.maxTokens ?? defaultMaxTokens,
          enableThinking })
        : await requestOllamaJson({ ollamaUrl, model: opts.config?.ollamaModel ?? process.env.OLLAMA_MODEL ?? DEFAULT_OLLAMA_MODEL,
          system: opts.system, messages: opts.messages, schema: opts.schema, timeoutMs: Math.min(remaining, opts.config?.ollamaTimeoutMs ?? remaining), temperature });
      return { data: opts.validate ? opts.validate(raw) : raw as T, source: localBaseUrl ? "raon" : "ollama", latencyMs: Date.now() - startedAt };
    }
  } catch (error) {
    console.warn(`[LLM] local ${opts.kind} failed; using template:`, redactSecrets(error instanceof Error ? error.message : String(error), [opts.config?.sparkApiKey, process.env.LLM_API_KEY]));
  } finally { if (acquired) semaphore.release(); }
  return { data: opts.fallback(), source: "template", latencyMs: Date.now() - startedAt };
}
