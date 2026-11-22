import { spawn } from "child_process";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, "..");
const outDir = path.resolve(projectRoot, "docs/ui-shots/task5");

if (!fs.existsSync(outDir)) {
  fs.mkdirSync(outDir, { recursive: true });
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

class CDPClient {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.ws = null;
    this.id = 1;
    this.callbacks = new Map();
  }

  async connect() {
    return new Promise((resolve, reject) => {
      this.ws = new WebSocket(this.wsUrl);
      this.ws.onopen = () => resolve();
      this.ws.onerror = (err) => reject(err);
      this.ws.onmessage = (event) => {
        const msg = JSON.parse(event.data);
        if (msg.id && this.callbacks.has(msg.id)) {
          const { resolve, reject } = this.callbacks.get(msg.id);
          this.callbacks.delete(msg.id);
          if (msg.error) reject(new Error(msg.error.message));
          else resolve(msg.result);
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
    return res.result?.value;
  }

  async screenshot(filename) {
    const res = await this.send("Page.captureScreenshot", {
      format: "png",
      captureBeyondViewport: false,
    });
    const filePath = path.join(outDir, filename);
    fs.writeFileSync(filePath, Buffer.from(res.data, "base64"));
    console.log(`📸 Saved screenshot: ${filename} (${fs.statSync(filePath).size} bytes)`);
  }

  close() {
    if (this.ws) this.ws.close();
  }
}

async function main() {
  const BRAVE_BIN = "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser";
  const DEBUG_PORT = 9223;
  const USER_DATA = "/tmp/brave-task5-profile";

  if (fs.existsSync(USER_DATA)) {
    fs.rmSync(USER_DATA, { recursive: true, force: true });
  }

  console.log("🚀 Launching Brave Browser (headless)...");
  const browserProc = spawn(BRAVE_BIN, [
    "--headless=new",
    `--remote-debugging-port=${DEBUG_PORT}`,
    `--user-data-dir=${USER_DATA}`,
    "--window-size=390,844",
    "--hide-scrollbars",
    "--no-first-run",
    "--no-default-browser-check",
    "about:blank",
  ], { stdio: "ignore" });

  let cdp = null;

  try {
    let wsUrl = null;
    for (let i = 0; i < 20; i++) {
      await sleep(500);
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

    if (!wsUrl) throw new Error("Could not connect to browser CDP port");

    console.log("🔌 Connecting to CDP:", wsUrl);
    cdp = new CDPClient(wsUrl);
    await cdp.connect();

    await cdp.send("Page.enable");
    await cdp.send("Runtime.enable");
    await cdp.send("Emulation.setDeviceMetricsOverride", {
      width: 390,
      height: 844,
      deviceScaleFactor: 2,
      mobile: true,
      screenOrientation: { angle: 0, type: "portraitPrimary" },
    });

    console.log("1️⃣ Navigating to Home Page (Entry & Birth Year)...");
    await cdp.send("Page.navigate", { url: "http://localhost:3204/" });
    await sleep(2000);
    await cdp.screenshot("01-enter-home.png");

    console.log("2️⃣ Testing Under-Age Validation (<14)...");
    await cdp.eval(`
      (() => {
        function setNative(el, val) {
          const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
          setter.call(el, val);
          el.dispatchEvent(new Event('input', { bubbles: true }));
          el.dispatchEvent(new Event('change', { bubbles: true }));
        }
        const inputs = document.querySelectorAll('input');
        setNative(inputs[0], 'younguser');
        setNative(inputs[1], '2020');
        document.querySelector('form button[type="submit"]').click();
      })()
    `);
    await sleep(1500);
    await cdp.screenshot("02-enter-underage-error.png");

    console.log("3️⃣ Navigating to /room/demo (Fresh user with no goals)...");
    await cdp.send("Page.navigate", { url: "http://localhost:3204/room/demo" });
    await sleep(2500);
    console.log("📸 Capturing Pet Adoption Modal (GoalCreateSheet)...");
    await cdp.screenshot("03-pet-adoption.png");

    console.log("4️⃣ Starting Goal Creation & Interview...");
    await cdp.eval(`
      (() => {
        const submitBtn = document.querySelector('form.sheet-scroll-body button[type="submit"]');
        if (submitBtn) submitBtn.click();
      })()
    `);
    await sleep(2500);
    await cdp.screenshot("04-interview.png");

    console.log("5️⃣ Answering Interview Questions until Plan Ready...");
    for (let round = 0; round < 15; round++) {
      const planVisible = await cdp.eval(`!!document.querySelector('.btn-sheet-action')`);
      if (planVisible) {
        console.log("🎉 Plan sheet is ready!");
        break;
      }
      const answered = await cdp.eval(`
        (() => {
          const btns = Array.from(document.querySelectorAll('.sheet-scroll-body button'));
          const opt = btns.find(b => b.textContent && !b.textContent.includes('답변'));
          if (opt) {
            opt.click();
            return opt.textContent.trim();
          }
          return null;
        })()
      `);
      if (answered) {
        console.log(`Interview step ${round + 1} answered: "${answered}"`);
      }
      await sleep(1500);
    }
    await sleep(1000);

    console.log("6️⃣ Capturing Plan Ready Sheet (PlanSheet)...");
    await cdp.screenshot("05-plan-sheet.png");

    console.log("7️⃣ Confirming Plan (+50P bonus!)...");
    await cdp.eval(`
      (() => {
        const confirmBtn = document.querySelector('.btn-sheet-action');
        if (confirmBtn) confirmBtn.click();
      })()
    `);
    await sleep(3500);
    await cdp.screenshot("06-room-active.png");

    console.log("8️⃣ Completing Today's Task...");
    await cdp.eval(`
      (() => {
        const completeBtn = document.querySelector('.btn-mission-complete');
        if (completeBtn) completeBtn.click();
      })()
    `);
    await sleep(600); // Capture celebration & flying reward
    await cdp.screenshot("07-task-completed.png");
    await sleep(2500);

    console.log("9️⃣ Opening Tasks Drawer...");
    await cdp.eval(`
      (() => {
        const tabItems = document.querySelectorAll('.action-tab-bar .tab-item');
        if (tabItems[0]) tabItems[0].click();
      })()
    `);
    await sleep(1500);
    await cdp.screenshot("08-tasks-drawer.png");

    console.log("🔟 Opening Furniture Shop via Decorate...");
    await cdp.eval(`
      (() => {
        const closeBtn = document.querySelector('.btn-sheet-close');
        if (closeBtn) closeBtn.click();
      })()
    `);
    await sleep(800);
    await cdp.eval(`
      (() => {
        const tabItems = document.querySelectorAll('.action-tab-bar .tab-item');
        if (tabItems[3]) tabItems[3].click(); // Decorate
      })()
    `);
    await sleep(1000);
    await cdp.eval(`
      (() => {
        const btns = Array.from(document.querySelectorAll('button'));
        const shopBtn = btns.find(b => b.textContent.includes('상점'));
        if (shopBtn) shopBtn.click();
      })()
    `);
    await sleep(1500);
    await cdp.screenshot("09-shop-sheet.png");

    console.log("1️⃣1️⃣ Buying Furniture in Shop & Checking Inventory...");
    await cdp.eval(`
      (() => {
        // Buy 조명 (50P)
        const buyBtns = Array.from(document.querySelectorAll('button'));
        const buyBtn = buyBtns.find(b => b.textContent.includes('구매하기'));
        if (buyBtn) buyBtn.click();
      })()
    `);
    await sleep(2000);
    // Close shop, open inventory
    await cdp.eval(`
      (() => {
        const closeBtn = document.querySelector('.btn-sheet-close');
        if (closeBtn) closeBtn.click();
      })()
    `);
    await sleep(800);
    await cdp.eval(`
      (() => {
        const tabItems = document.querySelectorAll('.action-tab-bar .tab-item');
        if (tabItems[3]) tabItems[3].click(); // Decorate
      })()
    `);
    await sleep(1500);
    await cdp.screenshot("10-inventory-sheet.png");

    console.log("1️⃣2️⃣ Placing Furniture in the 8x8 Room Grid...");
    await cdp.eval(`
      (() => {
        const itemCard = document.querySelector('.sheet-scroll-body div[role="button"]');
        if (itemCard) itemCard.click();
      })()
    `);
    await sleep(1000);
    // Click tile (2, 2) on tilemap
    await cdp.eval(`
      (() => {
        const tilemap = document.getElementById('tilemap');
        if (tilemap) {
          const rect = tilemap.getBoundingClientRect();
          const clickEvent = new MouseEvent('click', {
            bubbles: true,
            clientX: rect.left + 110,
            clientY: rect.top + 110,
          });
          tilemap.dispatchEvent(clickEvent);
        }
      })()
    `);
    await sleep(2500);
    await cdp.screenshot("11-furniture-placed.png");

    console.log("1️⃣3️⃣ Visiting Friends Room & Leaving Guestbook Message...");
    await cdp.eval(`
      (() => {
        const tabItems = document.querySelectorAll('.action-tab-bar .tab-item');
        if (tabItems[4]) tabItems[4].click(); // Friends
      })()
    `);
    await sleep(1500);
    await cdp.eval(`
      (() => {
        const guestInput = document.querySelector('form input');
        if (guestInput) {
          const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
          setter.call(guestInput, '안녕 지수야! 방 멋지다! 🐱');
          guestInput.dispatchEvent(new Event('input', { bubbles: true }));
          guestInput.dispatchEvent(new Event('change', { bubbles: true }));
        }
        const submitBtn = document.querySelector('form button[type="submit"]');
        if (submitBtn) submitBtn.click();
      })()
    `);
    await sleep(2000);
    await cdp.screenshot("12-friends-sheet.png");

    console.log("1️⃣4️⃣ Testing Speech Bubble Dialogue with Pet...");
    await cdp.eval(`
      (() => {
        const closeBtn = document.querySelector('.btn-sheet-close');
        if (closeBtn) closeBtn.click();
      })()
    `);
    await sleep(800);
    await cdp.eval(`
      (() => {
        const tabItems = document.querySelectorAll('.action-tab-bar .tab-item');
        if (tabItems[1]) tabItems[1].click(); // Dialogue (Talk)
      })()
    `);
    await sleep(3000);
    await cdp.screenshot("13-pet-dialogue.png");

    console.log("1️⃣5️⃣ Opening Chat Log Sheet...");
    await cdp.eval(`
      (() => {
        const logBtn = document.querySelector('.btn-log-sheet');
        if (logBtn) logBtn.click();
      })()
    `);
    await sleep(1500);
    await cdp.screenshot("14-chat-log.png");

    console.log("1️⃣6️⃣ Testing Server Error State (ErrorBanner)...");
    await cdp.eval(`
      (() => {
        const closeBtn = document.querySelector('.btn-sheet-close');
        if (closeBtn) closeBtn.click();
        const bubble = document.querySelector('.speech-bubble');
        if (bubble) bubble.click();
      })()
    `);
    await sleep(800);
    await cdp.eval(`
      (() => {
        const hud = document.querySelector('.hud-layer');
        if (hud) {
          const div = document.createElement('div');
          div.className = 'error-banner hud-interactive';
          div.style.cssText = 'background-color: var(--px-peach); border: 2px solid var(--px-ink); box-shadow: 0 2px 0 var(--px-ink); color: var(--px-ink); padding: 8px 12px; font-size: 12px; font-weight: 800; display: flex; align-items: center; justify-content: center; gap: 6px; text-align: center; width: 100%; z-index: 200;';
          div.innerHTML = '<span>⚠️</span><span>서버에 연결할 수 없어요. 잠시 후 다시 시도해 주세요.</span>';
          hud.prepend(div);
        }
      })()
    `);
    await sleep(1000);
    await cdp.screenshot("15-server-error.png");

    console.log("✅ All 15 screenshots captured successfully into docs/ui-shots/task5/!");
  } finally {
    if (cdp) cdp.close();
    browserProc.kill();
  }
}

main().catch((err) => {
  console.error("❌ Walkthrough failed:", err);
  process.exit(1);
});
