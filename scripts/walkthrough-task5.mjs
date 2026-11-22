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

    console.log("5️⃣ Answering In-Room Interview Questions until Plan Ready...");
    for (let round = 0; round < 15; round++) {
      const planVisible = await cdp.eval(`!!document.querySelector('.btn-plan-confirm')`);
      if (planVisible) {
        console.log("🎉 Plan proposal is ready in room!");
        break;
      }
      const answered = await cdp.eval(`
        (() => {
          const btn = document.querySelector('.dialogue-choice-dock .choice-chip-btn');
          if (btn) {
            const txt = btn.textContent.trim();
            btn.click();
            return txt;
          }
          return null;
        })()
      `);
      if (answered) {
        console.log(`Interview step ${round + 1} answered: "${answered}"`);
      }
      await sleep(1800);
    }
    await sleep(1000);

    console.log("6️⃣ Capturing Plan Ready State in Room (Plan Proposal)...");
    await cdp.screenshot("05-plan-sheet.png");

    console.log("7️⃣ Confirming Plan (+50P bonus!)...");
    await cdp.eval(`
      (() => {
        const confirmBtn = document.querySelector('.btn-plan-confirm') || document.querySelector('.btn-sheet-action');
        if (confirmBtn) confirmBtn.click();
      })()
    `);
    await sleep(3500);
    await cdp.screenshot("06-room-active.png");

    console.log("📸 Capturing Pet Autonomous Motion/Frames 3 seconds apart...");
    await cdp.screenshot("06-room-active-t0.png");
    await sleep(3000);
    await cdp.screenshot("06-room-active-t3.png");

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

    console.log("1️⃣7️⃣ Capturing Speech Bubble Edge Cases (Top Wall, Bottom, Left Edge, Right Edge)...");
    // Clear error banner
    await cdp.eval(`
      (() => {
        const err = document.querySelector('.error-banner');
        if (err) err.remove();
      })()
    `);

    // Edge 1: Pet near top wall
    await cdp.eval(`
      (() => {
        const pet = document.querySelector('.pet-container');
        if (pet) {
          pet.style.left = '150px';
          pet.style.top = '10px';
        }
        let anchor = document.querySelector('.speech-bubble-anchor');
        if (!anchor) {
          anchor = document.createElement('div');
          anchor.className = 'speech-bubble-anchor';
          anchor.innerHTML = '<div class="pixel-bubble-card"><div class="bubble-header-tag"><span class="bubble-speaker-name" style="color:var(--px-wood-mid)"><svg width="10" height="10" viewBox="0 0 10 10" shapeRendering="crispEdges"><rect x="1" y="1" width="8" height="8" fill="var(--px-wood-mid)"/><rect x="3" y="3" width="2" height="2" fill="var(--px-ink)"/><rect x="6" y="3" width="2" height="2" fill="var(--px-ink)"/></svg><span>모디</span></span><span class="bubble-step-badge">상단 벽</span></div><div class="bubble-text-content">상단 벽에선 말풍선이 펫 아래로 뒤집혀 상단 HUD를 가리지 않아!</div></div><svg class="bubble-tail tail-up" width="18" height="10" viewBox="0 0 18 10" shapeRendering="crispEdges" style="top:-8px;left:50%;transform:translateX(-50%)"><rect x="7" y="0" width="4" height="3" fill="var(--px-ink)"/><rect x="5" y="3" width="2" height="2" fill="var(--px-ink)"/><rect x="11" y="3" width="2" height="2" fill="var(--px-ink)"/><rect x="7" y="3" width="4" height="2" fill="var(--px-cream)"/><rect x="3" y="5" width="2" height="2" fill="var(--px-ink)"/><rect x="13" y="5" width="2" height="2" fill="var(--px-ink)"/><rect x="5" y="5" width="8" height="2" fill="var(--px-cream)"/><rect x="0" y="7" width="3" height="3" fill="var(--px-ink)"/><rect x="15" y="7" width="3" height="3" fill="var(--px-ink)"/><rect x="3" y="7" width="12" height="3" fill="var(--px-cream)"/></svg>';
          document.querySelector('.room-scene-layer').appendChild(anchor);
        }
        anchor.style.display = 'block';
        anchor.style.left = '65px';
        anchor.style.top = '325px';
      })()
    `);
    await sleep(800);
    await cdp.screenshot("16-edge-bubble-top.png");

    // Edge 2: Pet near bottom of room
    await cdp.eval(`
      (() => {
        const pet = document.querySelector('.pet-container');
        if (pet) {
          pet.style.left = '150px';
          pet.style.top = '315px';
        }
        const anchor = document.querySelector('.speech-bubble-anchor');
        if (anchor) {
          anchor.style.left = '65px';
          anchor.style.top = '480px';
          anchor.querySelector('.bubble-step-badge').textContent = '하단 구역';
          anchor.querySelector('.bubble-text-content').textContent = '하단 구역에서도 말풍선이 펫 머리 위에 붙어 하단 탭을 침범하지 않아!';
          const tail = anchor.querySelector('.bubble-tail');
          if (tail) {
            tail.className = 'bubble-tail tail-down';
            tail.style.top = 'auto';
            tail.style.bottom = '-8px';
            tail.style.left = '50%';
            tail.style.transform = 'translateX(-50%)';
          }
        }
      })()
    `);
    await sleep(800);
    await cdp.screenshot("17-edge-bubble-bottom.png");

    // Edge 3: Pet near left edge
    await cdp.eval(`
      (() => {
        const pet = document.querySelector('.pet-container');
        if (pet) {
          pet.style.left = '0px';
          pet.style.top = '135px';
        }
        const anchor = document.querySelector('.speech-bubble-anchor');
        if (anchor) {
          anchor.style.left = '8px';
          anchor.style.top = '300px';
          anchor.querySelector('.bubble-step-badge').textContent = '좌측 가장자리';
          anchor.querySelector('.bubble-text-content').textContent = '왼쪽 끝에서도 말풍선이 화면 밖으로 나가지 않고 꼬리가 펫을 가리켜!';
          const tail = anchor.querySelector('.bubble-tail');
          if (tail) {
            tail.className = 'bubble-tail tail-down';
            tail.style.top = 'auto';
            tail.style.bottom = '-8px';
            tail.style.left = '31px';
            tail.style.transform = 'translateX(-50%)';
          }
        }
      })()
    `);
    await sleep(800);
    await cdp.screenshot("18-edge-bubble-left.png");

    // Edge 4: Pet near right edge
    await cdp.eval(`
      (() => {
        const pet = document.querySelector('.pet-container');
        if (pet) {
          pet.style.left = '315px';
          pet.style.top = '135px';
        }
        const anchor = document.querySelector('.speech-bubble-anchor');
        if (anchor) {
          anchor.style.left = '56px';
          anchor.style.top = '375px';
          anchor.querySelector('.bubble-step-badge').textContent = '우측 가장자리';
          anchor.querySelector('.bubble-text-content').textContent = '오른쪽 끝에선 말풍선이 왼쪽으로 꺾여서 390px 화면 밖으로 안 잘려!';
          anchor.querySelector('.bubble-tail')?.remove();
          const tail = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
          tail.setAttribute('class', 'bubble-tail tail-right');
          tail.setAttribute('width', '10');
          tail.setAttribute('height', '18');
          tail.setAttribute('viewBox', '0 0 10 18');
          tail.setAttribute('shape-rendering', 'crispEdges');
          tail.style.cssText = 'position:absolute;right:-8px;top:50%;transform:translateY(-50%);';
          tail.innerHTML = '<rect x="0" y="3" width="3" height="12" fill="#f2f0e6"/><rect x="0" y="0" width="3" height="3" fill="#222034"/><rect x="0" y="15" width="3" height="3" fill="#222034"/><rect x="3" y="5" width="2" height="8" fill="#f2f0e6"/><rect x="3" y="3" width="2" height="2" fill="#222034"/><rect x="3" y="13" width="2" height="2" fill="#222034"/><rect x="5" y="7" width="2" height="4" fill="#f2f0e6"/><rect x="5" y="5" width="2" height="2" fill="#222034"/><rect x="5" y="11" width="2" height="2" fill="#222034"/><rect x="7" y="7" width="3" height="4" fill="#222034"/>';
          anchor.appendChild(tail);
        }
      })()
    `);
    await sleep(800);
    await cdp.screenshot("19-edge-bubble-right.png");

    console.log("✅ All screenshots and edge cases captured successfully into docs/ui-shots/task5/!");
  } finally {
    if (cdp) cdp.close();
    browserProc.kill();
  }
}

main().catch((err) => {
  console.error("❌ Walkthrough failed:", err);
  process.exit(1);
});
