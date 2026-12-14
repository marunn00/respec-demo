import { createLinearizableClient } from "/workframe/client-sync.mjs";
import { mountTerrariumStage } from "./pixel-sprites.mjs";

const root = document.getElementById("app");
const drawerEl = document.getElementById("drawer");
const backdropEl = document.getElementById("backdrop");
const toastEl = document.getElementById("toast");

let csrfToken = "";
let healthInfo = null;
let walkInfo = null;
let stageController = null;
let toastTimer = null;

// UI-only local disclosure state (never mutates server truth)
const ui = {
  onbStep: 1,
  onb: {
    species: "dog",
    name: "",
    ageStage: "adult",
    sizeOrCoat: "small",
    focusTopics: ["산책·놀이"],
    avatarStyle: "dog",
    region: "서울 강남구",
  },
  showStatusDetail: false,
  showCareExtra: false,
  activeTool: null, // 'toxicity' | 'feeding' | 'routines' | null
  lastReply: null,
  toxicityResult: null,
  feedingResult: null,
  vetSummary: null,
  emotion: "calm",
  speech: "",
  emergencyMode: false,
  loadingHint: false,
  drawerOpen: false,
};

const syncClient = createLinearizableClient({
  initialState: null,
  initialRevision: 0,
  onStateChange: () => render(),
  fetchState: async () => {
    const res = await apiGet("/api/v1/state");
    return { state: res, revision: res.revision };
  },
});

function showToast(msg) {
  const ms = syncClient.getState()?.tuning?.UI_TOAST_MS ?? 2400;
  toastEl.textContent = msg;
  toastEl.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove("show"), ms);
}

async function apiGet(path) {
  const res = await fetch(path, { headers: { Accept: "application/json" } });
  const data = await res.json();
  if (!res.ok) throw new Error(data.message || "불러오기에 실패했어요.");
  return data;
}

async function apiSend(method, path, body = {}, idemKey = null) {
  const headers = {
    "Content-Type": "application/json",
    "x-respec-token": csrfToken,
  };
  if (idemKey) headers["Idempotency-Key"] = idemKey;
  const res = await fetch(path, { method, headers, body: JSON.stringify(body) });
  const data = await res.json();
  if (!res.ok) throw new Error(data.message || "요청을 처리하지 못했어요.");
  return data;
}

