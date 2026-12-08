import http from "node:http";
import { describe, it, expect, afterEach, vi } from "vitest";
import { callLlmJson, redactSecrets, requestSparkJson } from "@/lib/llm/client";

interface MockServer {
  url: string;
  close: () => Promise<void>;
}

async function startMockServer(
  handler: (
    req: http.IncomingMessage,
    body: Record<string, unknown>,
    res: http.ServerResponse
  ) => void | Promise<void>
): Promise<MockServer> {
  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      let parsed: Record<string, unknown> = {};
      try {
        const raw = Buffer.concat(chunks).toString("utf8");
        parsed = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
      } catch {
        parsed = {};
      }
      Promise.resolve(handler(req, parsed, res)).catch((err) => {
        res.statusCode = 500;
        res.end(String(err));
      });
    });
  });

  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve());
  });
  const addr = server.address();
  if (!addr || typeof addr === "string") {
    throw new Error("failed to bind mock server");
  }

  return {
    url: `http://127.0.0.1:${addr.port}`,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      }),
  };
}

const TEST_SCHEMA = {
  type: "object",
  additionalProperties: false,
  properties: {
    reply: { type: "string" },
    count: { type: "number" },
  },
  required: ["reply", "count"],
};

describe("llm client", () => {
  const servers: MockServer[] = [];

  afterEach(async () => {
    vi.restoreAllMocks();
    while (servers.length > 0) {
      const s = servers.pop()!;
      await s.close();
    }
  });

  it("sends_enable_thinking_false_and_caps_concurrent_local_requests_at_2", async () => {
    let inFlight = 0;
    let peakConcurrent = 0;
    const seenBodies: Record<string, unknown>[] = [];
    const seenHeaders: http.IncomingHttpHeaders[] = [];

    const spark = await startMockServer(async (req, body, res) => {
      inFlight += 1;
      peakConcurrent = Math.max(peakConcurrent, inFlight);
      seenBodies.push(body);
      seenHeaders.push(req.headers);

      await new Promise((r) => setTimeout(r, 60));
      inFlight -= 1;

      const idx = seenBodies.length;
      const content =
        idx % 2 === 0
          ? "```json\n" + JSON.stringify({ reply: `응답-${idx}`, count: idx }) + "\n```"
          : JSON.stringify({ reply: `응답-${idx}`, count: idx });

      res.setHeader("Content-Type", "application/json");
      res.end(
        JSON.stringify({
          choices: [{ message: { content } }],
        })
      );
    });
    servers.push(spark);

    const results = await Promise.all(
      Array.from({ length: 5 }, (_, i) =>
        callLlmJson<{ reply: string; count: number }>({
          kind: "chat",
          system: "system prompt",
          messages: [{ role: "user", content: `msg-${i}` }],
          schema: TEST_SCHEMA,
          fallback: () => ({ reply: "fallback", count: 0 }),
          config: {
            localBaseUrl: `${spark.url}/v1`,
            sparkBaseUrl: "https://remote.invalid/v1",
            sparkApiKey: "sk-local-spark-key",
            ollamaUrl: "http://127.0.0.1:1",
          },
        })
      )
    );

    expect(peakConcurrent).toBeLessThanOrEqual(2);
    expect(peakConcurrent).toBe(2);
    expect(results).toHaveLength(5);
    for (const r of results) {
      expect(r.source).toBe("raon");
      expect(r.data.reply).toMatch(/^응답-\d+$/);
    }

    for (const body of seenBodies) {
      expect(body.chat_template_kwargs).toEqual({ enable_thinking: false });
      expect((body.response_format as { type: string }).type).toBe("json_schema");
    }
    expect(seenHeaders[0].authorization).toBeUndefined();
  });

  it("ignores_legacy_spark_config_and_uses_one_explicit_local_ollama_tier", async () => {
    let sparkMode: "429" | "slow" = "429";
    const ollamaBodies: Record<string, unknown>[] = [];

    const spark = await startMockServer(async (_req, _body, res) => {
      if (sparkMode === "429") {
        res.statusCode = 429;
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify({ error: "rate_limited" }));
        return;
      }
      await new Promise((r) => setTimeout(r, 250));
      res.setHeader("Content-Type", "application/json");
      res.end(
        JSON.stringify({
          choices: [{ message: { content: JSON.stringify({ reply: "late", count: 99 }) } }],
        })
      );
    });
    servers.push(spark);

    let ollamaFail = false;
    const ollama = await startMockServer((_req, body, res) => {
      ollamaBodies.push(body);
      if (ollamaFail) {
        res.statusCode = 503;
        res.end("unavailable");
        return;
      }
      res.setHeader("Content-Type", "application/json");
      res.end(
        JSON.stringify({
          message: { content: JSON.stringify({ reply: "올라마 폴백", count: 7 }) },
        })
      );
    });
    servers.push(ollama);

    // 1. Spark 429 -> Ollama
    const res429 = await callLlmJson({
      kind: "chat",
      system: "sys",
      messages: [{ role: "user", content: "hi" }],
      schema: TEST_SCHEMA,
      fallback: () => ({ reply: "템플릿", count: 0 }),
      config: {
        sparkBaseUrl: `${spark.url}/v1`,
        sparkApiKey: "sk-test-429",
        ollamaUrl: ollama.url,
      },
    });
    expect(res429.source).toBe("ollama");
    expect(res429.data).toEqual({ reply: "올라마 폴백", count: 7 });
    expect(ollamaBodies[0].think).toBe(false);
    expect(ollamaBodies[0].format).toEqual(TEST_SCHEMA);

    // 2. Spark timeout -> Ollama
    sparkMode = "slow";
    const resTimeout = await callLlmJson({
      kind: "chat",
      system: "sys",
      messages: [{ role: "user", content: "hi" }],
      schema: TEST_SCHEMA,
      fallback: () => ({ reply: "템플릿", count: 0 }),
      config: {
        sparkBaseUrl: `${spark.url}/v1`,
        sparkApiKey: "sk-test-timeout",
        timeoutMs: 60,
        ollamaUrl: ollama.url,
      },
    });
    expect(resTimeout.source).toBe("ollama");
    expect(resTimeout.data.reply).toBe("올라마 폴백");

    // 3. Both Spark & Ollama fail -> deterministic template
    ollamaFail = true;
    const resTemplate = await callLlmJson({
      kind: "plan",
      system: "sys",
      messages: [{ role: "user", content: "plan" }],
      schema: TEST_SCHEMA,
      fallback: () => ({ reply: "안전한 템플릿", count: 1 }),
      config: {
        sparkBaseUrl: `${spark.url}/v1`,
        sparkApiKey: "sk-test-both-fail",
        timeoutMs: 50,
        ollamaUrl: ollama.url,
      },
    });
    expect(resTemplate.source).toBe("template");
    expect(resTemplate.data).toEqual({ reply: "안전한 템플릿", count: 1 });
  });

  it("never_leaks_api_key_in_thrown_errors_or_return_objects", async () => {
    const secretKey = "sk-super-secret-spark-key-12345";
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const spark = await startMockServer((req, _body, res) => {
      res.statusCode = 500;
      res.end(
        `Auth failed for ${req.headers.authorization} with key ${secretKey}`
      );
    });
    servers.push(spark);

    // Direct Spark request error must redact the secret key
    let thrownMessage = "";
    try {
      await requestSparkJson({
        baseUrl: `${spark.url}/v1`,
        apiKey: secretKey,
        model: "qwen3.8-27b",
        system: "sys",
        messages: [{ role: "user", content: "hi" }],
        schema: TEST_SCHEMA,
        timeoutMs: 1000,
      });
    } catch (err) {
      thrownMessage = err instanceof Error ? err.message : String(err);
    }
    expect(thrownMessage).not.toBe("");
    expect(thrownMessage).not.toContain(secretKey);
    expect(thrownMessage).not.toContain("sk-super-secret");

    // callLlmJson must never log or return the secret key
    const result = await callLlmJson({
      kind: "chat",
      system: "sys",
      messages: [{ role: "user", content: "hi" }],
      schema: TEST_SCHEMA,
      fallback: () => ({ reply: "ok", count: 0 }),
      config: {
        sparkBaseUrl: `${spark.url}/v1`,
        sparkApiKey: secretKey,
        ollamaUrl: "http://127.0.0.1:1",
      },
    });

    expect(result.source).toBe("template");
    expect(JSON.stringify(result)).not.toContain(secretKey);

    const allLogs = [
      ...warnSpy.mock.calls.flat(),
      ...errorSpy.mock.calls.flat(),
    ]
      .map(String)
      .join(" ");
    expect(allLogs).not.toContain(secretKey);
    expect(allLogs).not.toContain("sk-super-secret");

    const redacted = redactSecrets(
      `Bearer ${secretKey} and sk-another-secret-token-99`,
      [secretKey]
    );
    expect(redacted).not.toContain(secretKey);
    expect(redacted).not.toContain("sk-another-secret-token-99");
    expect(redacted).toContain("[REDACTED]");
  });
});

