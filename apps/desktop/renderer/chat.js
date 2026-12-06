import {
  chatRoleClass,
  extractAgentReason,
  filterPendingTasks,
  isNightHourKst,
  resolveRenderableGenome,
} from "./pet-helpers.mjs";

let composePetFrame = null;
let GRID_SIZE = 32;
let SUPPORTED_SPECIES = null;

async function loadPixelEngine() {
  try {
    const [engineMod, manifestMod] = await Promise.all([
      import("./vendor/pixel-engine.mjs"),
      import("./vendor/pixel-engine-manifest.mjs"),
    ]);
    composePetFrame = engineMod.composePetFrame;
    GRID_SIZE = engineMod.GRID_SIZE || 32;
    avatarEl.width = GRID_SIZE;
    avatarEl.height = GRID_SIZE;
    const manifest = manifestMod && manifestMod.default ? manifestMod.default : manifestMod;
    SUPPORTED_SPECIES = manifest && Array.isArray(manifest.species) ? manifest.species : null;
  } catch {
    // Allow renderer preview/UI logic to run even if vendor bundle hasn't been built yet.
  }
}

const nameEl = document.getElementById("pet-name");
const levelEl = document.getElementById("pet-level");
const avatarEl = document.getElementById("avatar");
const messagesEl = document.getElementById("messages");
const tasksEl = document.getElementById("tasks");
const taskListEl = document.getElementById("task-list");
const quickChipsEl = document.getElementById("quick-chips");
const formEl = document.getElementById("chat-form");
const inputEl = document.getElementById("chat-input");
const sendBtn = document.getElementById("send-btn");

let petId = null;
let pet = null;
let messages = [];
let pending = false;

function applyTheme(explicitNight) {
  const params = typeof window !== "undefined" ? new URLSearchParams(window.location.search) : null;
  const timeParam = params ? params.get("time") : null;
  let night = isNightHourKst();
  if (typeof explicitNight === "boolean") night = explicitNight;
  else if (timeParam === "night") night = true;
  else if (timeParam === "day") night = false;
  document.documentElement.dataset.time = night ? "night" : "day";
}

function renderAvatar() {
  const ctx = avatarEl.getContext("2d");
  ctx.clearRect(0, 0, avatarEl.width, avatarEl.height);
  if (!pet || !composePetFrame) return;
  try {
    const rgba = composePetFrame(
      resolveRenderableGenome(pet.genome, SUPPORTED_SPECIES),
      pet.wearables || { head: null, face: null, back: null },
      "idle",
      0,
      "front"
    );
    const img = new ImageData(new Uint8ClampedArray(rgba), GRID_SIZE, GRID_SIZE);
    ctx.putImageData(img, 0, 0);
  } catch {
    // Avatar is decorative; ignore render failures.
  }
}

const QUICK_CHIPS = {
  weather: [["오늘 날씨", "오늘 날씨 어때?"], ["우산 필요해?", "오늘 우산 필요해?"], ["뭐 입을까", "오늘 뭐 입을까?"]],
  meal: [["물 한 잔", "물 한 잔 마셨어"], ["점심 기록", "점심 먹었어"], ["뭐 먹지", "뭐 먹을까?"]],
  saju: [["오늘 기운", "오늘 운세 어때?"], ["조심할 것", "오늘 조심할 거 있어?"]],
};

/** Quick chips follow the pet's job (a weather pet never offers 오늘 기운). */
function renderQuickChips() {
  if (!quickChipsEl) return;
  const cat = pet && pet.category;
  const chips = QUICK_CHIPS[cat === "compat" || cat === "love" ? "saju" : cat] || QUICK_CHIPS.saju;
  quickChipsEl.replaceChildren(
    ...chips.map(([label, msg]) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "quick-chip";
      b.dataset.msg = msg;
      b.textContent = label;
      return b;
    })
  );
}

function renderHeader() {
  renderQuickChips();
  nameEl.textContent = pet && pet.name ? pet.name : "내 펫";
  levelEl.textContent = pet ? `Lv.${pet.level || 1}` : "Lv.-";
  renderAvatar();
}

