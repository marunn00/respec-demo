/**
 * Next.js instrumentation hook: starts the pet life-engine ticker once per server process.
 * Node runtime only (never Edge), never under tests; LIFE_TICKER=0 disables it.
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.NODE_ENV === "test" || process.env.VITEST) return;
  if (process.env.LIFE_TICKER === "0") return;
  const { startLifeTicker } = await import("./lib/life/engine");
  startLifeTicker();
}