describe("llm client — local Raon tier", () => {
  const servers: MockServer[] = [];

  afterEach(async () => {
    vi.restoreAllMocks();
    while (servers.length > 0) {
      const s = servers.pop()!;
      await s.close();
    }
  });

  it("uses_local_openai_endpoint_when_LOCAL_LLM_BASE_URL_set", async () => {
    const seen: { url: string; body: Record<string, unknown> }[] = [];
    const local = await startMockServer((req, body, res) => {
      seen.push({ url: req.url ?? "", body });
      res.setHeader("Content-Type", "application/json");
      res.end(
        JSON.stringify({
          choices: [{ message: { content: JSON.stringify({ reply: "라온 응답", count: 3 }) } }],
        })
      );
    });
    servers.push(local);
    let ollamaCalled = false;
    const ollama = await startMockServer((_req, _body, res) => {
      ollamaCalled = true;
      res.statusCode = 500;
      res.end("no");
    });
    servers.push(ollama);

    const prev = process.env.LOCAL_LLM_BASE_URL;
    process.env.LOCAL_LLM_BASE_URL = `${local.url}/v1`;
    try {
      const result = await callLlmJson({
        kind: "chat",
        system: "sys",
        messages: [{ role: "user", content: "안녕" }],
        schema: TEST_SCHEMA,
        fallback: () => ({ reply: "템플릿", count: 0 }),
        config: { sparkApiKey: "", ollamaUrl: ollama.url },
      });
      expect(result.source).toBe("raon");
      expect(result.data).toEqual({ reply: "라온 응답", count: 3 });
      expect(seen).toHaveLength(1);
      expect(seen[0].url).toBe("/v1/chat/completions");
      expect((seen[0].body.response_format as { type: string }).type).toBe("json_schema");
      expect(seen[0].body.model).toBe("Raon-1-nano");
      expect(ollamaCalled).toBe(false);
    } finally {
      if (prev === undefined) delete process.env.LOCAL_LLM_BASE_URL;
      else process.env.LOCAL_LLM_BASE_URL = prev;
    }
  });

  it("falls_back_when_local_llm_unreachable", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    let ollamaFail = false;
    const ollama = await startMockServer((_req, _body, res) => {
      if (ollamaFail) {
        res.statusCode = 503;
        res.end("down");
        return;
      }
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ message: { content: JSON.stringify({ reply: "올라마", count: 1 }) } }));
    });
    servers.push(ollama);

    const started = Date.now();
    const viaOllama = await callLlmJson({
      kind: "chat",
      system: "sys",
      messages: [{ role: "user", content: "hi" }],
      schema: TEST_SCHEMA,
      fallback: () => ({ reply: "템플릿", count: 0 }),
      config: { sparkApiKey: "", localBaseUrl: "http://127.0.0.1:1/v1", ollamaUrl: ollama.url },
    });
    expect(viaOllama.source).toBe("template");
    expect(viaOllama.data.reply).toBe("템플릿");

    ollamaFail = true;
    const viaTemplate = await callLlmJson({
      kind: "chat",
      system: "sys",
      messages: [{ role: "user", content: "hi" }],
      schema: TEST_SCHEMA,
      fallback: () => ({ reply: "템플릿", count: 0 }),
      config: { sparkApiKey: "", localBaseUrl: "http://127.0.0.1:1/v1", ollamaUrl: ollama.url },
    });
    expect(viaTemplate.source).toBe("template");
    expect(Date.now() - started).toBeLessThan(10_000);
  });

  it("hung_local_llm_still_answers_within_chat_timeout", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const local = await startMockServer(async (_req, _body, res) => {
      await new Promise((r) => setTimeout(r, 1500));
      res.end("{}");
    });
    servers.push(local);
    const started = Date.now();
    const result = await callLlmJson({
      kind: "chat",
      system: "sys",
      messages: [{ role: "user", content: "hi" }],
      schema: TEST_SCHEMA,
      fallback: () => ({ reply: "템플릿", count: 0 }),
      config: {
        sparkApiKey: "",
        localBaseUrl: `${local.url}/v1`,
        ollamaUrl: "http://127.0.0.1:1",
        timeoutMs: 400,
      },
    });
    expect(result.source).toBe("template");
    expect(Date.now() - started).toBeLessThan(1200);
  });
});
