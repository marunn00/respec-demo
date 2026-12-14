import { sha256Hex } from "./correctness.mjs";

/**
 * Deterministic token estimator calibrated for Korean + JSON + ASCII payloads.
 */
export function estimateTokens(input) {
  if (!input) return 0;
  const text = typeof input === "string" ? input : JSON.stringify(input);
  let hangul = 0;
  let ascii = 0;
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (code >= 0xac00 && code <= 0xd7a3) hangul += 1;
    else ascii += 1;
  }
  return Math.max(1, Math.ceil(hangul * 0.65 + ascii * 0.25));
}

/**
 * Packs only verified server facts into compact key=value lines (never internal DB IDs or full logs).
 */
export function packCompactContext(facts = {}, maxChars = 420) {
  const parts = [];
  for (const [key, val] of Object.entries(facts)) {
    if (val === undefined || val === null || val === "") continue;
    if (/id$/i.test(key) && key !== "candidateId") continue;
    const rendered = typeof val === "object" ? JSON.stringify(val) : String(val);
    parts.push(`${key}=${rendered}`);
  }
  const joined = parts.join(" | ");
  return joined.length <= maxChars ? joined : `${joined.slice(0, maxChars - 1)}…`;
}

/**
 * Bounded TTL + LRU cache for normalized L1 prompt responses (0 tokens on cache hit).
 */
export class SemanticTtlCache {
  constructor({ maxEntries = 200, ttlMs = 15 * 60_000, nowMs = () => Date.now() } = {}) {
    this.maxEntries = maxEntries;
    this.ttlMs = ttlMs;
    this.nowMs = nowMs;
    this._map = new Map();
  }

  makeKey({ task, normalizedInput, factDigest }) {
    const norm = String(normalizedInput ?? "")
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .trim();
    return sha256Hex({ task, norm, factDigest: factDigest ?? "" });
  }

  get(key) {
    const entry = this._map.get(key);
    if (!entry) return null;
    if (this.nowMs() > entry.expiresAt) {
      this._map.delete(key);
      return null;
    }
    this._map.delete(key);
    this._map.set(key, entry);
    return entry.value;
  }

  set(key, value) {
    if (this._map.size >= this.maxEntries) {
      const oldest = this._map.keys().next().value;
      if (oldest !== undefined) this._map.delete(oldest);
    }
    this._map.set(key, { value, expiresAt: this.nowMs() + this.ttlMs });
  }

  clear() {
    this._map.clear();
  }

  get size() {
    return this._map.size;
  }
}

/**
 * Tracks real token spend against a standard unoptimized multi-turn agent baseline.
 * Baseline (4,800 tok/turn): 1,800 system + 1,200 history + 900 tool schemas + 600 reasoning + 300 2-turn reply.
 */
export class TokenMeter {
  constructor({ baselineTokensPerTurn = 4800 } = {}) {
    this.baselineTokensPerTurn = baselineTokensPerTurn;
    this.reset();
  }

  reset() {
    this.turns = 0;
    this.deterministicTurns = 0;
    this.cacheHits = 0;
    this.templateFallbacks = 0;
    this.llmCalls = 0;
    this.actualTokens = 0;
    this.baselineTokens = 0;
    this.recent = [];
  }

  record({ layer, task, promptTokens = 0, outputTokens = 0, latencyMs = 0, baselineOverride = null }) {
    const total = Math.max(0, Number(promptTokens) + Number(outputTokens));
    const base = baselineOverride ?? this.baselineTokensPerTurn;
    this.turns += 1;
    this.actualTokens += total;
    this.baselineTokens += base;
    if (layer === "l0_deterministic") this.deterministicTurns += 1;
    else if (layer === "l1_cache") this.cacheHits += 1;
    else if (layer === "l3_template") this.templateFallbacks += 1;
    else this.llmCalls += 1;

    this.recent.push({
      task,
      layer,
      promptTokens,
      outputTokens,
      totalTokens: total,
      baselineTokens: base,
      latencyMs,
    });
    if (this.recent.length > 30) this.recent.shift();
  }

  summary() {
    const savedTokens = Math.max(0, this.baselineTokens - this.actualTokens);
    const reductionFactor =
      this.turns === 0
        ? 1
        : this.actualTokens === 0
          ? this.baselineTokens // 0 tokens spent -> bounded display factor
          : Number((this.baselineTokens / this.actualTokens).toFixed(1));
    const savingsPercent =
      this.baselineTokens === 0 ? 0 : Number(((savedTokens / this.baselineTokens) * 100).toFixed(2));
    return {
      turns: this.turns,
      deterministicTurns: this.deterministicTurns,
      cacheHits: this.cacheHits,
      llmCalls: this.llmCalls,
      templateFallbacks: this.templateFallbacks,
      actualTokens: this.actualTokens,
      baselineTokens: this.baselineTokens,
      savedTokens,
      reductionFactor,
      savingsPercent,
      zeroTokenRatePercent:
        this.turns === 0
          ? 0
          : Number((((this.deterministicTurns + this.cacheHits + this.templateFallbacks) / this.turns) * 100).toFixed(1)),
      recent: [...this.recent],
    };
  }
}