function esc(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function openDrawer() {
  ui.drawerOpen = true;
  drawerEl.classList.add("open");
  drawerEl.setAttribute("aria-hidden", "false");
  backdropEl.classList.remove("hidden");
  renderDrawer();
}

function closeDrawer() {
  ui.drawerOpen = false;
  drawerEl.classList.remove("open");
  drawerEl.setAttribute("aria-hidden", "true");
  backdropEl.classList.add("hidden");
}

backdropEl.addEventListener("click", closeDrawer);

async function bootstrap() {
  const boot = await apiGet("/api/v1/bootstrap");
  csrfToken = boot.token;
  const [state, health] = await Promise.all([apiGet("/api/v1/state"), apiGet("/api/v1/health")]);
  healthInfo = health;
  syncClient.applyServerSnapshot(state, state.revision);
  if (state.onboarded) {
    ui.speech =
      state.pet.species === "cat"
        ? `${state.pet.name}와 함께하는 하루예요. 물과 화장실부터 가볍게 남겨 볼까요?`
        : `${state.pet.name}와 함께하는 하루예요. 오늘 산책이나 궁금한 행동을 편하게 물어봐 주세요.`;
    refreshWalkSafety();
  }
  render();
}

async function refreshWalkSafety() {
  try {
    walkInfo = await apiGet("/api/v1/walk-safety");
    render();
  } catch {
    walkInfo = null;
  }
}

function renderOnboarding(state) {
  const step = ui.onbStep;
  const districts = state?.districts ?? ["서울 강남구", "서울 마포구", "경기 성남시", "부산 해운대구"];
  let body = "";
  if (step === 1) {
    body = `
      <h1>함께 지내는 아이는 어떤 친구인가요?</h1>
      <p class="onboard-sub">종에 따라 꼭 필요한 돌봄 버튼과 안전 기준만 깔끔하게 준비해 드려요.</p>
      <div class="choice-grid">
        <button type="button" class="choice-tile ${ui.onb.species === "dog" ? "selected" : ""}" data-onb-species="dog">
          <strong>강아지</strong>
          <span>산책 안전 지수, 식사, 배변, 행동 훈련</span>
        </button>
        <button type="button" class="choice-tile ${ui.onb.species === "cat" ? "selected" : ""}" data-onb-species="cat">
          <strong>고양이</strong>
          <span>음수 목표, 화장실, 사냥놀이, 환경 5기둥</span>
        </button>
      </div>
      <div class="row between" style="margin-top:20px">
        <span class="muted">1분이면 끝나요</span>
        <button type="button" class="btn primary" id="onb-next">다음으로</button>
      </div>
    `;
  } else if (step === 2) {
    const sizeOpts =
      ui.onb.species === "cat"
        ? [
            ["short", "단모묘"],
            ["long", "장모묘"],
          ]
        : [
            ["small", "소형견"],
            ["medium", "중·대형견"],
            ["brachy", "단두종 (더위 주의)"],
          ];
    body = `
      <h1>우리 아이 이름을 알려 주세요</h1>
      <p class="onboard-sub">체중이나 알레르기는 나중에 필요할 때 천천히 적어도 괜찮아요.</p>
      <div class="field">
        <label for="pet-name">아이 이름</label>
        <input id="pet-name" class="inp" maxlength="24" placeholder="예: 보리, 모찌" value="${esc(ui.onb.name)}">
      </div>
      <div class="field">
        <label>연령대</label>
        <div class="chip-row">
          ${[
            ["baby", "아기"],
            ["adult", "어른"],
            ["senior", "노령"],
          ]
            .map(
              ([k, lbl]) =>
                `<button type="button" class="chip ${ui.onb.ageStage === k ? "selected" : ""}" style="${
                  ui.onb.ageStage === k ? "background:var(--sage-soft);border-color:var(--sage);color:var(--sage-dark);font-weight:700" : ""
                }" data-onb-age="${k}">${lbl}</button>`,
            )
            .join("")}
        </div>
      </div>
      <div class="field">
        <label>${ui.onb.species === "cat" ? "모종" : "크기·특성"}</label>
        <div class="chip-row">
          ${sizeOpts
            .map(
              ([k, lbl]) =>
                `<button type="button" class="chip" style="${
                  ui.onb.sizeOrCoat === k ? "background:var(--sage-soft);border-color:var(--sage);color:var(--sage-dark);font-weight:700" : ""
                }" data-onb-size="${k}">${lbl}</button>`,
            )
            .join("")}
        </div>
      </div>
      <div class="row between" style="margin-top:20px">
        <button type="button" class="btn ghost" id="onb-prev">이전</button>
        <button type="button" class="btn primary" id="onb-next">다음으로</button>
      </div>
    `;
  } else if (step === 3) {
    const topics = ["산책·놀이", "식단·음수", "행동·훈련", "건강·일기"];
    body = `
      <h1>요즘 가장 궁금한 주제를 골라 주세요</h1>
      <p class="onboard-sub">최대 2개까지 고르면 첫 화면 추천 질문에 맞춰 드려요.</p>
      <div class="choice-grid">
        ${topics
          .map((t) => {
            const on = ui.onb.focusTopics.includes(t);
            return `<button type="button" class="choice-tile ${on ? "selected" : ""}" data-onb-topic="${t}"><strong>${t}</strong><span>${
              on ? "선택됨" : "눌러서 선택"
            }</span></button>`;
          })
          .join("")}
      </div>
      <div class="field" style="margin-top:14px">
        <label for="pet-region">동네 날씨 기준 (구 단위 근사 좌표만 사용)</label>
        <select id="pet-region" class="inp">
          ${districts.map((d) => `<option value="${esc(d)}" ${ui.onb.region === d ? "selected" : ""}>${esc(d)}</option>`).join("")}
        </select>
      </div>
      <div class="row between" style="margin-top:20px">
        <button type="button" class="btn ghost" id="onb-prev">이전</button>
        <button type="button" class="btn primary" id="onb-next">다음으로</button>
      </div>
    `;
  } else {
    body = `
      <h1>함께할 케어 짝꿍 모습을 골라 주세요</h1>
      <p class="onboard-sub">방 안에서 아이와 함께 하루 기록을 기다려 줄 거예요.</p>
      <div class="choice-grid">
        <button type="button" class="choice-tile ${ui.onb.avatarStyle === "dog" ? "selected" : ""}" data-onb-avatar="dog">
          <strong>다정한 강아지 짝꿍</strong>
          <span>방석과 산책 줄이 놓인 햇살 방</span>
        </button>
        <button type="button" class="choice-tile ${ui.onb.avatarStyle === "cat" ? "selected" : ""}" data-onb-avatar="cat">
          <strong>섬세한 고양이 짝꿍</strong>
          <span>캣타워와 물그릇이 놓인 햇살 방</span>
        </button>
      </div>
      <div class="row between" style="margin-top:20px">
        <button type="button" class="btn ghost" id="onb-prev">이전</button>
        <button type="button" class="btn primary" id="onb-finish">케어 방 시작하기</button>
      </div>
    `;
  }

  root.innerHTML = `
    <section class="onboard">
      <div class="onboard-card">
        <div class="step-bar">${[1, 2, 3, 4].map((n) => `<span class="${n <= step ? "done" : ""}"></span>`).join("")}</div>
        ${body}
      </div>
    </section>
  `;

  root.querySelectorAll("[data-onb-species]").forEach((btn) => {
    btn.addEventListener("click", () => {
      ui.onb.species = btn.dataset.onbSpecies;
      ui.onb.avatarStyle = ui.onb.species;
      ui.onb.sizeOrCoat = ui.onb.species === "cat" ? "short" : "small";
      render();
    });
  });
  root.querySelectorAll("[data-onb-age]").forEach((btn) => {
    btn.addEventListener("click", () => {
      ui.onb.ageStage = btn.dataset.onbAge;
      render();
    });
  });
  root.querySelectorAll("[data-onb-size]").forEach((btn) => {
    btn.addEventListener("click", () => {
      ui.onb.sizeOrCoat = btn.dataset.onbSize;
      render();
    });
  });
  root.querySelectorAll("[data-onb-topic]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const t = btn.dataset.onbTopic;
      if (ui.onb.focusTopics.includes(t)) ui.onb.focusTopics = ui.onb.focusTopics.filter((x) => x !== t);
      else if (ui.onb.focusTopics.length < 2) ui.onb.focusTopics = [...ui.onb.focusTopics, t];
      render();
    });
  });
  root.querySelectorAll("[data-onb-avatar]").forEach((btn) => {
    btn.addEventListener("click", () => {
      ui.onb.avatarStyle = btn.dataset.onbAvatar;
      render();
    });
  });
  root.querySelector("#pet-name")?.addEventListener("input", (e) => {
    ui.onb.name = e.target.value;
  });
  root.querySelector("#pet-region")?.addEventListener("change", (e) => {
    ui.onb.region = e.target.value;
  });
  root.querySelector("#onb-prev")?.addEventListener("click", () => {
    ui.onbStep = Math.max(1, ui.onbStep - 1);
    render();
  });
  root.querySelector("#onb-next")?.addEventListener("click", () => {
    if (ui.onbStep === 2 && !ui.onb.name.trim()) {
      showToast("아이 이름을 먼저 적어 주세요.");
      return;
    }
    ui.onbStep = Math.min(4, ui.onbStep + 1);
    render();
  });
  root.querySelector("#onb-finish")?.addEventListener("click", async () => {
    const res = await syncClient.mutate({
      authoritative: true,
      request: ({ idemKey }) => apiSend("POST", "/api/v1/pet", ui.onb, idemKey),
    });
    if (res.ok) {
      ui.speech = `${ui.onb.name}의 햇살 방이 열렸어요! 오늘 첫 돌봄을 가볍게 눌러 볼까요?`;
      showToast("반려동물 케어 방이 준비됐어요.");
      await refreshWalkSafety();
    } else {
      showToast(res.error?.message || "프로필 저장에 실패했어요.");
    }
  });
}

function renderStatusStrip(state) {
  const isCat = state.pet.species === "cat";
  if (isCat) {
    const waterNote = state.feeding?.water?.targetMl
      ? `오늘 음수 참고 ${Math.round(state.feeding.water.minMl)}~${Math.round(state.feeding.water.maxMl)}ml`
      : "체중을 입력하면 하루 음수 목표를 바로 계산해 드려요";
    return `
      <div class="status-strip">
        <div class="status-left">
          <span class="status-badge green">✓ 실내묘 케어</span>
          <span class="muted">${esc(waterNote)}</span>
        </div>
        <button type="button" class="btn ghost" id="toggle-status-detail">${ui.showStatusDetail ? "접기" : "환경 5기둥"}</button>
      </div>
      ${
        ui.showStatusDetail
          ? `<div class="card">
              <div class="card-head"><h2>고양이 환경 5대 기둥 점검</h2></div>
              ${state.aafpPillars
                .map((p) => `<div class="list-item"><strong>${esc(p.label)}</strong><div class="muted">${esc(p.detail)}</div></div>`)
                .join("")}
            </div>`
          : ""
      }
    `;
  }

  const level = walkInfo?.level ?? "green";
  const badgeText =
    level === "red"
      ? "● 실내 놀이 권장"
      : level === "yellow"
        ? "▲ 짧은 산책 주의"
        : "✓ 산책 안전";
  const tempLabel = walkInfo ? `${walkInfo.inputs.tempC}°C ${walkInfo.region}` : "동네 날씨 확인 중";

  return `
    <div class="status-strip">
      <div class="status-left">
        <span class="status-badge ${level}">${badgeText}</span>
        <span class="muted">${esc(tempLabel)}</span>
      </div>
      <button type="button" class="btn ghost" id="toggle-status-detail">${ui.showStatusDetail ? "접기" : "자세히"}</button>
    </div>
    ${
      ui.showStatusDetail && walkInfo
        ? `<div class="card">
            <div class="card-head"><h2>${esc(walkInfo.headline)}</h2></div>
            ${
              walkInfo.reasons.length > 0
                ? walkInfo.reasons.map((r) => `<p class="muted" style="margin:4px 0">• ${esc(r)}</p>`).join("")
                : `<p class="muted" style="margin:4px 0">발바닥 온도와 숨소리를 살피며 여유롭게 다녀오세요.</p>`
            }
            ${
              walkInfo.level !== "green"
                ? `<div class="list-item">
                    <strong>${esc(walkInfo.indoorAlternative.title)}</strong>
                    ${walkInfo.indoorAlternative.steps.map((s, i) => `<div class="muted">${i + 1}. ${esc(s)}</div>`).join("")}
                  </div>`
                : ""
            }
          </div>`
        : ""
    }
  `;
}

function renderReplyCard() {
  const r = ui.lastReply;
  if (!r) return "";

  if (r.triage?.emergency) {
    const clinics = r.nearbyClinics?.clinics ?? [];
    const links = r.nearbyClinics?.mapLinks;
    return `
      <section class="card emergency-card" role="alert">
        <div class="card-head">
          <h2>● 즉시 응급 확인 필요</h2>
          <span class="status-badge red">보상 없음 · 병원 우선</span>
        </div>
        <p style="margin:0 0 10px;font-weight:600">${esc(r.reply)}</p>
        <div class="list-item" style="background:#fff">
          <strong>병원에 전달할 3가지</strong>
          ${(r.triage.checkQuestions ?? []).map((q, i) => `<div class="muted">${i + 1}. ${esc(q)}</div>`).join("")}
        </div>
        <div class="list-item" style="background:#fff">
          <strong>가까운 24시 동물병원 찾기</strong>
          ${
            clinics.length > 0
              ? clinics.map((c) => `<div class="muted">• ${esc(c.name)} ${c.phone ? `(${esc(c.phone)})` : ""}</div>`).join("")
              : `<div class="muted">${esc(r.nearbyClinics?.note || "아래 지도에서 바로 검색해 주세요.")}</div>`
          }
          ${
            links
              ? `<div class="row wrap" style="margin-top:10px">
                  <a class="btn danger" style="text-decoration:none;display:inline-flex;align-items:center" target="_blank" rel="noopener noreferrer" href="${esc(links.naverMap)}">네이버 지도 24시 병원</a>
                  <a class="btn" style="text-decoration:none;display:inline-flex;align-items:center" target="_blank" rel="noopener noreferrer" href="${esc(links.kakaoMap)}">카카오맵 검색</a>
                </div>`
              : ""
          }
        </div>
      </section>
    `;
  }

  const triageClass = r.triage?.triage === "yellow" ? "triage-yellow" : "";
  const triageBadge =
    r.triage?.triage === "yellow"
      ? `<span class="status-badge yellow">▲ 24시간 내 관찰 권장</span>`
      : r.triage?.triage === "green"
        ? `<span class="status-badge green">✓ 집에서 관찰</span>`
        : "";

  return `
    <section class="card ${triageClass}">
      <div class="card-head">
        <h2>펫의 답변</h2>
        ${triageBadge}
      </div>
      <p style="margin:0 0 8px">${esc(r.reply)}</p>
      ${
        r.triage?.checkQuestions?.length
          ? `<div class="list-item">
              <strong>지금 확인할 3가지</strong>
              ${r.triage.checkQuestions.map((q, i) => `<div class="muted">${i + 1}. ${esc(q)}</div>`).join("")}
              ${
                r.triage.escalationTriggers?.length
                  ? `<div class="muted" style="margin-top:8px"><strong>바로 병원에 가야 하는 신호:</strong> ${esc(r.triage.escalationTriggers.join(" / "))}</div>`
                  : ""
              }
            </div>`
          : ""
      }
      ${
        r.recommendedTraining
          ? `<div class="list-item">
              <div class="row between wrap">
                <strong>${esc(r.recommendedTraining.title)} (${r.recommendedTraining.minutes}분)</strong>
                <button type="button" class="btn primary" data-accept-training="${esc(r.recommendedTraining.id)}">루틴에 추가</button>
              </div>
              <p class="muted" style="margin:6px 0">${esc(r.recommendedTraining.miniTraining)}</p>
              <p class="muted" style="margin:4px 0">피해야 할 실수: ${esc(r.recommendedTraining.avoidMistake)}</p>
              <div class="chip-row" style="margin-top:8px">
                ${r.recommendedTraining.followUpChips
                  .map((c) => `<button type="button" class="chip" data-followup-chip="${esc(c)}">${esc(c)}</button>`)
                  .join("")}
              </div>
            </div>`
          : ""
      }
      <div class="fact-chips">
        ${r.triage ? `<span class="fact-chip">관찰 노트 저장됨 (루틴 제외)</span>` : ""}
        ${r.reward?.granted ? `<span class="fact-chip warm">서버 확정 +${r.reward.points}P</span>` : ""}
        ${r.unlockedCard ? `<span class="fact-chip">반려 백과 해금: ${esc(r.unlockedCard.title)}</span>` : ""}
        ${!r.reward?.granted && r.reward?.reason ? `<span class="muted">${esc(r.reward.reason)}</span>` : ""}
      </div>
    </section>
  `;
}

function renderActiveTool(state) {
  if (ui.activeTool === "toxicity") {
    const res = ui.toxicityResult;
    return `
      <section class="card">
        <div class="card-head">
          <h2>음식·식물·약 안전 확인 (${state.toxicDbCount}종 로컬 사전)</h2>
          <button type="button" class="btn ghost" id="close-tool">접기</button>
        </div>
        <form id="tox-form" class="row">
          <input id="tox-input" class="inp" placeholder="예: 포도, 백합, 타이레놀, 사과, 김치" value="${esc(res?.query ?? "")}">
          <button type="submit" class="btn primary">확인하기</button>
        </form>
        ${
          res
            ? res.matched
              ? res.items
                  .map((item) => {
                    const cls = item.risk === "safe" ? "green" : item.risk === "caution" ? "yellow" : "red";
                    const lbl =
                      item.risk === "lethal"
                        ? "치명적 위험"
                        : item.risk === "high"
                          ? "높은 위험"
                          : item.risk === "caution"
                            ? "주의 필요"
                            : "소량 안전";
                    return `<div class="list-item">
                      <div class="row between"><strong>${esc(item.name)}</strong><span class="status-badge ${cls}">${lbl}</span></div>
                      <p class="muted" style="margin:6px 0 4px">${esc(item.summary)}</p>
                      <p style="margin:0;font-size:13px">${esc(item.action)}</p>
                      ${item.weightNote ? `<p class="muted" style="margin:4px 0 0">${esc(item.weightNote)}</p>` : ""}
                    </div>`;
                  })
                  .join("")
              : `<p class="cap-note">${esc(res.notice)}</p>`
            : ""
        }
      </section>
    `;
  }

  if (ui.activeTool === "feeding") {
    const f = ui.feedingResult ?? state.feeding;
    return `
      <section class="card">
        <div class="card-head">
          <h2>급여량·음수량 계산기</h2>
          <button type="button" class="btn ghost" id="close-tool">접기</button>
        </div>
        <form id="feed-form" class="row wrap">
          <input id="feed-weight" type="number" step="0.1" min="0.2" max="120" class="inp" style="flex:1;min-width:120px" placeholder="몸무게 (kg)" value="${esc(state.pet.weightKg ?? "")}">
          <label class="row" style="font-size:13.5px"><input id="feed-neut" type="checkbox" ${state.pet.neutered ? "checked" : ""}> 중성화 완료</label>
          <button type="submit" class="btn primary">계산하고 저장</button>
        </form>
        ${
          f?.ok
            ? `<div class="list-item">
                <strong>하루 권장 열량 약 ${Math.round(f.der)} kcal</strong>
                <div class="muted">기초 대사(RER) ${Math.round(f.rer)} kcal × 계수 ${f.multiplier} · 간식 상한 ${Math.round(f.treatCapKcal)} kcal (10%)</div>
                ${
                  f.water?.targetMl
                    ? `<div class="muted" style="margin-top:4px">고양이 하루 음수 참고: ${Math.round(f.water.minMl)}~${Math.round(f.water.maxMl)} ml</div>`
                    : ""
                }
                <div class="muted" style="margin-top:6px">체형 확인(BCS): ${f.bcsChecks.join(" / ")}</div>
                <div class="muted" style="margin-top:4px">${esc(f.notice)}</div>
              </div>`
            : `<p class="cap-note">몸무게(kg)를 입력하면 사료 열량과 간식 상한을 정확히 계산해 드려요.</p>`
        }
      </section>
    `;
  }

  if (ui.activeTool === "routines") {
    const list = state.routines ?? [];
    return `
      <section class="card">
        <div class="card-head">
          <h2>수락한 행동 훈련 루틴</h2>
          <button type="button" class="btn ghost" id="close-tool">접기</button>
        </div>
        ${
          list.length === 0
            ? `<p class="muted" style="margin:0">아직 추가한 훈련이 없어요. 대화에서 행동 고민을 물은 뒤 원할 때만 루틴에 넣을 수 있어요.</p>`
            : list
                .map(
                  (r) => `<div class="list-item">
                    <div class="row between wrap">
                      <div>
                        <strong>${esc(r.title)}</strong>
                        <div class="muted">${esc(r.miniTraining)}</div>
                      </div>
                      ${
                        r.completedAt
                          ? `<span class="status-badge green">✓ 완료함</span>`
                          : `<button type="button" class="btn primary" data-complete-routine="${esc(r.id)}">오늘 훈련 완료</button>`
                      }
                    </div>
                  </div>`,
                )
                .join("")
        }
      </section>
    `;
  }
  return "";
}

function renderDrawer() {
  const state = syncClient.getState();
  if (!state?.onboarded) return;
  const t = state.tuning;
  const enc = state.encyclopedia ?? [];
  const ollama = healthInfo?.judge?.ollama;

  drawerEl.innerHTML = `
    <div class="row between">
      <h2 style="margin:0;font-size:18px">보관함과 설정</h2>
      <button type="button" class="btn ghost" id="close-drawer">닫기</button>
    </div>

    <div class="drawer-sec">
      <h3>14일 동물병원 문진표</h3>
      <p class="muted" style="margin:0 0 8px">최근 14일 관찰 기록과 돌봄을 병원 접수용으로 정리해 드려요.</p>
      <div class="row wrap">
        <button type="button" class="btn primary" id="load-vet-summary">문진표 불러오기</button>
        ${ui.vetSummary ? `<button type="button" class="btn" id="copy-vet-summary">문진표 복사</button>` : ""}
      </div>
      ${ui.vetSummary ? `<pre class="summary-pre">${esc(ui.vetSummary.text)}</pre>` : ""}
    </div>

    <div class="drawer-sec">
      <h3>반려 백과 도감 (${enc.length}/${state.encyclopediaTotal})</h3>
      ${
        enc.length === 0
          ? `<p class="muted">궁금한 행동을 물으면 나만의 반려 백과 카드가 차곡차곡 모여요.</p>`
          : enc.map((c) => `<div class="list-item"><strong>${esc(c.title)}</strong><div class="muted">${esc(c.summary)}</div></div>`).join("")
      }
    </div>

    <div class="drawer-sec">
      <h3>예방접종·심장사상충 캘린더</h3>
      <p class="muted" style="margin:0 0 8px">스마트폰 기본 캘린더에 월간 구충과 정기 접종 일정을 바로 넣을 수 있어요.</p>
      <a class="btn" style="display:inline-flex;align-items:center;text-decoration:none" href="/api/v1/calendar.ics" download="animal-pet-care.ics">캘린더 파일(.ics) 내려받기</a>
    </div>

    <div class="drawer-sec">
      <h3>화면 감각과 안전 기준 조정</h3>
      <p class="muted" style="margin:0 0 10px">체감 속도와 산책 경고 기온을 숫자로 직접 조절할 수 있어요.</p>
      <div class="field">
        <label>펫 산책 이동 간격 (${t.UI_PET_WALK_INTERVAL_MS}ms)</label>
        <input type="range" id="tune-walk-ms" min="2000" max="8000" step="200" value="${t.UI_PET_WALK_INTERVAL_MS}">
      </div>
      <div class="field">
        <label>더위 산책 경고 기준 (${t.WALK_HEAT_C}°C)</label>
        <input type="range" id="tune-heat-c" min="24" max="33" step="1" value="${t.WALK_HEAT_C}">
      </div>
      <div class="field">
        <label>이 기기 Ollama 모델 (선택)</label>
        <div class="row">
          <select id="ollama-model" class="inp">
            <option value="">규칙 안내만 사용 (기본)</option>
            ${(ollama?.models ?? []).map((m) => `<option value="${esc(m)}" ${ollama?.model === m ? "selected" : ""}>${esc(m)}</option>`).join("")}
          </select>
          <button type="button" class="btn" id="save-ollama">적용</button>
        </div>
      </div>
      ${
        healthInfo?.devMode
          ? `<div class="list-item">
              <strong>시연용 날씨·날짜 조절</strong>
              <div class="row wrap" style="margin-top:8px">
                ${["clear", "hot", "rain", "snow", "dust"]
                  .map((w) => `<button type="button" class="chip" data-sim-wx="${w}">${w === "clear" ? "맑음" : w === "hot" ? "폭염 32°C" : w === "rain" ? "폭우" : w === "snow" ? "눈 -4°C" : "미세먼지"}</button>`)
                  .join("")}
                <button type="button" class="chip" id="sim-next-day">하루 뒤로</button>
              </div>
            </div>`
          : ""
      }
    </div>

    <div class="drawer-sec">
      <button type="button" class="btn ghost" style="color:var(--red)" id="reset-all">모든 기록 지우고 처음부터</button>
    </div>
  `;

  drawerEl.querySelector("#close-drawer")?.addEventListener("click", closeDrawer);
  drawerEl.querySelector("#load-vet-summary")?.addEventListener("click", async () => {
    ui.vetSummary = await apiGet("/api/v1/vet-summary");
    renderDrawer();
  });
  drawerEl.querySelector("#copy-vet-summary")?.addEventListener("click", async () => {
    await navigator.clipboard?.writeText(ui.vetSummary.text);
    showToast("14일 문진표를 복사했어요.");
  });
  drawerEl.querySelector("#tune-walk-ms")?.addEventListener("change", async (e) => {
    const res = await apiSend("PATCH", "/api/v1/tuning", { UI_PET_WALK_INTERVAL_MS: Number(e.target.value) });
    syncClient.applyServerSnapshot({ ...state, tuning: res.tuning }, res.revision);
    showToast("펫 움직임 속도를 조정했어요.");
  });
  drawerEl.querySelector("#tune-heat-c")?.addEventListener("change", async (e) => {
    const res = await apiSend("PATCH", "/api/v1/tuning", { WALK_HEAT_C: Number(e.target.value) });
    syncClient.applyServerSnapshot({ ...state, tuning: res.tuning }, res.revision);
    await refreshWalkSafety();
    showToast("산책 더위 경고 기준을 바꿨어요.");
  });
  drawerEl.querySelector("#save-ollama")?.addEventListener("click", async () => {
    const model = drawerEl.querySelector("#ollama-model").value;
    await apiSend("POST", "/api/v1/llm/config", { ollamaModel: model });
    healthInfo = await apiGet("/api/v1/health");
    showToast(model ? `로컬 모델(${model})을 연결했어요.` : "규칙 안내 모드로 전환했어요.");
    render();
    renderDrawer();
  });
  drawerEl.querySelectorAll("[data-sim-wx]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      await apiSend("POST", "/api/v1/dev/clock", { weatherSim: btn.dataset.simWx });
      await refreshWalkSafety();
      showToast("창밖 날씨를 바꿨어요.");
    });
  });
  drawerEl.querySelector("#sim-next-day")?.addEventListener("click", async () => {
    await apiSend("POST", "/api/v1/dev/clock", { offsetDays: 1 });
    const fresh = await apiGet("/api/v1/state");
    syncClient.applyServerSnapshot(fresh, fresh.revision);
    showToast(`날짜가 ${fresh.today}로 이동했어요.`);
  });
  drawerEl.querySelector("#reset-all")?.addEventListener("click", async () => {
    const res = await apiSend("POST", "/api/v1/reset");
    ui.lastReply = null;
    ui.vetSummary = null;
    ui.emergencyMode = false;
    closeDrawer();
    syncClient.applyServerSnapshot(res.state, res.revision);
    showToast("기록을 모두 지웠어요.");
  });
}

function render() {
  const state = syncClient.getState();
  if (!state) return;
  if (!state.onboarded) {
    if (stageController) {
      stageController.destroy();
      stageController = null;
    }
    renderOnboarding(state);
    return;
  }

  const pet = state.pet;
  const g = state.growth;
  const xpPct = Math.min(100, state.wallet.xp % 100);
  const doneKinds = new Set((state.todayCares ?? []).map((c) => c.kind));
  const careCapReached = state.dailyCaps.care.used >= state.dailyCaps.care.max;
  const curCapReached = state.dailyCaps.curiosity.used >= state.dailyCaps.curiosity.max;
  const judgeCurrent = healthInfo?.judge?.current === "ollama";

  root.innerHTML = `
    <section class="stage-frame" aria-label="반려동물 햇살 방">
      <canvas id="terrarium-canvas" class="stage-canvas"></canvas>
      <div class="stage-hud">
        <div class="hud-pill">
          <div class="pet-id-row">
            <strong>${esc(pet.name)}</strong>
            <span>Lv.${g.level} ${esc(g.formLabel)}</span>
          </div>
          <div class="xp-track" title="누적 돌봄 ${g.careDays}일 · ${state.wallet.points}P">
            <div class="xp-fill" style="width:${xpPct}%"></div>
          </div>
        </div>
        <div class="hud-right">
          <span class="hud-pill judge-pill">
            <span class="judge-dot ${judgeCurrent ? "live" : ""}"></span>
            ${judgeCurrent ? "이 기기 AI" : "규칙 안내"}
          </span>
          <button type="button" class="icon-btn" id="open-drawer">보관함·설정</button>
        </div>
      </div>
      ${
        ui.speech
          ? `<div class="speech-bubble ${ui.emergencyMode ? "emergency" : ""}">${esc(ui.speech)}</div>`
          : ""
      }
    </section>

    <div class="dock">
      ${renderStatusStrip(state)}

      <section class="card">
        <div class="card-head">
          <h2>오늘의 돌봄 기록</h2>
          <button type="button" class="btn ghost" id="toggle-care-extra">${ui.showCareExtra ? "메모 닫기" : "한 줄 메모·사진"}</button>
        </div>
        <div class="care-grid">
          ${state.primaryCareActions
            .map((a) => {
              const isDone = doneKinds.has(a.id);
              return `<button type="button" class="care-btn ${isDone ? "done" : ""}" data-care-kind="${esc(a.id)}">
                <span>${isDone ? "✓ " : ""}${esc(a.label)}</span>
                <small>${isDone ? "오늘 남김" : "눌러서 기록"}</small>
              </button>`;
            })
            .join("")}
        </div>
        ${
          ui.showCareExtra
            ? `<div style="margin-top:10px">
                <input id="care-note" class="inp" maxlength="200" placeholder="20자 이상 한 줄 회고를 남기면 일기 보너스가 더해져요">
              </div>`
            : ""
        }
        ${
          careCapReached
            ? `<div class="cap-note">오늘 돌봄 보상 ${state.dailyCaps.care.used}/${state.dailyCaps.care.max}을 모두 받았어요. 기록은 계속 남길 수 있어요.</div>`
            : ""
        }
      </section>

      <section class="card">
        <form id="chat-form" class="chat-bar">
          <input id="chat-input" autocomplete="off" placeholder="궁금한 행동, 음식 안전, 오늘 상태를 편하게 물어보세요">
          <button type="submit" class="btn primary" ${ui.loadingHint ? "disabled" : ""}>${ui.loadingHint ? "적는 중..." : "물어보기"}</button>
        </form>
        <div class="chip-row" style="margin-top:10px">
          ${state.suggestedChips.map((c) => `<button type="button" class="chip" data-quick-q="${esc(c)}">${esc(c)}</button>`).join("")}
        </div>
        ${
          curCapReached
            ? `<div class="cap-note">오늘 호기심 보상 ${state.dailyCaps.curiosity.used}/${state.dailyCaps.curiosity.max} 완료 · 내일 다시 열려요. 질문은 계속할 수 있어요.</div>`
            : ""
        }
      </section>

      ${renderReplyCard()}

      <div class="tool-tabs">
        <button type="button" class="tab-btn ${ui.activeTool === "toxicity" ? "active" : ""}" data-tool="toxicity">음식·식물 안전 확인</button>
        <button type="button" class="tab-btn ${ui.activeTool === "feeding" ? "active" : ""}" data-tool="feeding">급여량·음수 계산</button>
        <button type="button" class="tab-btn ${ui.activeTool === "routines" ? "active" : ""}" data-tool="routines">수락한 훈련 (${state.routines.length})</button>
      </div>

      ${renderActiveTool(state)}
    </div>
  `;

  // Mount pixel terrarium canvas
  const canvas = document.getElementById("terrarium-canvas");
  if (canvas) {
    if (stageController) stageController.destroy();
    stageController = mountTerrariumStage(canvas, () => {
      const cur = syncClient.getState();
      return {
        species: cur?.pet?.avatarStyle ?? cur?.pet?.species ?? "dog",
        sky: walkInfo?.sky ?? "clear",
        form: cur?.growth?.form ?? 1,
        emotion: ui.emotion,
        emergency: ui.emergencyMode,
        walkIntervalMs: cur?.tuning?.UI_PET_WALK_INTERVAL_MS ?? 4200,
      };
    });
  }

  root.querySelector("#open-drawer")?.addEventListener("click", openDrawer);
  root.querySelector("#toggle-status-detail")?.addEventListener("click", () => {
    ui.showStatusDetail = !ui.showStatusDetail;
    render();
  });
  root.querySelector("#toggle-care-extra")?.addEventListener("click", () => {
    ui.showCareExtra = !ui.showCareExtra;
    render();
  });

  // Authoritative care action: never fake points optimistically; wait for linearizable server revision
  root.querySelectorAll("[data-care-kind]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const kind = btn.dataset.careKind;
      const note = root.querySelector("#care-note")?.value ?? "";
      const res = await syncClient.mutate({
        authoritative: true,
        request: ({ idemKey }) => apiSend("POST", "/api/v1/care", { kind, note }, idemKey),
      });
      if (res.ok) {
        ui.emergencyMode = false;
        ui.emotion = "happy";
        const r = res.response.reward;
        ui.speech = r.granted ? `기록 완료! 오늘도 ${pet.name}를 다정하게 챙겨 줬네요.` : r.reason;
        stageController?.triggerHop();
        showToast(r.granted ? `돌봄 기록 완료 (+${r.points}P)` : "돌봄을 기록했어요.");
        render();
      } else {
        showToast(res.error?.message || "기록하지 못했어요.");
      }
    });
  });

  async function submitQuestion(text) {
    const clean = String(text ?? "").trim();
    if (!clean) return;
    const hintDelay = state.tuning?.UI_LOADING_HINT_MS ?? 400;
    const timer = setTimeout(() => {
      ui.loadingHint = true;
      render();
    }, hintDelay);

    const res = await syncClient.mutate({
      authoritative: true,
      request: ({ idemKey }) => apiSend("POST", "/api/v1/chat", { text: clean }, idemKey),
    });
    clearTimeout(timer);
    ui.loadingHint = false;
    if (res.ok) {
      ui.lastReply = res.response;
      ui.emergencyMode = Boolean(res.response.triage?.emergency);
      ui.emotion = res.response.emotion ?? "calm";
      ui.speech = ui.emergencyMode
        ? "응급 신호가 감지되었어요. 아래 24시 동물병원 안내를 바로 확인해 주세요."
        : res.response.reply.slice(0, 95);
      if (!ui.emergencyMode && res.response.reward?.granted) {
        stageController?.triggerHop();
        showToast(`확정 보상 +${res.response.reward.points}P`);
      }
      render();
    } else {
      showToast(res.error?.message || "답변을 받지 못했어요.");
      render();
    }
  }

  root.querySelector("#chat-form")?.addEventListener("submit", (e) => {
    e.preventDefault();
    const inp = root.querySelector("#chat-input");
    submitQuestion(inp.value);
    inp.value = "";
  });

  root.querySelectorAll("[data-quick-q]").forEach((btn) => {
    btn.addEventListener("click", () => submitQuestion(btn.dataset.quickQ));
  });

  root.querySelectorAll("[data-followup-chip]").forEach((btn) => {
    btn.addEventListener("click", () => submitQuestion(`${btn.dataset.followupChip} 상황에서 더 자세히 알려 줘`));
  });

  root.querySelectorAll("[data-accept-training]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const cardId = btn.dataset.acceptTraining;
      const res = await syncClient.mutate({
        authoritative: true,
        request: ({ idemKey }) => apiSend("POST", "/api/v1/routines/accept", { cardId, source: "user_accept" }, idemKey),
      });
      if (res.ok) {
        ui.activeTool = "routines";
        showToast("수락한 훈련을 루틴에 추가했어요.");
        render();
      } else {
        showToast(res.error?.message || "루틴에 추가하지 못했어요.");
      }
    });
  });

  root.querySelectorAll("[data-complete-routine]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = btn.dataset.completeRoutine;
      const res = await syncClient.mutate({
        authoritative: true,
        request: ({ idemKey }) => apiSend("POST", `/api/v1/routines/${id}/complete`, {}, idemKey),
      });
      if (res.ok) {
        stageController?.triggerHop();
        showToast("훈련 완료를 기록했어요.");
        render();
      } else {
        showToast(res.error?.message || "훈련 완료에 실패했어요.");
      }
    });
  });

  root.querySelectorAll("[data-tool]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const t = btn.dataset.tool;
      ui.activeTool = ui.activeTool === t ? null : t;
      render();
    });
  });
  root.querySelector("#close-tool")?.addEventListener("click", () => {
    ui.activeTool = null;
    render();
  });

  root.querySelector("#tox-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const q = root.querySelector("#tox-input").value.trim();
    if (!q) return;
    ui.toxicityResult = await apiGet(`/api/v1/toxicity/check?q=${encodeURIComponent(q)}`);
    render();
  });

  root.querySelector("#feed-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const weightKg = Number(root.querySelector("#feed-weight").value);
    const neutered = root.querySelector("#feed-neut").checked;
    const res = await syncClient.mutate({
      authoritative: true,
      request: ({ idemKey }) => apiSend("PATCH", "/api/v1/pet", { weightKg, neutered }, idemKey),
    });
    if (res.ok) {
      ui.feedingResult = await apiSend("POST", "/api/v1/feeding/calc", { weightKg, neutered });
      showToast("체중을 저장하고 급여량을 계산했어요.");
      render();
    } else {
      showToast(res.error?.message || "체중을 확인해 주세요.");
    }
  });
}

bootstrap().catch((err) => {
  root.innerHTML = `<div class="card"><p>${esc(err.message)}</p></div>`;
});
