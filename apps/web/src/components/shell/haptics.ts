/** Light haptic tick on supporting devices (Android Chrome). iOS Safari ignores vibrate; visuals carry the feedback. */
export function haptic(kind: "tap" | "success" | "warn" = "tap") {
  if (typeof navigator === "undefined" || typeof navigator.vibrate !== "function") return;
  try {
    if (kind === "success") navigator.vibrate([10, 40, 14]);
    else if (kind === "warn") navigator.vibrate([20, 40, 20]);
    else navigator.vibrate(10);
  } catch {
    // ignore
  }
}
