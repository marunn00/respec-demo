export interface ActivityWatchStatus {
  available: boolean;
  endpoint: string;
  hostname?: string;
  version?: string;
  error?: string;
}

export interface AnkiConnectStatus {
  available: boolean;
  endpoint: string;
  reviewedToday?: number;
  error?: string;
}

export async function probeActivityWatch(opts?: {
  endpoint?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}): Promise<ActivityWatchStatus> {
  const endpoint = (opts?.endpoint ?? "http://127.0.0.1:5600").replace(/\/+$/, "");
  const timeoutMs = opts?.timeoutMs ?? 1200;
  const fetcher = opts?.fetchImpl ?? fetch;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetcher(`${endpoint}/api/0/info`, {
      signal: controller.signal,
      headers: { Accept: "application/json" },
    });
    if (!res.ok) throw new Error(`aw_http_${res.status}`);
    const data = (await res.json()) as { hostname?: string; version?: string };
    return {
      available: true,
      endpoint,
      hostname: data.hostname,
      version: data.version,
    };
  } catch (err) {
    return {
      available: false,
      endpoint,
      error: err instanceof Error ? err.message : "activitywatch_unavailable",
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function probeAnkiConnect(opts?: {
  endpoint?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}): Promise<AnkiConnectStatus> {
  const endpoint = (opts?.endpoint ?? "http://127.0.0.1:8765").replace(/\/+$/, "");
  const timeoutMs = opts?.timeoutMs ?? 1200;
  const fetcher = opts?.fetchImpl ?? fetch;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetcher(endpoint, {
      method: "POST",
      signal: controller.signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "getNumCardsReviewedToday", version: 6 }),
    });
    if (!res.ok) throw new Error(`anki_http_${res.status}`);
    const data = (await res.json()) as { result?: number; error?: string | null };
    if (data.error) throw new Error(data.error);
    return {
      available: true,
      endpoint,
      reviewedToday: typeof data.result === "number" ? data.result : 0,
    };
  } catch (err) {
    return {
      available: false,
      endpoint,
      error: err instanceof Error ? err.message : "ankiconnect_unavailable",
    };
  } finally {
    clearTimeout(timer);
  }
}
