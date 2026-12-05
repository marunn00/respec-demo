import { composePetFrame, GRID_SIZE } from "./vendor/pixel-engine.mjs";
import engineManifest from "./vendor/pixel-engine-manifest.mjs";
import {
  chatRoleClass,
  filterPendingTasks,
  resolveRenderableGenome,
} from "./pet-helpers.mjs";

const SUPPORTED_SPECIES =
  engineManifest && Array.isArray(engineManifest.species) ? engineManifest.species : null;

const nameEl = document.getElementById("pet-name");
const levelEl = document.getElementById("pet-level");
const avatarEl = document.getElementById("avatar");
const messagesEl = document.getElementById("messages");
const tasksEl = document.getElementById("tasks");
const taskListEl = document.getElementById("task-list");
const formEl = document.getElementById("chat-form");
const inputEl = document.getElementById("chat-input");
const sendBtn = document.getElementById("send-btn");

let petId = null;
let pet = null;
let messages = [];
let pending = false;

function renderAvatar() {
  const ctx = avatarEl.getContext("2d");
  ctx.clearRect(0, 0, avatarEl.width, avatarEl.height);
  if (!pet) return;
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

function renderHeader() {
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
    li.textContent = m.content;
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
      btn.disabled = true;
      const res = await window.respecPet.completeTask(task.id);
      if (!res || !res.ok) btn.disabled = false;
    });
    li.append(title, btn);
    taskListEl.appendChild(li);
  }
}

window.respecPet.onChatContext((ctx) => {
  if (!ctx) return;
  const switched = ctx.petId !== petId;
  petId = ctx.petId;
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

formEl.addEventListener("submit", async (e) => {
  e.preventDefault();
  const text = inputEl.value.trim();
  if (!text || pending) return;
  const forPet = petId;
  inputEl.value = "";
  messages = [...messages, { role: "user", content: text }];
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
});

document.getElementById("close-btn").addEventListener("click", () => {
  window.respecPet.closeChat();
});
document.getElementById("open-main-btn").addEventListener("click", () => {
  window.respecPet.openMain();
});
document.getElementById("recall-btn").addEventListener("click", () => {
  window.respecPet.recallPet();
});
window.addEventListener("keydown", (e) => {
  if (e.key === "Escape") window.respecPet.closeChat();
});

renderHeader();
renderMessages();
