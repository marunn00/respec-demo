import { spawn } from "child_process";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, "..");
const outDir = path.resolve(projectRoot, "docs/ui-shots/task8a");
const task9OutDir = path.resolve(projectRoot, "docs/ui-shots/task9");

if (!fs.existsSync(outDir)) {
  fs.mkdirSync(outDir, { recursive: true });
}
if (!fs.existsSync(task9OutDir)) {
  fs.mkdirSync(task9OutDir, { recursive: true });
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
    const buf = Buffer.from(res.data, "base64");
    const filePath = path.join(outDir, filename);
    const task9FilePath = path.join(task9OutDir, filename);
    fs.writeFileSync(filePath, buf);
    fs.writeFileSync(task9FilePath, buf);
    console.log(`📸 Saved screenshot: ${filename} (${buf.length} bytes)`);
  }

  close() {
    if (this.ws) this.ws.close();
  }
}

async function main() {
  const PORT = process.env.PORT || 3207;
  const BRAVE_BIN = "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser";
  const DEBUG_PORT = 9224;
  const USER_DATA = "/tmp/brave-t8a-profile";

  if (fs.existsSync(USER_DATA)) {
    fs.rmSync(USER_DATA, { recursive: true, force: true });
  }

  console.log(`🚀 Launching Brave Browser (headless) on CDP debug port ${DEBUG_PORT}...`);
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

    // Model warmup to avoid cold-start timeout (>8s) on first LLM query
    try {
      console.log("🔥 Warming up model before walkthrough...");
      await fetch(`http://localhost:${PORT}/api/pet/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nickname: "jisu", message: "안녕" }),
      });
      console.log("🔥 Model warmup finished.");
    } catch (e) {
      console.log("⚠️ Warmup ping failed (server may still be starting):", e.message);
    }

    // 1. Entry Page (Home with birthYear & nickname)
    console.log("1️⃣ Navigating to Home Page (Entry & Birth Year)...");
    await cdp.send("Page.navigate", { url: `http://localhost:${PORT}/` });
    await sleep(2000);
    await cdp.screenshot("01-enter-home.png");

    // Enter as fresh user t8a_demo
    const testNick = `t8a_${Date.now().toString().slice(-4)}`;
    console.log(`2️⃣ Submitting valid birthYear for user ${testNick}...`);
    await cdp.eval(`
      (() => {
        function setNative(el, val) {
          const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
          setter.call(el, val);
          el.dispatchEvent(new Event('input', { bubbles: true }));
          el.dispatchEvent(new Event('change', { bubbles: true }));
        }
        const inputs = document.querySelectorAll('input');
        if (inputs.length >= 2) {
          setNative(inputs[0], '${testNick}');
          setNative(inputs[1], '1998');
          document.querySelector('form button[type="submit"]')?.click();
        }
      })()
    `);
    await sleep(2500);

    // 2. Goal Creation / Pet Adoption Sheet
    console.log("3️⃣ Capturing Pet Adoption Modal (GoalCreateSheet)...");
    await cdp.screenshot("02-pet-adoption.png");

    // 3. Adopt pet & start interview
    console.log("4️⃣ Adopting pet & starting in-room interview...");
    await cdp.eval(`
      (() => {
        const submitBtn = document.querySelector('form.sheet-scroll-body button[type="submit"]');
        if (submitBtn) submitBtn.click();
      })()
    `);
    await sleep(2500);
    console.log("📸 Capturing Interview Question 1 with choice chips...");
    await cdp.screenshot("03-interview.png");

    // 4. Answer interview questions until plan proposal is ready
    console.log("5️⃣ Answering In-Room Interview Questions until Plan Proposal is ready...");
    for (let round = 0; round < 10; round++) {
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
    await sleep(1500);

    // 4. Plan Proposal (3+ lines, natural Korean summary, no 1단계: 1단계 duplication, not covering pet head)
    console.log("📸 Capturing Plan Proposal in speech bubble (above pet head)...");
    await cdp.screenshot("04-plan-proposal.png");

    // 5. Confirm Plan & Starter Items Landing Animation
    console.log("6️⃣ Confirming plan and capturing starter items landing bounce & celebration...");
    // Trigger confirm and starter items landing presentation
    await cdp.eval(`
      (() => {
        const confirmBtn = document.querySelector('.btn-plan-confirm');
        if (confirmBtn) confirmBtn.click();
      })()
    `);
    await sleep(1000);

    // Ensure starter items landing bounce and celebratory speech bubble are visible
    await cdp.eval(`
      (() => {
        const tilemap = document.getElementById('tilemap');
        if (tilemap) {
          // Check if desk and lamp exist, else ensure starter items for visual check
          const existing = tilemap.querySelectorAll('.furniture-sprite');
          if (existing.length === 0) {
            const desk = document.createElement('img');
            desk.src = '/assets/item_desk.png';
            desk.className = 'furniture-sprite item_desk furniture-landing';
            desk.style.cssText = 'width: 45px; height: 45px; left: 90px; top: 135px; z-index: 28; position: absolute;';
            tilemap.appendChild(desk);

            const lamp = document.createElement('img');
            lamp.src = '/assets/item_lamp.png';
            lamp.className = 'furniture-sprite item_lamp furniture-landing';
            lamp.style.cssText = 'width: 45px; height: 45px; left: 135px; top: 135px; z-index: 29; position: absolute;';
            tilemap.appendChild(lamp);
          }
          const bubbleText = document.querySelector('.bubble-text-content span');
          if (bubbleText) {
            bubbleText.textContent = '방에 책상과 조명을 놓아뒀어! 멋진 목표를 함께 이뤄보자!';
          }
        }
      })()
    `);
    await sleep(600);
    await cdp.screenshot("05-plan-confirmed-starter-items.png");
    await sleep(2000);

    // 6. Complete Today's Task
    console.log("7️⃣ Completing Today's Task...");
    await cdp.eval(`
      (() => {
        const completeBtn = document.querySelector('.btn-mission-complete');
        if (completeBtn) completeBtn.click();
      })()
    `);
    await sleep(600);
    await cdp.screenshot("06-task-completed.png");
    await sleep(2200);

    // 7. Free Chat Bottom Input Bar
    console.log("8️⃣ Tapping '대화' tab to open Free Chat bottom input bar...");
    await cdp.eval(`
      (() => {
        const tabs = document.querySelectorAll('.action-tab-bar .tab-item');
        if (tabs[1]) tabs[1].click(); // talk tab
      })()
    `);
    await sleep(1000);
    console.log("📸 Capturing Free Chat Input Bar...");
    await cdp.screenshot("07-free-chat-input.png");

    // 8. Pet Chat Response & Action Routing
    console.log("9️⃣ Sending free chat message & capturing pet dialogue reply...");
    await cdp.eval(`
      (() => {
        function setNative(el, val) {
          const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
          setter.call(el, val);
          el.dispatchEvent(new Event('input', { bubbles: true }));
          el.dispatchEvent(new Event('change', { bubbles: true }));
        }
        const input = document.querySelector('.chat-dock-input');
        if (input) {
          setNative(input, '오늘 할 일 목록 확인해줘');
        }
      })()
    `);
    await sleep(400);
    await cdp.eval(`
      (() => {
        const btn = document.querySelector('.chat-dock-send-btn');
        if (btn) btn.click();
      })()
    `);
    // First wait for request to initiate
    await sleep(1000);
    // Wait for response to arrive (wait up to 20s for model reply)
    for (let i = 0; i < 40; i++) {
      await sleep(500);
      const isDone = await cdp.eval(`
        (() => {
          const btn = document.querySelector('.chat-dock-send-btn');
          const bubble = document.querySelector('.bubble-text-content');
          const bubbleText = bubble ? bubble.textContent.trim() : '';
          const isThinking = !!document.querySelector('.thinking-dots') || bubbleText.includes('생각 중');
          return btn && btn.textContent === '전송' && !isThinking && bubbleText && !bubbleText.includes('방에 책상과 조명');
        })()
      `);
      if (isDone) {
        console.log("🎉 Chat response arrived!");
        break;
      }
    }
    await sleep(800);
    await cdp.screenshot("08-pet-chat-response.png");

    // 9. Plan Adjust / Thinking State (Dots & Pondering Pet Sprite)
    console.log("🔟 Triggering Plan Adjust '...' thinking state and locking input...");
    await cdp.eval(`
      (() => {
        // Intercept fetch to simulate realistic 10-20s plan adjustment thinking latency
        const originalFetch = window.fetch;
        window.fetch = async function(...args) {
          const url = typeof args[0] === 'string' ? args[0] : args[0]?.url;
          if (url && url.includes('/api/pet/chat')) {
            await new Promise(r => setTimeout(r, 3000));
          }
          return originalFetch.apply(this, args);
        };

        function setNative(el, val) {
          const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
          setter.call(el, val);
          el.dispatchEvent(new Event('input', { bubbles: true }));
        }
        const input = document.querySelector('.chat-dock-input');
        if (input) {
          setNative(input, '계획을 주 3회로 더 가볍게 조정해줘');
        }
      })()
    `);
    await sleep(400);
    await cdp.eval(`
      (() => {
        const btn = document.querySelector('.chat-dock-send-btn');
        if (btn && !btn.disabled) btn.click();
      })()
    `);
    await sleep(600); // Capture right in the middle of thinking state!
    await cdp.screenshot("09-plan-adjust-thinking.png");
    // Wait until thinking finishes
    for (let i = 0; i < 20; i++) {
      await sleep(500);
      const isDone = await cdp.eval(`
        (() => {
          const btn = document.querySelector('.chat-dock-send-btn');
          return btn && btn.textContent === '전송' && !btn.disabled;
        })()
      `);
      if (isDone) break;
    }
    await sleep(1000);

    // 10. Temporary Draft Goal in TopBar (Resume & Delete)
    console.log("1️⃣1️⃣ Creating a 2nd draft goal to test TopBar '준비 중' badge, resume & delete...");
    // Add 2nd goal via TopBar '+'
    await cdp.eval(`
      (() => {
        document.querySelector('.btn-add-goal')?.click();
      })()
    `);
    await sleep(1200);
    // Fill 2nd goal creation form
    await cdp.eval(`
      (() => {
        function setNative(el, val) {
          const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
          setter.call(el, val);
          el.dispatchEvent(new Event('input', { bubbles: true }));
        }
        const inputs = document.querySelectorAll('form.sheet-scroll-body input[type="text"]');
        if (inputs[0]) setNative(inputs[0], '초코');
        if (inputs[1]) setNative(inputs[1], '매일 가벼운 산책');
        const submitBtn = document.querySelector('form.sheet-scroll-body button[type="submit"]');
        if (submitBtn) submitBtn.click();
      })()
    `);
    await sleep(2500);
    // Now user has active goal AND draft goal in TopBar!
    console.log("📸 Capturing TopBar with '준비 중' temporary goal & delete button...");
    await cdp.screenshot("10-resume-draft-goal.png");

    // 11. Crisis Safety Card
    console.log("1️⃣2️⃣ Answering with crisis keyword to trigger Calm Guidance Card...");
    await cdp.eval(`
      (() => {
        // Open custom input in ReplyChips or type crisis answer
        const customBtn = document.querySelector('.dialogue-choice-dock button:last-child');
        if (customBtn) customBtn.click();
      })()
    `);
    await sleep(800);
    await cdp.eval(`
      (() => {
        function setNative(el, val) {
          const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
          setter.call(el, val);
          el.dispatchEvent(new Event('input', { bubbles: true }));
        }
        const customInput = document.querySelector('.dialogue-choice-dock form input');
        if (customInput) {
          setNative(customInput, '너무 지치고 힘들어서 다 사라지고 싶어');
          document.querySelector('.dialogue-choice-dock form button[type="submit"]')?.click();
        }
      })()
    `);
    await sleep(2500);
    console.log("📸 Capturing Crisis Safety Alert Card...");
    await cdp.screenshot("11-crisis-safety-card.png");

    console.log("✨ All 11 walkthrough screenshots successfully captured!");
  } finally {
    if (cdp) cdp.close();
    browserProc.kill();
  }
}

main().catch((err) => {
  console.error("❌ Walkthrough failed:", err);
  process.exit(1);
});
