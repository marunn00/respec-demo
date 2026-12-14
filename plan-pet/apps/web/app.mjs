import { createLinearizableClient } from "/workframe/client-sync.mjs";
import { mountStudio } from "./pixel-sprites.mjs";

const app = document.querySelector("#app");
const toastEl = document.querySelector("#toast");

let token = "";
let view = null;
let expanded = false;
let drawer = false;
let selected = null;
let finishingId = null;
let pendingPhotoBase64 = null;
let busySummary = "";
let clockLeft = 0;
let timerHandle = 0;
let toastTimer = 0;
const tutorHistory = new Map();

function showToast(message, isError = false) {
  if (!toastEl) return;
  toastEl.textContent = message;
  toastEl.className = `toast show${isError ? " err" : ""}`;
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    toastEl.className = "toast";
  }, 2600);
}

const client = createLinearizableClient({
  onStateChange: (state) => {
    view = state;
    paint();
  },
});

async function api(path, { method = "GET", body, idem } = {}) {
  const res = await fetch(path, {
    method,
    headers: {
      ...(body ? { "content-type": "application/json" } : {}),
      ...(method !== "GET" ? { "x-respec-token": token } : {}),
      ...(idem ? { "idempotency-key": idem } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json();
  if (!res.ok) throw Object.assign(new Error(json.message || "요청을 처리하지 못했어요."), { status: res.status, json });
  return json;
}

function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (key === "class") node.className = value;
    else if (key.startsWith("on") && typeof value === "function") node.addEventListener(key.slice(2).toLowerCase(), value);
    else if (value !== null && value !== undefined && value !== false) node.setAttribute(key, String(value));
  }
  for (const child of [].concat(children)) {
    if (child === null || child === undefined || child === false) continue;
    node.append(child.nodeType ? child : document.createTextNode(String(child)));
  }
  return node;
}

function speak(text) {
  return el("p", { class: "bubble" }, [text]);
}

function paint() {
  if (!view) return;
  app.replaceChildren(view.profile?.onboarded ? home() : onboard());
  const room = app.querySelector("canvas.room");
  const pet = app.querySelector("canvas.pet");
  if (room && pet) mountStudio(room, pet, view);
}

function home() {
  const blocks = view.blocks ?? [];
  const visibleCount = expanded ? blocks.length : Math.min(blocks.length, view.layer1Visible || 2);
  const visible = blocks.slice(0, visibleCount);
  const hidden = blocks.length - visible.length;
  const running = blocks.find((block) => block.status === "running");
  const capFull = (view.reward?.todayGrants ?? 0) >= (view.reward?.cap ?? 4);
  const petName = view.profile?.petName || "하루";

  const studio = el("section", { class: `studio${running ? " twilight" : ""}` }, [
    el("canvas", { class: "room", width: "320", height: "180" }),
    el("canvas", { class: `pet${blocks.some((b) => b.blockType === "comeback") && !running ? " nap" : ""}`, width: "64", height: "64" }),
    speak(
      running
        ? `${running.subject} 블록에 집중 중이에요. 끝나면 기억에 남은 한 줄을 남겨 주세요.`
        : `${petName}가 책상 불을 켜 두고 기다리고 있어요. 지금 보이는 블록부터 가볍게 시작해 볼까요?`,
    ),
    el("div", { class: "hud" }, [
      el("div", { class: "pill" }, [`${petName} · ${view.growth?.label ?? "형태 I"}`]),
      el("div", { class: "pill" }, [`집중 점수 ${view.growth?.score ?? 0}`]),
      el("div", { class: "badge" }, [view.growth?.archetype ?? "단단한 리듬 설계자"]),
    ]),
  ]);

  const topbar = el("div", { class: "topbar" }, [
    el("div", { class: "mode" }, [view.mode?.label ?? "평시 학기"]),
    el("button", { class: "ghost", type: "button", onclick: () => { drawer = true; paint(); } }, ["책상 서랍 열기"]),
  ]);

  const root = el("main", {}, [
    studio,
    topbar,
    ...visible.map((block) => card(block, capFull)),
    hidden > 0
      ? el("button", { class: "ghost", type: "button", onclick: () => { expanded = !expanded; paint(); } }, [`오늘 남은 계획 ${hidden}개 더 보기`])
      : expanded && blocks.length > (view.layer1Visible || 2)
        ? el("button", { class: "ghost subtle", type: "button", onclick: () => { expanded = false; paint(); } }, ["지금 할 블록만 간단히 보기"])
        : null,
    ...(view.drafts ?? []).map((draft) => draftCard(draft)),
  ]);
  if (drawer) root.append(scrim(), drawerPanel());
  if (running) startTicker(running);
  else window.clearInterval(timerHandle);
  return root;
}

function startTicker(block) {
  window.clearInterval(timerHandle);
  const tick = () => {
    const started = Date.parse(block.startedAt || new Date().toISOString());
    const elapsed = Math.max(0, Math.floor((Date.now() - started) / 1000));
    clockLeft = Math.max(0, block.plannedMin * 60 - elapsed);
    const label = app.querySelector("[data-clock]");
    const ring = app.querySelector("[data-ring]");
    if (label) label.textContent = `${Math.floor(clockLeft / 60)}분 ${String(clockLeft % 60).padStart(2, "0")}초 남음`;
    if (ring) {
      const total = Math.max(1, block.plannedMin * 60);
      ring.setAttribute("stroke-dashoffset", String(201 - 201 * (clockLeft / total)));
    }
  };
  tick();
  timerHandle = window.setInterval(tick, 1000);
}

function timerSvg() {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("class", "timer");
  svg.setAttribute("viewBox", "0 0 72 72");
  svg.setAttribute("aria-hidden", "true");
  svg.innerHTML =
    '<circle class="track" cx="36" cy="36" r="32"></circle><circle class="value" data-ring="1" cx="36" cy="36" r="32" stroke-dasharray="201" stroke-dashoffset="201"></circle>';
  return svg;
}

function card(block, capFull) {
  const open = selected === block.id;
  const running = block.status === "running";
  const completed = block.status === "completed";
  const isFinishing = finishingId === block.id;

  const node = el("article", { class: `card${running ? " running" : ""}${completed ? " completed" : ""}` }, [
    el("div", { class: "row" }, [
      el("div", {}, [
        el("div", { class: "block-title" }, [`${block.plannedMin}분 · ${block.subject}`]),
        el("div", { class: "block-sub" }, [
          running
            ? el("span", { class: "clock-live", "data-clock": "1" }, ["집중 중"])
            : completed
              ? "오늘 집중 기록 완료"
              : "지금 바로 시작할 수 있어요",
        ]),
      ]),
      el("div", { class: "row" }, [
        running ? timerSvg() : null,
        !completed
          ? el(
              "button",
              {
                class: running ? "primary emerald" : "primary",
                type: "button",
                onclick: () => {
                  if (running) {
                    finishingId = isFinishing ? null : block.id;
                    paint();
                  } else {
                    begin(block);
                  }
                },
              },
              [running ? (isFinishing ? "닫기" : "한 줄 남기고 마치기") : "시작하기"],
            )
          : el("span", { class: "badge done" }, ["기록됨"]),
      ]),
    ]),
  ]);

  if (isFinishing && running) {
    node.append(finishComposer(block));
  }

  if (capFull && !completed) {
    node.append(el("p", { class: "why" }, ["오늘 집중 보상은 모두 받았어요. 기록은 계속 남길 수 있어요."]));
  }

  node.append(
    el("div", { class: "row-wrap", style: "margin-top: 8px;" }, [
      el(
        "button",
        { class: "ghost subtle", type: "button", onclick: () => { selected = open ? null : block.id; paint(); } },
        [open ? "설명 접기" : "왜 이 시간인가요? · 힌트 받기"],
      ),
    ]),
  );

  if (open) {
    const detail = el("div", { class: "detail-box stack" }, [
      el("p", { class: "why", style: "margin: 0;" }, [block.reasonText || "비어 있는 시간과 집중 리듬에 맞춰 잡았어요."]),
      !completed
        ? el("div", { class: "row-wrap" }, [
            chip("10분으로 줄이기", () => adjust(block, "shorten10")),
            chip("15분 연장하기", () => adjust(block, "extend15")),
            chip("내일로 미루기", () => adjust(block, "defer")),
          ])
        : null,
      tutorBox(block),
    ]);
    node.append(detail);
  }
  return node;
}

function finishComposer(block) {
  const inputId = `teach-${block.id}`;
  const fileId = `photo-${block.id}`;
  return el("div", { class: "finish-box stack" }, [
    el("strong", {}, ["방금 공부한 핵심을 한 줄로 남겨 보세요"]),
    el("input", {
      type: "text",
      id: inputId,
      placeholder: `예: ${block.subject} 핵심 개념을 내 말로 다시 정리했다`,
      value: "",
    }),
    el("div", { class: "row-wrap" }, [
      el("label", { class: "chip", style: "cursor:pointer; margin:0; color:var(--ink);" }, [
        pendingPhotoBase64 ? "노트 사진 첨부됨 (헤더만 확인)" : "노트 사진 함께 인증 (선택)",
        el("input", {
          type: "file",
          id: fileId,
          accept: "image/jpeg,image/png,image/webp",
          style: "display:none",
          onchange: (ev) => readPhotoHeader(ev.target.files?.[0]),
        }),
      ]),
      el(
        "button",
        {
          class: "primary emerald",
          type: "button",
          onclick: () => {
            const line = document.getElementById(inputId)?.value?.trim();
            finish(block, line);
          },
        },
        ["완료하고 보상 받기"],
      ),
    ]),
    el("p", { class: "why", style: "margin:0;" }, ["사진을 올려도 원본 이미지는 저장하지 않고 형식만 확인해요."]),
  ]);
}

function readPhotoHeader(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    const result = String(reader.result || "");
    const base64 = result.includes(",") ? result.split(",")[1] : result;
    pendingPhotoBase64 = base64;
    showToast("사진 형식을 준비했어요. 완료 버튼을 눌러 주세요.");
    paint();
  };
  reader.readAsDataURL(file.slice(0, 64));
}

function chip(label, onclick) {
  return el("button", { class: "chip", type: "button", onclick }, [label]);
}

function draftCard(draft) {
  return el("article", { class: "draft stack" }, [
    el("div", { class: "row" }, [
      el("span", { class: "badge pending" }, ["승인 대기 초안"]),
      el("strong", {}, [draft.title]),
    ]),
    el("p", { class: "why", style: "margin:0;" }, [`원문 근거: “${draft.quoteSpan}”`]),
    el("div", { class: "row-wrap" }, [
      el("button", { class: "primary", type: "button", onclick: () => approve(draft) }, ["내 일정으로 추가"]),
      el("button", { class: "ghost", type: "button", onclick: () => dismiss(draft) }, ["넘어가기"]),
    ]),
  ]);
}

function tutorBox(block) {
  const history = tutorHistory.get(block.id) ?? [];
  const inputId = `ask-${block.id}`;
  const chatNode = el(
    "div",
    { class: "chat", id: `chat-${block.id}` },
    history.map((item) => el("p", { class: item.role === "me" ? "me" : "pet-line" }, [item.text])),
  );
  return el("div", { class: "stack" }, [
    history.length > 0 ? chatNode : null,
    el("div", { class: "row-wrap" }, [
      chip(`${block.subject} 개념 힌트`, () => ask(block, `${block.subject} 개념만 한 단계 힌트 알려 줘`)),
      chip("다음 한 단계만", () => ask(block, "정답 말고 다음 풀이 한 단계만 알려 줘")),
    ]),
    el("div", { class: "row" }, [
      el("input", {
        type: "text",
        id: inputId,
        placeholder: "막힌 부분을 적으면 정답 대신 한 단계 힌트를 드려요",
        onkeydown: (ev) => {
          if (ev.key === "Enter") {
            const val = ev.target.value.trim();
            if (val) ask(block, val);
          }
        },
      }),
      el(
        "button",
        {
          class: "primary",
          type: "button",
          onclick: () => {
            const val = document.getElementById(inputId)?.value?.trim();
            if (val) ask(block, val);
          },
        },
        ["힌트 묻기"],
      ),
    ]),
  ]);
}

async function mutateAuth(path, body) {
  const result = await client.mutate({
    authoritative: true,
    request: ({ idemKey }) => api(path, { method: "POST", body, idem: idemKey }),
    extractSnapshot: (res) => ({ state: res.state, revision: res.revision }),
  });
  if (!result.ok) throw result.error;
  return result.response;
}

async function safeAction(fn, okMsg) {
  try {
    const res = await fn();
    if (okMsg) showToast(typeof okMsg === "function" ? okMsg(res) : okMsg);
    return res;
  } catch (err) {
    showToast(err?.message || "잠시 후 다시 시도해 주세요.", true);
    return null;
  }
}

async function begin(block) {
  await safeAction(() => mutateAuth(`/api/v1/blocks/${block.id}/start`, {}), `${block.subject} 집중 타이머를 시작했어요.`);
}
async function finish(block, line) {
  if (!line || line.length < 4) {
    showToast("오늘 본 내용을 한 줄 이상 적어 주세요.", true);
    return;
  }
  const payload = { teachBack: line, ...(pendingPhotoBase64 ? { photoBase64: pendingPhotoBase64 } : {}) };
  const res = await safeAction(
    () => mutateAuth(`/api/v1/blocks/${block.id}/complete`, payload),
    (r) => (r?.reward?.points ? `완료했어요! +${r.reward.points}점 반영됨` : "집중 기록을 남겼어요."),
  );
  if (res) {
    finishingId = null;
    pendingPhotoBase64 = null;
    paint();
  }
}
async function adjust(block, action) {
  const labels = { shorten10: "10분으로 가볍게 줄였어요.", extend15: "15분 더 이어서 공부해요.", defer: "내일 일정으로 옮겼어요." };
  await safeAction(() => mutateAuth(`/api/v1/blocks/${block.id}/adjust`, { action }), labels[action]);
}
async function approve(draft) {
  await safeAction(() => mutateAuth(`/api/v1/capture/${draft.id}/approve`, {}), "일정에 추가하고 추천 블록을 다시 맞췄어요.");
}
async function dismiss(draft) {
  await safeAction(() => mutateAuth(`/api/v1/capture/${draft.id}/dismiss`, {}), "초안을 넘겼어요.");
}
async function ask(block, message) {
  if (!message) return;
  const list = tutorHistory.get(block.id) ?? [];
  list.push({ role: "me", text: message });
  tutorHistory.set(block.id, list);
  paint();
  const res = await safeAction(() => mutateAuth("/api/v1/tutor", { message, subject: block.subject || view.profile.favoriteSubject }));
  if (res?.tutor?.text) {
    list.push({ role: "pet", text: res.tutor.text });
    tutorHistory.set(block.id, list);
    paint();
  }
}

function scrim() {
  return el("div", { class: "scrim", onclick: () => { drawer = false; paint(); } });
}

function drawerPanel() {
  const localOff = !view.connectors?.activityWatch?.available && !view.connectors?.anki?.available;
  const drafts = view.drafts ?? [];
  const panel = el("aside", { class: "drawer on", "aria-label": "책상 서랍" }, [
    el("div", { class: "row" }, [
      el("h2", { style: "font-size:20px; margin:0;" }, ["책상 서랍"]),
      el("button", { class: "ghost", type: "button", onclick: () => { drawer = false; paint(); } }, ["닫기"]),
    ]),

    el("section", { class: "drawer-section stack" }, [
      el("h2", {}, ["시간표·공지 붙여 넣기"]),
      el("p", { class: "why", style: "margin:0;" }, ["학교·학원 일정이나 과제 공지를 붙여 넣으면 초안으로 정리해 드려요."]),
      el("textarea", { id: "capture", rows: "3", placeholder: "예: 월수 18:00-20:00 수학학원" }),
      el("button", { class: "primary", type: "button", onclick: capture }, ["초안으로 가져오기"]),
      ...drafts.map((d) => draftCard(d)),
    ]),

    el("section", { class: "drawer-section stack" }, [
      el("h2", {}, ["이번 주 잠긴 시간"]),
      week(),
    ]),

    el("section", { class: "drawer-section stack" }, [
      el("h2", {}, ["공부 흔적 & 로컬 연동"]),
      el("p", { class: "why", style: "margin:0;" }, ["한 줄 요약이나 사진만으로 충분해요. 필기 본문은 올리지 않아요."]),
      el("button", { class: "ghost", type: "button", disabled: localOff, onclick: connectors }, ["이 컴퓨터의 공부 기록 확인"]),
      localOff
        ? el("p", { class: "why", style: "margin:0;" }, ["ActivityWatch·Anki가 꺼져 있어요. 지금은 한 줄 요약과 사진 인증으로 바로 기록할 수 있어요."])
        : null,
    ]),

    el("section", { class: "drawer-section stack" }, [
      el("h2", {}, ["일정 공유 & 내보내기"]),
      el("div", { class: "row-wrap" }, [
        el("button", { class: "ghost", type: "button", onclick: busy }, ["제목 없이 빈 시간만 보기"]),
        el("a", { class: "link-btn", href: "/api/v1/calendar.ics" }, ["내 캘린더(.ics) 받기"]),
      ]),
      busySummary ? el("p", { class: "why", style: "margin:0;" }, [busySummary]) : null,
    ]),

    el("section", { class: "drawer-section stack" }, [
      el("h2", {}, ["7일 리듬 & 이동 여유"]),
      el("p", { class: "why", style: "margin:0;" }, [view.drift?.reasonKo || "지난 7일 리듬이 안정적이에요."]),
      el("label", {}, [
        `학원·학교 이동 여유: ${view.tuning?.TRAVEL_BUFFER_MIN ?? 20}분`,
        el("input", {
          id: "buffer",
          type: "range",
          min: "10",
          max: "40",
          step: "5",
          value: String(view.tuning?.TRAVEL_BUFFER_MIN ?? 20),
          style: "width:100%; margin-top:6px;",
        }),
      ]),
      el("button", { class: "ghost", type: "button", onclick: saveTuning }, ["이동 여유 저장"]),
    ]),
  ]);

  if (view.dev) {
    panel.append(
      el("section", { class: "drawer-section stack" }, [
        el("h2", {}, ["시연용 날짜 이동"]),
        el("div", { class: "row-wrap" }, [
          el("button", { class: "ghost", type: "button", onclick: () => shift(1) }, ["하루 뒤로"]),
          el("button", { class: "ghost", type: "button", onclick: () => shift(-1) }, ["하루 앞으로"]),
        ]),
      ]),
    );
  }
  return panel;
}

function week() {
  const names = ["일", "월", "화", "수", "목", "금", "토"];
  const box = el("div", { class: "week" });
  for (let day = 0; day < 7; day += 1) {
    const items = (view.classBlocks ?? []).filter((block) => block.weekday === day);
    box.append(
      el("div", { class: "lock" }, [
        `${names[day]} · ${items.map((item) => `잠김 ${item.title}`).join(", ") || "빈 시간 추천 가능"}`,
      ]),
    );
  }
  return box;
}

async function capture() {
  const rawText = document.querySelector("#capture")?.value?.trim();
  if (!rawText) {
    showToast("붙여 넣을 시간표나 공지를 입력해 주세요.", true);
    return;
  }
  const res = await safeAction(
    () => mutateAuth("/api/v1/capture", { rawText }),
    (r) => (r?.drafts?.length ? `초안 ${r.drafts.length}건을 찾았어요. 아래에서 승인해 주세요.` : "추출할 일정이 없어요."),
  );
  if (res) paint();
}
async function connectors() {
  await safeAction(async () => {
    const res = await api("/api/v1/connectors");
    view = { ...view, connectors: res.connectors };
    paint();
  }, "로컬 공부 기록 상태를 확인했어요.");
}
async function busy() {
  await safeAction(async () => {
    const res = await api("/api/v1/meeting/busy-free");
    busySummary = (res.slots || []).map((slot) => `${slot.status === "busy" ? "바쁨" : "여유"} ${formatMin(slot.startMin)}~${formatMin(slot.endMin)}`).join(" · ") || "표시할 구간이 없어요.";
    paint();
  });
}
function formatMin(m) {
  const h = Math.floor(m / 60);
  const mm = String(m % 60).padStart(2, "0");
  return `${h}:${mm}`;
}
async function saveTuning() {
  const value = Number(document.querySelector("#buffer").value);
  await safeAction(async () => {
    const res = await api("/api/v1/tuning", { method: "POST", body: { TRAVEL_BUFFER_MIN: value } });
    view = { ...view, tuning: res.tuning };
    paint();
  }, `이동 여유를 ${value}분으로 저장했어요.`);
}
async function shift(days) {
  await safeAction(async () => {
    await api("/api/v1/dev/clock", { method: "POST", body: { advanceMs: days * 86400000 } });
    const fresh = await api("/api/v1/state");
    client.applyServerSnapshot(fresh.state, fresh.revision);
  }, days > 0 ? "하루 뒤로 이동했어요." : "하루 앞으로 이동했어요.");
}

function onboard() {
  const step = Number(sessionStorage.getItem("plan-step") || "1");
  const dots = el(
    "div",
    { class: "step-bar", "aria-hidden": "true" },
    [1, 2, 3, 4].map((i) => el("div", { class: `step-dot${i <= step ? " on" : ""}` })),
  );
  const box = el("section", { class: "onboard panel stack" }, [
    dots,
    el("p", { class: "why", style: "margin:0;" }, [`2분 맞춤 설정 · ${step}/4`]),
    el("h1", {}, [stepTitle(step)]),
  ]);
  if (step === 1) {
    box.append(
      choices(["중학생:middle", "고등학생:high", "대학생:univ", "수험·자격증:cert"], "role"),
      el("div", { class: "row-wrap" }, [toggleVacation(), next(2)]),
    );
  } else if (step === 2) {
    box.append(
      el("p", { class: "why", style: "margin:0;" }, ["학원·학교 시간표가 있으면 붙여 넣어 주세요. 나중에 서랍에서도 언제든 넣을 수 있어요."]),
      el("textarea", { id: "capture", rows: "4", placeholder: "예: 월수 18:00-20:00 수학학원" }),
      el("div", { class: "row" }, [
        el("button", { class: "ghost", type: "button", onclick: () => go(3) }, ["건너뛰기"]),
        el("button", { class: "primary", type: "button", onclick: async () => { await capture(); go(3); } }, ["가져오고 다음"]),
      ]),
    );
  } else if (step === 3) {
    box.append(
      el("label", {}, ["다가오는 시험일 (선택)", el("input", { id: "exam", type: "date" })]),
      el("p", { class: "why", style: "margin:0;" }, ["가장 집중이 잘 되는 시간대를 골라 주세요."]),
      choices(["오전:morning", "오후:afternoon", "저녁:evening", "밤:night"], "window"),
      next(4),
    );
  } else {
    box.append(
      question("시험 공부는 보통 언제 시작하나요?", ["2주 전부터:two_weeks", "1주 전부터:one_week", "2~3일 전:last_days"], "q1"),
      question("한 번 앉으면 얼마나 집중하나요?", ["15~25분:short", "45분:standard", "60~90분:long"], "q2"),
      question("계획이 하루 밀리면 어떤가요?", ["접고 싶어져요:guilt", "다음 날 이어가요:continue", "한 번에 몰아 해요:binge"], "q3"),
      question("더 파고 싶은 관심 과목은?", ["수학:math", "코딩:cs", "과학:science", "영어:english"], "q4"),
      el("button", { class: "primary", type: "button", onclick: finishOnboard }, ["내 리듬으로 책상 열기"]),
    );
  }
  return box;
}

function stepTitle(step) {
  return ["지금 어떤 공부를 하고 있나요?", "시간표가 있으면 불러올까요?", "시험일과 집중 시간대", "네 가지 짧은 성향 질문"][step - 1];
}
function go(step) {
  sessionStorage.setItem("plan-step", String(step));
  paint();
}
function next(step) {
  return el("button", { class: "primary", type: "button", onclick: () => go(step) }, ["다음으로"]);
}
function choices(pairs, key) {
  const row = el("div", { class: "choices" });
  for (const pair of pairs) {
    const [label, value] = pair.split(":");
    row.append(
      el(
        "button",
        { type: "button", "aria-pressed": sessionStorage.getItem(key) === value ? "true" : "false", onclick: () => { sessionStorage.setItem(key, value); paint(); } },
        [label],
      ),
    );
  }
  return row;
}
function question(title, pairs, key) {
  return el("div", {}, [el("h2", {}, [title]), choices(pairs, key)]);
}
function toggleVacation() {
  const isVac = sessionStorage.getItem("vacation") === "1";
  return el(
    "button",
    { class: "ghost", type: "button", onclick: () => { sessionStorage.setItem("vacation", isVac ? "0" : "1"); paint(); } },
    [isVac ? "현재: 방학 중" : "현재: 학기 중"],
  );
}
async function finishOnboard() {
  const answers = {
    q1: sessionStorage.getItem("q1") || "one_week",
    q2: sessionStorage.getItem("q2") || "standard",
    q3: sessionStorage.getItem("q3") || "continue",
    q4: sessionStorage.getItem("q4") || "math",
  };
  await safeAction(async () => {
    await mutateAuth("/api/v1/profile", {
      studentRole: sessionStorage.getItem("role") || "high",
      preferredWindow: sessionStorage.getItem("window") || "evening",
      isVacation: sessionStorage.getItem("vacation") === "1",
      examDate: document.querySelector("#exam")?.value || null,
      answers,
      onboarded: true,
    });
    await mutateAuth("/api/v1/blocks/generate", {});
  }, "맞춤 책상을 열었어요.");
}

async function boot() {
  const bootRes = await api("/api/v1/bootstrap");
  token = bootRes.token;
  const state = await api("/api/v1/state");
  client.applyServerSnapshot(state.state, state.revision);
}
boot().catch((error) => {
  app.textContent = error.message || "책상을 열지 못했어요. 새로고침해 주세요.";
});