function renderMessages() {
  messagesEl.innerHTML = "";
  if (messages.length === 0) {
    const li = document.createElement("li");
    li.className = "empty";
    li.textContent = pending ? "" : "아직 나눈 대화가 없어요. 먼저 말을 걸어 보세요!";
    messagesEl.appendChild(li);
  }
  for (const m of messages) {
    const li = document.createElement("li");
    li.className = `msg ${chatRoleClass(m)}`;
    const bodyEl = document.createElement("span");
    bodyEl.className = "msg-body";
    bodyEl.textContent = m.content;
    li.appendChild(bodyEl);
    const reason = extractAgentReason(m);
    if (reason) {
      const whyEl = document.createElement("span");
      whyEl.className = "msg-why";
      whyEl.textContent = `왜? · ${reason}`;
      li.appendChild(whyEl);
    }
    messagesEl.appendChild(li);
  }
  if (pending) {
    const li = document.createElement("li");
    li.className = "msg pet typing";
    li.textContent = "생각 중...";
    messagesEl.appendChild(li);
  }
  messagesEl.scrollTop = messagesEl.scrollHeight;
}

function renderTasks(tasks) {
  const todo = filterPendingTasks(tasks, 3);
  tasksEl.classList.toggle("hidden", todo.length === 0);
  taskListEl.innerHTML = "";
  for (const task of todo) {
    const li = document.createElement("li");
    li.className = "task";
    const title = document.createElement("span");
    title.textContent = task.title;
    title.title = task.title;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = "완료";
    btn.addEventListener("click", async () => {
      if (!window.respecPet) return;
      btn.disabled = true;
      const res = await window.respecPet.completeTask(task.id);
      if (!res || !res.ok) btn.disabled = false;
    });
    li.append(title, btn);
    taskListEl.appendChild(li);
  }
}

async function sendMessage(rawText) {
  const text = rawText.trim();
  if (!text || pending) return;
  const forPet = petId;
  messages = [...messages, { role: "user", content: text }];
  if (!window.respecPet) {
    renderMessages();
    return;
  }
  pending = true;
  sendBtn.disabled = true;
  renderMessages();
  try {
    const res = await window.respecPet.sendChat(text);
    if (forPet !== petId) return; // popover switched pets meanwhile
    const reply = res && res.reply ? res.reply : "응답을 받아오지 못했어. 다시 말해줄래?";
    messages = [...messages, { role: "assistant", content: reply }];
    if (res && res.pet) {
      pet = res.pet;
      renderHeader();
    }
  } finally {
    pending = false;
    sendBtn.disabled = false;
    renderMessages();
    inputEl.focus();
  }
}

if (window.respecPet) {
  window.respecPet.onChatContext((ctx) => {
    if (!ctx) return;
    const switched = ctx.petId !== petId;
    petId = ctx.petId;
    if (typeof ctx.isNight === "boolean") applyTheme(ctx.isNight);
    if (ctx.pet) pet = ctx.pet;
    else if (switched) pet = null;
    if (Array.isArray(ctx.messages)) {
      messages = ctx.messages;
    } else if (switched) {
      messages = [];
    }
    if (switched) {
      pending = false;
      inputEl.value = "";
    }
    renderHeader();
    renderMessages();
    renderTasks(ctx.tasks);
    inputEl.focus();
  });
}

formEl.addEventListener("submit", async (e) => {
  e.preventDefault();
  const text = inputEl.value.trim();
  if (!text || pending) return;
  inputEl.value = "";
  await sendMessage(text);
});

if (quickChipsEl) {
  quickChipsEl.addEventListener("click", (e) => {
    const chip = e.target.closest?.(".quick-chip");
    if (!chip) return;
    const msg = chip.getAttribute("data-msg") || chip.textContent || "";
    void sendMessage(msg);
  });
}

document.getElementById("close-btn").addEventListener("click", () => {
  window.respecPet?.closeChat();
});
document.getElementById("open-main-btn").addEventListener("click", () => {
  window.respecPet?.openMain();
});
document.getElementById("recall-btn").addEventListener("click", () => {
  window.respecPet?.recallPet();
});
window.addEventListener("keydown", (e) => {
  if (e.key === "Escape") window.respecPet?.closeChat();
});

applyTheme();
if (!window.respecPet && new URLSearchParams(window.location.search).get("preview") === "1") {
  pet = {
    name: "별이",
    level: 4,
    genome: { species: "spirit", formStage: 1, paletteId: "default", rarity: "common" },
    wearables: { head: null, face: null, back: null },
  };
  messages = [
    {
      role: "assistant",
      isProactive: true,
      content: "오늘 점심 맛있게 챙겼어? 물도 한 잔 마시면 좋겠다.",
      agentReason: "오늘 점심 기록이 아직 보이지 않아서 가볍게 물어봤어요",
    },
    { role: "user", content: "방금 물 마셨어!" },
  ];
}
renderHeader();
renderMessages();
loadPixelEngine().then(() => renderAvatar());
