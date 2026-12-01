(() => {
  "use strict";
  const $ = (selector) => document.querySelector(selector);
  const chapters = Array.from(document.querySelectorAll(".chapter"));
  const last = chapters.length - 1;
  const limits = (v) => Math.max(0, Math.min(last, v));
  const pad = (n) => String(n).padStart(2, "0");
  const viewport = $("#viewport"),
    timeline = $("#timeline");
  const panel = $("#panel"),
    panelContent = $("#panel-content");
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const world = $("#world"),
    canvas = $("#bg3d");
  const graphics = window.RespecDeck3D;

  const previousButton = $("#prev"),
    nextButton = $("#next");
  const phase = $("#phase"),
    folio = $("#folio b");
  const timelineButtons = [];
  let active = -1,
    current = 0,
    target = 0,
    turn = 0,
    targetTurn = 0;
  let animation = 0,
    lastTime = 0,
    wheelTimer = 0,
    glide = null,
    drag = null,
    preventClick = false;
  let panelMode = "",
    timerStart = Date.now(),
    stage = null,
    previousPaint = NaN,
    frameStamp = -Infinity;
  let night = 0,
    wantedNight = 0,
    form = 2,
    wantedForm = 2,
    pointerX = 0,
    pointerY = 0,
    px = 0,
    py = 0,
    orbitDelta = 0;
  const born = performance.now();
  const layers = chapters.map((ch) => {
    const elements = Array.from(ch.children).flatMap((element) => {
      if (element.matches("template")) return [];
      if (element.matches(".copy,.wide-head,.closing-title")) return Array.from(element.children);
      if (element.matches("table")) return Array.from(element.rows);
      if (element.matches(".agenda-columns")) return Array.from(element.children);
      return [element];
    });
    elements.forEach((e) => (e.dataset.reveal = ""));
    return elements;
  });
  const soft = (a, b, x) => {
    const z = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return z * z * (3 - 2 * z);
  };
  const reduced = () => motion.matches;

  // Pixel lettering only for the product signature. The Korean reading face stays continuous.
  const letters = {
    r: ["00000", "00000", "11011", "11100", "11000", "11000", "11000"],
    e: ["00000", "00000", "01110", "11011", "11111", "11000", "01111"],
    ":": ["00", "11", "11", "00", "11", "11", "00"],
    s: ["00000", "00000", "01111", "11000", "01110", "00011", "11110"],
    p: ["00000", "00000", "11110", "11011", "11011", "11110", "11000", "11000", "11000"],
    c: ["00000", "00000", "01111", "11000", "11000", "11000", "01111"],
  };
  let path = "",
    offset = 0;
  for (const letter of "re:spec") {
    const rows = letters[letter];
    rows.forEach((row, y) =>
      Array.from(row).forEach((pixel, x) => {
        if (pixel === "1") path += "M" + (x + offset) + " " + y + "h1v1h-1z";
      }),
    );
    offset += rows[0].length + 1;
  }
  for (const mark of document.querySelectorAll(".wordmark")) {
    mark.innerHTML =
      '<svg viewBox="0 1 ' +
      (offset - 1) +
      ' 8" aria-hidden="true" shape-rendering="crispEdges"><path fill="currentColor" d="' +
      path +
      '"/></svg>';
  }
  for (const pet of document.querySelectorAll("canvas[data-pet]")) {
    graphics?.paintPet(pet, pet.dataset.pet, Number(pet.dataset.form || 2));
  }
  function initStage() {
    try {
      stage = graphics?.createStage(canvas) || null;
    } catch {
      stage = null;
    }
    world.classList.toggle("no-gl", !stage);
    previousPaint = NaN;
  }
  initStage();
  canvas.addEventListener("webglcontextlost", (e) => {
    e.preventDefault();
    stage = null;
    world.classList.add("no-gl");
    previousPaint = NaN;
    invalidate();
  });
  canvas.addEventListener("webglcontextrestored", () => {
    initStage();
    invalidate();
  });

  chapters.forEach((chapter, i) => {
    const btn = document.createElement("button");
    btn.textContent = chapter.dataset.nav;
    btn.setAttribute("aria-label", i + 1 + "장 " + chapter.dataset.nav);
    btn.addEventListener("click", () => go(i));
    timeline.append(btn);
    timelineButtons.push(btn);
    const caption = chapter.querySelector(".model-caption");
    if (caption) {
      const orbit = document.createElement("button");
      orbit.className = "orbit";
      orbit.textContent = "시점 돌리기";
      orbit.title = "시점을 바꾸고 모형을 드래그해 둘러보기";
      orbit.setAttribute("aria-pressed", "false");
      orbit.addEventListener("click", () => {
        targetTurn = targetTurn ? 0 : 1;
        orbitDelta = 0;
        orbit.setAttribute("aria-pressed", String(Boolean(targetTurn)));
        invalidate();
      });
      caption.append(orbit);
    }
  });
  timeline.style.setProperty("--step", 100 / chapters.length + "%");
  function setActive(index) {
    if (active === index) return;
    if (active !== -1) {
      const old = chapters[active];
      if (old.contains(document.activeElement)) document.activeElement.blur();
      old.querySelector(".orbit")?.setAttribute("aria-pressed", "false");
    }
    targetTurn = 0;
    orbitDelta = 0;
    active = index;
    chapters.forEach((ch, i) => {
      if (i === index) timelineButtons[i].setAttribute("aria-current", "step");
      else timelineButtons[i].removeAttribute("aria-current");
    });
    phase.textContent = chapters[index].dataset.phase;
    $("#announce").textContent = index + 1 + "장. " + chapters[index].dataset.nav;
    folio.textContent = pad(index + 1);
    previousButton.disabled = index === 0;
    nextButton.disabled = index === last;
    if (panel.open && panelMode === "notes") renderNotes();
  }
  function showPage() {
    timeline.style.setProperty("--cursor", current * 100 + "%");
    setActive(Math.round(current));
    const safe = [42, 44, 43, 43, 42, 43, 74, 69, 43, 43, 69][active];
    const hold = 1 - soft(0.12, 0.42, Math.abs(current - active));
    world.style.setProperty("--quiet-edge", safe * hold + "%");
    world.style.setProperty("--feather", (safe + 5) * hold + "%");
    chapters.forEach((chapter, i) => {
      const d = current - i,
        visible = d > -0.45 && d < 0.42,
        readable = Math.abs(d) < 0.35;
      chapter.style.visibility = visible ? "visible" : "hidden";
      chapter.inert = !readable;
      chapter.dataset.readable = String(readable);
      chapter.setAttribute("aria-hidden", String(!readable));
      if (!visible) return;
      layers[i].forEach((layer, n) => {
        const delay = Math.min(n, 4) * 0.021;
        const amount =
          d <= 0 ? soft(-0.45 + delay, -0.055 + delay * 0.55, d) : 1 - soft(delay, 0.34 + delay, d);
        layer.style.opacity = String(amount);
        const y = (d < 0 ? 24 : -18) * (1 - amount),
          scale = 1 - 0.015 * (1 - amount);
        layer.style.transform =
          reduced() || amount === 1 ? "none" : "translate3d(0," + y + "px,0) scale(" + scale + ")";
      });
    });
  }
  function updateStill() {
    const id = chapters[active].id;
    let slug = id;
    if (id === "room" && wantedNight) slug = "room-night";
    if (id === "keepsakes" && wantedForm !== 2) slug = "keepsakes-" + wantedForm;
    if (world.dataset.still !== slug) {
      world.dataset.still = slug;
      world.style.backgroundImage = 'url("fallback/' + slug + '.webp")';
    }
  }
  function frame(time) {
    animation = 0;
    const dt = lastTime ? Math.min(96, time - lastTime) : 16;
    lastTime = time;
    if (glide) {
      const u = Math.min(1, Math.max(0, (time - glide.start) / glide.duration));
      // Normalised critically damped spring. Its endpoints are exact and it cannot overshoot.
      const response = (1 - (1 + 7 * u) * Math.exp(-7 * u)) / (1 - 8 * Math.exp(-7));
      current = glide.from + (target - glide.from) * response;
      if (u === 1 || reduced()) {
        current = target;
        glide = null;
      }
    } else {
      current += (target - current) * (reduced() ? 1 : 1 - Math.exp(-dt / 38));
      if (Math.abs(target - current) < 0.0001) current = target;
    }
    const smooth = reduced() ? 1 : 1 - Math.exp(-dt / 132);
    turn += (targetTurn + orbitDelta - turn) * smooth;
    night += (wantedNight - night) * smooth;
    form += (wantedForm - form) * smooth;
    px += (pointerX - px) * smooth;
    py += (pointerY - py) * smooth;
    const timelineChanged = previousPaint !== current;
    if (timelineChanged) {
      showPage();
      previousPaint = current;
    }
    if (!stage) updateStill();
    if (stage && (timelineChanged || time - frameStamp >= 31 || reduced())) {
      stage.render(current, time / 1000, {
        turn,
        pointerX: reduced() ? 0 : px,
        pointerY: reduced() ? 0 : py,
        night,
        form,
        reduced: reduced(),
        intro: reduced() ? 0 : 1 - soft(0, 1200, time - born),
      });
      frameStamp = time;
    }
    if (Number.isInteger(current) && current === target) {
      const hash = "#slide-" + (current + 1);
      if (location.hash !== hash)
        try {
          history.replaceState(null, "", hash);
        } catch {}
    }
    if (!document.hidden && (glide || current !== target || (stage && !reduced() && !panel.open)))
      invalidate();
  }
  function invalidate() {
    if (!animation) animation = requestAnimationFrame(frame);
  }
  function cancelWheel() {
    clearTimeout(wheelTimer);
  }
  function go(i, now = false, duration = 930) {
    cancelWheel();
    target = limits(i);
    if (now || reduced()) {
      current = target;
      glide = null;
      previousPaint = NaN;
      showPage();
      if (!stage) updateStill();
    } else glide = { from: current, start: performance.now(), duration };
    invalidate();
  }
  function step(dir) {
    go(Math.round(target) + dir);
  }
  function settle() {
    go(Math.round(target), false, 470);
  }
  window.addEventListener(
    "wheel",
    (ev) => {
      if (ev.ctrlKey || panel.open) return;
      const d = Math.abs(ev.deltaX) > Math.abs(ev.deltaY) ? ev.deltaX : ev.deltaY;
      if (!d) return;
      const page = chapters[active];
      if (
        page.scrollHeight > page.clientHeight + 2 &&
        Math.abs(ev.deltaY) > Math.abs(ev.deltaX) &&
        ((d > 0 && page.scrollTop + page.clientHeight < page.scrollHeight - 2) ||
          (d < 0 && page.scrollTop > 0))
      )
        return;
      ev.preventDefault();
      if (glide) {
        target = current;
        glide = null;
      }
      const unit = ev.deltaMode === 1 ? 32 : ev.deltaMode === 2 ? viewport.clientWidth : 1;
      target = limits(target + (d * unit) / (viewport.clientWidth * 0.68));
      cancelWheel();
      wheelTimer = setTimeout(settle, 360);
      invalidate();
    },
    { passive: false },
  );
  viewport.addEventListener("pointerdown", (ev) => {
    if (!ev.isPrimary || ev.button !== 0 || ev.target.closest("button:not(.shot),a")) return;
    cancelWheel();
    glide = null;
    target = current;
    const orbit = !!stage && ev.clientX > innerWidth * 0.48 && (targetTurn > 0 || ev.shiftKey);
    drag = {
      id: ev.pointerId,
      x: ev.clientX,
      y: ev.clientY,
      start: current,
      orbit,
      base: orbitDelta,
      moved: false,
    };
  });
  window.addEventListener("pointermove", (ev) => {
    if (ev.pointerType === "mouse") {
      pointerX = (ev.clientX / innerWidth - 0.5) * 2;
      pointerY = (ev.clientY / innerHeight - 0.5) * 2;
    }
    if (!drag || ev.pointerId !== drag.id) return;
    const dx = ev.clientX - drag.x,
      dy = ev.clientY - drag.y;
    if (!drag.moved && Math.abs(dy) > Math.abs(dx) && Math.abs(dy) > 8 && ev.pointerType === "touch") {
      drag = null;
      return;
    }
    if (!drag.moved && Math.abs(dx) < 5) return;
    if (!drag.moved) {
      drag.moved = true;
      viewport.setPointerCapture(ev.pointerId);
      document.body.classList.add("dragging");
    }
    if (drag.orbit) orbitDelta = Math.max(-2.2, Math.min(2.2, drag.base + (dx / viewport.clientWidth) * 4));
    else target = limits(drag.start - dx / (viewport.clientWidth * 0.72));
    invalidate();
  });
  function release(ev) {
    if (!drag || ev.pointerId !== drag.id) return;
    const old = drag;
    drag = null;
    if (!old.moved) return;
    if (viewport.hasPointerCapture(ev.pointerId)) viewport.releasePointerCapture(ev.pointerId);
    document.body.classList.remove("dragging");
    preventClick = true;
    setTimeout(() => {
      preventClick = false;
    }, 0);
    if (!old.orbit) settle();
    else invalidate();
  }
  window.addEventListener("pointerup", release);
  window.addEventListener("pointercancel", release);
  viewport.addEventListener(
    "click",
    (ev) => {
      if (preventClick) {
        ev.preventDefault();
        ev.stopPropagation();
      }
    },
    true,
  );
  viewport.addEventListener("pointerleave", () => {
    pointerX = pointerY = 0;
  });
  window.addEventListener("resize", () => {
    previousPaint = NaN;
    invalidate();
  });
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) invalidate();
  });
  panel.addEventListener("close", invalidate);
  motion.addEventListener("change", () => {
    if (reduced()) go(Math.round(target), true);
    invalidate();
  });
  function switchState(selector, apply) {
    const items = Array.from(document.querySelectorAll(selector));
    items.forEach((b) =>
      b.addEventListener("click", () => {
        items.forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
        apply(b);
        if (!stage) updateStill();
        invalidate();
      }),
    );
  }
  switchState("[data-daylight]", (b) => {
    wantedNight = Number(b.dataset.daylight === "night");
  });
  switchState("[data-stage-form]", (b) => {
    wantedForm = Number(b.dataset.stageForm);
  });
  const imageNames = {
    "07-proactive-bubble-390": "펫이 먼저 말을 건 화면",
    "11-room-editor-390": "8×8 방 가구 배치 화면",
  };
  function openPanel(mode, title) {
    const same = panel.open && panelMode === mode && mode !== "image";
    if (same) {
      panel.close();
      return false;
    }
    cancelWheel();
    if (!Number.isInteger(target)) go(Math.round(current));
    panelMode = mode;
    $("#panel-title").textContent = title;
    panelContent.replaceChildren();
    if (!panel.open) panel.showModal();
    return true;
  }
  function renderNotes() {
    $("#panel-title").textContent = pad(active + 1) + " · " + chapters[active].dataset.nav;
    const p = document.createElement("p"),
      timer = document.createElement("span");
    p.textContent = chapters[active].querySelector("template.notes").content.textContent;
    timer.className = "timer";
    panelContent.replaceChildren(p, timer);
    updateTimer();
  }
  function updateTimer() {
    const element = panelContent.querySelector(".timer");
    if (!element) return;
    const secs = Math.floor((Date.now() - timerStart) / 1000);
    element.textContent = "발표 시간 " + Math.floor(secs / 60) + ":" + pad(secs % 60) + " · R로 다시 시작";
  }
  const answers = [
    [
      "어떤 학생부터 만나나요?",
      "첫 검증 대상으로 고등학생과 대학생을 제안했습니다. 만 14세 이상 중학생 확장과 초등학생 보호자 모드는 따로 검토합니다.",
    ],
    [
      "무엇을 바로 시연할 수 있나요?",
      "목표별 펫, 허브와 방, 대화, 사진·회고 인증, 진화 도감, 옷장, macOS 바탕화면 펫이 있습니다.",
    ],
    [
      "공부한 내용을 어디까지 확인하나요?",
      "집중 타이머와 사용자가 지정한 폴더의 문서 수정 시각을 후보로 두었습니다. 화면 녹화는 제외하고, 교재 목차에서 그날 할 분량을 나누는 안입니다.",
    ],
    [
      "다시 찾아온다는 근거가 있나요?",
      "아직 검증할 가설입니다. 첫 퀘스트를 혼자 시작하는지, 주간 자랑 뒤 다시 펫을 찾는지 학생 사용성 검증에서 살펴봅니다.",
    ],
  ];
  function show(mode) {
    const names = { overview: "발표 목차", notes: "발표 대본", questions: "예상 질문" };
    if (!openPanel(mode, names[mode])) return;
    if (mode === "notes") renderNotes();
    else if (mode === "overview")
      chapters.forEach((ch, i) => {
        const b = document.createElement("button");
        b.textContent = pad(i + 1) + "　" + ch.dataset.nav + "　·　" + ch.dataset.phase;
        if (i === active) b.setAttribute("aria-current", "step");
        b.onclick = () => {
          panel.close();
          go(i);
        };
        panelContent.append(b);
      });
    else
      for (const [q, a] of answers) {
        const d = document.createElement("details"),
          s = document.createElement("summary"),
          p = document.createElement("p");
        s.textContent = q;
        p.textContent = a;
        d.append(s, p);
        panelContent.append(d);
      }
  }
  function imagePanel(src, alt) {
    openPanel("image", alt);
    const img = new Image();
    img.src = src;
    img.alt = alt;
    panelContent.append(img);
  }
  document
    .querySelectorAll(".shot")
    .forEach((b) => (b.onclick = () => imagePanel(b.firstElementChild.src, b.firstElementChild.alt)));
  document
    .querySelectorAll("[data-image]")
    .forEach(
      (b) =>
        (b.onclick = () =>
          imagePanel("../../ui-shots/v2/" + b.dataset.image + ".png", imageNames[b.dataset.image])),
    );
  document.querySelectorAll("[data-panel]").forEach((b) => (b.onclick = () => show(b.dataset.panel)));
  document.querySelectorAll("[data-goto]").forEach((b) => (b.onclick = () => go(Number(b.dataset.goto))));
  document.querySelectorAll("[data-minutes]").forEach(
    (b) =>
      (b.onclick = () => {
        document
          .querySelectorAll("[data-minutes]")
          .forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
        $("#quest-result").textContent =
          b.dataset.minutes === "10"
            ? "목차를 펴고 첫 소제목까지 읽기."
            : "첫 절을 읽고 헷갈린 용어 하나 적기.";
      }),
  );
  previousButton.onclick = () => step(-1);
  nextButton.onclick = () => step(1);
  $("#close-panel").onclick = () => panel.close();
  panel.addEventListener("click", (ev) => {
    if (ev.target === panel) {
      const r = panel.getBoundingClientRect();
      if (ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom)
        panel.close();
    }
  });
  function fullscreen() {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else document.documentElement.requestFullscreen?.().catch(() => {});
  }
  $("#fullscreen").onclick = fullscreen;
  window.addEventListener("keydown", (ev) => {
    if (ev.ctrlKey || ev.altKey || ev.metaKey) return;
    const k = ev.key.toLowerCase();
    if (k === "escape" && panel.open) {
      ev.preventDefault();
      panel.close();
      return;
    }
    if (k === "r") {
      timerStart = Date.now();
      updateTimer();
      return;
    }
    if (["g", "n", "q"].includes(k)) {
      ev.preventDefault();
      show({ g: "overview", n: "notes", q: "questions" }[k]);
      return;
    }
    if (panel.open) return;
    if (k === "f") {
      fullscreen();
      return;
    }
    if (k === " " && document.activeElement?.matches("button")) return;
    if (["arrowright", "pagedown", " ", "arrowleft", "pageup", "home", "end"].includes(k)) {
      ev.preventDefault();
      if (k === "home" || k === "end") go(k === "home" ? 0 : last);
      else step(["arrowleft", "pageup"].includes(k) || (k === " " && ev.shiftKey) ? -1 : 1);
    } else if (/^[1-9]$/.test(k)) go(Number(k) - 1);
  });
  function fromHash() {
    const match = location.hash.match(/^#(?:slide-?)?(\d+)$/);
    return match
      ? limits(Number(match[1]) - 1)
      : Math.max(
          0,
          chapters.findIndex((c) => "#" + c.id === location.hash),
        );
  }
  window.addEventListener("hashchange", () => go(fromHash()));
  setInterval(() => {
    if (panel.open && panelMode === "notes") updateTimer();
  }, 1000);
  // Read-only snapshots for the projector/browser verification.
  window.__deckState = () => ({
    currentProgress: current,
    targetProgress: target,
    progress: current / last,
    chapter: active + 1,
    reduced: motion.matches,
    webgl: stage?.stats() || null,
  });
  go(fromHash(), true);
})();
