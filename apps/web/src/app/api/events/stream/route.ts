import { getBufferedEventsSince, subscribeUserEvents } from "@/lib/events";
import { handleRouteError, normalizeNickname } from "@/lib/users";

export const dynamic = "force-dynamic";

function parseSinceId(url: URL, request: Request): number | null {
  const raw = url.searchParams.get("since") ?? request.headers.get("last-event-id");
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const parsed = Number(trimmed);
  return Number.isSafeInteger(parsed) ? parsed : null;
}

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const nickname = normalizeNickname(url.searchParams.get("nickname") ?? "");
    const sinceId = parseSinceId(url, request);
    const encoder = new TextEncoder();

    let cleanup = () => {};

    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        let closed = false;

        const safeEnqueue = (chunk: string) => {
          if (closed) return;
          try {
            controller.enqueue(encoder.encode(chunk));
          } catch {
            closeStream();
          }
        };

        const closeStream = () => {
          if (closed) return;
          closed = true;
          clearInterval(heartbeat);
          unsubscribe();
          request.signal.removeEventListener("abort", closeStream);
          try {
            controller.close();
          } catch {
            // Stream already closed or errored
          }
        };

        const emitEvent = (event: unknown, eventId?: number) => {
          const prefix = typeof eventId === "number" ? `id: ${eventId}\n` : "";
          safeEnqueue(`${prefix}data: ${JSON.stringify(event)}\n\n`);
        };

        let lastReplayedId = sinceId ?? -1;
        const unsubscribe = subscribeUserEvents(nickname, (event, eventId) => {
          if (typeof eventId === "number" && eventId <= lastReplayedId) return;
          emitEvent(event, eventId);
        });

        const heartbeat = setInterval(() => {
          safeEnqueue(": heartbeat\n\n");
        }, 20_000);

        cleanup = closeStream;
        request.signal.addEventListener("abort", closeStream, { once: true });

        if (request.signal.aborted) {
          closeStream();
          return;
        }

        safeEnqueue(": connected\n\n");

        if (sinceId !== null) {
          for (const item of getBufferedEventsSince(nickname, sinceId)) {
            emitEvent(item.event, item.id);
            lastReplayedId = Math.max(lastReplayedId, item.id);
          }
        }
      },
      cancel() {
        cleanup();
      },
    });

    return new Response(stream, {
      status: 200,
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
      },
    });
  } catch (err) {
    return handleRouteError(err);
  }
}
