import { describe, it, expect } from "vitest";
import { publishUserEvent } from "@/lib/events";
import { GET as streamGet } from "@/app/api/events/stream/route";

describe("SSE events stream API", () => {
  it("sse_stream_emits_published_events_and_cleans_up_on_abort", async () => {
    const ac = new AbortController();
    const req = new Request("http://localhost/api/events/stream?nickname=demo", {
      signal: ac.signal,
    });

    const res = await streamGet(req);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/event-stream");
    expect(res.body).not.toBeNull();

    const reader = res.body!.getReader();
    const decoder = new TextDecoder();

    // Initial connected comment
    const first = await reader.read();
    expect(first.done).toBe(false);
    expect(decoder.decode(first.value)).toContain(": connected");

    // Publish event for another user (should be ignored) and matching user (should arrive)
    publishUserEvent({
      type: "task_completed",
      nickname: "other_user",
      petId: 99,
      ts: new Date().toISOString(),
    });
    publishUserEvent({
      type: "task_completed",
      nickname: "demo",
      petId: 1,
      payload: { rewardPoints: 10 },
      ts: new Date().toISOString(),
    });

    const second = await reader.read();
    expect(second.done).toBe(false);
    const text = decoder.decode(second.value);
    expect(text).toContain("data: ");
    expect(text).toContain('"type":"task_completed"');
    expect(text).toContain('"nickname":"demo"');
    expect(text).not.toContain("other_user");

    // Abort and verify stream closes cleanly without throwing on future publishes
    ac.abort();
    const afterAbort = await reader.read();
    expect(afterAbort.done).toBe(true);

    expect(() =>
      publishUserEvent({
        type: "pet_updated",
        nickname: "demo",
        ts: new Date().toISOString(),
      })
    ).not.toThrow();
  });
});
