/** Registers the service worker once. In `next dev` it runs push-only (no caching). */
export async function registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) return null;
  const url = process.env.NODE_ENV === "production" ? "/sw.js" : "/sw.js?dev=1";
  try {
    return await navigator.serviceWorker.register(url, { scope: "/" });
  } catch {
    return null;
  }
}
