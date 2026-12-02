import { subscribeUserEvents } from "@/lib/events";
import { handleRouteError, normalizeNickname } from "@/lib/users";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const nickname = normalizeNickname(url.searchParams.get("nickname") ?? "");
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

        const unsubscribe = subscribeUserEvents(nickname, (event) => {
          safeEnqueue(`data: ${JSON.stringify(event)}\n\n`);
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
