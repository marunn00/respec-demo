/**
 * Next.js instrumentation hook: starts the pet life-engine ticker once per server process.
 * Node runtime only (never Edge), never under tests; LIFE_TICKER=0 disables it.
 * The import must sit directly inside the NEXT_RUNTIME check so the Edge bundle drops it
 * (web-push needs Node's http/https).
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    if (process.env.NODE_ENV === "test" || process.env.VITEST || process.env.LIFE_TICKER === "0") return;
    const { startLifeTicker } = await import("./lib/life/engine");
    startLifeTicker();
  }
}
