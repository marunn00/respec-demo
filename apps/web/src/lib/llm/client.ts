export type LlmKind = "chat" | "plan" | "reading";
export type LlmSource = "spark-qwen" | "ollama" | "template";

export interface ChatTurn {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface LlmCallConfig {
  sparkBaseUrl?: string;
  sparkApiKey?: string;
  sparkModel?: string;
  ollamaUrl?: string;
  ollamaApiKey?: string;
  ollamaModel?: string;
  timeoutMs?: number;
  ollamaTimeoutMs?: number;
  temperature?: number;
  maxTokens?: number;
  skipSpark?: boolean;
}

export interface LlmRuntimeStatus {
  sparkConfigured: boolean;
  sparkModel: string;
  ollamaHost: string;
  ollamaModel: string;
  ollamaLocation: "external_server" | "local_loopback";
  ollamaAuthConfigured: boolean;
}

/**
 * Returns safe, secret-free LLM endpoint metadata for diagnostics and UI status badges.
 */
export function getLlmRuntimeStatus(): LlmRuntimeStatus {
  const ollamaUrl = (process.env.OLLAMA_URL ?? DEFAULT_OLLAMA_URL).trim();
  let ollamaHost = ollamaUrl;
  let ollamaLocation: "external_server" | "local_loopback" = "external_server";
  try {
    const parsed = new URL(ollamaUrl);
    ollamaHost = `${parsed.protocol}//${parsed.host}`;
    const host = parsed.hostname.toLowerCase();
    if (host === "localhost" || host === "127.0.0.1" || host === "::1") {
      ollamaLocation = "local_loopback";
    }
  } catch {
    ollamaLocation = "local_loopback";
  }

  return {
    sparkConfigured: Boolean((process.env.LLM_API_KEY ?? "").trim()),
    sparkModel: (process.env.LLM_MODEL ?? DEFAULT_SPARK_MODEL).trim(),
    ollamaHost,
    ollamaModel: (process.env.OLLAMA_MODEL ?? DEFAULT_OLLAMA_MODEL).trim(),
    ollamaLocation,
    ollamaAuthConfigured: Boolean((process.env.OLLAMA_API_KEY ?? "").trim()),
  };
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

const DEFAULT_SPARK_BASE_URL = "https://spark-b451.tail93f700.ts.net/v1";
const DEFAULT_SPARK_MODEL = "qwen3.8-27b";
const DEFAULT_OLLAMA_URL = "http://localhost:11434";
const DEFAULT_OLLAMA_MODEL = "gemma4:e4b";
const SPARK_MAX_CONCURRENT = 2;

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
 * In-process async semaphore capping concurrent in-flight requests to DGX Spark.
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
          waiter.reject(new Error("spark_semaphore_timeout"));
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
  __respecSparkSemaphore?: AsyncSemaphore;
};

export function getSparkSemaphore(): AsyncSemaphore {
  if (!globalForLlm.__respecSparkSemaphore) {
    globalForLlm.__respecSparkSemaphore = new AsyncSemaphore(
      SPARK_MAX_CONCURRENT
    );
  }
  return globalForLlm.__respecSparkSemaphore;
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
  for (const s of [...knownSecrets, process.env.LLM_API_KEY, process.env.OLLAMA_API_KEY]) {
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
  model: string;
  system: string;
  messages: ChatTurn[];
  schema: Record<string, unknown>;
  schemaName?: string;
  timeoutMs: number;
  temperature?: number;
  maxTokens?: number;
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
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: params.model,
        messages: [{ role: "system", content: params.system }, ...params.messages],
        temperature: params.temperature ?? 0.25,
        max_tokens: params.maxTokens ?? 900,
        chat_template_kwargs: { enable_thinking: false },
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
  apiKey?: string;
  model: string;
  system: string;
  messages: ChatTurn[];
  schema: Record<string, unknown>;
  timeoutMs: number;
  temperature?: number;
}

/**
 * Calls configured Ollama /api/chat (external server or local) with think: false and JSON schema format.
 */
export async function requestOllamaJson(
  params: OllamaRequestParams
): Promise<unknown> {
  const endpoint = `${params.ollamaUrl.replace(/\/+$/, "")}/api/chat`;
  const apiKey = params.apiKey?.trim() ?? "";
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), params.timeoutMs);

  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
  }

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers,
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
        redactSecrets(`ollama_http_${response.status}: ${errBody.slice(0, 200)}`, [apiKey])
      );
    }

    const payload = (await response.json()) as {
      message?: { content?: unknown };
    };
    return parseLlmJsonContent(payload.message?.content);
  } catch (err) {
    throw toRedactedError(err, [apiKey]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Calls primary Spark LLM (capped at 2 concurrent calls via semaphore),
 * falls back to local Ollama on error/timeout/429/missing key, and finally
 * falls back to a deterministic template without leaking secrets or throwing.
 */
export async function callLlmJson<T>(
  opts: CallLlmJsonOptions<T>
): Promise<CallLlmJsonResult<T>> {
  const startedAt = Date.now();
  const timeoutMs = readTimeoutMs(opts.kind, opts.config?.timeoutMs);
  const sparkBaseUrl =
    opts.config?.sparkBaseUrl ??
    process.env.LLM_BASE_URL ??
    DEFAULT_SPARK_BASE_URL;
  const sparkApiKey =
    opts.config?.sparkApiKey ?? process.env.LLM_API_KEY ?? "";
  const sparkModel =
    opts.config?.sparkModel ?? process.env.LLM_MODEL ?? DEFAULT_SPARK_MODEL;
  const ollamaUrl =
    opts.config?.ollamaUrl ?? process.env.OLLAMA_URL ?? DEFAULT_OLLAMA_URL;
  const ollamaApiKey =
    opts.config?.ollamaApiKey ?? process.env.OLLAMA_API_KEY ?? "";
  const ollamaModel =
    opts.config?.ollamaModel ?? process.env.OLLAMA_MODEL ?? DEFAULT_OLLAMA_MODEL;
  const temperature = opts.config?.temperature ?? (opts.kind === "plan" ? 0.2 : 0.3);
  const maxTokens = opts.config?.maxTokens ?? (opts.kind === "chat" ? 512 : 1200);

  if (!opts.config?.skipSpark && sparkApiKey.trim().length > 0) {
    const semaphore = getSparkSemaphore();
    const deadline = Date.now() + timeoutMs;
    try {
      await semaphore.acquire(timeoutMs);
      try {
        const remainingMs = Math.max(10, deadline - Date.now());
        const raw = await requestSparkJson({
          baseUrl: sparkBaseUrl,
          apiKey: sparkApiKey,
          model: sparkModel,
          system: opts.system,
          messages: opts.messages,
          schema: opts.schema,
          schemaName: `${opts.kind}_response`,
          timeoutMs: remainingMs,
          temperature,
          maxTokens,
        });
        const data = opts.validate ? opts.validate(raw) : (raw as T);
        return {
          data,
          source: "spark-qwen",
          latencyMs: Date.now() - startedAt,
        };
      } finally {
        semaphore.release();
      }
    } catch (err) {
      const safeMsg = redactSecrets(
        err instanceof Error ? err.message : String(err),
        [sparkApiKey]
      );
      console.warn(`[LLM] Spark failed (${opts.kind}), trying Ollama:`, safeMsg);
    }
  }

  try {
    const ollamaTimeoutMs = opts.config?.ollamaTimeoutMs ?? timeoutMs;
    const raw = await requestOllamaJson({
      ollamaUrl,
      apiKey: ollamaApiKey,
      model: ollamaModel,
      system: opts.system,
      messages: opts.messages,
      schema: opts.schema,
      timeoutMs: ollamaTimeoutMs,
      temperature,
    });
    const data = opts.validate ? opts.validate(raw) : (raw as T);
    return {
      data,
      source: "ollama",
      latencyMs: Date.now() - startedAt,
    };
  } catch (err) {
    const safeMsg = redactSecrets(
      err instanceof Error ? err.message : String(err),
      [sparkApiKey]
    );
    console.warn(`[LLM] Ollama failed (${opts.kind}), using template:`, safeMsg);
  }

  return {
    data: opts.fallback(),
    source: "template",
    latencyMs: Date.now() - startedAt,
  };
}
