import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import manifest from "@/app/manifest";
import {
  isIosUa,
  shouldShowInstallGuide,
  shouldShowPushPrompt,
  type PwaEnv,
} from "@/lib/pwa/installPrompt";
import { urlBase64ToUint8Array } from "@/lib/pwa/push";

const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";
const CHROME_MAC =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

function env(over: Partial<PwaEnv>): PwaEnv {
  return {
    userAgent: IPHONE,
    maxTouchPoints: 5,
    standalone: false,
    notificationPermission: "default",
    pushSupported: true,
    ...over,
  };
}

describe("pwa prompts", () => {
  it("push_prompt_hidden_when_not_standalone_on_ios", () => {
    expect(shouldShowPushPrompt(env({ standalone: false }))).toBe(false);
  });

  it("push prompt shown when installed on iOS and permission is default", () => {
    expect(shouldShowPushPrompt(env({ standalone: true }))).toBe(true);
  });

  it("push prompt hidden once the user decided or push is unsupported", () => {
    expect(shouldShowPushPrompt(env({ standalone: true, notificationPermission: "granted" }))).toBe(false);
    expect(shouldShowPushPrompt(env({ standalone: true, notificationPermission: "denied" }))).toBe(false);
    expect(shouldShowPushPrompt(env({ userAgent: CHROME_MAC, maxTouchPoints: 0, pushSupported: false }))).toBe(false);
  });

  it("desktop Chrome can ask without installing", () => {
    expect(shouldShowPushPrompt(env({ userAgent: CHROME_MAC, maxTouchPoints: 0 }))).toBe(true);
  });

  it("iPadOS (Mac UA + touch) counts as iOS", () => {
    expect(isIosUa(CHROME_MAC, 5)).toBe(true);
    expect(isIosUa(CHROME_MAC, 0)).toBe(false);
  });

  it("install guide on the second visit, never when installed or dismissed", () => {
    expect(shouldShowInstallGuide(env({}), 1, false)).toBe(false);
    expect(shouldShowInstallGuide(env({}), 2, false)).toBe(true);
    expect(shouldShowInstallGuide(env({ standalone: true }), 3, false)).toBe(false);
    expect(shouldShowInstallGuide(env({}), 3, true)).toBe(false);
  });

  it("decodes VAPID keys", () => {
    expect(Array.from(urlBase64ToUint8Array("AQID"))).toEqual([1, 2, 3]);
  });
});

describe("manifest + service worker", () => {
  it("manifest is installable with Korean name and /home start", () => {
    const m = manifest();
    expect(m.display).toBe("standalone");
    expect(m.start_url).toBe("/home");
    expect(m.name).toBe("re:spec");
    expect(m.lang).toBe("ko");
    const sizes = (m.icons ?? []).map((i) => i.sizes);
    expect(sizes).toContain("192x192");
    expect(sizes).toContain("512x512");
    expect((m.icons ?? []).some((i) => i.purpose === "maskable")).toBe(true);
    for (const icon of m.icons ?? []) {
      expect(fs.existsSync(path.join(__dirname, "../../public", icon.src))).toBe(true);
    }
  });

  it("service worker handles push and notificationclick and never caches /api", () => {
    const sw = fs.readFileSync(path.join(__dirname, "../../public/sw.js"), "utf8");
    expect(sw).toMatch(/addEventListener\("push"/);
    expect(sw).toMatch(/addEventListener\("notificationclick"/);
    expect(sw).toMatch(/startsWith\("\/api\/"\)\) return/);
    expect(sw).toMatch(/tag:/);
  });
});
