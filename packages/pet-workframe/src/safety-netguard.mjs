import dns from "node:dns/promises";
import net from "node:net";
import { WORKFRAME_TUNING, WorkframeError } from "./correctness.mjs";

export const GUILT_WORDS_RE =
  /(게을|한심|실망|왜\s*안\s*했|핑계|포기했|큰일|너무\s*늦었|망했|최악|혼나야|반성해|정신\s*차려|그것도\s*못)/;

export const FABRICATED_REWARD_RE =
  /(\+?\d+\s*(?:포인트|점|코인|xp|XP|P)\s*(?:지급|드렸|올렸|적립|줬|받았)[가-힣]*[!.~]*|레벨\s*\d+\s*(?:달성|업)[가-힣]*[!.~]*)/gi;

export function stripGuiltAndFabricatedRewards(text, fallback) {
  if (!text || typeof text !== "string") return fallback;
  if (GUILT_WORDS_RE.test(text)) return fallback;
  const cleaned = text.replace(FABRICATED_REWARD_RE, "").replace(/\s{2,}/g, " ").trim();
  return cleaned.length >= 2 ? cleaned : fallback;
}

export function findStrayNumbers(text, allowedNumbers = []) {
  const allowed = new Set(allowedNumbers.map((n) => String(n)));
  const found = String(text ?? "").match(/\d+(?:\.\d+)?/g) ?? [];
  return found.filter((n) => !allowed.has(n));
}

export function normalizeQuoteText(str) {
  return String(str ?? "")
    .normalize("NFKC")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/**
 * Verifies every extracted candidate carries a quoteSpan that appears literally in the source.
 * Neutralizes prompt-injection fabricated tasks or deadlines.
 */
export function keepVerbatimCandidates(sourceText, candidates = []) {
  const normSource = normalizeQuoteText(sourceText);
  return candidates.filter((c) => {
    if (!c || typeof c.quoteSpan !== "string") return false;
    const span = normalizeQuoteText(c.quoteSpan);
    return span.length >= 2 && normSource.includes(span);
  });
}

export function isLoopbackHost(hostname) {
  const h = String(hostname ?? "").toLowerCase().replace(/^\[|\]$/g, "");
  return h === "localhost" || h === "127.0.0.1" || h === "::1";
}

export function isBlockedIp(ip) {
  const clean = String(ip ?? "").toLowerCase().replace(/^::ffff:/, "");
  const version = net.isIP(clean);
  if (version === 4) {
    const [a, b] = clean.split(".").map(Number);
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  if (version === 6) {
    if (clean === "::" || clean === "::1") return true;
    if (clean.startsWith("fc") || clean.startsWith("fd")) return true;
    if (clean.startsWith("fe8") || clean.startsWith("fe9") || clean.startsWith("fea") || clean.startsWith("feb")) {
      return true;
    }
    return false;
  }
  return true;
}

export async function assertPublicUrl(urlString, { allowLoopback = false, lookup = dns.lookup } = {}) {
  let parsed;
  try {
    parsed = new URL(urlString);
  } catch {
    throw new WorkframeError(400, "INVALID_URL", "올바른 URL 형식이 아닙니다.");
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new WorkframeError(400, "UNSUPPORTED_PROTOCOL", "http/https 프로토콜만 허용됩니다.");
  }
  const host = parsed.hostname.replace(/^\[|\]$/g, "");
  if (allowLoopback && isLoopbackHost(host)) {
    return parsed;
  }
  if (isLoopbackHost(host) || host.endsWith(".local") || host.endsWith(".internal")) {
    throw new WorkframeError(403, "SSRF_BLOCKED", "내부 또는 로컬 주소 요청은 차단되었습니다.");
  }
  if (net.isIP(host)) {
    if (isBlockedIp(host)) {
      throw new WorkframeError(403, "SSRF_BLOCKED", "사설망 IP 요청은 차단되었습니다.");
    }
    return parsed;
  }
  const records = await lookup(host, { all: true });
  if (!records || records.length === 0) {
    throw new WorkframeError(502, "DNS_LOOKUP_FAILED", "호스트 주소를 확인할 수 없습니다.", true);
  }
  for (const rec of records) {
    if (isBlockedIp(rec.address)) {
      throw new WorkframeError(403, "SSRF_BLOCKED", "사설망으로 해석되는 주소는 차단되었습니다.");
    }
  }
  return parsed;
}

/**
 * Bounded external JSON fetch with AbortController timeout and SSRF gate.
 * Zero hidden retry loops (Liveness).
 */
export async function fetchJsonWithTimeout(
  url,
  {
    timeoutMs = WORKFRAME_TUNING.CONNECTOR_TIMEOUT_MS,
    allowLoopback = false,
    method = "GET",
    headers = {},
    body = undefined,
    fetchImpl = globalThis.fetch,
    lookup = dns.lookup,
  } = {},
) {
  await assertPublicUrl(url, { allowLoopback, lookup });
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(50, Number(timeoutMs)));
  try {
    const res = await fetchImpl(url, {
      method,
      headers,
      body: body !== undefined ? (typeof body === "string" ? body : JSON.stringify(body)) : undefined,
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new WorkframeError(res.status, "UPSTREAM_HTTP_ERROR", `외부 응답 오류(${res.status})`, res.status >= 500);
    }
    return await res.json();
  } catch (err) {
    if (err instanceof WorkframeError) throw err;
    if (err?.name === "AbortError") {
      throw new WorkframeError(504, "UPSTREAM_TIMEOUT", `외부 요청 시간이 초과되었습니다(${timeoutMs}ms).`, true);
    }
    throw new WorkframeError(502, "UPSTREAM_UNREACHABLE", "외부 서비스에 연결할 수 없습니다.", true);
  } finally {
    clearTimeout(timer);
  }
}
