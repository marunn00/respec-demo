(() => {
  "use strict";
  const $ = (selector, root = document) => root.querySelector(selector);
  const chapters = [...document.querySelectorAll(".chapter")];
  const last = chapters.length - 1;
  $("#total").textContent = chapters.length;
  const bound = (n, a = 0, b = last) => Math.max(a, Math.min(b, n));
  const pad = (n) => String(n + 1).padStart(2, "0");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const panel = $("#panel"),
    panelBody = $("#panel-body"),
    rail = $("#rail");
  const world = $("#world"),
    orbitButton = $("#orbit");
  const prefs = { species: "spirit", form: 2, light: "day", minutes: 10, turned: false };
  const pose = {
    species: "spirit",
    form: 2,
    previousSpecies: "spirit",
    previousForm: 2,
    morph: 1,
    night: 0,
    orbit: 0,
    parallaxX: 0,
    parallaxY: 0,
    reduced: reduced.matches,
  };
  let stage;
  let timerStart = performance.now();
  try {
    stage = window.RespecDeck3D?.createStage($("#bg3d"));
  } catch {
    stage = null;
  }

  function readHash() {
    if (location.hash === "#village") history.replaceState(null, "", "#service-flow");
    const slug = location.hash.slice(1);
    const chapter = chapters.findIndex((x) => x.id === slug);
    return chapter >= 0 ? chapter : bound(Math.round(Number(slug.replace(/^\//, "")) || 1) - 1);
  }
  let progress = readHash(),
    target = progress,
    active = -1,
    clock = 0;
  let journey = null;
  let previousTime = 0,
    lastDraw = -1,
    dirty = true,
    wheelTimer,
    wheelStart;
  let pointerX = 0,
    pointerY = 0,
    scrub = null;
  let openTool = "",
    opener;
  const routes = chapters.map((c, i) => {
    const button = document.createElement("button");
    button.dataset.goto = i;
    button.setAttribute("aria-label", pad(i) + " " + c.dataset.nav);
    button.title = pad(i) + " · " + c.dataset.nav;
    if (c.hasAttribute("data-appendix")) button.classList.add("appx");
    rail.append(button);
    return button;
  });
  function fallback() {
    let id = chapters[active].id;
    world.style.backgroundSize = "100% 100%";
    world.style.backgroundPosition = "center";
    if (id === "room" && prefs.light === "night") id += "-night";
    if (id === "lineup") {
      if (prefs.form !== 2) id += "-" + prefs.form;
      // Each form sheet has one full scene per species in control order.
      world.style.backgroundSize = "300% 100%";
      world.style.backgroundPosition =
        { spirit: "0%", panda: "50%", dragon: "100%" }[prefs.species] + " center";
    }
    world.dataset.still = id;
    world.style.backgroundImage = 'url("fallback/' + id + '.webp")';
  }
  function staticMode() {
    stage = null;
    world.classList.add("no-gl");
    orbitButton.hidden = true;
    if (active >= 0) fallback();
  }
  if (!stage) staticMode();
  $("#bg3d").addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    staticMode();
  });
  function display() {
    const lower = Math.floor(progress);
    const phase = progress - lower;
    const entering = phase >= 0.33;
    const index = bound(entering ? lower + 1 : lower);
    if (index !== active) {
      active = index;
      const c = chapters[index];
      $("#number").textContent = $("#current").textContent = pad(index);
      $("#section").textContent = c.dataset.section;
      $("#caption").textContent = c.dataset.caption;
      $("#fig").textContent = "Fig. " + pad(index);
      $("#current-name").textContent = c.dataset.nav;
      routes.forEach((button, i) => {
        if (i === index) button.setAttribute("aria-current", "step");
        else button.removeAttribute("aria-current");
      });
      $("#prev").disabled = index === 0;
      $("#next").disabled = index === last;
      if (!stage) fallback();
    }
    chapters.forEach((chapter, i) => {
      const visible = i === index;
      chapter.style.visibility = visible ? "visible" : "hidden";
      chapter.inert = !visible;
      chapter.setAttribute("aria-hidden", String(!visible));
      if (!visible) return;
      const distance = bound(entering ? (0.43 - phase) / 0.1 : (phase - 0.17) / 0.16, 0, 1);
      const ease = distance * distance * (3 - 2 * distance);
      chapter.style.opacity = String(1 - ease);
      chapter.style.transform = "translateY(" + (entering ? 14 : -10) * ease + "px)";
    });
  }
  function go(value, immediate = false) {
    clearTimeout(wheelTimer);
    wheelStart = undefined;
    const index = bound(Math.round(value));
    const jump = Math.abs(index - progress) > 1.5;
    target = index;
    if (immediate || reduced.matches || jump || progress === target) {
      progress = target;
      journey = null;
    } else {
      journey = {
        start: performance.now(),
        from: progress,
        duration: 350 + 370 * Math.min(1, Math.abs(target - progress)),
      };
    }
    if (Math.abs(index - active) >= 1) chapters[index].scrollTop = 0;
    history.replaceState(null, "", "#" + chapters[index].id);
    display();
    dirty = true;
  }
  function frame(now) {
    if (panel.open && openTool === "notes") {
      const seconds = Math.max(0, Math.floor((now - timerStart) / 1000));
      const label =
        "발표 경과 " + Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
      const timer = $("#timer");
      if (timer && timer.textContent !== label) timer.textContent = label;
    }
    const dt = Math.min(0.08, Math.max(0, (now - (previousTime || now)) / 1000));
    previousTime = now;
    if (!document.hidden && !panel.open) {
      const speed = reduced.matches ? 1 : 1 - Math.exp(-dt * 11.5);
      const approach = (v, dest) => (Math.abs(v - dest) < 0.001 ? dest : v + (dest - v) * speed);
      const old = progress;
      if (journey) {
        const part = bound((now - journey.start) / journey.duration, 0, 1);
        const eased = part * part * (3 - 2 * part);
        progress = journey.from + (target - journey.from) * eased;
        if (part === 1) journey = null;
      } else progress = approach(progress, target);
      if (Math.abs(progress - target) < 0.001) progress = target;
      if (old !== progress) {
        display();
        dirty = true;
      }
      const morphing = pose.morph < 1;
      if (morphing) pose.morph = reduced.matches ? 1 : Math.min(1, pose.morph + dt / 0.32);
      const oldPose = [pose.night, pose.orbit, pose.parallaxX, pose.parallaxY];
      pose.night = approach(pose.night, prefs.light === "night" ? 1 : 0);
      pose.orbit = approach(pose.orbit, prefs.turned ? 1 : 0);
      pose.reduced = reduced.matches;
      pose.parallaxX = approach(pose.parallaxX, pose.reduced ? 0 : pointerX);
      pose.parallaxY = approach(pose.parallaxY, pose.reduced ? 0 : pointerY);
      pose.species = prefs.species;
      pose.form = prefs.form;
      if (!pose.reduced) clock += dt;
      const moving =
        dirty ||
        morphing ||
        oldPose.some((v, i) => v !== [pose.night, pose.orbit, pose.parallaxX, pose.parallaxY][i]);
      if (stage && (moving || (!pose.reduced && now - lastDraw >= 64))) {
        stage.draw(progress, pose.reduced ? 0 : clock, pose);
        dirty = false;
        lastDraw = now;
      }
    }
    requestAnimationFrame(frame);
  }
  function syncChoices(key, value) {
    document.querySelectorAll("[data-" + key + "]").forEach((button) => {
      button.setAttribute("aria-pressed", String(button.dataset[key] === String(value)));
    });
  }
  function choose(key, value) {
    if ((key === "form" || key === "species") && String(prefs[key]) !== value) {
      pose.previousSpecies = prefs.species;
      pose.previousForm = prefs.form;
      pose.morph = reduced.matches ? 1 : 0;
    }
    prefs[key] = key === "form" || key === "minutes" ? Number(value) : value;
    syncChoices(key, value);
    if (key === "minutes")
      $("#quest").textContent =
        value === "20"
          ? "첫 단원 네 쪽을 읽고, 핵심 개념 하나를 한 줄로 설명하기."
          : "첫 단원 두 쪽을 읽고, 낯선 단어 하나에 밑줄 긋기.";
    if (!stage) fallback();
    dirty = true;
  }
  function closePanel() {
    if (panel.open) panel.close();
  }
  function showPanel(type, button) {
    if (panel.open && type === openTool) {
      closePanel();
      return;
    }
    if (!panel.open) opener = document.activeElement;
    openTool = type;
    panel.classList.toggle("lightbox", type === "image");
    panelBody.replaceChildren();
    const title = $("#panel-title");
    if (type === "image") {
      title.textContent = button.dataset.caption;
      const image = document.createElement("img");
      image.alt = button.dataset.caption + " 실제 제품 화면";
      image.src = button.dataset.shot;
      panelBody.append(image);
    } else if (type === "overview") {
      title.textContent = "목차";
      const list = document.createElement("ol");
      list.className = "overview";
      chapters.forEach((c, i) => {
        const li = document.createElement("li"),
          b = document.createElement("button"),
          n = document.createElement("span");
        b.dataset.goto = i;
        n.textContent = pad(i);
        b.append(n, document.createTextNode(c.dataset.nav));
        li.append(b);
        list.append(li);
      });
      panelBody.append(list);
    } else if (type === "notes") {
      title.textContent = pad(active) + " · " + chapters[active].dataset.nav + " 대본";
      panelBody.textContent = $(".notes", chapters[active]).content.textContent.trim();
      const timer = document.createElement("div");
      timer.id = "timer";
      timer.className = "fine";
      timer.title = "R 키로 경과 시간 초기화";
      panelBody.append(timer);
    } else {
      title.textContent = "예상 Q&A";
      panelBody.append($("#answers").content.cloneNode(true));
    }
    if (!panel.open) panel.showModal();
    $("#close-panel").focus();
  }
  async function fullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      $("#fullscreen").title = "브라우저 메뉴에서 전체 화면을 선택하세요";
    }
  }
  panel.addEventListener("close", () => {
    // A queued close event may arrive after another panel has already opened.
    if (panel.open) return;
    openTool = "";
    opener?.focus?.({ preventScroll: true });
    dirty = true;
  });
  panel.addEventListener("click", (e) => {
    if (e.target !== panel) return;
    const r = panel.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
      closePanel();
  });
  document.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.matches("[data-goto]")) {
      closePanel();
      go(Number(b.dataset.goto));
    } else if (b.dataset.panel) showPanel(b.dataset.panel, b);
    else if (b.dataset.shot) showPanel("image", b);
    else if (b.id === "close-panel") closePanel();
    else if (b.id === "fullscreen") fullscreen();
    else if (b.id === "prev" || b.id === "next") go(Math.round(target) + (b.id === "next" ? 1 : -1));
    else if (b.id === "orbit") {
      prefs.turned = !prefs.turned;
      b.setAttribute("aria-pressed", String(prefs.turned));
      dirty = true;
    } else {
      for (const key of ["light", "species", "form", "minutes"])
        if (b.dataset[key] !== undefined) choose(key, b.dataset[key]);
    }
  });
  window.addEventListener("keydown", (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const key = e.key.toLowerCase(),
      tools = { g: "overview", n: "notes", q: "questions" };
    if (key === "escape" && panel.open) {
      e.preventDefault();
      closePanel();
      return;
    }
    if (key === "r") {
      timerStart = performance.now();
      return;
    }
    if (tools[key]) {
      e.preventDefault();
      showPanel(tools[key]);
      return;
    }
    if (key === "f") {
      e.preventDefault();
      fullscreen();
      return;
    }
    if (panel.open) return;
    if (key === " " && e.target.closest("button")) return;
    let next = Math.round(target);
    if (["arrowright", "arrowdown", "pagedown", " "].includes(key)) next++;
    else if (["arrowleft", "arrowup", "pageup"].includes(key)) next--;
    else if (key === "home") next = 0;
    else if (key === "end") next = last;
    else return;
    e.preventDefault();
    go(next);
  });
  window.addEventListener(
    "wheel",
    (e) => {
      if (panel.open || e.ctrlKey) return;
      const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      const page = chapters[active];
      if (
        page.scrollHeight > page.clientHeight + 2 &&
        Math.abs(e.deltaY) >= Math.abs(e.deltaX) &&
        ((delta > 0 && page.scrollTop + page.clientHeight < page.scrollHeight - 2) ||
          (delta < 0 && page.scrollTop > 1))
      )
        return;
      e.preventDefault();
      const pixels = delta * (e.deltaMode === 1 ? 18 : e.deltaMode === 2 ? 480 : 1);
      if (!pixels) return;
      journey = null;
      if (wheelStart === undefined) wheelStart = Math.round(target);
      const shift = pixels / 490;
      if (!reduced.matches) target = bound(target + shift);
      clearTimeout(wheelTimer);
      wheelTimer = setTimeout(() => {
        let stop = Math.round(target);
        if (reduced.matches || (stop === wheelStart && Math.abs(target - wheelStart) > 0.09))
          stop = wheelStart + Math.sign(pixels);
        go(stop);
      }, 170);
    },
    { passive: false },
  );
  function positionOnRail(clientX) {
    const r = rail.getBoundingClientRect(),
      unit = r.width / chapters.length;
    return bound((clientX - r.left) / unit - 0.5);
  }
  rail.addEventListener("pointerdown", (e) => {
    scrub = { x: e.clientX, id: e.pointerId, moved: false };
  });
  window.addEventListener("pointermove", (e) => {
    if (scrub && e.pointerId === scrub.id && Math.abs(e.clientX - scrub.x) > 3) {
      scrub.moved = true;
      rail.setPointerCapture(e.pointerId);
      const n = positionOnRail(e.clientX);
      journey = null;
      progress = target = reduced.matches ? Math.round(n) : n;
      display();
      dirty = true;
    } else if (e.pointerType === "mouse" && !panel.open) {
      pointerX = bound((2 * e.clientX) / innerWidth - 1, -1, 1);
      pointerY = bound(1 - (2 * e.clientY) / innerHeight, -1, 1);
    }
  });
  function release(e) {
    if (scrub?.id !== e.pointerId) return;
    if (scrub.moved) go(Math.round(progress));
    scrub = null;
  }
  window.addEventListener("pointerup", release);
  window.addEventListener("pointercancel", release);
  let touch;
  world.parentElement.addEventListener(
    "touchstart",
    (e) => {
      const diagram = e.target.closest(".diagram-scroll");
      const scrolls = diagram && getComputedStyle(diagram).overflowX === "auto" && diagram.scrollWidth > diagram.clientWidth;
      touch = e.touches.length === 1 && !scrolls
        ? [e.touches[0].clientX, e.touches[0].clientY]
        : null;
    },
    { passive: true },
  );
  world.parentElement.addEventListener(
    "touchend",
    (e) => {
      if (!touch || panel.open) return;
      const dx = e.changedTouches[0].clientX - touch[0],
        dy = e.changedTouches[0].clientY - touch[1];
      if (Math.abs(dx) > 52 && Math.abs(dx) > Math.abs(dy) * 1.5) go(active - Math.sign(dx));
      touch = null;
    },
    { passive: true },
  );
  window.addEventListener("hashchange", () => go(readHash()));
  window.addEventListener("resize", () => {
    dirty = true;
  });
  reduced.addEventListener("change", () => {
    go(Math.round(target), true);
    dirty = true;
  });
  display();
  window.__deckState = () => ({
    active,
    t: progress,
    target,
    ...prefs,
    reduced: reduced.matches,
    panel: openTool,
    webgl: stage?.stats || null,
  });
  window.__deckCapture = () => stage?.capture(reduced.matches ? 0 : clock, pose);
  requestAnimationFrame(frame);
})();
