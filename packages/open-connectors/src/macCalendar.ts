import { execFile } from "node:child_process";

export interface MacCalendarEvent {
  calendar: string;
  title: string;
  startIso: string;
  endIso: string;
}

export interface MacCalendarProbeResult {
  supported: boolean;
  available: boolean;
  status: "ok" | "unsupported_os" | "permission_denied" | "timeout" | "error";
  events: MacCalendarEvent[];
  error?: string;
}

const JXA_TODAY_EVENTS_SCRIPT = `
(() => {
  const app = Application("Calendar");
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0);
  const end = new Date(start.getTime() + 48 * 3600 * 1000);
  const out = [];
  const cals = app.calendars();
  for (let i = 0; i < cals.length && out.length < 20; i++) {
    const cal = cals[i];
    const calName = cal.name();
    const evs = cal.events.whose({ _and: [{ startDate: { _greaterThanEquals: start } }, { startDate: { _lessThan: end } }] })();
    for (let j = 0; j < evs.length && out.length < 20; j++) {
      const ev = evs[j];
      out.push({
        calendar: calName,
        title: String(ev.summary() || ""),
        startIso: ev.startDate().toISOString(),
        endIso: ev.endDate().toISOString(),
      });
    }
  }
  return JSON.stringify(out);
})();
`;

/**
 * Reads upcoming 48h events from macOS Calendar.app via built-in osascript (JXA).
 * Fails cleanly on non-macOS hosts or when TCC Calendar permission is not granted.
 */
export function readMacCalendarUpcoming(opts?: {
  timeoutMs?: number;
  platform?: NodeJS.Platform;
}): Promise<MacCalendarProbeResult> {
  const platform = opts?.platform ?? process.platform;
  if (platform !== "darwin") {
    return Promise.resolve({
      supported: false,
      available: false,
      status: "unsupported_os",
      events: [],
    });
  }

  const timeoutMs = opts?.timeoutMs ?? 2500;
  return new Promise((resolve) => {
    execFile(
      "osascript",
      ["-l", "JavaScript", "-e", JXA_TODAY_EVENTS_SCRIPT],
      { timeout: timeoutMs, maxBuffer: 512 * 1024 },
      (err, stdout) => {
        if (err) {
          const msg = err.message ?? String(err);
          const isTimeout = (err as NodeJS.ErrnoException & { killed?: boolean }).killed === true;
          const isDenied = /not authorized|not permitted|-1743/i.test(msg);
          resolve({
            supported: true,
            available: false,
            status: isTimeout ? "timeout" : isDenied ? "permission_denied" : "error",
            events: [],
            error: msg.slice(0, 200),
          });
          return;
        }
        try {
          const parsed = JSON.parse(stdout.trim() || "[]") as MacCalendarEvent[];
          resolve({
            supported: true,
            available: true,
            status: "ok",
            events: Array.isArray(parsed) ? parsed : [],
          });
        } catch (parseErr) {
          resolve({
            supported: true,
            available: false,
            status: "error",
            events: [],
            error: parseErr instanceof Error ? parseErr.message : "invalid_json",
          });
        }
      }
    );
  });
}
