import { BoundedSemaphore, WORKFRAME_TUNING } from "./correctness.mjs";
import { estimateTokens, packCompactContext, SemanticTtlCache, TokenMeter } from "./token-optimizer.mjs";
import { isLoopbackHost } from "./safety-netguard.mjs";

export const FORBIDDEN_LLM_FIELDS = new Set([
  "points",
  "xp",
  "coin",
  "coins",
  "reward",
  "rewardGranted",
  "completed",
  "verified",
  "autoAddRoutine",
  "ledgerId",
  "directAnswer",
  "finalAnswer",
]);

export function redactSecrets(text) {
  return String(text ?? "")
    .replace(/(sk-[a-zA-Z0-9_-]{8,}|AIza[a-zA-Z0-9_-]{12,}|Bearer\s+[a-zA-Z0-9._-]{8,})/g, "[REDACTED]")
    .replace(/(api[_-]?key\s*[:=]\s*)[^\s,"']+/gi, "$1[REDACTED]");
}

export function extractBalancedJson(raw) {
  const cleaned = String(raw ?? "")
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .replace(/```(?:json)?/gi, "")
    .replace(/```/g, "")
    .trim();
  const start = cleaned.indexOf("{");
  if (start < 0) return null;
  let depth = 0;
  let inStr = false;
  let escaped = false;
  for (let i = start; i < cleaned.length; i += 1) {
    const ch = cleaned[i];
    if (inStr) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') inStr = true;
    else if (ch === "{") depth += 1;
    else if (ch === "}") {
      depth -= 1;
      if (depth === 0) {
        try {
          return JSON.parse(cleaned.slice(start, i + 1));
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

export function hasForbiddenFields(obj) {
  if (!obj || typeof obj !== "object") return false;
  for (const [k, v] of Object.entries(obj)) {
    if (FORBIDDEN_LLM_FIELDS.has(k)) return true;
    if (v && typeof v === "object" && hasForbiddenFields(v)) return true;
  }
  return false;
}

/**
 * 3-tier bounded LLM router:
 * - Tier 1: GPU (disabled unless explicitly configured)
 * - Tier 2: Local loopback Ollama (think: false, tight num_predict, 1 attempt, hard AbortController timeout)
 * - Tier 3: Deterministic Template (0 tokens, always succeeds)
 */
export function createTieredLlmRouter({
  ollamaUrl = process.env.OLLAMA_URL ?? "http://127.0.0.1:11434",
  ollamaModel = process.env.OLLAMA_MODEL ?? "",
  timeoutMs = WORKFRAME_TUNING.LLM_TIMEOUT_MS,
  maxOutputTokens = 140,
  maxConcurrent = 2,
  cache = new SemanticTtlCache(),
  meter = new TokenMeter(),
  fetchImpl = globalThis.fetch,
} = {}) {
  const state = {
    ollamaUrl,
    ollamaModel,
    timeoutMs,
    maxOutputTokens,
    gpuConfigured: false,
  };
  const semaphore = new BoundedSemaphore(maxConcurrent, WORKFRAME_TUNING.SEMAPHORE_ACQUIRE_TIMEOUT_MS);

  function getConfig() {
    return { ...state };
  }

  function configure({ ollamaModel: model, timeoutMs: tMs, maxOutputTokens: maxTok } = {}) {
    if (typeof model === "string") state.ollamaModel = model.trim();
    if (Number.isFinite(Number(tMs)) && Number(tMs) >= 500 && Number(tMs) <= 60_000) {
      state.timeoutMs = Number(tMs);
    }
    if (Number.isFinite(Number(maxTok)) && Number(maxTok) >= 32 && Number(maxTok) <= 512) {
      state.maxOutputTokens = Number(maxTok);
    }
    return getConfig();
  }

  async function probeOllama() {
    let parsed;
    try {
      parsed = new URL(state.ollamaUrl);
    } catch {
      return { reachable: false, models: [], model: state.ollamaModel || null };
    }
    if (!isLoopbackHost(parsed.hostname)) {
      return { reachable: false, models: [], model: null, reason: "non_loopback_blocked" };
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), WORKFRAME_TUNING.LOCAL_PROBE_TIMEOUT_MS);
    try {
      const res = await fetchImpl(`${parsed.origin}/api/tags`, { signal: controller.signal });
      if (!res.ok) return { reachable: false, models: [], model: state.ollamaModel || null };
      const data = await res.json();
      const models = Array.isArray(data?.models) ? data.models.map((m) => m.name).filter(Boolean) : [];
      return { reachable: true, models, model: state.ollamaModel || null };
    } catch {
      return { reachable: false, models: [], model: state.ollamaModel || null };
    } finally {
      clearTimeout(timer);
    }
  }

  async function generateStructured({
    task,
    systemPrompt,
    userMessage,
    facts = {},
    jsonSchema = null,
    validate = (x) => x,
    fallback,
    cacheable = true,
  }) {
    const startMs = Date.now();
    const compactFacts = packCompactContext(facts);
    const cacheKey = cacheable
      ? cache.makeKey({ task, normalizedInput: userMessage, factDigest: compactFacts })
      : null;

    if (cacheKey) {
      const cached = cache.get(cacheKey);
      if (cached) {
        meter.record({ layer: "l1_cache", task, promptTokens: 0, outputTokens: 0, latencyMs: Date.now() - startMs });
        return { source: "cache", data: cached, latencyMs: Date.now() - startMs, tokens: 0 };
      }
    }

    // If no local Ollama model selected or non-loopback URL -> deterministic template immediately (0 tokens).
    let parsedUrl = null;
    try {
      parsedUrl = new URL(state.ollamaUrl);
    } catch {
      parsedUrl = null;
    }
    if (!state.ollamaModel || !parsedUrl || !isLoopbackHost(parsedUrl.hostname)) {
      const data = fallback();
      meter.record({ layer: "l3_template", task, promptTokens: 0, outputTokens: 0, latencyMs: Date.now() - startMs });
      return { source: "template", data, latencyMs: Date.now() - startMs, tokens: 0 };
    }

    const promptText = `${systemPrompt}\n[FACTS] ${compactFacts}\n[USER] ${userMessage}`;
    const promptTokens = estimateTokens(promptText);

    try {
      const rawReply = await semaphore.run(async () => {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), state.timeoutMs);
        try {
          const res = await fetchImpl(`${parsedUrl.origin}/api/chat`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            signal: controller.signal,
            body: JSON.stringify({
              model: state.ollamaModel,
              stream: false,
              think: false,
              format: jsonSchema ?? "json",
              options: {
                temperature: 0.2,
                num_predict: state.maxOutputTokens,
              },
              messages: [
                { role: "system", content: `${systemPrompt}\n[FACTS] ${compactFacts}` },
                { role: "user", content: userMessage },
              ],
            }),
          });
          if (!res.ok) throw new Error(`HTTP_${res.status}`);
          const payload = await res.json();
          return payload?.message?.content ?? payload?.response ?? "";
        } finally {
          clearTimeout(timer);
        }
      }, WORKFRAME_TUNING.SEMAPHORE_ACQUIRE_TIMEOUT_MS);

      const parsed = extractBalancedJson(rawReply);
      if (!parsed || hasForbiddenFields(parsed)) {
        throw new Error("INVALID_OR_FORBIDDEN_LLM_JSON");
      }
      const validated = validate(parsed);
      const outputTokens = estimateTokens(rawReply);
      const latencyMs = Date.now() - startMs;
      meter.record({ layer: "l2_compact_llm", task, promptTokens, outputTokens, latencyMs });
      if (cacheKey) cache.set(cacheKey, validated);
      return { source: "ollama", data: validated, latencyMs, tokens: promptTokens + outputTokens };
    } catch {
      // Zero hidden retries: fall back to deterministic template immediately (Liveness).
      const data = fallback();
      const latencyMs = Date.now() - startMs;
      meter.record({ layer: "l3_template", task, promptTokens: 0, outputTokens: 0, latencyMs });
      return { source: "template", data, latencyMs, tokens: 0 };
    }
  }

  function recordDeterministic(task, latencyMs = 0) {
    meter.record({ layer: "l0_deterministic", task, promptTokens: 0, outputTokens: 0, latencyMs });
  }

  return {
    getConfig,
    configure,
    probeOllama,
    generateStructured,
    recordDeterministic,
    meter,
    cache,
  };
}
