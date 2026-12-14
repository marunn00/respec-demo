/** PWA environment detection + install / push prompt rules (spec §6.2 step 7, §10.2). */

export interface PwaEnv {
  userAgent: string;
  /** navigator.maxTouchPoints, used to spot iPadOS which reports a Mac UA. */
  maxTouchPoints?: number;
  standalone: boolean;
  notificationPermission: NotificationPermission | "unsupported";
  pushSupported: boolean;
}

export function isIosUa(userAgent: string, maxTouchPoints = 0): boolean {
  if (/iPhone|iPad|iPod/i.test(userAgent)) return true;
  return /Macintosh/i.test(userAgent) && maxTouchPoints > 1;
}

export function isIos(): boolean {
  if (typeof navigator === "undefined") return false;
  return isIosUa(navigator.userAgent, navigator.maxTouchPoints);
}

export function isStandalone(): boolean {
  if (typeof window === "undefined") return false;
  const nav = navigator as Navigator & { standalone?: boolean };
  return Boolean(nav.standalone) || window.matchMedia?.("(display-mode: standalone)").matches === true;
}

export function readPwaEnv(): PwaEnv {
  const hasNotification = typeof window !== "undefined" && "Notification" in window;
  return {
    userAgent: typeof navigator === "undefined" ? "" : navigator.userAgent,
    maxTouchPoints: typeof navigator === "undefined" ? 0 : navigator.maxTouchPoints,
    standalone: isStandalone(),
    notificationPermission: hasNotification ? Notification.permission : "unsupported",
    pushSupported:
      typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && hasNotification,
  };
}

/**
 * Show the "알림 받기" prompt only where web push can actually work:
 * iOS needs the app installed to the home screen (16.4+), everywhere else needs Push API support.
 * Never ask again once the user decided.
 */
export function shouldShowPushPrompt(env: PwaEnv): boolean {
  if (env.notificationPermission !== "default") return false;
  if (isIosUa(env.userAgent, env.maxTouchPoints) && !env.standalone) return false;
  return env.pushSupported;
}

/** Show the add-to-home-screen guide on the 2nd visit, or right before asking for push on iOS (not installed). */
export function shouldShowInstallGuide(env: PwaEnv, visitCount: number, dismissed: boolean, engaged = true): boolean {
  if (env.standalone || dismissed || !engaged) return false;
  return visitCount >= 2;
}

const ENGAGED_KEY = "respec.firstRecordAt";

/** The install ask waits until the user has a pet and has saved a first record (audit P1). */
export function markEngaged(): void {
  try {
    if (window.localStorage.getItem(ENGAGED_KEY)) return;
    window.localStorage.setItem(ENGAGED_KEY, String(Date.now()));
    window.dispatchEvent(new Event("respec:engaged"));
  } catch {
    // ignore
  }
}

export function isEngaged(): boolean {
  try {
    return Boolean(window.localStorage.getItem(ENGAGED_KEY));
  } catch {
    return false;
  }
}

const VISIT_KEY = "respec.visits";
const INSTALL_DISMISS_KEY = "respec.installDismissed";

export function bumpVisitCount(): number {
  try {
    const session = window.sessionStorage.getItem("respec.visitCounted");
    const n = Number(window.localStorage.getItem(VISIT_KEY) ?? "0") || 0;
    if (session) return n;
    window.sessionStorage.setItem("respec.visitCounted", "1");
    window.localStorage.setItem(VISIT_KEY, String(n + 1));
    return n + 1;
  } catch {
    return 1;
  }
}

export function isInstallDismissed(): boolean {
  try {
    return window.localStorage.getItem(INSTALL_DISMISS_KEY) === "1";
  } catch {
    return false;
  }
}

export function dismissInstall() {
  try {
    window.localStorage.setItem(INSTALL_DISMISS_KEY, "1");
  } catch {
    // ignore
  }
}

/** Chrome/Edge/Android: the deferred beforeinstallprompt event. */
export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

let deferred: BeforeInstallPromptEvent | null = null;
const listeners = new Set<() => void>();

export function captureInstallPrompt() {
  if (typeof window === "undefined") return;
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferred = e as BeforeInstallPromptEvent;
    listeners.forEach((l) => l());
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    listeners.forEach((l) => l());
  });
}

export function canPromptInstall() {
  return deferred !== null;
}

export function onInstallAvailabilityChange(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export async function promptInstall(): Promise<boolean> {
  if (!deferred) return false;
  const e = deferred;
  deferred = null;
  await e.prompt();
  const choice = await e.userChoice;
  return choice.outcome === "accepted";
}
