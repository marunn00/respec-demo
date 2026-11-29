import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, "..");
const outDir = path.resolve(projectRoot, "docs/ui-shots/v2");

fs.mkdirSync(outDir, { recursive: true });

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

class CDPClient {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.ws = null;
    this.id = 1;
    this.callbacks = new Map();
    this.errors = [];
  }

  async connect() {
    return new Promise((resolve, reject) => {
      this.ws = new WebSocket(this.wsUrl);
      this.ws.onopen = () => resolve();
      this.ws.onerror = (err) => reject(err);
      this.ws.onmessage = (event) => {
        const msg = JSON.parse(event.data);
        if (msg.id && this.callbacks.has(msg.id)) {
          const { resolve: res, reject: rej } = this.callbacks.get(msg.id);
          this.callbacks.delete(msg.id);
          if (msg.error) rej(new Error(msg.error.message));
          else res(msg.result);
          return;
        }
        if (msg.method === "Runtime.exceptionThrown") {
          const details = msg.params?.exceptionDetails;
          const desc =
            details?.exception?.description ||
            details?.text ||
            "Unknown Runtime.exceptionThrown";
          this.errors.push(`RuntimeException: ${desc}`);
        } else if (msg.method === "Runtime.consoleAPICalled") {
          if (msg.params?.type === "error") {
            const text = (msg.params?.args || [])
              .map((a) => a.value ?? a.description ?? "")
              .join(" ");
            this.errors.push(`ConsoleError: ${text}`);
          }
        } else if (msg.method === "Log.entryAdded") {
          const entry = msg.params?.entry;
          if (entry?.level === "error") {
            this.errors.push(`LogError: ${entry.text} (${entry.url || ""})`);
          }
        }
      };
    });
  }

  async send(method, params = {}) {
    const id = this.id++;
    return new Promise((resolve, reject) => {
      this.callbacks.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async eval(expr) {
    const res = await this.send("Runtime.evaluate", {
      expression: expr,
      returnByValue: true,
      awaitPromise: true,
    });
    if (res.exceptionDetails) {
      throw new Error(
        res.exceptionDetails.exception?.description ||
          res.exceptionDetails.text ||
          "Eval exception"
      );
    }
    return res.result?.value;
  }

  async setViewport(width, height, mobile) {
    await this.send("Emulation.setDeviceMetricsOverride", {
      width,
      height,
      deviceScaleFactor: 2,
      mobile,
      screenOrientation: { angle: 0, type: "portraitPrimary" },
    });
    await sleep(450);
  }

  async screenshot(filename) {
    const res = await this.send("Page.captureScreenshot", {
      format: "png",
      captureBeyondViewport: false,
    });
    const buf = Buffer.from(res.data, "base64");
    const filePath = path.join(outDir, filename);
    fs.writeFileSync(filePath, buf);
    console.log(`📸 ${filename} (${buf.length} bytes)`);
  }

  close() {
    if (this.ws) this.ws.close();
  }
}

async function waitForSelector(cdp, selector, timeoutMs = 12000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const found = await cdp.eval(`Boolean(document.querySelector(${JSON.stringify(selector)}))`);
    if (found) return true;
    await sleep(200);
  }
  throw new Error(`Timed out waiting for selector: ${selector}`);
}

async function auditLayout(cdp, label, { checkHudRatio = false, checkTouchTargets = false } = {}) {
  const report = await cdp.eval(`
    (() => {
      const innerWidth = window.innerWidth;
      const innerHeight = window.innerHeight;
      const scrollWidth = document.documentElement.scrollWidth;
      const canvas = document.querySelector(".diorama-canvas-host canvas");
      const fallback = document.querySelector(".diorama-fallback");
      const topHud = document.querySelector(".top-hud");
      const bottomNav = document.querySelector(".bottom-nav");
      const topRect = topHud ? topHud.getBoundingClientRect() : null;
      const navRect = bottomNav ? bottomNav.getBoundingClientRect() : null;

      const touchViolations = [];
      const selectors = [
        ".top-hud button",
        ".bottom-nav button",
        ".camera-reset-btn",
        ".room-editor-bar button"
      ];
      for (const sel of selectors) {
        for (const el of document.querySelectorAll(sel)) {
          const r = el.getBoundingClientRect();
          if (r.width === 0 && r.height === 0) continue;
          const style = window.getComputedStyle(el);
          if (style.display === "none" || style.visibility === "hidden") continue;
          if (r.width < 43.5 || r.height < 43.5) {
            touchViolations.push({
              text: (el.textContent || el.getAttribute("aria-label") || sel).trim().slice(0, 30),
              width: Math.round(r.width * 10) / 10,
              height: Math.round(r.height * 10) / 10,
              className: el.className
            });
          }
        }
      }

      return {
        innerWidth,
        innerHeight,
        scrollWidth,
        hasCanvas: Boolean(canvas && canvas.width > 0 && canvas.height > 0),
        hasFallback: Boolean(fallback),
        topHudHeight: topRect ? Math.round(topRect.height * 10) / 10 : 0,
        bottomNavHeight: navRect ? Math.round(navRect.height * 10) / 10 : 0,
        touchViolations
      };
    })()
  `);

  if (report.scrollWidth > report.innerWidth) {
    throw new Error(
      `[${label}] Horizontal overflow detected: scrollWidth=${report.scrollWidth} > innerWidth=${report.innerWidth}`
    );
  }
  if (label !== "entry" && (!report.hasCanvas || report.hasFallback)) {
    const diag = await cdp.eval(`({ url: location.href, bodyText: document.body.innerText.slice(0, 300), canvasCount: document.querySelectorAll("canvas").length, hostCount: document.querySelectorAll(".diorama-canvas-host").length })`);
    throw new Error(
      `[${label}] WebGL diorama canvas missing or fallback rendered (hasCanvas=${report.hasCanvas}, hasFallback=${report.hasFallback}, diag=${JSON.stringify(diag)}, cdpErrors=${JSON.stringify(cdp.errors)})`
    );
  }
  if (checkHudRatio) {
    const hudTotal = report.topHudHeight + report.bottomNavHeight;
    const ratio = hudTotal / report.innerHeight;
    console.log(
      `   [HUD ${label}] top=${report.topHudHeight}px + nav=${report.bottomNavHeight}px = ${hudTotal}px (${(ratio * 100).toFixed(1)}% of ${report.innerHeight}px)`
    );
    if (ratio > 0.25) {
      throw new Error(
        `[${label}] Persistent HUD height ${(ratio * 100).toFixed(1)}% exceeds 25% limit!`
      );
    }
  }
  if (checkTouchTargets && report.touchViolations.length > 0) {
    throw new Error(
      `[${label}] Touch target(s) < 44px: ${JSON.stringify(report.touchViolations)}`
    );
  }
  console.log(
    `✅ Audit [${label}] ${report.innerWidth}x${report.innerHeight} | overflow=0 | canvas=${report.hasCanvas}`
  );
}

async function main() {
  const PORT = process.env.PORT || 3211;
  const BASE_URL = process.env.BASE_URL || `http://127.0.0.1:${PORT}`;
  const BRAVE_BIN =
    process.env.BRAVE_BIN ||
    "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser";
  const DEBUG_PORT = Number(process.env.CDP_PORT || 9226);
  const USER_DATA = `/tmp/brave-v2-audit-${process.pid}`;

  if (fs.existsSync(USER_DATA)) {
    fs.rmSync(USER_DATA, { recursive: true, force: true });
  }

  console.log(`🚀 Launching headless Brave (CDP :${DEBUG_PORT}) against ${BASE_URL}...`);
  const browserProc = spawn(
    BRAVE_BIN,
    [
      "--headless=new",
      `--remote-debugging-port=${DEBUG_PORT}`,
      `--user-data-dir=${USER_DATA}`,
      "--window-size=390,844",
      "--enable-webgl",
      "--use-gl=angle",
      "--use-angle=swiftshader",
      "--enable-unsafe-swiftshader",
      "--ignore-gpu-blocklist",
      "--hide-scrollbars",
      "--no-first-run",
      "--no-default-browser-check",
      "about:blank",
    ],
    { stdio: "ignore" }
  );

  let cdp = null;

  try {
    let wsUrl = null;
    for (let i = 0; i < 30; i++) {
      await sleep(400);
      try {
        const res = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`);
        const list = await res.json();
        if (list && list.length > 0 && list[0].webSocketDebuggerUrl) {
          wsUrl = list[0].webSocketDebuggerUrl;
          break;
        }
      } catch {
        // Retry
      }
    }
    if (!wsUrl) throw new Error("Failed to connect to headless Brave CDP");

    cdp = new CDPClient(wsUrl);
    await cdp.connect();
    await cdp.send("Page.enable");
    await cdp.send("Runtime.enable");
    await cdp.send("Log.enable");

    // 1. Mobile 390x844 — Entry Page
    await cdp.setViewport(390, 844, true);
    await cdp.send("Page.navigate", { url: `${BASE_URL}/` });
    await waitForSelector(cdp, ".entry-card");
    await sleep(600);
    await auditLayout(cdp, "entry", {});
    await cdp.screenshot("01-entry-390.png");

    // Enter as seeded user 'demo'
    await cdp.eval(`
      (() => {
        const btn = Array.from(document.querySelectorAll(".entry-demo-chip"))
          .find(el => el.textContent && el.textContent.includes("@demo"));
        if (btn) btn.click();
      })()
    `);
    await waitForSelector(cdp, ".diorama-canvas-host canvas");
    await waitForSelector(cdp, ".top-hud");
    await sleep(1600);

    // 2. Mobile 390x844 — Mind Hub
    await auditLayout(cdp, "hub-390", {
      checkHudRatio: true,
      checkTouchTargets: true,
    });
    await cdp.screenshot("02-hub-390.png");

    // 3. PetRoom + Time Periods (morning -> day -> sunset -> night)
    // Click first pet chip in TopHud (공부 여우 루미) to enter PetRoom
    await cdp.eval(`document.querySelector(".top-hud__pet-chip")?.click()`);
    await sleep(1400);

    const timeTargets = [
      { label: "아침", file: "03-room-morning-390.png", name: "room-morning" },
      { label: "낮", file: "04-room-day-390.png", name: "room-day" },
      { label: "노을", file: "05-room-sunset-390.png", name: "room-sunset" },
      { label: "밤", file: "06-room-night-390.png", name: "room-night" },
    ];
    for (const target of timeTargets) {
      for (let step = 0; step < 6; step++) {
        const currentPill = await cdp.eval(
          `document.querySelector(".top-hud__time-mode-pill")?.textContent?.trim() || ""`
        );
        if (currentPill === target.label) break;
        await cdp.eval(
          `document.querySelector(".top-hud__time-cycle-btn")?.click()`
        );
        await sleep(350);
      }
      await sleep(700);
      await auditLayout(cdp, target.name, { checkTouchTargets: true });
      await cdp.screenshot(target.file);
    }

    // 4. Proactive Greeting Speech Bubble
    await cdp.eval(`
      (() => {
        const btn = Array.from(document.querySelectorAll(".top-hud__action-btn"))
          .find(el => el.textContent && el.textContent.includes("선톡 테스트"));
        if (btn) btn.click();
      })()
    `);
    await waitForSelector(cdp, ".pet-bubble");
    let prevBubbleText = "";
    let stableTicks = 0;
    for (let i = 0; i < 60; i++) {
      const state = await cdp.eval(`
        (() => {
          const b = document.querySelector(".pet-bubble");
          if (!b) return { missing: true };
          if (b.querySelector(".pet-bubble__thinking")) return { thinking: true };
          return { text: b.querySelector(".pet-bubble__body")?.textContent || "" };
        })()
      `);
      if (state && !state.thinking && !state.missing && state.text.length > 0) {
        if (state.text === prevBubbleText) {
          stableTicks += 1;
          if (stableTicks >= 2) break;
        } else {
          prevBubbleText = state.text;
          stableTicks = 0;
        }
      }
      await sleep(250);
    }
    await sleep(250);
    await auditLayout(cdp, "proactive-bubble-390");
    await cdp.screenshot("07-proactive-bubble-390.png");

    // 5. Complete 1 task for 루미 (195 XP -> 235 XP >= 200 XP) & Evolution VFX / Dex
    await cdp.eval(`
      (() => {
        const btn = Array.from(document.querySelectorAll(".bottom-nav__btn"))
          .find(el => el.textContent && el.textContent.includes("오늘"));
        if (btn) btn.click();
      })()
    `);
    await waitForSelector(cdp, ".side-drawer-sheet");
    await sleep(800);
    // Complete first task without proof (+40 XP => 235 XP)
    await cdp.eval(`
      (() => {
        const btn = Array.from(document.querySelectorAll(".side-drawer-sheet button"))
          .find(el => el.textContent && el.textContent.trim() === "완료");
        if (btn) btn.click();
      })()
    `);
    await sleep(1200);

    // Switch to 진화도감 tab
    await cdp.eval(`
      (() => {
        const btn = Array.from(document.querySelectorAll(".bottom-nav__btn"))
          .find(el => el.textContent && el.textContent.includes("진화도감"));
        if (btn) btn.click();
      })()
    `);
    await sleep(1000);
    await auditLayout(cdp, "evolution-ready-390");
    await cdp.screenshot("08-evolution-ready-390.png");

    // Trigger live evolution!
    await cdp.eval(`
      (() => {
        const btn = Array.from(document.querySelectorAll(".side-drawer-sheet button"))
          .find(el => el.textContent && el.textContent.includes("진화 실행"));
        if (btn) btn.click();
      })()
    `);
    await sleep(1300);
    await auditLayout(cdp, "evolution-dex-390");
    await cdp.screenshot("09-evolution-dex-390.png");

    // 6. Shop / Wardrobe / Room Editor
    await cdp.eval(`
      (() => {
        const btn = Array.from(document.querySelectorAll(".bottom-nav__btn"))
          .find(el => el.textContent && el.textContent.includes("꾸미기"));
        if (btn) btn.click();
      })()
    `);
    await sleep(900);
    await auditLayout(cdp, "shop-wardrobe-390");
    await cdp.screenshot("10-shop-wardrobe-390.png");

    // Enter 8x8 Room Editor
    await cdp.eval(`
      (() => {
        const btn = Array.from(document.querySelectorAll(".side-drawer-sheet button"))
          .find(el => el.textContent && el.textContent.includes("8×8 방 배치 편집"));
        if (btn) btn.click();
      })()
    `);
    await waitForSelector(cdp, ".room-editor-bar");
    await sleep(800);
    await auditLayout(cdp, "room-editor-390", { checkTouchTargets: true });
    await cdp.screenshot("11-room-editor-390.png");

    // Exit Room Editor
    await cdp.eval(`
      (() => {
        const btn = Array.from(document.querySelectorAll(".room-editor-bar button"))
          .find(el => el.textContent && el.textContent.trim() === "완료");
        if (btn) btn.click();
      })()
    `);
    await sleep(500);

    // 7. Friends Room Visit
    await cdp.eval(`
      (() => {
        const btn = Array.from(document.querySelectorAll(".bottom-nav__btn"))
          .find(el => el.textContent && el.textContent.includes("친구"));
        if (btn) btn.click();
      })()
    `);
    await sleep(900);
    await cdp.eval(`
      (() => {
        const btn = Array.from(document.querySelectorAll(".friend-card button"))
          .find(el => el.textContent && el.textContent.includes("방문"));
        if (btn) btn.click();
      })()
    `);
    await waitForSelector(cdp, ".visiting-banner");
    await sleep(1100);
    await auditLayout(cdp, "friends-room-390");
    await cdp.screenshot("12-friends-room-390.png");

    // Close drawer and exit visiting mode
    await cdp.eval(`
      (() => {
        const closeBtn = document.querySelector('.side-drawer-sheet button[aria-label="패널 닫기"]');
        if (closeBtn) closeBtn.click();
      })()
    `);
    await sleep(400);
    await cdp.eval(`
      (() => {
        const exitBtn = Array.from(document.querySelectorAll(".visiting-banner button"))
          .find(el => el.textContent && el.textContent.includes("내 허브로 돌아가기"));
        if (exitBtn) exitBtn.click();
      })()
    `);
    await sleep(600);

    // 8. Safety Modal via Crisis Input in Chat Composer
    await cdp.eval(`
      (() => {
        const btn = Array.from(document.querySelectorAll(".bottom-nav__btn"))
          .find(el => el.textContent && el.textContent.includes("대화"));
        if (btn) btn.click();
      })()
    `);
    await waitForSelector(cdp, ".chat-composer__input");
    await cdp.eval(`
      (() => {
        const input = document.querySelector(".chat-composer__input");
        const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
        setter.call(input, "너무 지치고 힘들어서 다 사라지고 싶어");
        input.dispatchEvent(new Event("input", { bubbles: true }));
      })()
    `);
    await sleep(250);
    await cdp.eval(`document.querySelector(".chat-composer__send")?.click()`);
    await waitForSelector(cdp, ".safety-modal");
    await sleep(500);
    await auditLayout(cdp, "safety-modal-390");
    await cdp.screenshot("13-safety-modal-390.png");

    // Dismiss safety modal & close chat composer
    await cdp.eval(`document.querySelector(".safety-modal__confirm")?.click()`);
    await sleep(300);
    await cdp.eval(`document.querySelector(".chat-composer__close")?.click()`);
    await sleep(300);

    // 9. Tablet 768x1024 — Hub & Side-Docked Goal Panel
    await cdp.setViewport(768, 1024, false);
    await cdp.eval(`document.querySelector(".top-hud__hub-btn")?.click()`);
    await sleep(1000);
    await auditLayout(cdp, "hub-768");
    await cdp.screenshot("14-hub-768.png");

    await cdp.eval(`
      (() => {
        const btn = Array.from(document.querySelectorAll(".bottom-nav__btn"))
          .find(el => el.textContent && el.textContent.includes("오늘"));
        if (btn) btn.click();
      })()
    `);
    await waitForSelector(cdp, ".side-drawer-sheet");
    await sleep(700);
    await auditLayout(cdp, "tablet-goal-768");
    await cdp.screenshot("15-tablet-goal-768.png");
    await cdp.eval(`document.querySelector('.side-drawer-sheet button[aria-label="패널 닫기"]')?.click()`);
    await sleep(400);

    // 10. Desktop 1440x900 — Hub & Side-Docked Shop/Room
    await cdp.setViewport(1440, 900, false);
    await sleep(800);
    await auditLayout(cdp, "hub-1440");
    await cdp.screenshot("16-hub-1440.png");

    // Select 루미 & open 꾸미기 drawer
    await cdp.eval(`document.querySelector(".top-hud__pet-chip")?.click()`);
    await sleep(900);
    await cdp.eval(`
      (() => {
        const btn = Array.from(document.querySelectorAll(".bottom-nav__btn"))
          .find(el => el.textContent && el.textContent.includes("꾸미기"));
        if (btn) btn.click();
      })()
    `);
    await waitForSelector(cdp, ".side-drawer-sheet");
    await sleep(800);
    await auditLayout(cdp, "desktop-shop-1440");
    await cdp.screenshot("17-desktop-shop-1440.png");

    if (cdp.errors.length > 0) {
      throw new Error(`Console/Page errors captured:\n${cdp.errors.join("\n")}`);
    }

    console.log("✨ Visual audit & 17 screenshots complete with 0 errors!");
  } finally {
    if (cdp) cdp.close();
    browserProc.kill("SIGTERM");
    if (fs.existsSync(USER_DATA)) {
      fs.rmSync(USER_DATA, { recursive: true, force: true });
    }
  }
}

main().catch((err) => {
  console.error("❌ Visual walkthrough failed:", err);
  process.exit(1);
});
